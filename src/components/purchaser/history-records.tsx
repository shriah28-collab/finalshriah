// History Records — completed Daily Closings only (purchaser_daily_ledgers.status = 'locked') with shop-wise valid purchase reports.
// Reporting view: reads existing ledgers + purchases through RLS; valid = purchase status 'valid' (same rule as the ledger totals).
// Each purchase belongs to exactly one ledger, so shared-ledger shops and multiple purchasers are never double counted.
// Reopen uses the existing pm_reopen_day RPC (backend checks Admin + lock state + audit).
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Building2, CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Lock, LockOpen, Plus, Store } from "lucide-react";
import { toast } from "sonner";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { pmExportAccess } from "@/lib/purchaser/export-access";
import { buildReportPdf, buildReportXlsx, deliver, type ReportDoc } from "@/lib/purchaser/purchase-report-export";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { PickSelect } from "@/components/purchaser/pick-select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ReasonDialog, usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { useCompanies } from "@/lib/purchaser/api";
import { CompaniesDialog } from "@/components/purchaser/companies-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { friendlyLedgerError, useLedgerRpc, type Ledger, type Purchase } from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import { VS_LABEL } from "@/lib/purchaser/reports";
import { cn } from "@/lib/utils";
import { addDays, fmtDate, periodRange, allReportRows, completedLedgers, eligiblePurchases, type Period } from "@/lib/purchaser/closed-report-data";
import type { Closing } from "@/lib/purchaser/ledger-api";

