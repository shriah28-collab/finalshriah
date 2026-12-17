// Tax Ledger — verified Purchase Tax entries only (one row per pt_entries id), filtered client-side; read-only.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Share2, Search } from "lucide-react";
import type { LedgerPdfInput } from "@/lib/purchase-tax/ledger-statement-pdf";
import { ReportBuilder } from "./report-builder";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";
import { formatSAR, riyadhToday, formatPmTime } from "@/lib/purchase-tax/money";
import { cn } from "@/lib/utils";
import { fetchShops, shopDisplayName } from "@/lib/shops";
import { ledgerDateRange, type LedgerPeriod } from "@/lib/purchase-tax/ledger-date-range";
import { LedgerFilterSelect } from "./ledger-filter-popup";
import { LedgerDatePicker } from "./ledger-date-picker";

const sb = supabase as any;
type Row = { id: string; shop_id: string; entry_date: string; company_id: string; supplier_vat_no: string | null; invoice_no: string | null; invoice_date: string | null;
  entry_type: "purchase"; status: "verified"; classification: string;
  vat_treatment: string; amount_mode: string; vat_rate_bp: number; net_halalas: number; vat_halalas: number; gross_halalas: number; payment_type: "cash" | "bank" | "due" | "partial" | null; recoverable: boolean;
  paid_halalas?: number | null; cash_paid_halalas?: number | null; bank_paid_halalas?: number | null; outstanding_due_halalas?: number | null;
  notes: string | null; created_by: string; created_at: string; purchaser_companies?: { name: string; legal_name?: string | null; arabic_name?: string | null; cr_number?: string | null; vat_number: string | null } | null };
const TREAT: Record<string, string> = { standard: "Standard", zero: "Zero-rated", exempt: "Exempt", out_of_scope: "Out of scope" };
const pct = (bp: number) => `${(bp / 100).toFixed(bp % 100 ? 2 : 0)}%`;

