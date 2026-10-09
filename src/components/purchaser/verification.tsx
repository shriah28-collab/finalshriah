// Step 3 — verification (individual + bulk), rejection/correction, daily reconciliation, Close & Lock, Reopen and history.
// Every action is a backend function that re-checks permission, shop scope, ledger lock and eligibility.
import { useEffect, useMemo, useState } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, ChevronDown, Lock, LockOpen, RotateCcw, ShieldAlert, ShieldCheck, SlidersHorizontal, Wallet } from "lucide-react";
import { Sheet, SheetClose, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchaser/api";
import {
  STATUS_LABEL, VERIFY_LABEL, friendlyLedgerError, invoiceUrl, ledgerStatus, useAudit, useClosings, useLedgerEntries, useLedgerRpc,
  useLedgerStatus, useLedgerStatuses, useLedgers, type CashReturn, type Ledger, type Purchase, type Transfer,
} from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import { PurchaseDialog, ReasonDialog, usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { DayFinalVerification, useDayVerification } from "@/components/purchaser/day-final-verification";

const TONE = { ok: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", warn: "bg-amber-500/10 text-amber-700 dark:text-amber-400", bad: "bg-destructive/10 text-destructive", muted: "bg-muted text-muted-foreground" };
const Badge = ({ tone, children }: { tone: keyof typeof TONE; children: React.ReactNode }) => <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", TONE[tone])}>{children}</span>;
const sel = "h-10 rounded-xl border border-border bg-background px-2 text-sm";

function useScope() {
  const ctx = usePmCtx();
  const isAdmin = !!ctx.acc?.is_admin;
  return { ctx, isAdmin };
}

/** Purchaser filter for Verification: everyone whose entries fall in the shops this user may review. */
function OwnerSelect({ value, onChange, ids }: { value: string; onChange: (v: string) => void; ids: string[] }) {
  const { ctx, isAdmin } = useScope();
  return (
    <PickSelect value={value} onChange={(e) => onChange(e.target.value)} className={cn(sel, "w-full")}>
      <option value="">All Authorized Purchasers</option>
      {isAdmin && ctx.me && <option value={ctx.me}>My Own Ledger</option>}
      {ids.filter((u) => !isAdmin || u !== ctx.me).map((u) => <option key={u} value={u}>{ctx.name(u)}</option>)}
    </PickSelect>
  );
}

const isSelf = (t: Transfer) => t.entry_method === "self_recorded" && t.status === "confirmed";
const vOf = (t: Transfer) => t.verification_status ?? "pending";

export function VerificationTab({ headerShop = "" }: { headerShop?: string }) {
  const { ctx, isAdmin } = useScope(); const rpc = useLedgerRpc();
  const { data: companies = [] } = useCompanies();
  const cName = (id: string) => companies.find((c) => c.id === id)?.name ?? "Company";
  // Shops this user may review: Admin = all; otherwise the backend's verification scope (Manage Verifiers + role Verification Access).
  const review = ctx.acc?.review_shops ?? [];
  const legacy = !!ctx.acc?.responsibilities?.includes("verifier") || ctx.keys.has("ledger.view_all");
  const shopOpts = isAdmin ? ctx.allShops : review.length ? review : legacy ? ctx.allShops : [];
  const [date, setDate] = useState(riyadhToday()); const [pur, setPur] = useState("");
  const [shop, setShop] = useState(() => (headerShop && shopOpts.includes(headerShop) ? headerShop : ""));
  useEffect(() => { if (headerShop && shopOpts.includes(headerShop)) setShop(headerShop); }, [headerShop, shopOpts.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [type, setType] = useState<"all" | "transfer" | "purchase" | "return">("all"); const [vs, setVs] = useState("");
  const scopeShop = (r: { shop_id: string }) => isAdmin || !review.length || review.includes(r.shop_id);
  const q = useLedgerEntries({ date, purchaser: pur || undefined, shop: shop || undefined }, shopOpts.length > 0);
  const { data, isLoading, isError, refetch } = q;
  const { data: allForDay } = useLedgerEntries({ date, shop: shop || undefined }, shopOpts.length > 0);
  const { data: ledgersRaw = [] } = useLedgers({ date, shop: shop || undefined }, shopOpts.length > 0);
  // Shared shop ledgers are never split per purchaser — they stay in view whichever purchaser is filtered.
  const ledgers = ledgersRaw.filter((l: any) => scopeShop(l) && (!pur || l.ledger_mode === "shared" || l.purchaser_user_id === pur));
  const stQ = useLedgerStatuses(ledgers.map((l) => l.id));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState<any>(null);
  const [correct, setCorrect] = useState<Purchase | null>(null);
  const [busy, setBusy] = useState(false);
  const canVerify = isAdmin || ctx.keys.has("verification.verify") || ctx.keys.has("verification.verify_purchase");
  const canVerifyCash = isAdmin || ctx.keys.has("verification.verify") || ctx.keys.has("verification.verify_cash");
  const canBulk = isAdmin || ctx.keys.has("verification.bulk");
  const { data: day } = useDayVerification(shop || undefined, date);
  const locked = new Set(ledgers.filter((l) => l.status === "locked").map((l) => l.id));

  const purchaserIds = useMemo(() => {
    const s = new Set<string>();
    for (const p of allForDay?.purchases ?? []) if (scopeShop(p)) { s.add(p.purchaser_user_id); s.add(p.created_by); }
    for (const t of allForDay?.transfers ?? []) if (scopeShop(t)) s.add(t.purchaser_user_id);
    for (const a of ctx.purchaserAsg) if (!shop || a.shop_ids.includes(shop)) s.add(a.user_id);
    return [...s].filter(Boolean).sort((a, b) => ctx.name(a).localeCompare(ctx.name(b)));
  }, [allForDay, ctx.purchaserAsg, shop]); // eslint-disable-line react-hooks/exhaustive-deps

  const valid = (data?.purchases ?? []).filter((p) => p.status === "valid" && scopeShop(p));
  const vsMatch = (s: string) => !vs || s === vs;
  const list = useMemo(() => valid.filter((p) => vsMatch(p.verification_status)), [data, vs, review.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const own = (p: { created_by: string; purchaser_user_id: string }) => p.created_by === ctx.me || p.purchaser_user_id === ctx.me;
  const eligible = list.filter((p) => p.verification_status === "pending" && !locked.has(p.ledger_id) && (isAdmin || !own(p)));
  const pickedRows = list.filter((p) => picked.has(p.id));
  const pickedSum = pickedRows.reduce((a, p) => a + p.amount_halalas, 0);

  const showType = (t: string) => type === "all" || type === t;
  const tfAll = (data?.transfers ?? []).filter(scopeShop); const rt = (data?.returns ?? []).filter(scopeShop);
  // Status filter narrows lists only. Cards always count every verification-eligible entry in the date/shop/purchaser/type scope
  // (valid purchases + confirmed self-recorded Money Received — the same rule as Final Verification progress).
  const tf = vs ? tfAll.filter((t) => isSelf(t) && vsMatch(vOf(t))) : tfAll;
  const statuses = [...(showType("purchase") ? valid.map((p) => p.verification_status as string) : []), ...(showType("transfer") ? tfAll.filter(isSelf).map(vOf) : [])];
  const sum = (k: string) => stQ.reduce((a, q) => a + Number((q.data as any)?.[k] ?? 0), 0);
  const cards: [string, string, string?][] = [
    ["Total Entries", String(statuses.length)], ["Pending Verification", String(statuses.filter((s) => s === "pending").length), "pm.v.pending"],
    ["Verified", String(statuses.filter((s) => s === "verified").length), "pm.v.verified"], ["Rejected / Correction", String(statuses.filter((s) => s === "rejected" || s === "correction_requested").length), "pm.v.correction"],
    ["Cash Received", formatSAR(sum("received"))], ["Total Purchases", formatSAR(sum("purchases"))], ["Cash Returned", formatSAR(sum("returned"))], ["Remaining Balance", formatSAR(sum("official")), "pm.bal.remaining"],
  ];

  const verify = (p: Purchase) => {
    if (own(p)) {
      if (!isAdmin) return toast.error("You cannot verify your own entry.");
      return setReason({ title: "Admin Override Verification", desc: `This is your own entry (${formatSAR(p.amount_halalas)}, ${cName(p.company_id)}). It will be marked "Admin Override Verified", not as an independent review.`, label: "Override reason (required)", required: true, action: "Verify with override", ok: "Verified (Admin Override)", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "verify", _reason: x, _override: true }) });
    }
    setReason({ title: "Verify Entry", desc: `${cName(p.company_id)} · ${formatSAR(p.amount_halalas)} · ${ctx.name(p.purchaser_user_id)}. Verifying confirms the entry; it does not deduct the amount again.`, label: "Verification note (optional)", required: false, action: "Verify", ok: "Entry verified", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "verify", _reason: x || null, _override: false }) });
  };
  const bulk = (rows: Purchase[]) => {
    const ids = rows.map((p) => p.id); const total = rows.reduce((a, p) => a + p.amount_halalas, 0);
    const hasOwn = rows.some(own);
    const go = async (r: string | null) => {
      if (busy) return; setBusy(true);
      try {
        const res: any = await rpc("pm_bulk_verify", { _ids: ids, _override_reason: r || null });
        const sk: any[] = res?.skipped ?? [];
        toast.success(`${res?.verified ?? 0} of ${ids.length} verified${sk.length ? `, ${sk.length} not verified` : ""}`);
        if (sk.length) toast.message("Not verified", { duration: 12000, description: sk.map((s) => { const p = rows.find((x) => x.id === s.id); return `${p ? `${cName(p.company_id)} ${formatSAR(p.amount_halalas)}` : "Entry"}: ${String(s.reason).replace(/\d+ halalas/, "")}`; }).join("\n") });
        setPicked(new Set());
      } finally { setBusy(false); }
    };
    setReason({ title: "Bulk Verify", desc: `${ids.length} entries · total ${formatSAR(total)}. Each entry is checked individually on the server; ineligible ones are skipped and listed.${hasOwn ? " Includes your own entries — they will be marked Admin Override Verified." : ""}`,
      label: hasOwn ? "Override reason (required for your own entries)" : "Note (optional)", required: hasOwn, action: `Verify ${ids.length} entries`, ok: "Bulk verification finished", fn: (x: string) => go(x) });
  };

  const empty = (msg: string) => <p className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">{msg}</p>;
  if (!shopOpts.length) return <div className="space-y-4">{empty("No shops have been assigned to you for verification. Ask an Admin to add you in Manage Verifiers or give your role Shop-wise Verification Access.")}</div>;

  const total = statuses.length; const nVer = statuses.filter((s) => s === "verified").length;
  const pct = total ? Math.round((nVer / total) * 100) : 0;
  const activeCount = (pur ? 1 : 0) + (type !== "all" ? 1 : 0) + (vs ? 1 : 0);
  const reset = () => { setPur(""); setType("all"); setVs(""); setPicked(new Set()); };
  const pickVs = (v: string) => { setVs(v); setPicked(new Set()); };
  const SUM_TONE = ["border-border/60 bg-card", "border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-400", "border-emerald-500/20 bg-emerald-500/5 text-emerald-700 dark:text-emerald-400", "border-destructive/20 bg-destructive/5 text-destructive"];
  const DAY_LABEL: Record<string, string> = { pending: "Pending", in_progress: "In Progress", final_verified: "Final Verified", review_required: "Review Required" };

  return (
    <div className="space-y-3 pb-24 md:pb-6">
      {/* Header */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="min-w-0">
          <h2 className="truncate font-display text-base font-semibold leading-tight">Purchase Verification</h2>
          <p className="truncate text-[11px] text-muted-foreground">Daily entry review & approval</p>
        </div>
        <Sheet>
          <SheetTrigger asChild>
            <Button variant="outline" size="icon" aria-label="Filters" className="relative h-9 w-9 shrink-0 rounded-xl">
              <SlidersHorizontal className="h-4 w-4" />
              {activeCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{activeCount}</span>}
            </Button>
          </SheetTrigger>
          <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-2xl pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <SheetHeader><SheetTitle className="text-base">Filters</SheetTitle></SheetHeader>
            <div className="mt-3 space-y-3">
              <label className="block space-y-1 text-xs font-medium text-muted-foreground">Purchaser<OwnerSelect value={pur} ids={purchaserIds} onChange={(v) => { setPur(v); setPicked(new Set()); }} /></label>
              <label className="block space-y-1 text-xs font-medium text-muted-foreground">Entry type
                <PickSelect value={type} onChange={(e) => setType(e.target.value as any)} className={cn(sel, "w-full")}><option value="all">All entries</option><option value="transfer">Cash Received</option><option value="purchase">Purchases</option><option value="return">Cash Returned</option></PickSelect>
              </label>
              <label className="block space-y-1 text-xs font-medium text-muted-foreground">Verification status
                <PickSelect value={vs} onChange={(e) => pickVs(e.target.value)} className={cn(sel, "w-full")}><option value="">All Statuses</option><option value="pending">Pending</option><option value="verified">Verified</option><option value="correction_requested">Correction Requested</option><option value="rejected">Rejected</option></PickSelect>
              </label>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button variant="outline" className="h-10 rounded-xl" onClick={reset}><RotateCcw className="mr-1.5 h-3.5 w-3.5" />Reset</Button>
                <SheetClose asChild><Button className="h-10 rounded-xl">Apply</Button></SheetClose>
              </div>
            </div>
          </SheetContent>
        </Sheet>
      </div>

      {/* Always visible: date + shop */}
      <div className="grid grid-cols-2 gap-2">
        <Input type="date" aria-label="Date" value={date} max={riyadhToday()} onChange={(e) => { setDate(e.target.value || riyadhToday()); setPicked(new Set()); }} className="h-9 rounded-xl text-sm" />
        <PickSelect aria-label="Shop" value={shop} onChange={(e) => { setShop(e.target.value); setPicked(new Set()); }} className="h-9 w-full truncate rounded-xl border border-border bg-background px-2 text-sm"><option value="">All authorized shops</option>{shopOpts.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</PickSelect>
      </div>

      {/* Status chips */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
        {([["", "All"], ["pending", "Pending"], ["verified", "Verified"], ["correction_requested", "Correction"], ["rejected", "Rejected"]] as const).map(([k, l]) => (
          <button key={k || "all"} onClick={() => pickVs(k)} className={cn("shrink-0 rounded-full border px-3 py-1 text-[11px] font-semibold transition", vs === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}>{l}</button>
        ))}
        {activeCount > 0 && <button onClick={reset} className="shrink-0 px-2 text-[11px] font-semibold text-primary">Reset</button>}
      </div>

      {isError && (
        <div className="flex items-center gap-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
          <AlertTriangle className="h-4 w-4 shrink-0" /><span className="flex-1">Unable to load verification entries. Please try again.</span>
          <Button size="sm" variant="outline" className="h-7 rounded-lg" onClick={() => refetch()}>Retry</Button>
        </div>
      )}

      {/* Compact summary */}
      <div className="grid grid-cols-4 gap-1.5">
        {cards.slice(0, 4).map(([l, v, h], i) => (
          <div key={l} className={cn("min-w-0 rounded-xl border px-2 py-2", SUM_TONE[i])}>
            <p className="font-display text-lg font-semibold leading-none tabular-nums">{isLoading ? "…" : v}</p>
            <p className="mt-1 flex items-center gap-0.5 truncate text-[10px] text-muted-foreground">{["Total", "Pending", "Verified", "Correction"][i]}{h && <FeatureHint id={h} />}</p>
          </div>
        ))}
      </div>

      {/* Progress */}
      <div className="rounded-xl border border-border/60 bg-card px-3 py-2">
        <div className="flex items-center gap-2 text-[11px]">
          <span className="flex-1 font-semibold">Verification Progress — {pct}%</span>
          {shop && day && <span className={cn("rounded-full px-2 py-0.5 text-[9px] font-bold uppercase", day.status === "final_verified" ? TONE.ok : day.status === "review_required" ? TONE.bad : day.status === "in_progress" ? TONE.warn : TONE.muted)}>{DAY_LABEL[day.status]}</span>}
        </div>
        <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
      </div>

      {/* Cash & Ledger Summary */}
      <Collapsible>
        <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-xl border border-border/60 bg-card px-3 py-2.5 text-left text-xs font-semibold">
          <Wallet className="h-4 w-4 text-primary" /><span className="flex-1">Cash & Ledger Summary</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <div className="mt-1.5 grid grid-cols-2 divide-border/60 rounded-xl border border-border/60 bg-card text-xs [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+2)]:border-b">
            {cards.slice(4).map(([l, v, h]) => (
              <div key={l} className="border-border/60 px-3 py-2">
                <p className="flex items-center gap-1 text-[10px] text-muted-foreground">{l}{h && <FeatureHint id={h} />}</p>
                <p className="font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
        </CollapsibleContent>
      </Collapsible>

      {showType("purchase") && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <p className="flex flex-1 items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchases · {list.length}<FeatureHint id="pm.verify" /></p>
            {canBulk && eligible.length > 0 && picked.size === 0 && <button className="text-[11px] font-semibold text-primary" onClick={() => setPicked(new Set(eligible.map((p) => p.id)))}>Select eligible ({eligible.length})</button>}
          </div>
          {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
            : isError ? null : !list.length ? empty("No entries found for the selected date and filters.")
            : list.map((p) => (
              <PurchaseCard key={p.id} p={p} cName={cName} locked={locked.has(p.ledger_id)} canVerify={canVerify} canBulk={canBulk} own={own(p)} isAdmin={isAdmin}
                picked={picked.has(p.id)} onPick={(v) => { const n = new Set(picked); v ? n.add(p.id) : n.delete(p.id); setPicked(n); }}
                onVerify={() => verify(p)} onReason={setReason} onCorrect={() => setCorrect(p)} />
            ))}
        </section>
      )}

      {showType("transfer") && <CashList title="Cash Received" rows={tf} kind="transfer" canVerify={canVerifyCash} locked={locked} onReason={setReason} />}
      {showType("return") && <CashList title="Cash Returned" rows={rt} kind="return" />}

      <section className="space-y-2">
        <p className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reconciliation & Closing<FeatureHint id="pm.v.recon" /></p>
        {!ledgers.length ? empty(`No ledgers for ${date}.`)
          : ledgers.map((l) => <LedgerRow key={l.id} l={l} onReason={setReason} returns={rt.filter((r) => r.ledger_id === l.id)} />)}
      </section>
      {shop ? <DayFinalVerification shop={shop} shopName={ctx.shopName(shop)} date={date} name={ctx.name} />
        : empty(`Select a shop to see its Final Verification for ${date}.`)}

      {/* Bulk action bar — sits above the bottom navigation */}
      {canBulk && picked.size > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-primary/30 bg-card p-2 pl-3 text-xs shadow-lg md:bottom-6">
          <span className="min-w-0 flex-1 truncate font-semibold">{picked.size} selected · {formatSAR(pickedSum)}</span>
          <FeatureHint id="pm.v.bulk" />
          <Button size="sm" variant="ghost" className="h-8 rounded-lg" onClick={() => setPicked(new Set())}>Clear</Button>
          <Button size="sm" className="h-8 rounded-lg" disabled={busy} onClick={() => bulk(pickedRows)}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Verify Selected</Button>
        </div>
      )}
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
      <PurchaseDialog open={!!correct} onClose={() => setCorrect(null)} edit={correct} />
    </div>
  );
}

function PurchaseCard({ p, cName, locked, canVerify, canBulk, own, isAdmin, picked, onPick, onVerify, onReason, onCorrect }: {
  p: Purchase; cName: (id: string) => string; locked: boolean; canVerify: boolean; canBulk: boolean; own: boolean; isAdmin: boolean; picked: boolean;
  onPick: (v: boolean) => void; onVerify: () => void; onReason: (s: any) => void; onCorrect: () => void;
}) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const [open, setOpen] = useState(false);
  const { data: audit = [] } = useAudit(open ? p.id : undefined);
  const pending = p.verification_status === "pending";
  const needsFix = ["rejected", "correction_requested"].includes(p.verification_status);
  const canFix = !locked && (isAdmin || p.purchaser_user_id === ctx.me);
  const vTone = p.verification_status === "verified" ? (p.admin_override ? "warn" : "ok") : pending ? "muted" : "bad";
  const openInvoice = async () => { try { window.open(await invoiceUrl(p.invoice_path!), "_blank", "noopener"); } catch (x) { toast.error(friendlyLedgerError(x)); } };
  return (
    <div className={cn("rounded-xl border bg-card p-3 text-sm shadow-sm transition", picked ? "border-primary/50 ring-1 ring-primary/30" : "border-border/60")}>
      <div className="flex items-start gap-2.5">
        {canBulk && pending && !locked && (isAdmin || !own) && <input type="checkbox" aria-label="Select entry" className="mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]" checked={picked} onChange={(e) => onPick(e.target.checked)} />}
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen((o) => !o)}>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-2">
            <p className="truncate font-semibold">{cName(p.company_id)}</p>
            <p className="font-display text-[15px] font-semibold tabular-nums">{formatSAR(p.amount_halalas)}</p>
          </div>
          <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{ctx.name(p.purchaser_user_id)} · {formatPmTime(p.created_at)}{p.invoice_number ? ` · #${p.invoice_number}` : ""}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1">
            <Badge tone={vTone as any}>{p.verification_status === "verified" && <CheckCircle2 className="-mt-px mr-0.5 inline h-2.5 w-2.5" />}{p.admin_override && p.verification_status === "verified" ? "Admin Override Verified" : needsFix ? "Correction Required" : VERIFY_LABEL[p.verification_status]}</Badge>
            {p.owner_type === "admin" ? <Badge tone="warn">Admin Own Entry</Badge> : p.created_by !== p.purchaser_user_id && <Badge tone="muted">Added by Admin</Badge>}
            {locked && <Badge tone="ok">Locked</Badge>}
            <span className="truncate text-[10px] text-muted-foreground">{ctx.shopName(p.shop_id)}</span>
          </div>
          {needsFix && p.verification_note && <p className="mt-1.5 rounded-lg bg-destructive/10 px-2 py-1 text-[11px] text-destructive">Reason: {p.verification_note}</p>}
        </button>
        <ChevronDown className={cn("mt-1 h-4 w-4 shrink-0 text-muted-foreground transition", open && "rotate-180")} />
      </div>
      {open && (
        <div className="mt-2 space-y-1 rounded-xl bg-muted/40 p-2 text-[11px]">
          <p>Ledger owner: <b>{ctx.name(p.purchaser_user_id)}</b>{p.owner_type === "admin" ? " (Admin Own Ledger)" : ""} · Created by: <b>{ctx.name(p.created_by)}</b></p>
          {p.verified_by && <p>{p.verification_status === "verified" ? "Verified" : "Reviewed"} by <b>{ctx.name(p.verified_by)}</b>{p.verified_at ? ` · ${formatPmTime(p.verified_at)}` : ""}{p.verification_note ? ` · "${p.verification_note}"` : ""}</p>}
          {p.notes && <p>Notes: {p.notes}</p>}
          {p.invoice_path && <button className="font-semibold text-primary" onClick={openInvoice}>View invoice photo</button>}
          <AuditList rows={audit} />
        </div>
      )}
      <div className="mt-2 flex flex-wrap justify-end gap-1.5 empty:hidden">
        {canVerify && pending && !locked && (!own || isAdmin) && <>
          <Button size="sm" className="h-8 rounded-lg" onClick={onVerify}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />{own ? "Verify (override)" : "Verify"}</Button>
          <Button size="sm" variant="ghost" className="h-8 rounded-lg text-destructive" onClick={() => onReason({ title: "Reject Entry", desc: "The entry becomes Correction Required. The amount stays deducted until it is corrected or voided, so cash is never restored or deducted twice.", label: "Rejection reason (required)", required: true, action: "Reject", ok: "Entry rejected — correction required", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "reject", _reason: x, _override: false }) })}>Reject</Button>
        </>}
        {needsFix && canFix && <Button size="sm" variant="outline" className="h-8 rounded-lg" onClick={onCorrect}>Submit correction</Button>}
      </div>
    </div>
  );
}

const ACTION_LABEL: Record<string, string> = {
  create: "Created", admin_create: "Created by Admin", admin_own_create: "Admin own entry created", edit: "Correction submitted", admin_edit: "Corrected by Admin",
  verify: "Verified", admin_override_verify: "Admin Override Verified", reject: "Rejected", correction: "Correction requested", void: "Voided",
  close_lock: "Day closed & locked", reclose_lock: "Day re-closed & locked", reopen: "Day reopened", admin_own_funding: "Admin direct cash funding", admin_own_return: "Admin own return",
};
function AuditList({ rows }: { rows: { id: string; action: string; actor: string | null; created_at: string; reason: string | null; old_data: any; new_data: any }[] }) {
  const ctx = usePmCtx();
  if (!rows.length) return null;
  return (
    <div className="mt-1 border-t border-border/60 pt-1">
      <p className="font-semibold">History</p>
      {rows.map((a) => (
        <p key={a.id} className="text-muted-foreground">
          {formatPmTime(a.created_at)} · <b className="text-foreground">{ACTION_LABEL[a.action] ?? a.action.replace(/_/g, " ")}</b> by {ctx.name(a.actor)}
          {a.old_data?.amount_halalas != null && a.new_data?.amount_halalas != null && a.old_data.amount_halalas !== a.new_data.amount_halalas ? ` · ${formatSAR(a.old_data.amount_halalas)} → ${formatSAR(a.new_data.amount_halalas)}` : ""}
          {a.reason ? ` · "${a.reason}"` : ""}
        </p>
      ))}
    </div>
  );
}

function CashList({ title, rows, kind, canVerify = false, locked, onReason }: { title: string; rows: (Transfer | CashReturn)[]; kind: "transfer" | "return"; canVerify?: boolean; locked?: Set<string>; onReason?: (s: any) => void }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const isAdmin = !!ctx.acc?.is_admin;
  return (
    <section className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title} · {rows.length}</p>
      <p className="hidden text-[11px] text-muted-foreground">Cash movements are verified through their own confirmation: the Purchaser confirms received cash, the Manager counts and confirms returns. Only confirmed movements count in the balance.</p>
      {!rows.length ? <p className="rounded-xl border border-dashed border-border p-3 text-center text-xs text-muted-foreground">None for these filters.</p>
        : rows.map((r) => {
          const ret = kind === "return" ? (r as CashReturn) : null;
          const tone = r.status === "confirmed" ? "ok" : r.status === "disputed" ? "bad" : r.status === "cancelled" ? "muted" : "warn";
          return (
            <div key={r.id} className="rounded-xl border border-border/60 bg-card p-3 text-sm shadow-sm">
              <p className="flex flex-wrap items-center gap-1.5 font-semibold">{formatSAR(r.amount_halalas)}
                {r.owner_type === "admin" && <Badge tone="warn">Admin Own Entry</Badge>}
                <Badge tone={tone as any}>{STATUS_LABEL[r.status]}</Badge>
                {kind === "transfer" && isSelf(r as Transfer) && <Badge tone={vOf(r as Transfer) === "verified" ? "ok" : vOf(r as Transfer) === "pending" ? "muted" : "bad"}>{VERIFY_LABEL[vOf(r as Transfer)] ?? "Pending Verification"}</Badge>}</p>
              <p className="text-[11px] text-muted-foreground">{ctx.name(r.purchaser_user_id)} · {kind === "transfer" ? "from" : "to"} {ctx.name(r.manager_user_id)} · {ctx.shopName(r.shop_id)} · {formatPmTime(r.created_at)}{r.note ? ` · ${r.note}` : ""}</p>
              {kind === "transfer" && isSelf(r as Transfer) && canVerify && onReason && vOf(r as Transfer) === "pending" && !locked?.has(r.ledger_id)
                && (isAdmin || (ctx.me !== r.created_by && ctx.me !== r.purchaser_user_id)) && (() => {
                  const self = ctx.me === r.created_by || ctx.me === r.purchaser_user_id;
                  return (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <Button size="sm" className="h-8 rounded-lg" onClick={() => onReason({ title: self ? "Admin Override Verify" : "Verify Money Received", desc: `${formatSAR(r.amount_halalas)} · ${ctx.name(r.purchaser_user_id)} · ${ctx.shopName(r.shop_id)}. Verifying is review-only; the balance does not change.`, label: self ? "Override reason (required)" : "Note (optional)", required: self, action: "Verify", ok: "Money Received verified", fn: (x: string) => rpc("pm_verify_cash", { _id: r.id, _approve: true, _note: x || null }) })}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Verify</Button>
                      <Button size="sm" variant="ghost" className="h-8 rounded-lg text-destructive" onClick={() => onReason({ title: "Reject Money Received", desc: formatSAR(r.amount_halalas), label: "Reason (required)", required: true, action: "Reject", ok: "Money Received rejected", fn: (x: string) => rpc("pm_verify_cash", { _id: r.id, _approve: false, _note: x }) })}>Reject</Button>
                    </div>
                  );
                })()}
              {ret?.status === "disputed" && ret.counted_halalas != null && (
                <p className="mt-1 rounded-lg bg-destructive/10 px-2 py-1 text-[11px] text-destructive">Declared {formatSAR(ret.amount_halalas)} · counted {formatSAR(ret.counted_halalas)} · difference {formatSAR(ret.amount_halalas - ret.counted_halalas)}{ret.dispute_note ? ` · ${ret.dispute_note}` : ""}</p>
              )}
            </div>
          );
        })}
    </section>
  );
}

export function LedgerRow({ l, onReason, returns = [] }: { l: Ledger; onReason: (s: any) => void; returns?: CashReturn[] }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const { data: st } = useLedgerStatus(l.id);
  const [open, setOpen] = useState(false);
  const { data: closings = [] } = useClosings(open ? l.id : undefined);
  const { data: audit = [] } = useAudit(open ? l.id : undefined);
  const isAdmin = !!ctx.acc?.is_admin;
  const canClose = isAdmin || ctx.keys.has("closing.close");
  const today = riyadhToday();
  const status = ledgerStatus(l, st, today);
  const issues: string[] = [];
  if (st && l.status !== "locked") {
    if (Number(st.official) !== 0) issues.push(`Remaining balance ${formatSAR(st.official)} must be returned and confirmed`);
    if (Number(st.open_transfers) > 0) issues.push(`${st.open_transfers} cash transfer(s) pending or disputed`);
    if (Number(st.open_returns) > 0) issues.push(`${st.open_returns} cash return(s) pending or disputed`);
    if (Number(st.rejected) > 0) issues.push(`${st.rejected} entr${Number(st.rejected) === 1 ? "y needs" : "ies need"} correction`);
    if (Number(st.pending) > 0) issues.push(`${st.pending} purchase(s) not verified`);
    if (!isAdmin && l.business_date >= today) issues.push("Only past days can be closed (Admins can close today)");
  }
  const ready = !!st && l.status !== "locked" && !issues.length;
  const disputed = returns.filter((r) => r.status === "disputed");
  const expected = st ? Number(st.received) - Number(st.purchases) + Number(st.opening ?? 0) : 0;
  const owner = `${ctx.name(l.purchaser_user_id)}${l.owner_type === "admin" ? " (Admin Own Ledger)" : ""}`;
  const confirmClose = () => onReason({
    title: "Confirm & Lock Day",
    desc: `${owner} · ${ctx.shopName(l.shop_id)} · ${l.business_date}\nCash Received ${formatSAR(st.received)} · Purchases ${formatSAR(st.purchases)} · Cash Returned ${formatSAR(st.returned)} · Final Balance ${formatSAR(st.official)} · Verified entries ${st.verified}${Number(st.override_verified) ? ` (${st.override_verified} Admin Override)` : ""}.\nThe server re-checks every rule before locking. No changes are possible until an Admin reopens the day.`,
    label: "Closing note (optional)", required: false, action: "Confirm & Lock Day", ok: "Day verified and locked", fn: (x: string) => rpc("pm_close_day", { _ledger: l.id, _note: x }),
  });
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3 text-sm">
      <div className="flex items-center gap-2">
        {l.status === "locked" ? <Lock className="h-4 w-4 text-emerald-600" /> : ready ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldAlert className="h-4 w-4 text-amber-600" />}
        <button className="min-w-0 flex-1 text-left" onClick={() => setOpen((o) => !o)}>
          <span className="block truncate font-semibold">{owner} · {ctx.shopName(l.shop_id)}</span>
          <span className="flex flex-wrap items-center gap-1 text-[11px] text-muted-foreground">{l.business_date} <Badge tone={status.tone}>{status.label}</Badge>{status.key === "ready" && <FeatureHint id="pm.v.ready" />}
            {l.status === "locked" && l.locked_by && <span>by {ctx.name(l.locked_by)}{l.locked_at ? ` · ${formatPmTime(l.locked_at)}` : ""}</span>}</span>
        </button>
        {l.status === "open" && canClose && <Button size="sm" className="rounded-lg" disabled={!ready} onClick={confirmClose}><Lock className="mr-1 h-3.5 w-3.5" />Close & Lock</Button>}
        {l.status === "locked" && isAdmin && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => onReason({ title: "Reopen Locked Day", desc: "The original closing record stays in history. Corrected entries need re-verification, and the day must be reconciled and closed again.", label: "Reason (required)", required: true, action: "Reopen day", ok: "Day reopened", fn: (x: string) => rpc("pm_reopen_day", { _ledger: l.id, _reason: x }) })}><LockOpen className="mr-1 h-3.5 w-3.5" />Reopen</Button>}
      </div>
      {l.reopened_at && <p className="mt-1 rounded-lg bg-amber-500/10 px-2 py-1 text-[11px] text-amber-700 dark:text-amber-400">Reopened by Admin {ctx.name(l.reopened_by)} · {formatPmTime(l.reopened_at)}{l.reopen_reason ? ` · "${l.reopen_reason}"` : ""}</p>}
      {st && (
        <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground sm:grid-cols-3">
          <span>Opening <b className="text-foreground">{formatSAR(st.opening ?? 0)}</b></span>
          <span>Received <b className="text-foreground">{formatSAR(st.received)}</b></span>
          <span>Purchases <b className="text-foreground">{formatSAR(st.purchases)}</b></span>
          <span>Expected return <b className="text-foreground">{formatSAR(expected)}</b></span>
          <span>Returned <b className="text-foreground">{formatSAR(st.returned)}</b></span>
          <span>Remaining <b className={cn(Number(st.official) !== 0 ? "text-destructive" : "text-foreground")}>{formatSAR(st.official)}</b></span>
          <span className="col-span-2 sm:col-span-3">Entries: {Number(st.verified) + Number(st.unverified)} · verified {st.verified} · pending {st.pending} · correction {st.rejected} · disputes {Number(st.disputed_returns) + Number(st.disputed_transfers)}</span>
        </div>
      )}
      {(disputed.length > 0 || Number(st?.disputed_returns) > 0) && (
        <div className="mt-2 rounded-xl border border-destructive/40 bg-destructive/10 p-2 text-[11px] text-destructive">
          <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-3.5 w-3.5" />Cash return discrepancy — closing is blocked</p>
          {disputed.map((r) => <p key={r.id}>Declared {formatSAR(r.amount_halalas)} by {ctx.name(r.purchaser_user_id)}, counted {formatSAR(r.counted_halalas)} by {ctx.name(r.manager_user_id)} — difference {formatSAR(r.amount_halalas - (r.counted_halalas ?? 0))}{r.dispute_note ? ` · ${r.dispute_note}` : ""}</p>)}
          <p className="mt-1 text-muted-foreground">Resolve with a corrected return from the Purchaser, or an Admin resolution with a reason. Missing money is never written off automatically.</p>
        </div>
      )}
      {issues.length > 0 && <ul className="mt-2 list-disc pl-5 text-[11px] text-amber-700 dark:text-amber-400">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
      {open && (
        <div className="mt-2 space-y-1 rounded-xl bg-muted/40 p-2 text-[11px]">
          <p className="font-semibold">Closing history</p>
          {!closings.length ? <p className="text-muted-foreground">Not closed yet.</p> : closings.map((c) => (
            <p key={c.id} className="text-muted-foreground">v{c.version} · {formatPmTime(c.closed_at)} by <b className="text-foreground">{ctx.name(c.closed_by)}</b> · received {formatSAR(c.totals?.received)} · purchases {formatSAR(c.totals?.purchases)} · returned {formatSAR(c.totals?.returned)} · final {formatSAR(c.final_balance_halalas)} · {c.verification_snapshot?.verified ?? 0} verified{c.note ? ` · "${c.note}"` : ""}</p>
          ))}
          <AuditList rows={audit} />
        </div>
      )}
    </div>
  );
}

