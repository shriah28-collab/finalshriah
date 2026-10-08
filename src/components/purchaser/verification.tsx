// Verification (individual + bulk), daily reconciliation, Close & Lock and Reopen — all enforced by backend functions.
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Lock, LockOpen, ShieldAlert, ShieldCheck } from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchaser/api";
import { VERIFY_LABEL, friendlyLedgerError, useLedgerEntries, useLedgerRpc, useLedgerStatus, useLedgers, type Ledger, type Purchase } from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import { ReasonDialog, usePmCtx } from "@/components/purchaser/ledger-dialogs";

export function VerificationTab() {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const { data: companies = [] } = useCompanies();
  const cName = (id: string) => companies.find((c) => c.id === id)?.name ?? "Company";
  const [date, setDate] = useState(riyadhToday()); const [pur, setPur] = useState(""); const [vs, setVs] = useState("pending");
  const { data, isLoading } = useLedgerEntries({ date, purchaser: pur || undefined });
  const { data: ledgers = [] } = useLedgers({ date, purchaser: pur || undefined });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState<any>(null);
  const isAdmin = !!ctx.acc?.is_admin;
  const canVerify = isAdmin || ctx.keys.has("verification.verify");
  const purOpts = isAdmin || ctx.keys.has("ledger.view_all") ? ctx.purchaserAsg : ctx.purchaserAsg.filter((a) => a.user_id !== ctx.me);
  const list = useMemo(() => (data?.purchases ?? []).filter((p) => p.status === "valid" && (!vs || p.verification_status === vs)), [data, vs]);
  const own = (p: Purchase) => p.created_by === ctx.me || p.purchaser_user_id === ctx.me;
  const eligible = list.filter((p) => p.verification_status === "pending");

  const verify = (p: Purchase) => {
    if (own(p)) {
      if (!isAdmin) return toast.error("You cannot verify your own entry.");
      return setReason({ title: "Admin Override Verification", desc: `This is your own entry (${formatSAR(p.amount_halalas)}, ${cName(p.company_id)}). It will be marked "Admin Override Verified", not as an independent review.`, label: "Override reason", required: true, action: "Verify with override", ok: "Verified (Admin Override)", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "verify", _reason: x, _override: true }) });
    }
    rpc("pm_verify_one", { _id: p.id, _action: "verify", _reason: null, _override: false }).then(() => toast.success("Entry verified"), (e) => toast.error(friendlyLedgerError(e)));
  };
  const bulk = (ids: string[]) => {
    const hasOwn = list.some((p) => ids.includes(p.id) && own(p));
    const go = (r: string | null) => rpc("pm_bulk_verify", { _ids: ids, _override_reason: r }).then((res: any) => {
      const sk = res?.skipped ?? [];
      toast.success(`${res?.verified ?? 0} verified${sk.length ? `, ${sk.length} skipped` : ""}`);
      if (sk.length) toast.message("Skipped entries", { description: sk.slice(0, 5).map((s: any) => s.reason).join(" · ") });
      setSel(new Set());
    });
    if (hasOwn && isAdmin) setReason({ title: "Bulk Verify (includes your own entries)", desc: "Your own entries will be marked Admin Override Verified. Each entry is still checked individually on the server.", label: "Override reason", required: true, action: `Verify ${ids.length} entries`, ok: "Bulk verification finished", fn: (x: string) => go(x) });
    else go(null).catch((e: any) => toast.error(friendlyLedgerError(e)));
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <Input type="date" value={date} max={riyadhToday()} onChange={(e) => { setDate(e.target.value || riyadhToday()); setSel(new Set()); }} className="h-10 rounded-xl" />
        <select value={pur} onChange={(e) => setPur(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-2 text-sm"><option value="">All purchasers</option>{purOpts.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</select>
        <select value={vs} onChange={(e) => { setVs(e.target.value); setSel(new Set()); }} className="h-10 rounded-xl border border-border bg-background px-2 text-sm"><option value="">Any</option>{Object.entries(VERIFY_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="flex flex-1 items-center gap-1 text-sm font-semibold">Purchase entries ({list.length})<FeatureHint id="pm.verify" /></p>
          {canVerify && sel.size > 0 && <Button size="sm" className="rounded-lg" onClick={() => bulk([...sel])}>Bulk Verify ({sel.size})</Button>}
          {canVerify && eligible.length > 0 && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => bulk(eligible.map((p) => p.id))}>Verify all eligible ({eligible.length})</Button>}
        </div>
        {isLoading ? <div className="h-20 animate-pulse rounded-2xl bg-muted" /> : !list.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">No entries for these filters.</p>
          : list.map((p) => (
            <div key={p.id} className="flex items-start gap-2 rounded-2xl border border-border/60 bg-card p-3 text-sm">
              {canVerify && p.verification_status === "pending" && <input type="checkbox" className="mt-1 h-4 w-4" checked={sel.has(p.id)} onChange={(e) => { const n = new Set(sel); e.target.checked ? n.add(p.id) : n.delete(p.id); setSel(n); }} />}
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-1.5 font-semibold">{cName(p.company_id)} · {formatSAR(p.amount_halalas)}
                  {p.owner_type === "admin" ? <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-400">Admin Own Entry</span> : p.created_by !== p.purchaser_user_id && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-[9px] font-bold uppercase text-primary">Added by Admin</span>}
                  <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-semibold", p.verification_status === "verified" ? "bg-emerald-500/10 text-emerald-700" : p.verification_status === "pending" ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive")}>{p.admin_override ? "Admin Override Verified" : VERIFY_LABEL[p.verification_status]}</span>
                </p>
                <p className="text-[11px] text-muted-foreground">{ctx.name(p.purchaser_user_id)} · {ctx.shopName(p.shop_id)} · {formatPmTime(p.created_at)}{p.invoice_number ? ` · #${p.invoice_number}` : ""}{p.verification_note ? ` · ${p.verification_note}` : ""}</p>
                {canVerify && p.verification_status === "pending" && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button size="sm" className="h-8 rounded-lg" onClick={() => verify(p)}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />{own(p) && isAdmin ? "Verify (override)" : "Verify"}</Button>
                    <Button size="sm" variant="outline" className="h-8 rounded-lg" onClick={() => setReason({ title: "Request Correction", desc: "The Purchaser (or an Admin) corrects the entry; it then returns to Pending Verification.", label: "What needs correcting?", required: true, action: "Request correction", ok: "Correction requested", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "correction", _reason: x, _override: false }) })}>Request correction</Button>
                    <Button size="sm" variant="ghost" className="h-8 rounded-lg text-destructive" onClick={() => setReason({ title: "Reject Entry", desc: "Rejected entries stay deducted until corrected or voided, so cash is never restored twice.", label: "Reason", required: true, action: "Reject", ok: "Entry rejected", fn: (x: string) => rpc("pm_verify_one", { _id: p.id, _action: "reject", _reason: x, _override: false }) })}>Reject</Button>
                  </div>
                )}
              </div>
            </div>
          ))}
      </section>

      <section className="space-y-2">
        <p className="flex items-center gap-1 text-sm font-semibold">Daily reconciliation & closing<FeatureHint id="pm.closing" /></p>
        {!ledgers.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">No ledgers for {date}.</p> : ledgers.map((l) => <LedgerRow key={l.id} l={l} onReason={setReason} />)}
      </section>
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

function LedgerRow({ l, onReason }: { l: Ledger; onReason: (s: any) => void }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const { data: st } = useLedgerStatus(l.id);
  const isAdmin = !!ctx.acc?.is_admin;
  const canClose = isAdmin || ctx.keys.has("closing.close");
  const issues: string[] = [];
  if (st) {
    if (Number(st.official) !== 0) issues.push(`Remaining balance ${formatSAR(st.official)} must be returned`);
    if (Number(st.open_transfers) > 0) issues.push(`${st.open_transfers} cash transfer(s) pending/disputed`);
    if (Number(st.open_returns) > 0) issues.push(`${st.open_returns} cash return(s) pending/disputed`);
    if (Number(st.unverified) > 0) issues.push(`${st.unverified} purchase(s) not verified`);
  }
  const ready = !!st && !issues.length;
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3 text-sm">
      <div className="flex items-center gap-2">
        {l.status === "locked" ? <Lock className="h-4 w-4 text-emerald-600" /> : ready ? <ShieldCheck className="h-4 w-4 text-emerald-600" /> : <ShieldAlert className="h-4 w-4 text-amber-600" />}
        <span className="flex-1 font-semibold">{ctx.name(l.purchaser_user_id)} · {ctx.shopName(l.shop_id)}<span className="block text-[11px] font-normal text-muted-foreground">{l.business_date} · {l.status === "locked" ? `Locked by ${ctx.name(l.locked_by)}` : ready ? "Ready to close" : "Not reconciled"}{l.reopen_reason ? ` · last reopened: ${l.reopen_reason}` : ""}</span></span>
        {l.status === "open" && canClose && <Button size="sm" className="rounded-lg" disabled={!ready} onClick={() => onReason({ title: "Close & Lock Day", desc: `${ctx.name(l.purchaser_user_id)} · ${l.business_date}. No further changes are possible until an Admin reopens it.`, label: "Note (optional)", required: false, action: "Close & Lock", ok: "Day closed and locked", fn: (x: string) => rpc("pm_close_day", { _ledger: l.id, _note: x }) })}><Lock className="mr-1 h-3.5 w-3.5" />Close Day</Button>}
        {l.status === "locked" && isAdmin && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => onReason({ title: "Reopen Locked Day", desc: "Allows corrections. Corrected entries need re-verification and the day must be reconciled and locked again.", label: "Reason (required)", required: true, action: "Reopen day", ok: "Day reopened", fn: (x: string) => rpc("pm_reopen_day", { _ledger: l.id, _reason: x }) })}><LockOpen className="mr-1 h-3.5 w-3.5" />Reopen Day</Button>}
      </div>
      {st && (
        <div className="mt-2 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground sm:grid-cols-4">
          <span>Received <b className="text-foreground">{formatSAR(st.received)}</b></span><span>Purchases <b className="text-foreground">{formatSAR(st.purchases)}</b></span>
          <span>Returned <b className="text-foreground">{formatSAR(st.returned)}</b></span><span>Remaining <b className="text-foreground">{formatSAR(st.official)}</b></span>
        </div>
      )}
      {l.status === "open" && issues.length > 0 && <ul className="mt-2 list-disc pl-5 text-[11px] text-amber-700 dark:text-amber-400">{issues.map((i) => <li key={i}>{i}</li>)}</ul>}
    </div>
  );
}

export function HistoryTab() {
  const ctx = usePmCtx();
  const [pur, setPur] = useState("");
  const [reason, setReason] = useState<any>(null);
  const { data: ledgers = [], isLoading } = useLedgers({ purchaser: pur || undefined, status: "locked" });
  return (
    <div className="space-y-3">
      <select value={pur} onChange={(e) => setPur(e.target.value)} className="h-10 w-full rounded-xl border border-border bg-background px-2 text-sm sm:w-64"><option value="">All purchasers</option>{ctx.purchaserAsg.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</select>
      <p className="text-sm font-semibold">Closed & locked days</p>
      {isLoading ? <div className="h-20 animate-pulse rounded-2xl bg-muted" /> : !ledgers.length ? <p className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">No locked days yet.</p>
        : ledgers.map((l) => <LedgerRow key={l.id} l={l} onReason={setReason} />)}
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}