const sb = supabase as any;
const PAY: Record<string, string> = { cash: "Cash", bank: "Bank", due: "Due" };
function shift(p: Period, anchor: string, dir: 1 | -1) {
  if (p === "daily") return addDays(anchor, dir);
  if (p === "weekly") return addDays(anchor, 7 * dir);
  const d = new Date(anchor.slice(0, 7) + "-01T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + dir); return d.toISOString().slice(0, 10);
}

async function fetchClosed(from: string, to: string, shop: string) {
  const ledgers = await allReportRows<Ledger>((a, b) => {
    let q = sb.from("purchaser_daily_ledgers").select("*").gte("business_date", from).lte("business_date", to).order("business_date", { ascending: false }).order("id").range(a, b);
    if (shop) q = q.eq("shop_id", shop);
    return q;
  });
  const closings = await allReportRows<Closing>((a, b) => {
    let q = sb.from("purchaser_ledger_closings").select("*").gte("business_date", from).lte("business_date", to).order("id").range(a, b);
    if (shop) q = q.eq("shop_id", shop);
    return q;
  });
  const closed = completedLedgers(ledgers, closings);
  const ids = closed.map((l) => l.id); const purchases: Purchase[] = [];
  for (let i = 0; i < ids.length; i += 150) {
    purchases.push(...await allReportRows<Purchase>((a, b) => sb.from("purchaser_purchase_entries").select("*").in("ledger_id", ids.slice(i, i + 150)).eq("status", "valid").eq("verification_status", "verified").order("id").range(a, b)));
  }
  return { ledgers: closed, closings, purchases: eligiblePurchases(closed, purchases), openCount: ledgers.filter((l) => l.status !== "locked").length, missingClosing: ledgers.filter((l) => l.status === "locked").length - closed.length };
}

const byCompany = (ps: Purchase[], name: (id: string) => string) => {
  const m = new Map<string, { id: string; name: string; amount: number; rows: Purchase[] }>();
  for (const p of ps) { const c = m.get(p.company_id) ?? { id: p.company_id, name: name(p.company_id), amount: 0, rows: [] }; c.amount += p.amount_halalas; c.rows.push(p); m.set(p.company_id, c); }
  return [...m.values()].sort((a, b) => b.amount - a.amount);
};

type Tab = "company" | "shop" | "closing";
type Drill = { kind: "company" | "shop"; id: string; name: string } | null;

export function HistoryRecords() {
  const ctx = usePmCtx(); const isAdmin = !!ctx.acc?.is_admin;
  const canAddCo = isAdmin || (ctx.acc?.keys ?? []).includes("companies.create");
  const [addCo, setAddCo] = useState(false);
  const { data: companies = [] } = useCompanies();
  const cName = (id: string) => companies.find((c) => c.id === id)?.name ?? "Company";
  const today = riyadhToday();
  const [shop, setShop] = useState(""); const [period, setPeriod] = useState<Period>("daily"); const [anchor, setAnchor] = useState(today);
  const [cf, setCf] = useState(addDays(today, -6)); const [ct, setCt] = useState(today);
  const [openDate, setOpenDate] = useState<string | null>(null); const [openCo, setOpenCo] = useState<string | null>(null);
  const [detail, setDetail] = useState<Ledger | null>(null);
  const [tab, setTab] = useState<Tab>("company"); const [drill, setDrill] = useState<Drill>(null);
  const exp = pmExportAccess(ctx.acc?.keys ?? [], isAdmin, "statement");
  const r = periodRange(period, anchor, cf, ct);
  const { data, isLoading, error } = useQuery({ queryKey: ["pm", "ledger", "history-records", r.from, r.to, shop], queryFn: () => fetchClosed(r.from, r.to, shop), refetchInterval: 15_000, refetchOnMount: "always" });
  const ps = data?.purchases ?? [];
  const total = ps.reduce((a, p) => a + p.amount_halalas, 0);
  const emptyMessage = data?.missingClosing ? "A locked ledger has no matching closing record. Report data is incomplete." : data?.ledgers.length ? "Completed Daily Closings have no eligible verified purchases in this period." : data?.openCount ? "No completed Daily Closing in this period. Entries are still in open ledgers; Final Verification does not close the cash ledger." : shop ? "No completed Daily Closing matches this shop and period." : "No completed Daily Closings in this period.";
  const comps = useMemo(() => byCompany(ps, cName), [ps, companies]); // eslint-disable-line react-hooks/exhaustive-deps
  const perLedger = useMemo(() => { const m = new Map<string, number>(); for (const p of ps) m.set(p.ledger_id, (m.get(p.ledger_id) ?? 0) + p.amount_halalas); return m; }, [ps]);
  const dates = useMemo(() => { const m = new Map<string, Ledger[]>(); for (const l of data?.ledgers ?? []) m.set(l.business_date, [...(m.get(l.business_date) ?? []), l]); return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0])); }, [data]);
  const ownerLabel = (l: Ledger) => (l as any).ledger_mode === "shared" ? "Shared ledger" : `${ctx.name(l.purchaser_user_id)}${l.owner_type === "admin" ? " (Admin)" : ""}`;
  const shopsAgg = useMemo(() => { const m = new Map<string, { id: string; name: string; amount: number; n: number }>(); for (const p of ps) { const x = m.get(p.shop_id) ?? { id: p.shop_id, name: ctx.shopName(p.shop_id), amount: 0, n: 0 }; x.amount += p.amount_halalas; x.n++; m.set(p.shop_id, x); } return [...m.values()].sort((a, b) => b.amount - a.amount); }, [ps, ctx]);
  const drillRows = (d: NonNullable<Drill>) => ps.filter((p) => (d.kind === "company" ? p.company_id : p.shop_id) === d.id).sort((a, b) => b.business_date.localeCompare(a.business_date) || b.amount_halalas - a.amount_halalas);
  const reportDoc = (d: Drill): ReportDoc => {
    const base = { shop: shop ? ctx.shopName(shop) : "All Shops", period: r.label, from: r.from, to: r.to };
    const entryCols = ["Date", "Shop", "Company", "Purchaser", "Payment", "Status", "Amount (SAR)"];
    const entry = (p: Purchase) => [p.business_date, ctx.shopName(p.shop_id), cName(p.company_id), ctx.name(p.created_by), PAY[p.payment_type ?? "cash"], VS_LABEL[p.verification_status] ?? p.verification_status, p.amount_halalas];
    if (d) { const rows = drillRows(d); return { ...base, title: `${d.kind === "company" ? "Company" : "Shop"} Purchase Report — ${d.name}`, type: d.kind === "company" ? "Company detail" : "Shop detail",
      total: rows.reduce((a, p) => a + p.amount_halalas, 0), count: rows.length, head: entryCols, body: rows.map(entry), moneyCol: 6, dateCol: 0 }; }
    const details = { head: entryCols, body: [...ps].sort((a, b) => a.business_date.localeCompare(b.business_date)).map(entry), moneyCol: 6, dateCol: 0 };
    if (tab === "company") return { ...base, title: "Company-wise Purchase Report", type: "Company-wise", total, count: ps.length, head: ["Company", "Entries", "Valid Purchase (SAR)"], body: comps.map((c) => [c.name, c.rows.length, c.amount]), moneyCol: 2, details };
    if (tab === "shop") return { ...base, title: "Shop-wise Purchase Report", type: "Shop-wise", total, count: ps.length, head: ["Shop", "Entries", "Valid Purchase (SAR)"], body: shopsAgg.map((x) => [x.name, x.n, x.amount]), moneyCol: 2, details };
    const ls = [...(data?.ledgers ?? [])].sort((a, b) => b.business_date.localeCompare(a.business_date));
    return { ...base, title: "Daily Closing Purchase Report", type: "Daily Closing", total, count: ps.length, head: ["Date", "Shop", "Ledger", "Closed by", "Valid Purchase (SAR)"],
      body: ls.map((l) => [l.business_date, ctx.shopName(l.shop_id), ownerLabel(l), ctx.name(l.locked_by), perLedger.get(l.id) ?? 0]), moneyCol: 4, dateCol: 0, details };
  };

  return (
    <div className="space-y-3">
      <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-2.5">
        <div className="relative"><span className="absolute right-8 top-2.5 z-10"><FeatureHint id="pm.r.shop" /></span><PickSelect aria-label="Shop" value={shop} onChange={(e) => setShop(e.target.value)} className="h-9 w-full rounded-xl border border-border bg-background px-3 text-sm">
          <option value="">All Shops</option>{ctx.allShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}
        </PickSelect></div>
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1">
          {(["daily", "weekly", "monthly", "custom"] as Period[]).map((p) => <button key={p} onClick={() => setPeriod(p)} className={cn("rounded-lg py-1.5 text-xs font-semibold capitalize", period === p ? "bg-background shadow-sm" : "text-muted-foreground")}>{p}<FeatureHint id={`pm.r.${p}`} /></button>)}
        </div>
        {period === "custom" ? (
          <div className="grid grid-cols-2 gap-2"><span><FeatureHint id="pm.r.start" /><Input type="date" aria-label="Start date" value={cf} max={today} onChange={(e) => setCf(e.target.value)} className="h-9 rounded-xl" /></span><span><FeatureHint id="pm.r.end" /><Input type="date" aria-label="End date" value={ct} max={today} onChange={(e) => setCt(e.target.value)} className="h-9 rounded-xl" /></span></div>
        ) : (
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Previous" onClick={() => setAnchor(shift(period, anchor, -1))}><ChevronLeft className="h-4 w-4" /><FeatureHint id="pm.r.previous" /></Button>
            <p className="flex flex-1 items-center justify-center gap-1 text-xs font-semibold"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{r.label}</p>
            <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Next" disabled={r.to >= today} onClick={() => setAnchor(shift(period, anchor, 1) > today ? today : shift(period, anchor, 1))}><ChevronRight className="h-4 w-4" /><FeatureHint id="pm.r.next" /></Button>
          </div>
        )}
      </div>

      {error && <p className="text-xs text-destructive">{friendlyLedgerError(error)}</p>}

      <div className="rounded-2xl border border-border/60 bg-card px-3 py-2.5">
        <div className="flex items-start justify-between gap-2">
          <div><p className="text-xs text-muted-foreground">Total Valid Purchase<FeatureHint id="pm.r.valid" /></p><p className="font-display text-xl font-semibold tabular-nums">{error ? "Unavailable" : isLoading ? "…" : formatSAR(total)}</p>
            <p className="text-[11px] text-muted-foreground">{ps.length} entries · {data?.ledgers.length ?? 0} closed shop-days<FeatureHint id="pm.r.count" /></p></div>
          <div className="flex shrink-0 items-center gap-1">
            {canAddCo && (
              <TooltipProvider><Tooltip><TooltipTrigger asChild>
                <Button size="icon" variant="outline" className="relative h-8 w-8 rounded-full" aria-label="Add Company" onClick={() => setAddCo(true)}>
                  <FeatureHint id="pm.co.popup" /><Building2 className="h-4 w-4" /><Plus className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-primary text-primary-foreground" />
                </Button>
              </TooltipTrigger><TooltipContent>Add Company</TooltipContent></Tooltip></TooltipProvider>
            )}
            {exp.pdf && <ExportMenu disabled={isLoading || !!error || !!data?.missingClosing} build={() => reportDoc(drill)} />}
          </div>
        </div>
        {canAddCo && <CompaniesDialog open={addCo} onClose={() => setAddCo(false)} canCreate={canAddCo} canEdit={isAdmin || (ctx.acc?.keys ?? []).includes("companies.edit")} />}
      </div>

      <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1">
        {([["company", "Company-wise"], ["shop", "Shop-wise"], ["closing", "Daily Closing"]] as [Tab, string][]).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={cn("rounded-lg py-1.5 text-xs font-semibold", tab === k ? "bg-background shadow-sm" : "text-muted-foreground")}>{l}<FeatureHint id={k === "company" ? "pm.r.company" : k === "shop" ? "pm.r.shopwise" : "pm.r.closing"} /></button>)}
      </div>

      {isLoading ? <div className="h-20 animate-pulse rounded-2xl bg-muted" /> : error ? null : tab === "company" ? (
        <Table rows={comps.map((c) => ({ id: c.id, name: c.name, amount: c.amount, n: c.rows.length }))} total={total} icon={Building2} empty={emptyMessage} onOpen={(x) => setDrill({ kind: "company", id: x.id, name: x.name })} />
      ) : tab === "shop" ? (
        <Table rows={shopsAgg} total={total} icon={Store} empty={emptyMessage} onOpen={(x) => setDrill({ kind: "shop", id: x.id, name: x.name })} />
      ) : !dates.length ? <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">{emptyMessage}</p> : (
        <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
          {dates.map(([d, ls]) => (
            <div key={d} className="border-b border-border/60 last:border-0">
              <button onClick={() => setOpenDate(openDate === d ? null : d)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-sm">
                <span className="flex-1 font-semibold">{fmtDate(d)}<FeatureHint id="pm.r.closing" /></span>
                <span className="text-[11px] text-muted-foreground">{ls.length} shop{ls.length > 1 ? "s" : ""}</span>
                <span className="tabular-nums text-xs font-medium">{formatSAR(ls.reduce((a, l) => a + (perLedger.get(l.id) ?? 0), 0))}</span>
                <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", openDate === d && "rotate-180")} />
              </button>
              {openDate === d && <div className="space-y-1 px-2 pb-2">{ls.map((l) => (
                <button key={l.id} onClick={() => setDetail(l)} className="flex w-full items-center gap-2 rounded-xl bg-muted/40 px-2.5 py-2 text-left text-sm hover:bg-muted">
                  <Lock className="h-3.5 w-3.5 text-emerald-600" />
                  <span className="min-w-0 flex-1"><span className="block truncate font-medium">{ctx.shopName(l.shop_id)}</span><span className="block truncate text-[11px] text-muted-foreground">Closed · {ownerLabel(l)}<FeatureHint id="pm.closing.snapshot" /></span></span>
                  <span className="tabular-nums font-semibold">{formatSAR(perLedger.get(l.id) ?? 0)}</span>
                </button>
              ))}</div>}
            </div>
          ))}
        </div>
      )}

      <Dialog open={!!drill} onOpenChange={(o) => !o && setDrill(null)}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-md">
          {drill && (() => { const rows = drillRows(drill); const t = rows.reduce((a, p) => a + p.amount_halalas, 0); const sub = drill.kind === "shop" ? byCompany(rows, cName) : [];
            return <>
              <DialogHeader><DialogTitle>{drill.name}<FeatureHint id="pm.r.details" /></DialogTitle><DialogDescription>{drill.kind === "company" ? "Company" : "Shop"} report · {shop ? ctx.shopName(shop) : "All Shops"} · {r.label}</DialogDescription></DialogHeader>
              <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2"><div><p className="text-xs text-muted-foreground">Total Valid Purchase<FeatureHint id="pm.r.valid" /></p><p className="font-display text-base font-semibold tabular-nums">{formatSAR(t)}</p><p className="text-[11px] text-muted-foreground">{rows.length} entries</p></div>
                {exp.pdf && <ExportMenu build={() => reportDoc(drill)} />}</div>
              {sub.length > 0 && <div className="text-sm"><p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Companies</p>{sub.map((c) => <p key={c.id} className="flex justify-between py-0.5"><span className="truncate">{c.name}</span><span className="tabular-nums">{formatSAR(c.amount)}</span></p>)}</div>}
              <div className="space-y-1">{rows.map((p) => (
                <div key={p.id} className="rounded-xl border border-border/60 px-2.5 py-1.5 text-sm">
                  <p className="flex justify-between gap-2 font-medium"><span className="truncate">{drill.kind === "company" ? ctx.shopName(p.shop_id) : cName(p.company_id)}</span><span className="tabular-nums">{formatSAR(p.amount_halalas)}</span></p>
                  <p className="text-[11px] text-muted-foreground">{fmtDate(p.business_date)} · {ctx.name(p.created_by)} · {PAY[p.payment_type ?? "cash"]} · {VS_LABEL[p.verification_status] ?? p.verification_status}{drill.kind === "shop" ? "" : ` · ${ctx.shopName(p.shop_id)} closing`}</p>
                </div>
              ))}</div>
            </>; })()}
        </DialogContent>
      </Dialog>

      <ClosingDetail l={detail} closing={data?.closings.find((c) => c.ledger_id === detail?.id && c.version === detail.lock_count)} onClose={() => setDetail(null)} purchases={ps.filter((p) => p.ledger_id === detail?.id)} cName={cName} isAdmin={isAdmin} ownerLabel={detail ? ownerLabel(detail) : ""} />
    </div>
  );
}

