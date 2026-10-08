// Step 2 — live balance cards, pending inbox, Daily Entries timeline and company-wise summary.
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle, ArrowDownCircle, ArrowUpCircle, Building2, CheckCircle2, ChevronDown, FileImage, HandCoins, Hourglass, PackagePlus, Search, Wallet, XCircle,
} from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchaser/api";
import {
  STATUS_LABEL, VERIFY_LABEL, friendlyLedgerError, invoiceUrl, useAudit, useLedgerEntries, useLedgerRpc, useMyInbox,
  type Balance, type CashRequest, type CashReturn, type Purchase, type Transfer,
} from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import { PurchaseDialog, ReasonDialog, ReturnCashDialog, ReviewReturnDialog, usePmCtx } from "@/components/purchaser/ledger-dialogs";

export function BalanceCards({ b }: { b?: Balance }) {
  const cards: [string, number | undefined, any, string][] = [
    ["Opening Balance", b?.opening, Wallet, "pm.bal.opening"],
    ["Total Cash Received", b?.received, ArrowDownCircle, "pm.bal.received"],
    ["Total Purchases", b?.purchases, PackagePlus, "pm.bal.purchases"],
    ["Expected Cash Return", b ? Math.max(b.official, 0) : undefined, ArrowUpCircle, "pm.bal.expected"],
    ["Cash Returned", b?.returned, CheckCircle2, "pm.bal.returned"],
    ["Remaining Balance", b?.official, Wallet, "pm.bal.remaining"],
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map(([l, v, I, h]) => (
          <div key={l} className={cn("rounded-2xl border border-border/60 bg-card p-3", l === "Remaining Balance" && "border-primary/40 bg-primary/5")}>
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><I className="h-3.5 w-3.5" />{l}<FeatureHint id={h} /></p>
            <p className="mt-1 text-base font-bold tabular-nums">{b ? formatSAR(v) : "…"}</p>
          </div>
        ))}
      </div>
      {b && (
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <Mini label="Official balance" v={b.official} hint="pm.bal.official" />
          <Mini label="Pending return" v={b.pending_return} hint="pm.bal.pending_return" warn={b.pending_return > 0} />
          <Mini label="Available to spend" v={b.available} hint="pm.bal.available" strong />
        </div>
      )}
      {b && b.pending_received > 0 && <p className="text-[11px] text-muted-foreground"><Hourglass className="mr-1 inline h-3 w-3" />{formatSAR(b.pending_received)} given by Manager is waiting for confirmation and is not counted yet.</p>}
      {b?.has_dispute && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />A cash return is disputed (amount mismatch). It stays reserved until resolved.</p>}
    </div>
  );
}

function Mini({ label, v, hint, warn, strong }: { label: string; v: number; hint: string; warn?: boolean; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl bg-muted/50 px-2.5 py-2", warn && "bg-amber-500/10", strong && "bg-emerald-500/10")}>
      <p className="flex items-center gap-1 text-muted-foreground">{label}<FeatureHint id={hint} /></p>
      <p className="font-semibold tabular-nums">{formatSAR(v)}</p>
    </div>
  );
}

export function OverdueBanner({ date }: { date?: string | null }) {
  if (!date) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span><b>Overdue Closing Required</b> — the ledger for {date} still has money or unconfirmed items. New cash and purchases for this Purchaser and shop are blocked until it is resolved (Admins can proceed; that exception is logged).</span>
    </div>
  );
}

