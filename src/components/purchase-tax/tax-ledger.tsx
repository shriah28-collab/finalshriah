// Tax Ledger — verified Purchase Tax entries only (one row per pt_entries id), filtered client-side; read-only.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, Share2, Search } from "lucide-react";
import { toast } from "sonner";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";
import { formatSAR, riyadhToday, formatPmTime } from "@/lib/purchase-tax/money";
import { cn } from "@/lib/utils";

const sb = supabase as any;
type Row = { id: string; shop_id: string; entry_date: string; company_id: string; supplier_vat_no: string | null; invoice_no: string | null; invoice_date: string | null;
  vat_treatment: string; amount_mode: string; vat_rate_bp: number; net_halalas: number; vat_halalas: number; gross_halalas: number; payment_type: string; recoverable: boolean;
  notes: string | null; created_by: string; created_at: string; purchaser_companies?: { name: string; vat_number: string | null } | null };
type Period = "today" | "yesterday" | "month" | "custom";
const TREAT: Record<string, string> = { standard: "Standard", zero: "Zero-rated", exempt: "Exempt", out_of_scope: "Out of scope" };
const addDays = (d: string, n: number) => { const t = new Date(d + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const sel = "h-8 rounded-full border border-border bg-card px-2.5 text-xs font-semibold";
const pct = (bp: number) => `${(bp / 100).toFixed(bp % 100 ? 2 : 0)}%`;

export function TaxLedgerTab({ shops }: { shops: { id: string; name: string }[] }) {
  const today = riyadhToday();
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(today.slice(0, 8) + "01"); const [to, setTo] = useState(today);
  const range = period === "today" ? [today, today] : period === "yesterday" ? [addDays(today, -1), addDays(today, -1)] : period === "month" ? [today.slice(0, 8) + "01", today] : [from, to];
  const [company, setCompany] = useState(""); const [shop, setShop] = useState(""); const [buyer, setBuyer] = useState("");
  const [q, setQ] = useState(""); const [grouped, setGrouped] = useState(false); const [open, setOpen] = useState<Row | null>(null);
  const profiles = useProfileMap();
  const shopName = (id: string) => shops.find((s) => s.id === id)?.name ?? "—";

  const { data = [], isLoading, error } = useQuery<Row[]>({
    queryKey: ["pt", "ledger", range[0], range[1]], staleTime: 0, refetchOnMount: "always",
    queryFn: async () => {
      const out: Row[] = [];
      for (let i = 0; ; i += 1000) {
        const { data, error } = await sb.from("pt_entries").select("*, purchaser_companies(name, vat_number)").eq("entry_type", "purchase").eq("status", "verified").eq("is_deleted", false)
          .gte("entry_date", range[0]).lte("entry_date", range[1]).order("entry_date").order("created_at").range(i, i + 999);
        if (error) throw error; out.push(...(data ?? [])); if (!data || data.length < 1000) break;
      }
      return [...new Map(out.map((r) => [r.id, r])).values()];
    },
  });

  const companies = useMemo(() => [...new Map(data.map((r) => [r.company_id, r.purchaser_companies?.name ?? "—"])).entries()].sort((a, b) => a[1].localeCompare(b[1])), [data]);
  const buyers = useMemo(() => [...new Set(data.map((r) => r.created_by))], [data]);
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data.filter((r) => (!company || r.company_id === company) && (!shop || r.shop_id === shop) && (!buyer || r.created_by === buyer)
      && (!s || [r.purchaser_companies?.name, r.supplier_vat_no, r.invoice_no, r.notes].some((v) => v?.toLowerCase().includes(s))));
  }, [data, company, shop, buyer, q]);
  const tot = rows.reduce((a, r) => ({ net: a.net + r.net_halalas, vat: a.vat + r.vat_halalas, gross: a.gross + r.gross_halalas }), { net: 0, vat: 0, gross: 0 });
  const groups = useMemo(() => { const m = new Map<string, Row[]>(); rows.forEach((r) => m.set(r.company_id, [...(m.get(r.company_id) ?? []), r])); return [...m.values()]; }, [rows]);

  const buildPdf = () => {
    const doc = new jsPDF({ orientation: "landscape" });
    doc.setFontSize(14); doc.text("Purchase Tax Ledger Statement", 14, 14);
    doc.setFontSize(9); doc.text(`Period: ${range[0]} to ${range[1]}${shop ? ` · Shop: ${shopName(shop)}` : ""}${company ? ` · Company: ${companies.find((c) => c[0] === company)?.[1]}` : ""}${buyer ? ` · Purchaser: ${displayProfile(profiles[buyer])}` : ""}${q ? ` · Search: ${q}` : ""}`, 14, 20);
    doc.text(`Verified purchases only. Before Tax ${formatSAR(tot.net)} · Input VAT ${formatSAR(tot.vat)} · After Tax ${formatSAR(tot.gross)}`, 14, 25);
    autoTable(doc, { startY: 29, styles: { fontSize: 8 }, head: [["Date", "Company / Supplier", "VAT No.", "Invoice", "Before Tax", "Rate", "VAT", "After Tax"]],
      body: rows.map((r) => [r.entry_date, r.purchaser_companies?.name ?? "", r.supplier_vat_no ?? "", r.invoice_no ?? "", formatSAR(r.net_halalas), r.vat_treatment === "standard" ? pct(r.vat_rate_bp) : TREAT[r.vat_treatment], formatSAR(r.vat_halalas), formatSAR(r.gross_halalas)]),
      foot: [["", "", "", "Total", formatSAR(tot.net), "", formatSAR(tot.vat), formatSAR(tot.gross)]] });
    return { blob: doc.output("blob"), name: `tax-ledger-${range[0]}-to-${range[1]}.pdf` };
  };
  const download = () => { const { blob, name } = buildPdf(); const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 2000); };
  const share = async () => {
    const { blob, name } = buildPdf(); const file = new File([blob], name, { type: "application/pdf" });
    if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Tax Ledger Statement", text: `Input VAT ${formatSAR(tot.vat)} (${range[0]} – ${range[1]})` }); } catch { /* cancelled */ } }
    else { download(); toast.info("Sharing isn't supported on this device — the PDF was downloaded instead."); }
  };

  const Line = ({ r }: { r: Row }) => (
    <button type="button" onClick={() => setOpen(r)} className="block w-full rounded-2xl border border-border bg-card p-3 text-left text-sm hover:bg-muted/40">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="truncate font-semibold">{r.purchaser_companies?.name ?? "—"}</div>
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
      <div className="flex flex-wrap gap-1.5">
        {(["today", "yesterday", "month", "custom"] as Period[]).map((p) => <button key={p} onClick={() => setPeriod(p)} className={cn("rounded-full border px-3 py-1.5 text-xs font-semibold", period === p ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground")}>{p === "month" ? "This Month" : p[0].toUpperCase() + p.slice(1)}</button>)}
      </div>
      {period === "custom" && <div className="flex gap-2"><input type="date" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && setFrom(e.target.value)} className={sel} /><input type="date" aria-label="To" value={to} min={from} max={today} onChange={(e) => e.target.value && setTo(e.target.value)} className={sel} /></div>}
      <div className="flex flex-wrap gap-1.5">
        <select aria-label="Company" value={company} onChange={(e) => setCompany(e.target.value)} className={sel}><option value="">All companies</option>{companies.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        <select aria-label="Shop" value={shop} onChange={(e) => setShop(e.target.value)} className={sel}><option value="">All shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
        <select aria-label="Purchaser" value={buyer} onChange={(e) => setBuyer(e.target.value)} className={sel}><option value="">All purchasers</option>{buyers.map((b) => <option key={b} value={b}>{displayProfile(profiles[b])}</option>)}</select>
      </div>
      <div className="flex items-center gap-1.5">
        <div className="relative flex-1"><Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company, VAT no., invoice" className="h-9 rounded-full pl-8 text-xs" /></div>
        <Button size="sm" variant={grouped ? "default" : "outline"} className="h-9 rounded-full text-xs" onClick={() => setGrouped((g) => !g)}>By supplier</Button>
        <Button size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label="Export PDF" disabled={!rows.length} onClick={download}><Download className="h-4 w-4" /></Button>
        <Button size="icon" variant="outline" className="h-9 w-9 rounded-full" aria-label="Share" disabled={!rows.length} onClick={share}><Share2 className="h-4 w-4" /></Button>
      </div>
      {error ? <p className="text-sm text-destructive">The ledger could not be loaded — figures are unavailable, not zero.</p>
        : isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-muted" />
        : !rows.length ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No verified purchases for these filters.</div>
        : grouped ? groups.map((g) => { const v = g.reduce((a, r) => a + r.vat_halalas, 0), t = g.reduce((a, r) => a + r.gross_halalas, 0); return (
          <div key={g[0].company_id} className="space-y-1.5"><div className="flex justify-between px-1 text-xs font-semibold"><span>{g[0].purchaser_companies?.name} · {g.length}</span><span className="tabular-nums">VAT {formatSAR(v)} · {formatSAR(t)}</span></div>{g.map((r) => <Line key={r.id} r={r} />)}</div>); })
        : <div className="space-y-1.5">{rows.map((r) => <Line key={r.id} r={r} />)}</div>}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Purchase Details</DialogTitle></DialogHeader>
          {open && <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-sm">
            {([["Company", open.purchaser_companies?.name], ["Shop", shopName(open.shop_id)], ["Business date", open.entry_date], ["Purchaser", displayProfile(profiles[open.created_by])],
              ["Supplier VAT No.", open.supplier_vat_no || "—"], ["Tax invoice", open.invoice_no || "—"], ["Invoice date", open.invoice_date || "—"], ["Treatment", TREAT[open.vat_treatment]],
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