function ClosingDetail({ l, closing, onClose, purchases, cName, isAdmin, ownerLabel }: { l: Ledger | null; closing?: Closing; onClose: () => void; purchases: Purchase[]; cName: (id: string) => string; isAdmin: boolean; ownerLabel: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const [reason, setReason] = useState<any>(null);
  if (!l) return null;
  const total = purchases.reduce((a, p) => a + p.amount_halalas, 0);
  const comps = byCompany(purchases, cName);
  return (
    <>
      <Dialog open={!reason} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle>Daily Closing Details<FeatureHint id="pm.r.closing" /></DialogTitle><DialogDescription>{ctx.shopName(l.shop_id)} · {fmtDate(l.business_date)} · {ownerLabel}</DialogDescription></DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="flex items-baseline justify-between rounded-xl bg-muted/50 px-3 py-2"><span className="text-xs text-muted-foreground">Valid Purchase Total<FeatureHint id="pm.r.valid" /></span><span className="font-display text-base font-semibold tabular-nums">{formatSAR(total)}</span></div>
            {comps.length > 0 && <div><p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Company-wise Purchases<FeatureHint id="pm.r.company" /></p>
              {comps.map((c) => <p key={c.id} className="flex justify-between py-0.5"><span className="truncate">{c.name}</span><span className="tabular-nums">{formatSAR(c.amount)}</span></p>)}</div>}
            <div><p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Purchase Entries ({purchases.length})<FeatureHint id="pm.r.details" /></p>
              <div className="space-y-1">{[...purchases].sort((a, b) => b.created_at.localeCompare(a.created_at)).map((p) => (
                <div key={p.id} className="rounded-xl border border-border/60 px-2.5 py-1.5">
                  <p className="flex justify-between gap-2 font-medium"><span className="truncate">{cName(p.company_id)}</span><span className="tabular-nums">{formatSAR(p.amount_halalas)}</span></p>
                  <p className="text-[11px] text-muted-foreground">{ctx.name(p.created_by)} · {formatPmTime(p.created_at)} · {VS_LABEL[p.verification_status] ?? p.verification_status}</p>
                </div>
              ))}{!purchases.length && <p className="text-xs text-muted-foreground">No valid purchases on this closing.</p>}</div>
            </div>
            <div className="space-y-0.5 rounded-xl bg-muted/40 px-3 py-2 text-xs">
              <p><span className="text-muted-foreground">Status:<FeatureHint id="pm.closing.status" /></span> Closed{l.lock_count > 1 ? ` (closed ${l.lock_count} times)` : ""}</p>
              {closing && <><p><span className="text-muted-foreground">Cash Received:<FeatureHint id="pm.closing.snapshot" /></span> {formatSAR(closing.totals?.received)}</p><p><span className="text-muted-foreground">Cash Returned:<FeatureHint id="pm.closing.snapshot" /></span> {formatSAR(closing.totals?.returned)}</p><p><span className="text-muted-foreground">Remaining Cash at Closing:<FeatureHint id="pm.closing.snapshot" /></span> {formatSAR(closing.final_balance_halalas)}</p></>}
              <p><span className="text-muted-foreground">Closed by:</span> {ctx.name(l.locked_by)}</p>
              <p><span className="text-muted-foreground">Closed at:<FeatureHint id="pm.closing.snapshot" /></span> {l.locked_at ? formatPmTime(l.locked_at) : "—"}</p>
              {l.reopened_at && <p><span className="text-muted-foreground">Last reopened:</span> {ctx.name(l.reopened_by)} · {formatPmTime(l.reopened_at)}</p>}
            </div>
            {isAdmin && <Button variant="outline" className="w-full rounded-xl text-destructive" onClick={() => setReason({
              title: "Reopen Daily Closing", desc: `${ctx.shopName(l.shop_id)} · ${fmtDate(l.business_date)}\nThis completed Daily Closing will be reopened. The closing history and entries stay; the day must be reconciled and closed again.`,
              label: "Reason (required)", required: true, action: "Reopen Daily Closing", ok: "Daily Closing reopened", fn: (x: string) => rpc("pm_reopen_day", { _ledger: l.id, _reason: x }),
            })}><LockOpen className="mr-1.5 h-4 w-4" />Reopen Daily Closing<FeatureHint id="pm.v.reopen" /></Button>}
          </div>
        </DialogContent>
      </Dialog>
      <ReasonDialog state={reason} onClose={() => { setReason(null); onClose(); }} />
    </>
  );
}

function Table({ rows, total, icon: Icon, empty, onOpen }: { rows: { id: string; name: string; amount: number; n: number }[]; total: number; icon: any; empty: string; onOpen: (x: { id: string; name: string }) => void }) {
  if (!rows.length) return <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">{empty}</p>;
  return (
    <div className="overflow-hidden rounded-2xl border border-border/60 bg-card">
      {rows.map((x) => (
        <button key={x.id} onClick={() => onOpen(x)} className="flex w-full items-center gap-2 border-b border-border/60 px-3 py-2.5 text-left text-sm hover:bg-muted/50">
          <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.name}<FeatureHint id="pm.r.details" /></span><span className="text-[11px] text-muted-foreground">{x.n} entries</span></span>
          <span className="tabular-nums font-semibold">{formatSAR(x.amount)}</span><ChevronRight className="h-3.5 w-3.5 text-muted-foreground" />
        </button>
      ))}
      <div className="flex justify-between px-3 py-2 text-sm font-semibold"><span>Total<FeatureHint id="pm.r.total" /></span><span className="tabular-nums">{formatSAR(total)}</span></div>
    </div>
  );
}

function ExportMenu({ build, disabled }: { build: () => ReportDoc; disabled?: boolean }) {
  const [busy, setBusy] = useState(false);
  const go = async (kind: "pdf" | "xlsx") => {
    if (busy) return; setBusy(true);
    try { const d = build(); const { blob, name } = kind === "pdf" ? buildReportPdf(d) : buildReportXlsx(d); await deliver(blob, name); toast.success(`${kind === "pdf" ? "PDF" : "Excel"} report ready`); }
    catch (e: any) { toast.error(e?.message ?? "Export failed"); } finally { setBusy(false); }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button size="sm" className="h-8 shrink-0 rounded-lg" disabled={disabled || busy}><Download className="mr-1 h-3.5 w-3.5" />Export Report<FeatureHint id="pm.r.export" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => go("pdf")}><FileText className="mr-2 h-4 w-4" />Export PDF<FeatureHint id="pm.r.pdf" /></DropdownMenuItem>
        <DropdownMenuItem onClick={() => go("xlsx")}><FileSpreadsheet className="mr-2 h-4 w-4" />Export Excel (.xlsx)<FeatureHint id="pm.r.xlsx" /></DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
