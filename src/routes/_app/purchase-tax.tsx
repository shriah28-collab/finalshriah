import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Receipt, ShieldCheck, Plus, Check, X, Wallet } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useUserAccess } from "@/hooks/use-user-access";
import { usePmShops, useCompanies, usePmAccess } from "@/lib/purchaser/api";
import { CompaniesPanel } from "@/components/purchaser/companies-panel";
import { formatSAR, parseSAR, riyadhToday, formatPmTime } from "@/lib/purchaser/money";
import { summarizeTax, computeVat, type TaxEntry } from "@/lib/purchase-tax/summary";
import { TaxLedgerTab } from "@/components/purchase-tax/tax-ledger";

export const Route = createFileRoute("/_app/purchase-tax")({
  head: () => ({
    meta: [
      { title: "Purchase Tax Management" },
      { name: "description", content: "Purchases with Saudi VAT details, input VAT verification and separate shop cash." },
      { property: "og:title", content: "Purchase Tax Management" },
      { property: "og:description", content: "Track purchase input VAT, verification and shop cash separately." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PurchaseTaxPage,
});

const sb = supabase as any;
type Tab = "daily" | "verification" | "companies" | "ledger";
const TABS: { key: Tab; label: string }[] = [
  { key: "daily", label: "Daily Entries" }, { key: "verification", label: "Verification" }, { key: "companies", label: "Companies" }, { key: "ledger", label: "Tax Ledger" },
];
const err = (e: any) => toast.error(String(e?.message ?? e).replace(/^.*?:\s*(?=[A-Z])/, ""));

function PurchaseTaxPage() {
  const access = useUserAccess();
  const [tab, setTab] = useState<Tab>("daily");
  const { data: shops = [] } = usePmShops(access.isAdmin);
  const [shop, setShop] = useState("");
  const [date, setDate] = useState(riyadhToday());
  const shopId = shop || shops[0]?.id || "";

  if (!access.isAdmin) return (
    <div className="mx-auto max-w-md p-8 text-center">
      <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
      <h2 className="font-display text-xl font-semibold">Access Restricted</h2>
      <p className="mt-1 text-sm text-muted-foreground">Purchase Tax Management is currently available to Admins only.</p>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-2.5 pb-8 sm:px-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Receipt className="h-[18px] w-[18px]" /></div>
          <h1 className="truncate font-display text-lg font-semibold tracking-tight sm:text-xl">Purchase Tax Management</h1><FeatureHint id="pt.page" />
        </div>
      </div>
      <div className="flex gap-1.5 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)} className={cn("shrink-0 rounded-full border px-3.5 py-2 text-xs font-semibold", tab === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}>{t.label}</button>
        ))}
      </div>
      {(tab === "daily" || tab === "verification") && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Shop" value={shopId} onChange={(e) => setShop(e.target.value)} className="h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold">
            {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select><FeatureHint id="pt.shop" />
          <input type="date" aria-label="Business date" value={date} max={riyadhToday()} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-9 rounded-full border border-border bg-card px-3 text-xs font-semibold" /><FeatureHint id="pt.date" />
        </div>
      )}
      {tab === "daily" && shopId && <DailyTab shopId={shopId} date={date} />}
      {tab === "verification" && shopId && <VerificationTab shopId={shopId} date={date} />}
      {tab === "companies" && <CompaniesTab />}
      {tab === "ledger" && <TaxLedgerTab shops={shops} />}
    </div>
  );
}

function useEntries(shopId: string, date: string) {
  return useQuery<TaxEntry[]>({
    queryKey: ["pt", "entries", shopId, date], staleTime: 0,
    queryFn: async () => {
      const { data, error } = await sb.from("pt_entries").select("*, purchaser_companies(name)").eq("shop_id", shopId).eq("entry_date", date).eq("is_deleted", false).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

function Card({ label, value, hint, sub }: { label: string; value: string; hint: string; sub?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-3">
      <div className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">{label}<FeatureHint id={hint} /></div>
      <div className="mt-1 font-display text-base font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-[11px] text-muted-foreground">{sub}</div>}
    </div>
  );
}

function DailyTab({ shopId, date }: { shopId: string; date: string }) {
  const { data = [], isLoading, error } = useEntries(shopId, date);
  const s = useMemo(() => summarizeTax(data), [data]);
  const [open, setOpen] = useState<null | "purchase" | "cash_in">(null);
  if (error) return <p className="text-sm text-destructive">Entries could not be loaded — figures are unavailable, not zero.</p>;
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Card label="Total Purchase Amount" value={formatSAR(s.totalGross)} hint="pt.s.total" />
        <Card label="Total Input VAT" value={formatSAR(s.totalVat)} hint="pt.s.vat" />
        <Card label="Eligible Input VAT" value={formatSAR(s.eligibleVat)} hint="pt.s.eligible" />
        <Card label="Non-Recoverable VAT" value={formatSAR(s.nonRecoverableVat)} hint="pt.s.nonrec" />
        <Card label="Pending Verification" value={String(s.pendingCount)} sub={formatSAR(s.pendingVat) + " VAT"} hint="pt.s.pending" />
        <Card label="VAT Adjustments" value={formatSAR(0)} hint="pt.s.adj" />
      </div>
      <div className="flex items-center justify-between rounded-2xl border border-border bg-card px-3 py-2 text-sm">
        <span className="flex items-center gap-1 font-semibold">Cash Remaining<FeatureHint id="pt.s.cash" /></span>
        <span className="font-display font-semibold tabular-nums">{formatSAR(s.cashRemaining)} <span className="text-xs font-normal text-muted-foreground">of {formatSAR(s.cashIn)} received</span></span>
      </div>
      <div className="flex gap-2">
        <Button size="sm" onClick={() => setOpen("purchase")}><Plus className="mr-1 h-4 w-4" />Purchase</Button>
        <Button size="sm" variant="outline" onClick={() => setOpen("cash_in")}><Wallet className="mr-1 h-4 w-4" />Cash Received</Button><FeatureHint id="pt.cash" />
      </div>
      {isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-muted" /> : data.length === 0
        ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No entries for this shop and date.</div>
        : <div className="space-y-1.5">{data.map((e) => <EntryRow key={e.id} e={e} />)}</div>}
      {open && <EntryDialog kind={open} shopId={shopId} date={date} onClose={() => setOpen(null)} />}
    </div>
  );
}

const TREAT: Record<string, string> = { standard: "Standard", zero: "Zero-rated", exempt: "Exempt", out_of_scope: "Out of scope" };
const CLASS: Record<string, string> = { domestic: "Domestic", import: "Import", reverse_charge: "Reverse charge" };

function EntryRow({ e, actions }: { e: TaxEntry; actions?: React.ReactNode }) {
  const tone = e.status === "verified" ? "bg-success/10 text-success" : e.status === "rejected" ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground";
  return (
    <div className="rounded-2xl border border-border bg-card p-3 text-sm">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="truncate font-semibold">{e.entry_type === "cash_in" ? "Cash Received" : e.purchaser_companies?.name ?? "Purchase"}</div>
          <div className="text-[11px] text-muted-foreground">
            {formatPmTime(e.created_at)}{e.entry_type === "purchase" && <> · {e.payment_type?.toUpperCase()} · {TREAT[e.vat_treatment]} · {CLASS[e.classification]}{e.invoice_no && <> · Inv {e.invoice_no}</>}{!e.recoverable && e.vat_halalas > 0 && " · Non-recoverable"}</>}
          </div>
        </div>
        <div className="text-right">
          <div className="font-semibold tabular-nums">{formatSAR(e.gross_halalas)}</div>
          {e.entry_type === "purchase" && <div className="text-[11px] tabular-nums text-muted-foreground">VAT {formatSAR(e.vat_halalas)}</div>}
        </div>
      </div>
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize", tone)}>{e.status}</span>
        {actions}
      </div>
      {e.notes && <p className="mt-1 text-[11px] text-muted-foreground">{e.notes}</p>}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return <label className="block space-y-1"><span className="flex items-center gap-1 text-xs font-semibold">{label}{hint && <FeatureHint id={hint} />}</span>{children}</label>;
}
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function EntryDialog({ kind, shopId, date, onClose }: { kind: "purchase" | "cash_in"; shopId: string; date: string; onClose: () => void }) {
  const qc = useQueryClient();
  const { data: companies = [] } = useCompanies();
  const [f, setF] = useState({ company_id: "", amount: "", amount_mode: "inclusive", vat_treatment: "standard", classification: "domestic", recoverable: true, payment_type: "cash", supplier_vat_no: "", invoice_no: "", invoice_date: date, notes: "", rate: "15", save_vat: false });
  const pickCompany = (id: string) => { const c: any = companies.find((x) => x.id === id); setF((p) => ({ ...p, company_id: id, supplier_vat_no: c?.vat_number || "", save_vat: false })); };
  const rateBp = f.vat_treatment === "standard" ? Math.round((Number(f.rate) || 0) * 100) : 0;
  const amtC = parseSAR(f.amount) ?? 0;
  const calc = computeVat(amtC, f.amount_mode as any, rateBp);
  const curCo: any = companies.find((x) => x.id === f.company_id);
  const set = (k: keyof typeof f, v: any) => setF((p) => ({ ...p, [k]: v }));
  const m = useMutation({
    mutationFn: async () => {
      const amt = parseSAR(f.amount);
      if (!amt) throw new Error("Enter a valid amount (up to 2 decimals)");
      const row: any = { shop_id: shopId, entry_date: date, entry_type: kind, entered_halalas: amt, notes: f.notes || null };
      if (kind === "purchase") {
        if (!f.company_id) throw new Error("Choose a company");
        if (f.vat_treatment === "standard" && (!(rateBp > 0) || rateBp > 10000)) throw new Error("VAT rate must be above 0 and at most 100%");
        row.vat_rate_bp = rateBp;
        Object.assign(row, { company_id: f.company_id, amount_mode: f.amount_mode, vat_treatment: f.vat_treatment, classification: f.classification, recoverable: f.recoverable, payment_type: f.payment_type, supplier_vat_no: f.supplier_vat_no.trim() || null, invoice_no: f.invoice_no.trim() || null, invoice_date: f.invoice_date || null });
      }
      const { error } = await sb.from("pt_entries").insert(row);
      if (error) throw error.code === "23505" ? new Error("This company already has an entry with that invoice number") : error;
      if (kind === "purchase" && f.save_vat && f.supplier_vat_no.trim()) await sb.from("purchaser_companies").update({ vat_number: f.supplier_vat_no.trim() }).eq("id", f.company_id);
    },
    onSuccess: () => { toast.success("Saved"); qc.invalidateQueries({ queryKey: ["pt"] }); qc.invalidateQueries({ queryKey: ["pm", "companies"] }); onClose(); },
    onError: err,
  });
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{kind === "purchase" ? "New VAT Purchase" : "Cash Received"}</DialogTitle></DialogHeader>
        <div className="space-y-2.5">
          {kind === "purchase" && <>
            <Field label="Company"><select className={sel} value={f.company_id} onChange={(e) => pickCompany(e.target.value)}><option value="">Choose…</option>{companies.filter((c) => c.is_active).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
            <div className="grid grid-cols-2 gap-2">
              <Field label="Supplier VAT Number" hint="pt.f.vatno"><Input inputMode="numeric" maxLength={15} value={f.supplier_vat_no} onChange={(e) => set("supplier_vat_no", e.target.value.replace(/\D/g, ""))} /></Field>
              <Field label="Tax Invoice Number" hint="pt.f.invoice"><Input value={f.invoice_no} onChange={(e) => set("invoice_no", e.target.value)} /></Field>
            </div>
            {f.supplier_vat_no && f.supplier_vat_no !== (curCo?.vat_number ?? "") && <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={f.save_vat} onChange={(e) => set("save_vat", e.target.checked)} />Save this VAT number for {curCo?.name ?? "this company"}<FeatureHint id="pt.f.savevat" /></label>}
            <Field label="Tax Invoice Date" hint="pt.f.invdate"><Input type="date" value={f.invoice_date} onChange={(e) => set("invoice_date", e.target.value)} /></Field>
          </>}
          <Field label={kind === "purchase" ? (f.amount_mode === "inclusive" ? "Purchase After Tax (SAR)" : "Purchase Before Tax (SAR)") : "Amount (SAR)"} hint={kind === "purchase" ? "pt.f.amount" : undefined}><Input inputMode="decimal" value={f.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0.00" /></Field>
          {kind === "purchase" && <>
            <div className="grid grid-cols-2 gap-2">
              <Field label="VAT Calculation Type" hint="pt.f.mode"><select className={sel} value={f.amount_mode} onChange={(e) => set("amount_mode", e.target.value)}><option value="inclusive">Inclusive</option><option value="exclusive">Exclusive</option></select></Field>
              <Field label="VAT Treatment" hint="pt.f.treat"><select className={sel} value={f.vat_treatment} onChange={(e) => set("vat_treatment", e.target.value)}>{Object.entries(TREAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Classification" hint="pt.f.class"><select className={sel} value={f.classification} onChange={(e) => set("classification", e.target.value)}>{Object.entries(CLASS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Payment Type" hint="pt.f.pay"><select className={sel} value={f.payment_type} onChange={(e) => set("payment_type", e.target.value)}><option value="cash">Cash</option><option value="bank">Bank</option><option value="due">Due</option></select></Field>
            </div>
            <Field label="VAT Rate (%)" hint="pt.f.rate"><Input inputMode="decimal" disabled={f.vat_treatment !== "standard"} value={f.vat_treatment === "standard" ? f.rate : "0"} onChange={(e) => set("rate", e.target.value.replace(/[^\d.]/g, ""))} /></Field>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/50 p-2 text-center text-[11px]">
              <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">Before Tax<FeatureHint id="pt.f.before" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.net)}</div></div>
              <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">VAT Amount<FeatureHint id="pt.f.vatamt" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.vat)}</div></div>
              <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">After Tax<FeatureHint id="pt.f.after" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.gross)}</div></div>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.recoverable} onChange={(e) => set("recoverable", e.target.checked)} />Input VAT is recoverable<FeatureHint id="pt.f.rec" /></label>
          </>}
          <Field label="Notes"><Input value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button variant="outline" onClick={onClose}>Cancel</Button>
            <Button disabled={m.isPending} onClick={() => m.mutate()}>Save</Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function VerificationTab({ shopId, date }: { shopId: string; date: string }) {
  const qc = useQueryClient();
  const { data = [], isLoading } = useEntries(shopId, date);
  const list = data.filter((e) => e.entry_type === "purchase");
  const upd = useMutation({
    mutationFn: async ({ id, status, notes }: { id: string; status: string; notes?: string }) => {
      const { error } = await sb.from("pt_entries").update(notes !== undefined ? { status, notes } : { status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pt"] }), onError: err,
  });
  const reject = (e: TaxEntry) => {
    const n = window.prompt("Reason for rejecting (required)")?.trim();
    if (n) upd.mutate({ id: e.id, status: "rejected", notes: e.notes ? `${e.notes} | Rejected: ${n}` : `Rejected: ${n}` });
  };
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1 text-sm font-semibold">Purchases to verify<FeatureHint id="pt.verify" /></div>
      {isLoading ? <div className="h-24 animate-pulse rounded-2xl bg-muted" /> : list.length === 0
        ? <div className="rounded-2xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No purchases for this shop and date.</div>
        : list.map((e) => <EntryRow key={e.id} e={e} actions={e.status === "pending" && (
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" className="h-7" onClick={() => reject(e)}><X className="mr-1 h-3.5 w-3.5" />Reject</Button>
            <Button size="sm" className="h-7" onClick={() => upd.mutate({ id: e.id, status: "verified" })}><Check className="mr-1 h-3.5 w-3.5" />Verify</Button>
          </div>)} />)}
    </div>
  );
}

function CompaniesTab() {
  const { data: acc } = usePmAccess();
  const keys = useMemo(() => new Set(acc?.keys ?? []), [acc]);
  return <CompaniesPanel keys={keys} />;
}