/** Items waiting for MY action from any day. */
export function PendingInbox() {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const { data } = useMyInbox(ctx.me);
  const [review, setReview] = useState<CashReturn | null>(null);
  const [reason, setReason] = useState<any>(null);
  if (!data || (!data.transfers.length && !data.returns.length && !data.requests.length)) return null;
  const act = async (fn: string, args: any, ok: string) => { try { await rpc(fn, args); toast.success(ok); } catch (e) { toast.error(friendlyLedgerError(e)); } };
  return (
    <section className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
      <p className="flex items-center gap-1 text-sm font-semibold"><Hourglass className="h-4 w-4 text-amber-600" />Waiting for you</p>
      {data.transfers.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <ArrowDownCircle className="h-4 w-4 text-emerald-600" />
          <span className="flex-1"><b>{formatSAR(t.amount_halalas)}</b> from {ctx.name(t.manager_user_id)} · {ctx.shopName(t.shop_id)}<span className="block text-[11px] text-muted-foreground">{formatPmTime(t.created_at)}{t.reference ? ` · Ref ${t.reference}` : ""}</span></span>
          <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: t.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm Received</Button>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setReason({ title: "Dispute Transfer", desc: `${formatSAR(t.amount_halalas)} from ${ctx.name(t.manager_user_id)}`, label: "What is wrong?", required: true, action: "Dispute", ok: "Transfer disputed", fn: (r: string) => rpc("pm_respond_transfer", { _id: t.id, _action: "dispute", _reason: r }) })}>Dispute</Button>
        </div>
      ))}
      {data.returns.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <ArrowUpCircle className="h-4 w-4 text-sky-600" />
          <span className="flex-1"><b>{formatSAR(r.amount_halalas)}</b> returned by {ctx.name(r.purchaser_user_id)} · {ctx.shopName(r.shop_id)}<span className="block text-[11px] text-muted-foreground">{r.business_date} · {formatPmTime(r.created_at)}</span></span>
          <Button size="sm" className="rounded-lg" onClick={() => setReview(r)}>Count & Confirm</Button>
        </div>
      ))}
      {data.requests.map((q) => (
        <div key={q.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <HandCoins className="h-4 w-4 text-violet-600" />
          <span className="flex-1">{ctx.name(q.purchaser_user_id)} requests <b>{formatSAR(q.amount_halalas)}</b> · {ctx.shopName(q.shop_id)}{q.note && <span className="block text-[11px] text-muted-foreground">{q.note}</span>}</span>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => act("pm_close_request", { _id: q.id, _status: "fulfilled" }, "Marked as fulfilled")}>Mark fulfilled</Button>
          <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => act("pm_close_request", { _id: q.id, _status: "declined" }, "Request declined")}>Decline</Button>
        </div>
      ))}
      <ReviewReturnDialog ret={review} onClose={() => setReview(null)} />
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </section>
  );
}

type Kind = "transfer" | "purchase" | "return" | "request";
type Entry = { kind: Kind; id: string; amount: number; status: string; who: string; at: string; by: string; purchaser: string; shop: string; note: string | null; raw: any };
const SUBS = [["all", "All Entries"], ["transfer", "Money Received"], ["purchase", "Purchases"], ["return", "Cash Returned"]] as const;
const KIND_META: Record<Kind, { label: string; icon: any; tone: string }> = {
  transfer: { label: "Cash Received", icon: ArrowDownCircle, tone: "text-emerald-600 bg-emerald-500/10" },
  purchase: { label: "Purchase", icon: PackagePlus, tone: "text-orange-600 bg-orange-500/10" },
  return: { label: "Cash Return", icon: ArrowUpCircle, tone: "text-sky-600 bg-sky-500/10" },
  request: { label: "Cash Request", icon: HandCoins, tone: "text-violet-600 bg-violet-500/10" },
};

