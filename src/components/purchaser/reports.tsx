// Step 4 — History & Reports: combined filters, transaction history, company / purchaser reports, daily closings,
// PDF (preview / download / print / share), statement images and WhatsApp text summary. Read-only; data comes from RLS-protected tables.
import { useEffect, useMemo, useState } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { pmExportAccess } from "@/lib/purchaser/export-access";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowDownCircle, ArrowUpCircle, ChevronDown, Download, ExternalLink, FileText, Image as ImageIcon, Loader2, MessageCircle, Paperclip, PackagePlus, Printer, Share2, StickyNote, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePmAccess } from "@/lib/purchaser/api";
import { FeatureHint } from "@/components/feature-hint";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchaser/api";
import { friendlyLedgerError, invoiceUrl, useAudit } from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import {
  KIND_LABEL, VS_LABEL, PM_REPORT_LIMIT, buildPmPdf, buildRows, companyReport, fetchHistory, purchaserReport, rangeFor, safeName, statementImages, totals,
  type PdfInput, type RangeKey, type Row,
} from "@/lib/purchaser/reports";
import { openPdfBlob, printPdfBlob, savePdfBlob } from "@/lib/company-transactions-pdf";
import { usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { LedgerRow } from "@/components/purchaser/verification";
import { ReasonDialog } from "@/components/purchaser/ledger-dialogs";
import { normalizeMobile } from "@/lib/whatsapp";

type View = "all" | "transfer" | "purchase" | "return" | "closings" | "companies" | "purchasers";
const VIEWS: [View, string][] = [["all", "All Transactions"], ["transfer", "Cash Received"], ["purchase", "Purchases"], ["return", "Cash Returned"], ["closings", "Daily Closings"], ["companies", "Company Report"], ["purchasers", "Purchaser Report"]];
const RANGES: [RangeKey, string][] = [["today", "Today"], ["yesterday", "Yesterday"], ["last7", "Last 7 days"], ["week", "This week"], ["month", "This month"], ["lastmonth", "Last month"], ["custom", "Custom"]];
const sel = "h-10 w-full rounded-xl border border-border bg-background px-2 text-sm";
const KICON = { transfer: ArrowDownCircle, purchase: PackagePlus, return: ArrowUpCircle };

export function HistoryTab() {
  const ctx = usePmCtx();
  const isAdmin = !!ctx.acc?.is_admin;
  const { data: companies = [] } = useCompanies();
  const cMap = useMemo(() => new Map(companies.map((c) => [c.id, c])), [companies]);
  const [view, setView] = useState<View>("all");
  const [rk, setRk] = useState<RangeKey>("today"); const [cf, setCf] = useState(riyadhToday()); const [ct, setCt] = useState(riyadhToday());
  const [owner, setOwner] = useState(""); const [shop, setShop] = useState(""); const [company, setCompany] = useState("");
  const [vs, setVs] = useState(""); const [closing, setClosing] = useState(""); const [createdBy, setCreatedBy] = useState(""); const [verifiedBy, setVerifiedBy] = useState("");
  const [q, setQ] = useState(""); const [sort, setSort] = useState("new"); const [more, setMore] = useState(false);
  const [page, setPage] = useState(1); const [detail, setDetail] = useState<Row | null>(null); const [exp, setExp] = useState<PdfInput | null>(null);
  const [reason, setReason] = useState<any>(null);
  const range = rangeFor(rk, cf, ct);
  const f = { from: range.from, to: range.to, owner: owner || undefined, shop: shop || undefined, company: company || undefined, createdBy: createdBy || undefined, verifiedBy: verifiedBy || undefined };
  const { data, isLoading, error } = useQuery({ queryKey: ["pm", "ledger", "history", f], queryFn: () => fetchHistory(f) });

  const ownerOpts = ctx.purchaserAsg.filter((a) => !isAdmin || a.user_id !== ctx.me);
  const people = [...new Set([...ctx.uMap.keys()])];
  const ledgerStatusOf = (r: Row) => data?.ledgers.find((l) => l.purchaser_user_id === r.owner && l.shop_id === r.shop && l.business_date === r.date);

  const rows = useMemo(() => {
    if (!data) return [];
    let x = buildRows(data, { user: ctx.name, company: (id) => cMap.get(id)?.name ?? "Company" });
    if (company || verifiedBy) x = x.filter((r) => r.kind === "purchase");
    if (view === "transfer" || view === "purchase" || view === "return") x = x.filter((r) => r.kind === view);
    if (vs) x = x.filter((r) => (vs === "correction" ? ["rejected", "correction_requested"].includes(r.vstatus) : vs === "verified" ? ["verified", "override"].includes(r.vstatus) : r.vstatus === vs));
    if (closing) x = x.filter((r) => (closing === "locked" ? r.locked : !r.locked));
    if (q.trim()) { const s = q.trim().toLowerCase(); x = x.filter((r) => [r.party, ctx.name(r.owner), ctx.name(r.partyId), r.ref, r.notes, cMap.get(r.partyId ?? "")?.code ?? ""].some((v) => (v ?? "").toLowerCase().includes(s))); }
    const by: Record<string, (a: Row, b: Row) => number> = {
      new: (a, b) => b.at.localeCompare(a.at), old: (a, b) => a.at.localeCompare(b.at), hi: (a, b) => b.amount - a.amount, lo: (a, b) => a.amount - b.amount,
      company: (a, b) => a.party.localeCompare(b.party), purchaser: (a, b) => ctx.name(a.owner).localeCompare(ctx.name(b.owner)),
    };
    return x.sort(by[sort]);
  }, [data, view, vs, closing, q, sort, company, verifiedBy, ctx, cMap]);
  const t = totals(rows);
  const singleLedger = !!owner && !!shop && range.from === range.to;
  const ledgers = (data?.ledgers ?? []).filter((l) => !closing || (closing === "locked" ? l.status === "locked" : l.status !== "locked"));

  const ownerLabel = owner ? (owner === ctx.me && isAdmin ? `${ctx.name(owner)} (Admin Own Ledger)` : ctx.name(owner)) : isAdmin ? "All authorized purchasers" : "All my authorized records";
  const activeFilters = [
    `Range: ${range.label}`, owner && `Owner: ${ownerLabel}`, shop && `Shop: ${ctx.shopName(shop)}`, company && `Company: ${cMap.get(company)?.name}`,
    vs && `Status: ${vs === "correction" ? "Correction Required" : VS_LABEL[vs]}`, closing && `Closing: ${closing === "locked" ? "Verified & Locked" : "Not finalized"}`,
    createdBy && `Created by: ${ctx.name(createdBy)}`, verifiedBy && `Verified by: ${ctx.name(verifiedBy)}`, q && `Search: "${q}"`,
  ].filter(Boolean) as string[];
  const clearAll = () => { setRk("today"); setOwner(""); setShop(""); setCompany(""); setVs(""); setClosing(""); setCreatedBy(""); setVerifiedBy(""); setQ(""); setPage(1); };

  const allLocked = ledgers.length > 0 && ledgers.every((l) => l.status === "locked") && rows.every((r) => r.locked);
  const status = allLocked ? "Verified & Locked" : "Provisional / Not Finalized";
  const sumRows: [string, string][] = [
    ["Total Cash Received (confirmed)", formatSAR(t.received)], ["Total Purchases (valid)", formatSAR(t.purchases)], ["Total Cash Returned (confirmed)", formatSAR(t.returned)],
    [singleLedger ? "Remaining Balance (ledger)" : "Aggregate unsettled (all selected ledgers)", formatSAR(t.remaining)], ["Transactions", String(t.count)], ["Verified / Pending / Rejected purchases", `${t.verified} / ${t.pending} / ${t.rejected}`],
  ];
  const base = safeName(`Purchaser_${owner ? ctx.name(owner) : "All"}_${KIND_TITLE[view]}_${range.from}${range.to !== range.from ? `_${range.to}` : ""}`);

  const exportTx = () => {
    let run = 0;
    const chron = [...rows].sort((a, b) => a.at.localeCompare(b.at));
    const body = chron.map((r) => {
      const inn = r.kind === "transfer" && r.counts ? r.amount : 0, out = r.kind !== "transfer" && r.counts ? r.amount : 0;
      run += inn - out;
      const line = [`${r.date} ${formatPmTime(r.at).split(", ").pop()}`, KIND_LABEL[r.kind], r.party, `${ctx.name(r.owner)} · ${ctx.shopName(r.shop)}`, r.ref || "—", inn ? formatSAR(inn) : "", out ? formatSAR(out) : "", VS_LABEL[r.vstatus] ?? r.vstatus];
      return singleLedger ? [...line, formatSAR(run)] : line;
    });
    setExp({ title: `${singleLedger ? "Daily Statement" : rk === "month" || rk === "lastmonth" ? "Monthly Summary" : "Transaction Statement"} — ${KIND_TITLE[view]}`, subtitle: `${ownerLabel} · ${shop ? ctx.shopName(shop) : "All authorized shops"} · ${range.label}`,
      filters: activeFilters.slice(1), summary: sumRows, status, head: ["Date / Time", "Type", "Company / Source", "Owner · Shop", "Reference", "Cash In", "Purchase / Out", "Status", ...(singleLedger ? ["Running"] : [])],
      body, rightCols: singleLedger ? [5, 6, 8] : [5, 6], fileName: `${base}.pdf` });
  };
  const exportCompanies = (list: ReturnType<typeof companyReport>) => setExp({ title: "Company-wise Purchase Report", subtitle: `${ownerLabel} · ${shop ? ctx.shopName(shop) : "All authorized shops"} · ${range.label}`, filters: activeFilters.slice(1),
    summary: [["Companies", String(list.length)], ["Purchase entries", String(list.reduce((a, c) => a + c.count, 0))], ["Total purchases (valid)", formatSAR(list.reduce((a, c) => a + c.amount, 0))], ["Not yet verified amount", formatSAR(list.reduce((a, c) => a + c.pendingAmt, 0))]], status,
    head: ["Company", "Code", "Count", "Total", "Verified", "Pending amount", "Owners", "Shops"], rightCols: [2, 3, 4, 5],
    body: list.map((c) => [c.name + (cMap.get(c.id)?.is_active === false ? " (inactive)" : ""), c.code || "—", c.count, formatSAR(c.amount), `${c.verified}/${c.count}`, formatSAR(c.pendingAmt), [...c.owners].map(ctx.name).join(", "), [...c.shops].map(ctx.shopName).join(", ")]),
    fileName: `${safeName(`Company_Report_${range.from}_${range.to}`)}.pdf` });
  const exportPurchasers = (list: ReturnType<typeof purchaserReport>) => setExp({ title: "Purchaser-wise Financial Report", subtitle: `${ownerLabel} · ${range.label}`, filters: activeFilters.slice(1), summary: sumRows, status,
    head: ["Ledger owner", "Shops", "Received", "Purchases", "Returned", "Unsettled", "Entries", "Verified", "Pending", "Closed", "Unclosed"], rightCols: [2, 3, 4, 5, 6, 7, 8, 9, 10],
    body: list.map((p) => [`${ctx.name(p.owner)}${p.admin ? " (Admin Own)" : ""}`, [...p.shops].map(ctx.shopName).join(", "), formatSAR(p.received), formatSAR(p.purchases), formatSAR(p.returned), formatSAR(p.received - p.purchases - p.returned), p.entries, p.verified, p.pending, p.closed, p.unclosed]),
    fileName: `${safeName(`Purchaser_Report_${range.from}_${range.to}`)}.pdf` });
  const exportClosings = () => setExp({ title: "Daily Reconciliation & Closing Report", subtitle: `${ownerLabel} · ${shop ? ctx.shopName(shop) : "All authorized shops"} · ${range.label}`, filters: activeFilters.slice(1), summary: sumRows, status,
    head: ["Date", "Owner", "Shop", "Received", "Purchases", "Returned", "Remaining", "Status", "Closed by"], rightCols: [3, 4, 5, 6],
    body: ledgers.map((l) => { const lr = rows.filter((r) => r.owner === l.purchaser_user_id && r.shop === l.shop_id && r.date === l.business_date); const tt = totals(lr);
      return [l.business_date, `${ctx.name(l.purchaser_user_id)}${l.owner_type === "admin" ? " (Admin Own)" : ""}`, ctx.shopName(l.shop_id), formatSAR(tt.received), formatSAR(tt.purchases), formatSAR(tt.returned), formatSAR(tt.remaining),
        l.status === "locked" ? "Verified & Locked" : l.reopened_at ? "Reopened" : l.business_date < riyadhToday() ? "Overdue" : "Open", l.locked_by ? `${ctx.name(l.locked_by)}${l.locked_at ? ` ${formatPmTime(l.locked_at)}` : ""}` : "—"]; }),
    fileName: `${safeName(`Closing_Report_${range.from}_${range.to}`)}.pdf` });

  const compList = useMemo(() => companyReport(rows, (id) => cMap.get(id)?.code ?? ""), [rows, cMap]);
  const [compSort, setCompSort] = useState<"amount" | "count">("amount");
  const purList = useMemo(() => purchaserReport(rows, data?.ledgers ?? []), [rows, data]);
  const pageRows = rows.slice(0, page * 50);

  return (
    <div className="space-y-3">
      <div className="-mx-3 flex gap-1 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        {VIEWS.map(([k, l]) => <button key={k} onClick={() => { setView(k); setPage(1); }} className={cn("shrink-0 rounded-xl px-3 py-1.5 text-xs font-semibold", view === k ? "bg-primary text-primary-foreground" : "bg-muted/60 text-muted-foreground")}>{l}</button>)}
      </div>

      <div className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <PickSelect value={rk} onChange={(e) => { setRk(e.target.value as RangeKey); setPage(1); }} className={sel}>{RANGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</PickSelect>
          <PickSelect value={owner} onChange={(e) => setOwner(e.target.value)} className={sel}>
            <option value="">{isAdmin ? "All authorized purchasers" : "All my records"}</option>
            {isAdmin && ctx.me && <option value={ctx.me}>My Own Ledger</option>}
            {ownerOpts.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}
          </PickSelect>
          <PickSelect value={shop} onChange={(e) => setShop(e.target.value)} className={sel}><option value="">All shops</option>{ctx.allShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</PickSelect>
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, name, invoice, ref, notes" className="h-10 rounded-xl" />
        </div>
        {rk === "custom" && <div className="grid grid-cols-2 gap-2"><Input type="date" value={cf} max={ct} onChange={(e) => setCf(e.target.value)} className="h-10 rounded-xl" /><Input type="date" value={ct} min={cf} max={riyadhToday()} onChange={(e) => setCt(e.target.value)} className="h-10 rounded-xl" /></div>}
        <button className="flex items-center gap-1 text-xs font-semibold text-primary" onClick={() => setMore((m) => !m)}>More filters & sorting<ChevronDown className={cn("h-3.5 w-3.5 transition", more && "rotate-180")} /></button>
        {more && (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <PickSelect value={company} onChange={(e) => setCompany(e.target.value)} className={sel}><option value="">All companies</option>{companies.map((c) => <option key={c.id} value={c.id}>{c.name}{c.is_active ? "" : " (inactive)"}</option>)}</PickSelect>
            <PickSelect value={vs} onChange={(e) => setVs(e.target.value)} className={sel}><option value="">Any status</option><option value="pending">Pending verification</option><option value="verified">Verified</option><option value="override">Admin Override Verified</option><option value="correction">Rejected / Correction</option><option value="voided">Voided</option><option value="confirmed">Cash confirmed</option><option value="disputed">Cash disputed</option><option value="cancelled">Cancelled</option></PickSelect>
            <PickSelect value={closing} onChange={(e) => setClosing(e.target.value)} className={sel}><option value="">Any closing status</option><option value="locked">Verified & Locked</option><option value="open">Not finalized</option></PickSelect>
            <PickSelect value={createdBy} onChange={(e) => setCreatedBy(e.target.value)} className={sel}><option value="">Created by anyone</option>{people.map((u) => <option key={u} value={u}>{ctx.name(u)}</option>)}</PickSelect>
            <PickSelect value={verifiedBy} onChange={(e) => setVerifiedBy(e.target.value)} className={sel}><option value="">Verified by anyone</option>{people.map((u) => <option key={u} value={u}>{ctx.name(u)}</option>)}</PickSelect>
            <PickSelect value={sort} onChange={(e) => setSort(e.target.value)} className={sel}><option value="new">Newest first</option><option value="old">Oldest first</option><option value="hi">Highest amount</option><option value="lo">Lowest amount</option><option value="company">Company name</option><option value="purchaser">Purchaser name</option></PickSelect>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-1">
          {activeFilters.map((a) => <span key={a} className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium">{a}</span>)}
          {activeFilters.length > 1 && <button onClick={clearAll} className="flex items-center gap-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold text-destructive"><X className="h-3 w-3" />Clear all</button>}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([["Cash Received", formatSAR(t.received)], ["Total Purchases", formatSAR(t.purchases)], ["Cash Returned", formatSAR(t.returned)], [singleLedger ? "Remaining Cash" : "Aggregate unsettled", formatSAR(t.remaining), "pm.h.remaining"],
          ["Transactions", String(t.count)], ["Verified", String(t.verified)], ["Pending", String(t.pending)], ["Rejected", String(t.rejected)]] as [string, string, string?][]).map(([l, v, h]) => (
          <div key={l} className="rounded-2xl border border-border/60 bg-card p-3"><p className="flex items-center gap-1 text-[11px] text-muted-foreground">{l}{h && <FeatureHint id={h} />}</p><p className="font-display text-base font-semibold">{v}</p></div>
        ))}
      </div>
      {t.pendingCash > 0 && <p className="text-[11px] text-amber-700 dark:text-amber-400">{formatSAR(t.pendingCash)} in pending or disputed cash movements is shown in the list but not counted in the totals.</p>}
      {data?.truncated && <p className="text-[11px] text-destructive">More than {PM_REPORT_LIMIT} records of one type match — narrow the date range so totals and exports include everything.</p>}
      {error && <p className="text-xs text-destructive">{friendlyLedgerError(error)}</p>}

      <div className="flex items-center gap-2">
        <p className="flex flex-1 items-center gap-1 text-sm font-semibold">{VIEWS.find((v) => v[0] === view)![1]}<FeatureHint id="pm.h.export" /></p>
        <Button size="sm" variant="outline" className="h-8 rounded-lg" disabled={isLoading} onClick={() => view === "companies" ? exportCompanies(compList) : view === "purchasers" ? exportPurchasers(purList) : view === "closings" ? exportClosings() : exportTx()}>
          <FileText className="mr-1 h-3.5 w-3.5" />Export / Share
        </Button>
      </div>

      {isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        : view === "closings" ? (!ledgers.length ? <Empty /> : ledgers.map((l) => <LedgerRow key={l.id} l={l} onReason={setReason} returns={data?.returns.filter((r) => r.ledger_id === l.id)} />))
        : view === "companies" ? (
          <div className="space-y-2">
            <div className="flex gap-1">{(["amount", "count"] as const).map((k) => <button key={k} onClick={() => setCompSort(k)} className={cn("rounded-lg px-2 py-1 text-[11px] font-semibold", compSort === k ? "bg-background shadow-sm" : "text-muted-foreground")}>Sort by {k === "amount" ? "amount" : "count"}</button>)}</div>
            {!compList.length ? <Empty /> : [...compList].sort((a, b) => compSort === "amount" ? b.amount - a.amount : b.count - a.count).map((c) => <CompanyCard key={c.id} c={c} inactive={cMap.get(c.id)?.is_active === false} onOpen={setDetail} />)}
          </div>
        ) : view === "purchasers" ? (!purList.length ? <Empty /> : purList.map((p) => (
          <button key={p.key} onClick={() => { setOwner(p.owner); setView("all"); }} className="w-full rounded-2xl border border-border/60 bg-card p-3 text-left text-sm">
            <p className="flex items-center gap-1.5 font-semibold">{ctx.name(p.owner)}{p.admin && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-400">Admin Own Ledger</span>}</p>
            <p className="text-[11px] text-muted-foreground">{[...p.shops].map(ctx.shopName).join(", ")}</p>
            <div className="mt-1 grid grid-cols-2 gap-1 text-[11px] text-muted-foreground sm:grid-cols-4">
              <span>Received <b className="text-foreground">{formatSAR(p.received)}</b></span><span>Purchases <b className="text-foreground">{formatSAR(p.purchases)}</b></span>
              <span>Returned <b className="text-foreground">{formatSAR(p.returned)}</b></span><span>Unsettled <b className="text-foreground">{formatSAR(p.received - p.purchases - p.returned)}</b></span>
              <span>Entries {p.entries} · verified {p.verified} · pending {p.pending}</span><span>Closed days {p.closed} · unclosed {p.unclosed}</span>
            </div>
            <p className="mt-1 text-[11px] font-semibold text-primary">Open history →</p>
          </button>
        )))
        : !rows.length ? <Empty />
        : <>
          {pageRows.map((r) => <TxCard key={r.kind + r.id} r={r} lockedLabel={r.locked ? "Locked" : ledgerStatusOf(r)?.reopened_at ? "Reopened" : ""} onOpen={() => setDetail(r)} />)}
          {rows.length > pageRows.length && <Button variant="outline" className="w-full rounded-xl" onClick={() => setPage((p) => p + 1)}>Show more ({rows.length - pageRows.length} left)</Button>}
        </>}

      <TxDetail r={detail} onClose={() => setDetail(null)} cMap={cMap} ledger={detail ? ledgerStatusOf(detail) : undefined} />
      <ExportDialog input={exp} onClose={() => setExp(null)} owner={ownerLabel} range={range.label} summary={sumRows} status={status} />
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

const KIND_TITLE: Record<View, string> = { all: "All Transactions", transfer: "Cash Received", purchase: "Purchases", return: "Cash Returned", closings: "Daily Closings", companies: "Company Report", purchasers: "Purchaser Report" };
const Empty = () => <p className="rounded-2xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">No records match these filters.</p>;
const tone = (v: string) => ["verified", "confirmed"].includes(v) ? "bg-emerald-500/10 text-emerald-700" : v === "override" ? "bg-amber-500/15 text-amber-700" : ["pending"].includes(v) ? "bg-muted text-muted-foreground" : "bg-destructive/10 text-destructive";

function TxCard({ r, lockedLabel, onOpen }: { r: Row; lockedLabel: string; onOpen: () => void }) {
  const ctx = usePmCtx(); const I = KICON[r.kind];
  return (
    <button onClick={onOpen} className="flex w-full items-start gap-3 rounded-2xl border border-border/60 bg-card p-3 text-left">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><I className="h-4 w-4" /></span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-1.5 text-sm font-semibold"><span className="truncate">{r.party}</span>
          <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-semibold", tone(r.vstatus))}>{VS_LABEL[r.vstatus] ?? r.vstatus}</span>
          {r.ownerType === "admin" && <span className="rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-400">Admin Own</span>}
          {lockedLabel && <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-700">{lockedLabel}</span>}
          {r.hasInvoice && <Paperclip className="h-3 w-3 text-muted-foreground" />}{r.notes && <StickyNote className="h-3 w-3 text-muted-foreground" />}
        </span>
        <span className="block truncate text-[11px] text-muted-foreground">{KIND_LABEL[r.kind]} · {ctx.name(r.owner)} · {ctx.shopName(r.shop)} · {formatPmTime(r.at)} · by {ctx.name(r.createdBy)}</span>
      </span>
      <span className={cn("shrink-0 text-sm font-semibold", !r.counts && "text-muted-foreground line-through")}>{r.kind === "transfer" ? "+" : "−"}{formatSAR(r.amount)}</span>
    </button>
  );
}

function CompanyCard({ c, inactive, onOpen }: { c: ReturnType<typeof companyReport>[number]; inactive: boolean; onOpen: (r: Row) => void }) {
  const ctx = usePmCtx(); const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3 text-sm">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((o) => !o)}>
        <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{c.name}{c.code ? ` · ${c.code}` : ""}{inactive ? " (inactive)" : ""}</span>
          <span className="text-[11px] text-muted-foreground">{c.count} purchases · verified {c.verified}/{c.count}{c.pendingAmt ? ` · ${formatSAR(c.pendingAmt)} not yet verified` : ""} · {[...c.owners].map(ctx.name).join(", ")}</span></span>
        <b>{formatSAR(c.amount)}</b><ChevronDown className={cn("h-4 w-4 text-muted-foreground transition", open && "rotate-180")} />
      </button>
      {open && <div className="mt-2 space-y-1">{c.rows.map((r) => <button key={r.id} onClick={() => onOpen(r)} className="flex w-full justify-between rounded-lg bg-muted/40 px-2 py-1 text-[11px]"><span>{r.date} · {ctx.name(r.owner)} · {ctx.shopName(r.shop)}{r.ref ? ` · #${r.ref}` : ""}</span><b>{formatSAR(r.amount)}</b></button>)}</div>}
    </div>
  );
}

function TxDetail({ r, onClose, cMap, ledger }: { r: Row | null; onClose: () => void; cMap: Map<string, any>; ledger?: any }) {
  const ctx = usePmCtx();
  const { data: audit = [] } = useAudit(r?.id);
  if (!r) return null;
  const x = r.raw;
  const openInvoice = async () => { try { window.open(await invoiceUrl(x.invoice_path), "_blank", "noopener"); } catch (e) { toast.error(friendlyLedgerError(e)); } };
  const L = ({ k, v }: { k: string; v?: any }) => v ? <div className="flex justify-between gap-3 border-b border-border/40 py-1 text-xs"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div> : null;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{KIND_LABEL[r.kind]} · {formatSAR(r.amount)}</DialogTitle><DialogDescription>Read-only record. Locked days can only change through an Admin reopen.</DialogDescription></DialogHeader>
        <L k="Status" v={VS_LABEL[r.vstatus] ?? r.vstatus} />
        <L k={r.kind === "purchase" ? "Company" : "Manager / Source"} v={r.party + (r.kind === "purchase" && cMap.get(r.partyId!)?.code ? ` (${cMap.get(r.partyId!).code})` : "")} />
        <L k="Ledger owner" v={`${ctx.name(r.owner)}${r.ownerType === "admin" ? " (Admin Own Ledger)" : ""}`} />
        <L k="Shop" v={ctx.shopName(r.shop)} /><L k="Business date" v={r.date} /><L k="Created" v={`${formatPmTime(r.at)} by ${ctx.name(r.createdBy)}`} />
        <L k="Reference / Invoice" v={r.ref} /><L k="Notes" v={r.notes} />
        {r.kind === "purchase" && <><L k="Verified by" v={x.verified_by ? `${ctx.name(x.verified_by)}${x.verified_at ? ` · ${formatPmTime(x.verified_at)}` : ""}` : undefined} /><L k="Verification note / rejection reason" v={x.verification_note} /><L k="Void reason" v={x.void_reason} /></>}
        {r.kind === "transfer" && <><L k="Responded" v={x.responded_at ? formatPmTime(x.responded_at) : undefined} /><L k="Dispute reason" v={x.dispute_reason} /><L k="Cancel reason" v={x.cancel_reason} /></>}
        {r.kind === "return" && <><L k="Manager counted" v={x.counted_halalas != null ? formatSAR(x.counted_halalas) : undefined} /><L k="Reviewed" v={x.reviewed_at ? formatPmTime(x.reviewed_at) : undefined} /><L k="Dispute note" v={x.dispute_note} /><L k="Cancel reason" v={x.cancel_reason} /></>}
        <L k="Daily ledger" v={ledger ? `${ledger.status === "locked" ? "Verified & Locked" : ledger.reopened_at ? "Reopened" : "Open"}${ledger.locked_by ? ` · by ${ctx.name(ledger.locked_by)}` : ""}` : "—"} />
        {x.invoice_path && <Button variant="outline" size="sm" className="rounded-lg" onClick={openInvoice}><Paperclip className="mr-1 h-3.5 w-3.5" />View invoice photo</Button>}
        <div className="space-y-1">
          <p className="text-xs font-semibold">Verification & correction history</p>
          {!audit.length ? <p className="text-[11px] text-muted-foreground">No history entries.</p> : audit.map((a) => (
            <p key={a.id} className="text-[11px] text-muted-foreground">{formatPmTime(a.created_at)} · <b className="text-foreground">{a.action.replace(/_/g, " ")}</b> by {ctx.name(a.actor)}
              {a.old_data?.amount_halalas != null && a.new_data?.amount_halalas != null && a.old_data.amount_halalas !== a.new_data.amount_halalas ? ` · ${formatSAR(a.old_data.amount_halalas)} → ${formatSAR(a.new_data.amount_halalas)}` : ""}{a.reason ? ` · "${a.reason}"` : ""}</p>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function ExportDialog({ input, onClose, owner, range, summary, status, scope = "statement" }: { input: PdfInput | null; onClose: () => void; owner: string; range: string; summary: [string, string][]; status: string; scope?: "statement" | "entry" | "daily" }) {
  const [phone, setPhone] = useState(""); const [imgs, setImgs] = useState<File[] | null>(null); const [busy, setBusy] = useState(false);
  const { data: acc, error: accessError } = usePmAccess();
  const rights = pmExportAccess(acc?.keys ?? [], !!acc?.is_admin, scope);
  const { pdf: canPdf, images: canImg, share: canShare, print: canPrint } = rights;
  const [blob, setBlob] = useState<Blob | null>(null);
  const [fileError, setFileError] = useState("");
  useEffect(() => {
    setBlob(null); setImgs(null); setFileError("");
    if (!input || !canPdf) return;
    try { setBlob(buildPmPdf(input)); } catch (e) { setFileError(friendlyLedgerError(e)); }
  }, [input, canPdf]);
  const preview = useMemo(() => (blob ? URL.createObjectURL(blob) : ""), [blob]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  const imagePreviews = useMemo(() => (imgs ?? []).map((file) => ({ file, url: URL.createObjectURL(file) })), [imgs]);
  useEffect(() => () => imagePreviews.forEach(({ url }) => URL.revokeObjectURL(url)), [imagePreviews]);
  if (!input) return null;
  const text = [`*${input.title}*`, "", owner, range, "", ...summary.map(([k, v]) => `${k}: ${v}`), "", `Status: ${status}`].join("\n");
  const close = () => { setImgs(null); setPhone(""); URL.revokeObjectURL(preview); onClose(); };
  const shareFiles = async (files: File[], label: string) => {
    const nav = navigator as any;
    if (nav.share && nav.canShare?.({ files })) {
      try { await nav.share({ files, text: input.title }); return; } catch (e: any) { if (e?.name === "AbortError") return; toast.error(friendlyLedgerError(e)); }
    }
    files.forEach((f) => savePdfBlob(f, f.name));
    toast.message(`Sharing ${label} isn't supported here — saved to your device so you can attach it in WhatsApp manually.`);
  };
  const shareText = async () => {
    const n = normalizeMobile(phone);
    if (n) { window.open(`https://wa.me/${n}?text=${encodeURIComponent(text)}`, "_blank", "noopener"); return; }
    const nav = navigator as any;
    if (nav.share) { try { await nav.share({ text }); return; } catch (e: any) { if (e?.name === "AbortError") return; } }
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener");
  };
  const makeImages = async () => { if (!canImg || busy) return; setBusy(true); setFileError(""); try { setImgs(await statementImages(input, owner, range, input.fileName.replace(/\.pdf$/, ""))); } catch (e) { setFileError(friendlyLedgerError(e)); toast.error(friendlyLedgerError(e)); } finally { setBusy(false); } };
  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[94vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{input.title}</DialogTitle><DialogDescription>{input.body.length} rows · {status} · {input.fileName}</DialogDescription></DialogHeader>
        {(fileError || accessError) && <p role="alert" className="text-sm text-destructive">{fileError || friendlyLedgerError(accessError)}</p>}
        {!canPdf && !canImg && !canShare && !canPrint && <p className="rounded-xl bg-muted/50 p-3 text-center text-xs text-muted-foreground">You don't have permission to export, print or share statements.</p>}
        {canPdf && blob && <iframe title="PDF preview" src={preview} className="h-[35vh] w-full rounded-lg border border-border bg-muted" />}
        {(canPdf || canPrint || canShare) && <div className="grid grid-cols-2 gap-2">
          {canPdf && blob && <Button variant="outline" onClick={() => openPdfBlob(blob)}><ExternalLink className="mr-1 h-4 w-4" />Preview PDF<FeatureHint id="pm.d.pdf" /></Button>}
          {canPdf && blob && <Button variant="outline" onClick={() => savePdfBlob(blob, input.fileName)}><Download className="mr-1 h-4 w-4" />Export PDF<FeatureHint id="pm.d.pdf" /></Button>}
          {canPrint && blob && <Button variant="outline" onClick={() => printPdfBlob(blob)}><Printer className="mr-1 h-4 w-4" />Print<FeatureHint id="pm.d.pdf" /></Button>}
          {canShare && canPdf && blob && <Button variant="outline" onClick={() => shareFiles([new File([blob], input.fileName, { type: "application/pdf" })], "the PDF")}><Share2 className="mr-1 h-4 w-4" />Share PDF<FeatureHint id="pm.d.pdf" /></Button>}
        </div>}
        {canImg && <div className="space-y-2 rounded-xl bg-muted/40 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold">Statement images<FeatureHint id="pm.h.images" /></p>
          {!imgs ? <Button variant="outline" size="sm" disabled={busy} onClick={makeImages}>{busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ImageIcon className="mr-1 h-4 w-4" />}Export Images<FeatureHint id="pm.d.images" /></Button> : <>
            <div className="flex gap-2 overflow-x-auto">{imagePreviews.map(({ file, url }) => <a key={file.name} href={url} target="_blank" rel="noopener noreferrer" aria-label={`Preview ${file.name}`}><img src={url} alt={file.name} className="h-40 max-w-none rounded-lg border border-border" /></a>)}</div>
            <Button size="sm" variant="outline" onClick={() => imgs.forEach((f) => savePdfBlob(f, f.name))}><Download className="mr-1 h-4 w-4" />Download images<FeatureHint id="pm.d.download" /></Button>
            {canShare && <Button size="sm" onClick={() => shareFiles(imgs, "images")}><Share2 className="mr-1 h-4 w-4" />Share {imgs.length} image{imgs.length > 1 ? "s" : ""}<FeatureHint id="pm.d.images" /></Button>}
          </>}
        </div>}
        {canShare && <div className="space-y-2 rounded-xl bg-muted/40 p-3">
          <p className="flex items-center gap-1 text-xs font-semibold">WhatsApp text summary<FeatureHint id="pm.h.whatsapp" /></p>
          <pre className="whitespace-pre-wrap rounded-lg bg-background p-2 text-[11px]">{text}</pre>
          <Input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" placeholder="Recipient number (optional) e.g. 05XXXXXXXX" className="h-10" />
          <Button size="sm" onClick={shareText}><MessageCircle className="mr-1 h-4 w-4" />{normalizeMobile(phone) ? "Open WhatsApp chat" : "Share text"}<FeatureHint id="pm.h.whatsapp" /></Button>
          <p className="text-[10px] text-muted-foreground">WhatsApp links carry text only. To send the PDF or images, use Share PDF / Share images and pick WhatsApp. Nothing is marked as sent.</p>
        </div>}
      </DialogContent>
    </Dialog>
  );
}
