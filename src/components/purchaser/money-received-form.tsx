// New Entry → Money Received: self-recorded cash receipt. Saves through pm_self_receive (server rechecks permission
// "cash.create_own", Shop-wise Entry Access, lock, duplicates and idempotency). Starts as Pending Verification.
import { useEffect, useMemo, useState } from "react";
import { FeatureHint } from "@/components/feature-hint";
import { PickSelect } from "@/components/purchaser/pick-select";
import { toast } from "sonner";
import { Loader2, Lock } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { friendlyLedgerError, useBalance, useLedgerRpc } from "@/lib/purchaser/ledger-api";
import { pmSb } from "@/lib/purchaser/api";
import { formatSAR, parseSAR, riyadhToday } from "@/lib/purchaser/money";

const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[11px] font-medium text-muted-foreground">{children}</span>;
const ReadOnly = ({ children }: { children: React.ReactNode }) => <div className="flex h-10 items-center truncate rounded-xl border border-border bg-muted/40 px-3 text-sm font-medium">{children}</div>;
const sel = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";
const SOURCES = [["manager", "Manager"], ["admin", "Admin"], ["shop_cash", "Shop Cash"], ["other", "Other"]] as const;

export function useCashOwnShops(enabled = true) {
  return useQuery<string[]>({
    queryKey: ["pm", "cash-own-shops"], enabled, staleTime: 30_000,
    queryFn: async () => { const { data, error } = await pmSb.rpc("pm_cash_own_shops"); if (error) throw error; return data ?? []; },
  });
}