export function DailyEntriesTab() {
  const ctx = usePmCtx();
  const { data: companies = [] } = useCompanies();
  const cMap = new Map(companies.map((c) => [c.id, c.name]));
  const [date, setDate] = useState(riyadhToday());
  const [shop, setShop] = useState(""); const [pur, setPur] = useState("");
  const [sub, setSub] = useState<(typeof SUBS)[number][0]>("all");
  const [status, setStatus] = useState(""); const [sort, setSort] = useState("new");
  const canPickPurchaser = ctx.acc?.is_admin || ctx.keys.has("ledger.view_all") || ctx.myPurchasers.length > 0 || ctx.keys.has("purchasers.view_assigned_purchasers");
  const { data, isLoading, error, refetch } = useLedgerEntries({ date, shop: shop || undefined, purchaser: pur || undefined });

  const entries: Entry[] = useMemo(() => {
    if (!data) return [];
    const out: Entry[] = [
      ...data.transfers.map((t: Transfer) => ({ kind: "transfer" as const, id: t.id, amount: t.amount_halalas, status: t.status, who: `From ${ctx.name(t.manager_user_id)}`, at: t.created_at, by: t.created_by, purchaser: t.purchaser_user_id, shop: t.shop_id, note: t.note, raw: t })),
      ...data.purchases.map((p: Purchase) => ({ kind: "purchase" as const, id: p.id, amount: p.amount_halalas, status: p.status, who: cMap.get(p.company_id) ?? "Company", at: p.created_at, by: p.created_by, purchaser: p.purchaser_user_id, shop: p.shop_id, note: p.notes, raw: p })),
      ...data.returns.map((r: CashReturn) => ({ kind: "return" as const, id: r.id, amount: r.amount_halalas, status: r.status, who: `To ${ctx.name(r.manager_user_id)}`, at: r.created_at, by: r.created_by, purchaser: r.purchaser_user_id, shop: r.shop_id, note: r.note, raw: r })),
      ...(sub === "all" ? data.requests.map((q: CashRequest) => ({ kind: "request" as const, id: q.id, amount: q.amount_halalas, status: q.status, who: `Asked ${ctx.name(q.manager_user_id)}`, at: q.created_at, by: q.purchaser_user_id, purchaser: q.purchaser_user_id, shop: q.shop_id, note: q.note, raw: q })) : []),
    ];
    return out
      .filter((e) => sub === "all" || e.kind === sub)
      .filter((e) => !status || e.status === status)
      .sort((a, b) => sort === "new" ? b.at.localeCompare(a.at) : sort === "old" ? a.at.localeCompare(b.at) : sort === "high" ? b.amount - a.amount : a.amount - b.amount);
  }, [data, sub, status, sort, ctx, cMap]);

  const shopOpts = [...new Set([...ctx.myShops, ...ctx.myPurchasers.flatMap((a) => a.shop_ids), ...(ctx.acc?.is_admin ? [...ctx.sMap.keys()] : [])])];
  const purOpts = ctx.acc?.is_admin || ctx.keys.has("ledger.view_all") ? ctx.purchaserAsg : ctx.myPurchasers;

  return (
    <div className="space-y-4">
      <PendingInbox />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Input type="date" value={date} max={riyadhToday()} onChange={(e) => setDate(e.target.value || riyadhToday())} className="h-10 rounded-xl" />
        <select value={shop} onChange={(e) => setShop(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-2 text-sm"><option value="">All shops</option>{shopOpts.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</select>
        {canPickPurchaser && <select value={pur} onChange={(e) => setPur(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-2 text-sm"><option value="">All purchasers</option>{purOpts.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</select>}
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-2 text-sm">
          <option value="">Any status</option>{["pending", "confirmed", "disputed", "cancelled", "valid", "voided"].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-2 text-sm">
          <option value="new">Newest first</option><option value="old">Oldest first</option><option value="high">Highest amount</option><option value="low">Lowest amount</option>
        </select>
      </div>
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {SUBS.map(([k, l]) => <button key={k} onClick={() => setSub(k)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs font-semibold", sub === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}
        <FeatureHint id="pm.daily" />
      </div>

      {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div>
        : error ? <div className="rounded-2xl border border-destructive/40 p-4 text-center text-sm text-destructive">Could not load entries. <button className="underline" onClick={() => refetch()}>Retry</button></div>
        : !entries.length ? <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No entries for {date}.</div>
        : <div className="space-y-2">{entries.map((e) => <EntryCard key={e.kind + e.id} e={e} companyName={(id) => cMap.get(id) ?? "Company"} />)}</div>}

      <CompanySummary purchases={data?.purchases ?? []} companyName={(id) => cMap.get(id) ?? "Company"} date={date} />
    </div>
  );
}

function EntryCard({ e, companyName }: { e: Entry; companyName: (id: string) => string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const [open, setOpen] = useState(false);
  const [editP, setEditP] = useState<Purchase | null>(null);
  const [fixR, setFixR] = useState<CashReturn | null>(null);
  const [reason, setReason] = useState<any>(null);
  const [review, setReview] = useState<CashReturn | null>(null);
  const { data: audit } = useAudit(open ? e.id : undefined);
  const M = KIND_META[e.kind];
  const statusTone = e.status === "confirmed" || e.status === "fulfilled" ? "bg-emerald-500/10 text-emerald-700" : e.status === "disputed" ? "bg-destructive/10 text-destructive"
    : e.status === "cancelled" || e.status === "voided" || e.status === "declined" ? "bg-muted text-muted-foreground line-through" : "bg-amber-500/10 text-amber-700";
  const r = e.raw;
  const isMine = ctx.me === e.purchaser;
  const act = async (fn: string, args: any, ok: string) => { try { await rpc(fn, args); toast.success(ok); } catch (x) { toast.error(friendlyLedgerError(x)); } };
  const openInvoice = async () => { try { window.open(await invoiceUrl(r.invoice_path), "_blank", "noopener"); } catch (x) { toast.error(friendlyLedgerError(x)); } };

  return (
    <div className="rounded-2xl border border-border/60 bg-card">
      <button className="flex w-full items-center gap-3 p-3 text-left" onClick={() => setOpen((o) => !o)}>
        <span className={cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-xl", M.tone)}><M.icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-sm font-semibold"><span className="truncate">{e.who}</span>
            {r.owner_type === "admin" ? <span className="shrink-0 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-400">Admin Own Entry</span> : (e.kind === "purchase" || e.kind === "return") && r.created_by !== r.purchaser_user_id && <span className="shrink-0 rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">Added by Admin</span>}
            {e.kind === "purchase" && r.status === "valid" && <span className={cn("shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold", r.verification_status === "verified" ? "bg-emerald-500/10 text-emerald-700" : r.verification_status === "pending" ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive")}>{r.admin_override ? "Admin Override Verified" : VERIFY_LABEL[r.verification_status]}</span>}
          </span>
          <span className="block truncate text-[11px] text-muted-foreground">{M.label} · {ctx.name(e.purchaser)} · {ctx.shopName(e.shop)} · {formatPmTime(e.at)}</span>
        </span>
        <span className="text-right">
          <span className={cn("block text-sm font-bold tabular-nums", e.kind === "purchase" || e.kind === "return" ? "text-foreground" : "text-emerald-700")}>{formatSAR(e.amount)}</span>
          <span className={cn("mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold", statusTone)}>{STATUS_LABEL[e.status]}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="space-y-2 border-t border-border/60 p-3 text-xs">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Created by</dt><dd>{ctx.name(e.by)}{e.by !== e.purchaser && e.kind !== "transfer" && e.kind !== "request" ? " (Admin)" : ""}</dd>
            <dt className="text-muted-foreground">Ledger owner</dt><dd>{ctx.name(e.purchaser)}</dd>
            <dt className="text-muted-foreground">Business date</dt><dd>{r.business_date}</dd>
            {r.reference && <><dt className="text-muted-foreground">Reference</dt><dd>{r.reference}</dd></>}
            {e.kind === "purchase" && <><dt className="text-muted-foreground">Company</dt><dd>{companyName(r.company_id)}</dd><dt className="text-muted-foreground">Invoice no.</dt><dd>{r.invoice_number ?? "—"}</dd><dt className="text-muted-foreground">Verification</dt><dd>{r.admin_override ? "Admin Override Verified" : VERIFY_LABEL[r.verification_status]}{r.verified_by ? ` · ${ctx.name(r.verified_by)}` : ""}{r.verification_note ? ` · ${r.verification_note}` : ""}</dd></>}
            {e.kind === "return" && r.counted_halalas != null && <><dt className="text-muted-foreground">Manager counted</dt><dd>{formatSAR(r.counted_halalas)}</dd><dt className="text-muted-foreground">Difference</dt><dd className={r.counted_halalas !== r.amount_halalas ? "font-bold text-destructive" : ""}>{formatSAR(r.amount_halalas - r.counted_halalas)}</dd></>}
            {e.note && <><dt className="text-muted-foreground">Note</dt><dd>{e.note}</dd></>}
            {(r.dispute_reason || r.dispute_note) && <><dt className="text-muted-foreground">Dispute</dt><dd className="text-destructive">{r.dispute_reason || r.dispute_note}</dd></>}
            {(r.cancel_reason || r.void_reason) && <><dt className="text-muted-foreground">Reason</dt><dd>{r.cancel_reason || r.void_reason}</dd></>}
          </dl>
          {r.invoice_path && <Button size="sm" variant="outline" className="rounded-lg" onClick={openInvoice}><FileImage className="mr-1 h-3.5 w-3.5" />View invoice photo</Button>}
          <div className="flex flex-wrap gap-2">
            {e.kind === "transfer" && isMine && r.status === "pending" && <>
              <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: e.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm Received</Button>
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setReason({ title: "Dispute Transfer", desc: formatSAR(e.amount), label: "What is wrong?", required: true, action: "Dispute", ok: "Transfer disputed", fn: (x: string) => rpc("pm_respond_transfer", { _id: e.id, _action: "dispute", _reason: x }) })}>Dispute</Button>
            </>}
            {e.kind === "transfer" && isMine && r.status === "disputed" && <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: e.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm after all</Button>}
            {e.kind === "transfer" && (r.manager_user_id === ctx.me || ctx.acc?.is_admin) && ["pending", "disputed"].includes(r.status) &&
              <Button size="sm" variant="ghost" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Cancel Transfer", desc: formatSAR(e.amount), label: "Reason (optional)", required: false, action: "Cancel transfer", ok: "Transfer cancelled", fn: (x: string) => rpc("pm_cancel_transfer", { _id: e.id, _reason: x }) })}><XCircle className="mr-1 h-3.5 w-3.5" />Cancel</Button>}
            {e.kind === "purchase" && r.status === "valid" && ((isMine && ctx.keys.has("purchases.edit") && r.verification_status !== "verified") || ctx.acc?.is_admin) && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setEditP(r)}>Correct</Button>}
            {e.kind === "purchase" && r.status === "valid" && ((isMine && ctx.keys.has("purchases.void") && r.verification_status !== "verified") || ctx.acc?.is_admin) &&
              <Button size="sm" variant="ghost" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Void Purchase", desc: `${formatSAR(e.amount)} · the amount goes back to available cash once.`, label: "Reason", required: true, action: "Void purchase", ok: "Purchase voided", fn: (x: string) => rpc("pm_void_purchase", { _id: e.id, _reason: x }) })}>Void</Button>}
            {e.kind === "return" && isMine && r.status === "disputed" && <Button size="sm" className="rounded-lg" onClick={() => setFixR(r)}>Submit corrected return</Button>}
            {e.kind === "return" && isMine && ["pending", "disputed"].includes(r.status) &&
              <Button size="sm" variant="ghost" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Cancel Return", desc: formatSAR(e.amount), label: "Reason (optional)", required: false, action: "Cancel return", ok: "Return cancelled", fn: (x: string) => rpc("pm_cancel_return", { _id: e.id, _reason: x }) })}>Cancel</Button>}
            {ctx.acc?.is_admin && e.kind === "transfer" && ["pending", "disputed"].includes(r.status) && !isMine &&
              <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReason({ title: "Admin Override: Confirm Receipt", desc: `${formatSAR(e.amount)} to ${ctx.name(e.purchaser)}. Confirms on the Purchaser's behalf; recorded as an Admin override.`, label: "Override reason", required: true, action: "Confirm (Admin Override)", ok: "Transfer confirmed by Admin override", fn: (x: string) => rpc("pm_admin_confirm_transfer", { _id: e.id, _reason: x }) })}>Admin confirm</Button>}
            {ctx.acc?.is_admin && e.kind === "return" && r.status === "pending" && r.manager_user_id !== ctx.me && !isMine &&
              <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReview(r)}>Admin count & confirm</Button>}
            {ctx.acc?.is_admin && e.kind === "return" && r.status === "disputed" && <>
              {!!r.counted_halalas && <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReason({ title: "Resolve: Accept Counted Amount", desc: `Declared ${formatSAR(r.amount_halalas)}, counted ${formatSAR(r.counted_halalas)}. The original stays as cancelled and a confirmed return of ${formatSAR(r.counted_halalas)} is created. The ${formatSAR(r.amount_halalas - r.counted_halalas)} difference stays in the Purchaser's balance.`, label: "Reason", required: true, action: "Accept counted amount", ok: "Dispute resolved", fn: (x: string) => rpc("pm_admin_resolve_return", { _id: e.id, _action: "accept_counted", _reason: x }) })}>Accept counted</Button>}
              <Button size="sm" variant="ghost" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Resolve: Cancel Return", desc: "The disputed return is cancelled; its amount goes back to the Purchaser's balance.", label: "Reason", required: true, action: "Cancel return", ok: "Dispute resolved", fn: (x: string) => rpc("pm_admin_resolve_return", { _id: e.id, _action: "cancel", _reason: x }) })}>Admin cancel</Button>
            </>}
            {e.kind === "request" && isMine && r.status === "open" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => act("pm_close_request", { _id: e.id, _status: "cancelled" }, "Request cancelled")}>Cancel request</Button>}
          </div>
          {!!audit?.length && (
            <div className="rounded-xl bg-muted/40 p-2">
              <p className="mb-1 font-semibold">History</p>
              {audit.map((a) => (
                <p key={a.id} className="text-[11px] text-muted-foreground">
                  {formatPmTime(a.created_at)} · {ctx.name(a.actor)} · <b className="text-foreground">{a.action.replaceAll("_", " ")}</b>
                  {a.action === "edit" && a.old_data && ` · was ${formatSAR(a.old_data.amount_halalas)} (${companyName(a.old_data.company_id)}) → ${formatSAR(a.new_data?.amount_halalas)}`}
                  {a.reason && ` · ${a.reason}`}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
      <PurchaseDialog open={!!editP} edit={editP} onClose={() => setEditP(null)} />
      <ReturnCashDialog open={!!fixR} replaces={fixR} onClose={() => setFixR(null)} />
      <ReviewReturnDialog ret={review} onClose={() => setReview(null)} />
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

function CompanySummary({ purchases, companyName, date }: { purchases: Purchase[]; companyName: (id: string) => string; date: string }) {
  const ctx = usePmCtx();
  const [q, setQ] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const valid = purchases.filter((p) => p.status === "valid");
  const groups = useMemo(() => {
    const m = new Map<string, Purchase[]>();
    for (const p of valid) m.set(p.company_id, [...(m.get(p.company_id) ?? []), p]);
    return [...m.entries()].map(([id, list]) => ({ id, name: companyName(id), list, total: list.reduce((s, p) => s + p.amount_halalas, 0) }))
      .filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.total - a.total);
  }, [valid, q, companyName]);
  const total = valid.reduce((s, p) => s + p.amount_halalas, 0);
  return (
    <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-sm font-semibold"><Building2 className="h-4 w-4" />Company-wise purchases · {date}<FeatureHint id="pm.company_summary" /></p>
        <p className="text-right text-xs text-muted-foreground">{valid.length} entries<span className="block font-bold text-foreground">{formatSAR(total)}</span></p>
      </div>
      <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company" className="h-9 rounded-xl pl-9" /></div>
      {!groups.length ? <p className="py-4 text-center text-xs text-muted-foreground">No valid purchases for these filters.</p> : groups.map((g) => (
        <div key={g.id} className="rounded-xl bg-muted/40">
          <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={() => setOpen(open === g.id ? null : g.id)}>
            <span className="flex-1 font-semibold">{g.name}<span className="block text-[11px] font-normal text-muted-foreground">Purchases: {g.list.length}</span></span>
            <span className="font-bold tabular-nums">{formatSAR(g.total)}</span><ChevronDown className={cn("h-4 w-4", open === g.id && "rotate-180")} />
          </button>
          {open === g.id && <div className="space-y-1 px-3 pb-2">{g.list.map((p) => <p key={p.id} className="flex justify-between text-[11px] text-muted-foreground"><span>{formatPmTime(p.created_at)} · {ctx.name(p.purchaser_user_id)} · {ctx.shopName(p.shop_id)}{p.invoice_number ? ` · #${p.invoice_number}` : ""}</span><span className="font-semibold text-foreground">{formatSAR(p.amount_halalas)}</span></p>)}</div>}
        </div>
      ))}
    </section>
  );
}