export function TaxLedgerTab({ shops }: { shops: { id: string; name: string }[] }) {
  const today = riyadhToday();
  const [period, setPeriod] = useState<LedgerPeriod>("month");
  const [from, setFrom] = useState(today.slice(0, 8) + "01"); const [to, setTo] = useState(today);
  const range = ledgerDateRange(period, today, from, to);
  const [company, setCompany] = useState(""); const [shop, setShop] = useState(""); const [buyer, setBuyer] = useState("");
  const [q, setQ] = useState(""); const [grouped, setGrouped] = useState(false); const [open, setOpen] = useState<Row | null>(null);
  const [reportInput, setReportInput] = useState<LedgerPdfInput | null>(null);
  const profiles = useProfileMap();
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? "—";
  // Enrich labels only; the existing authorized shop IDs remain the option boundary.
  const { data: shopDetails = [] } = useQuery({ queryKey: ["shops", "v2", { archived: true }], queryFn: () => fetchShops({ includeArchived: true }) });

  const { data = [], isLoading, error } = useQuery<Row[]>({
    queryKey: ["pt", "ledger", range[0], range[1]], staleTime: 0, refetchOnMount: "always",
    queryFn: async () => {
      const out: Row[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from("pt_entries").select("*, purchaser_companies(name, code, vat_number, legal_name, arabic_name, cr_number)").eq("entry_type", "purchase").eq("status", "verified").eq("is_deleted", false)
          .gte("entry_date", range[0]).lte("entry_date", range[1]).order("entry_date").order("created_at").range(i, i + 999);
        if (error) throw error; out.push(...(data ?? [])); if (!data || data.length < 1000) break;
      }
      return [...new Map(out.map((r) => [r.id, r])).values()];
    },
  });

  const companies = useMemo(() => [...new Map(data.map((r) => [r.company_id, r.purchaser_companies?.name ?? "—"])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [data]);
  const companyOptions = useMemo(() => [{ value: "", label: "All Companies" }, ...companies.map(([id, name]) => {
    const supplier = data.find((row) => row.company_id === id)?.purchaser_companies;
    return { value: id, label: name, secondary: supplier?.legal_name, search: [supplier?.legal_name, supplier?.arabic_name, supplier?.vat_number, supplier?.cr_number, ...data.filter((row) => row.company_id === id).map((row) => row.supplier_vat_no)].filter(Boolean).join(" ") };
  })], [companies, data]);
  const buyers = useMemo(() => [...new Set(data.map((r) => r.created_by))], [data]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.filter((r) => (!company || r.company_id === company) && (!shop || r.shop_id === shop) && (!buyer || r.created_by === buyer)
      && (!s || [r.purchaser_companies?.name, r.supplier_vat_no, r.invoice_no, r.notes].some((v) => v?.toLowerCase().includes(s))));
  }, [data, company, shop, buyer, q]);
  const tot = rows.reduce((a, r) => ({ net: a.net + r.net_halalas, vat: a.vat + r.vat_halalas, gross: a.gross + r.gross_halalas }), { net: 0, vat: 0, gross: 0 });
  const groups = useMemo(() => { const m = new Map<string, Row[]>(); rows.forEach((r) => m.set(r.company_id, [...(m.get(r.company_id) ?? []), r])); return [...m.values()]; }, [rows]);

  const openReport = () => setReportInput({ rows: rows.map(r => ({ ...r, shop_name: shopName(r.shop_id), purchaser_name: displayProfile(profiles[r.created_by]) })), from: range[0], to: range[1], shopId: shop || undefined, supplierId: company || undefined, shop: shop ? shopName(shop) : "All shops", supplier: company ? companies.find(c => c[0] === company)?.[1] ?? "Not provided" : "All Companies", purchaser: buyer ? displayProfile(profiles[buyer]) : undefined, search: q || undefined, generatedAt: new Date() });

  const Line = ({ r }: { r: Row }) => (
    <button type="button" onClick={() => setOpen(r)} className="block w-full rounded-2xl border border-border bg-card p-3 text-left text-sm hover:bg-muted/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="truncate font-semibold">{(r.purchaser_companies as any)?.code || r.purchaser_companies?.name || "—"}</div>
          {(r.purchaser_companies as any)?.code && <div className="truncate text-[11px] text-foreground/80">{r.purchaser_companies?.name}</div>}
          <div className="text-[11px] text-muted-foreground">{r.entry_date} · VAT No. {r.supplier_vat_no || "—"} · Inv {r.invoice_no || "—"}</div></div>
        <div className="text-right"><div className="font-semibold tabular-nums">{formatSAR(r.gross_halalas)}</div><div className="text-[11px] tabular-nums text-muted-foreground">VAT {formatSAR(r.vat_halalas)}</div></div>
      </div>
      <div className="mt-1 text-[11px] text-muted-foreground">Before tax {formatSAR(r.net_halalas)} · {r.vat_treatment === "standard" ? pct(r.vat_rate_bp) : TREAT[r.vat_treatment]}</div>
    </button>
  );

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-1 text-sm font-semibold">Tax Ledger<FeatureHint id="pt.ledger" /></div>
      <div className="grid grid-cols-3 gap-2">
        {[["Before Tax", tot.net], ["Input VAT", tot.vat], ["After Tax", tot.gross]].map(([l, v]) => (
          <div key={l as string} className="rounded-2xl border border-border bg-card p-2.5"><div className="text-[11px] font-semibold text-muted-foreground">Total {l}</div><div className="mt-0.5 font-display text-sm font-semibold tabular-nums">{formatSAR(v as number)}</div></div>
        ))}
      </div>
      <div aria-label="Date presets" className="flex min-w-0 max-w-full flex-nowrap gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(["today", "yesterday", "month", "last-month", "custom"] as LedgerPeriod[]).map((p) => <Button key={p} variant="outline" aria-pressed={period === p} onClick={(event) => { setPeriod(p); const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches; event.currentTarget.scrollIntoView({ inline: "nearest", block: "nearest", behavior: reduceMotion ? "instant" : "smooth" }); }} className={cn("h-8 shrink-0 rounded-full border px-3 text-xs font-semibold", period === p ? "border-primary bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground" : "border-border bg-card text-muted-foreground")}>{p === "month" ? "This Month" : p === "last-month" ? "Last Month" : p[0].toUpperCase() + p.slice(1)}</Button>)}
      </div>
      {period === "custom" && <div className="grid grid-cols-2 gap-2"><LedgerDatePicker label="From Date" value={from} max={to} today={today} onChange={(value) => { setFrom(value); setPeriod("custom"); }} /><LedgerDatePicker label="To Date" value={to} min={from} max={today} today={today} onChange={(value) => { setTo(value); setPeriod("custom"); }} /></div>}
      <div className="grid grid-cols-3 gap-1.5">
        <LedgerFilterSelect label="Company" title="Select Company" value={company} onChange={setCompany} options={companyOptions} />
        <LedgerFilterSelect label="Shop" title="Select Shop" value={shop} onChange={setShop} options={[{ value: "", label: "All Shops" }, ...shops.map((s) => { const detail = shopDetails.find((record) => record.id === s.id); return { value: s.id, label: detail ? shopDisplayName(detail) : s.name, secondary: detail?.legal_name || detail?.name_en, search: [s.name, detail?.shop_code, detail?.name_ar].filter(Boolean).join(" ") }; })]} />
        <LedgerFilterSelect label="Purchaser" title="Select Purchaser" value={buyer} onChange={setBuyer} searchable={buyers.length > 6} options={[{ value: "", label: "All Purchasers" }, ...buyers.map((b) => ({ value: b, label: displayProfile(profiles[b]) }))]} />
      </div>
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, VAT no., invoice" className="h-9 rounded-full pl-8 text-xs" /></div>
        <Button size="sm" variant={grouped ? "default" : "outline"} className="h-9 rounded-full text-xs" onClick={() => setGrouped((g) => !g)}>By company</Button>
        <Button size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label="Export PDF" disabled={!rows.length} onClick={openReport}><Download className="h-4 w-4" /></Button>
        <Button size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label="Share" disabled={!rows.length} onClick={openReport}><Share2 className="h-4 w-4" /></Button>
      </div>
      {error ? <p className="text-sm text-destructive">The ledger could not be loaded — figures are unavailable, not zero.</p>
        : isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        : !rows.length ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No verified purchases for these filters.</div>
        : grouped ? groups.map((g) => { const v = g.reduce((a, r) => a + r.vat_halalas, 0), t = g.reduce((a, r) => a + r.gross_halalas, 0); return (
          <div key={g[0].company_id} className="space-y-1.5"><div className="flex justify-between px-1 text-xs font-semibold"><span>{g[0].purchaser_companies?.name} · {g.length}</span><span className="tabular-nums">VAT {formatSAR(v)} · {formatSAR(t)}</span></div>{g.map((r) => <Line key={r.id} r={r} />)}</div>); })
        : <div className="space-y-1.5">{rows.map((r) => <Line key={r.id} r={r} />)}</div>}
      {reportInput && <ReportBuilder input={reportInput} onClose={() => setReportInput(null)} />}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Purchase Details</DialogTitle></DialogHeader>
          {open && <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            {([["Company", open.purchaser_companies?.name], ["Shop", shopName(open.shop_id)], ["Business date", open.entry_date], ["Purchaser", displayProfile(profiles[open.created_by])],
              ["Company VAT No.", open.supplier_vat_no || "—"], ["Tax invoice", open.invoice_no || "—"], ["Invoice date", open.invoice_date || "—"], ["Treatment", TREAT[open.vat_treatment]],
              ["Calculation", open.amount_mode === "inclusive" ? "Inclusive" : "Exclusive"], ["VAT rate", pct(open.vat_rate_bp)], ["Before tax", formatSAR(open.net_halalas)], ["VAT amount", formatSAR(open.vat_halalas)],
              ["After tax", formatSAR(open.gross_halalas)], ["Payment", open.payment_type?.toUpperCase()], ["Recoverable", open.recoverable ? "Yes" : "No"], ["Recorded", formatPmTime(open.created_at)]] as [string, any][]).map(([k, v]) => (
              <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium tabular-nums">{v}</dd></div>))}
            {open.notes && <p className="col-span-2 text-xs text-muted-foreground">{open.notes}</p>}
          </dl>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