export function MoneyReceivedForm({ onDone, shop: s0, purchaser: p0 }: { onDone: () => void; shop?: string; purchaser?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const isAdmin = !!ctx.acc?.is_admin;
  const [idem, setIdem] = useState(() => crypto.randomUUID());
  const [mode, setMode] = useState<"own" | "for">(isAdmin && p0 && p0 !== ctx.me ? "for" : "own");
  const [pid, setPid] = useState(isAdmin && p0 && p0 !== ctx.me ? p0 : "");
  const owner = isAdmin ? (mode === "own" ? ctx.me ?? "" : pid) : ctx.me ?? "";
  const { data: ownShops = [] } = useCashOwnShops();
  const shops = useMemo(() => isAdmin && mode === "for" ? ctx.purchaserAsg.find((a) => a.user_id === owner)?.shop_ids ?? [] : ownShops,
    [isAdmin, mode, owner, ctx, ownShops]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shop, setShop] = useState("");
  useEffect(() => { setShop(s0 && shops.includes(s0) ? s0 : shops.length === 1 ? shops[0] : ""); }, [owner, shops.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [date, setDate] = useState(riyadhToday());
  const [src, setSrc] = useState<string>("");
  const [fromUser, setFromUser] = useState("");
  const [srcNote, setSrcNote] = useState("");
  const [amt, setAmt] = useState(""); const [ref, setRef] = useState(""); const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: bal } = useBalance(owner || undefined, shop || undefined, date);
  const locked = bal?.ledger_status === "locked";
  const cents = parseSAR(amt);
  const managers = useMemo(() => {
    const ids = new Set((ctx.acc && ctx.myManagers.length ? ctx.myManagers : []));
    // Fall back to every known user when no manager mapping exists.
    const list = ids.size ? [...ids] : [...ctx.uMap.keys()];
    return list.filter((id) => id !== owner);
  }, [ctx, owner]);
  const ready = !!owner && !!shop && !!date && !!src && !!cents && !locked && (src !== "manager" || !!fromUser) && (src !== "other" || !!srcNote.trim());

  const save = async () => {
    if (busy || !ready) return; setBusy(true);
    try {
      await rpc("pm_self_receive", { _purchaser: owner, _shop: shop, _date: date, _source: src, _from_user: src === "manager" ? fromUser : null,
        _source_note: src === "other" ? srcNote : null, _amount: cents, _reference: ref, _notes: notes, _idem: idem });
      toast.success(`Money Received of ${formatSAR(cents)} saved · Pending Verification`);
      onDone();
    } catch (e) { toast.error(friendlyLedgerError(e)); setIdem(crypto.randomUUID()); } finally { setBusy(false); }
  };

  if (!isAdmin && !ownShops.length) return <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">No authorized Shop available. Ask Admin to add one to your Shop-wise Entry Access for Money Received.</p>;

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><Lbl>{isAdmin ? "Entry for" : "Received by"}<FeatureHint id={isAdmin ? "pm.money.owner.admin" : "pm.money.owner"} /></Lbl>
          {isAdmin
            ? <div className="relative"><PickSelect aria-label="Entry for" title="Entry for" value={owner} onChange={(e) => { setMode(e.target.value === ctx.me ? "own" : "for"); setPid(e.target.value === ctx.me ? "" : e.target.value); }} className={`${sel}${mode === "own" ? " pr-16" : ""}`}><option value={ctx.me ?? ""}>{ctx.name(ctx.me ?? "")}</option>{ctx.purchaserAsg.filter((a) => a.user_id !== ctx.me).map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</PickSelect>{mode === "own" && <span className="pointer-events-none absolute right-7 top-1/2 -translate-y-1/2 rounded-full bg-primary/10 px-1.5 text-[9px] font-bold uppercase text-primary">Own</span>}</div>
            : <ReadOnly>{ctx.name(owner)}</ReadOnly>}
        </label>
        <label className="min-w-0"><Lbl>Shop<FeatureHint id="pm.money.shop" /></Lbl>
          {shops.length === 1 ? <ReadOnly>{ctx.shopName(shops[0])}</ReadOnly>
            : <PickSelect value={shop} onChange={(e) => setShop(e.target.value)} disabled={!owner} className={sel}><option value="">{owner ? "Select shop" : "Pick purchaser"}</option>{shops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</PickSelect>}
        </label>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><Lbl>Received date<FeatureHint id="pm.money.date" /></Lbl><Input type="date" value={date} max={riyadhToday()} onChange={(e) => setDate(e.target.value || riyadhToday())} className="h-10 rounded-xl" /></label>
        <label className="min-w-0"><Lbl>Received from<FeatureHint id="pm.money.source" /></Lbl>
          <PickSelect value={src} onChange={(e) => { setSrc(e.target.value); setFromUser(""); }} className={sel}><option value="">Select source</option>{SOURCES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</PickSelect>
        </label>
      </div>
      {src === "manager" && <label className="block"><Lbl>Manager<FeatureHint id="pm.money.manager" /></Lbl><PickSelect value={fromUser} onChange={(e) => setFromUser(e.target.value)} className={sel}><option value="">Select manager</option>{managers.map((id) => <option key={id} value={id}>{ctx.name(id)}</option>)}</PickSelect></label>}
      {src === "other" && <label className="block"><Lbl>Source description<FeatureHint id="pm.money.description" /></Lbl><Input value={srcNote} onChange={(e) => setSrcNote(e.target.value)} placeholder="Who gave the money?" className="h-10 rounded-xl" /></label>}
      <label className="block"><Lbl>Amount (SAR)<FeatureHint id="pm.money.amount" /></Lbl><Input inputMode="decimal" value={amt} onChange={(e) => setAmt(e.target.value.replace(/[^0-9.]/g, ""))} placeholder="0.00" className="h-11 rounded-xl text-lg font-semibold tabular-nums" /></label>
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><Lbl>Reference (optional)<FeatureHint id="pm.money.reference" /></Lbl><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-10 rounded-xl" /></label>
        <label className="min-w-0"><Lbl>Notes (optional)<FeatureHint id="pm.money.notes" /></Lbl><Input value={notes} onChange={(e) => setNotes(e.target.value)} className="h-10 rounded-xl" /></label>
      </div>
      {locked && <p className="flex items-center gap-1.5 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"><Lock className="h-3.5 w-3.5" />This day is closed. Admin must reopen it first.</p>}
      {bal && !locked && <p className="text-[11px] text-muted-foreground">Cash in hand now: <FeatureHint id="pm.money.preview" /><b className="tabular-nums">{formatSAR(bal.available)}</b> · after save: <b className="tabular-nums">{formatSAR(bal.available + (cents ?? 0))}</b></p>}
      <Button className="h-11 w-full rounded-xl" disabled={!ready || busy} onClick={save}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}Save Money Received<FeatureHint id="pm.money.save" /></Button>
    </div>
  );
}
