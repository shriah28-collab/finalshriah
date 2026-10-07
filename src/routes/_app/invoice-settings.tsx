import { createFileRoute, Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, CheckCircle2, AlertTriangle, XCircle, Info, Loader2, Printer, FileCode2, Eye } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useConfirm } from "@/hooks/use-confirm";
import { useUserAccess } from "@/hooks/use-user-access";
import { showActionError } from "@/lib/permission-warning";
import { ZatcaSettingsPanel } from "@/components/zatca-settings-panel";
import { fetchInvoiceSettings, fetchSeller, isValidVat, computeFromSale, displaySnapshot, type InvoiceSettings, type ZatcaInvoiceRecord } from "@/lib/zatca/engine";
import { buildA4Html, printHtml } from "@/lib/zatca/layouts";
import { buildXml, INITIAL_PIH } from "@/lib/zatca/xml";

export const Route = createFileRoute("/_app/invoice-settings")({
  component: InvoiceSettingsPage,
  head: () => ({
    meta: [
      { title: "Invoice Settings · Wholesale" },
      { name: "description", content: "Settings for A4 / ZATCA invoices, credit and debit notes, numbering and the FATOORA connection." },
      { property: "og:title", content: "Invoice Settings · Wholesale" },
      { property: "og:description", content: "Settings for A4 / ZATCA invoices, credit and debit notes, numbering and the FATOORA connection." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

const SECTIONS = [
  ["overview", "Overview"], ["business", "Business Information"], ["numbering", "Invoice Numbering"], ["tax", "VAT & Tax"],
  ["a4", "A4 Invoice Design"], ["am80", "88mm Invoice"], ["notes", "Credit & Debit Notes"], ["payments", "Payments & Terms"],
  ["zatca", "ZATCA / FATOORA"], ["automation", "Automation"], ["permissions", "Permissions & Security"],
  ["validation", "Validation & Readiness"], ["tests", "Test & Preview"], ["history", "Settings History"],
] as const;
type Sec = (typeof SECTIONS)[number][0];

const SELLER_REQ: [string, string, string][] = [
  ["legal_name", "Legal business name", "zatca"], ["vat_number", "VAT registration number", "zatca"], ["cr_number", "CR / registration number", "zatca"],
  ["building_no", "Building number (4 digits)", "zatca"], ["street", "Street", "zatca"], ["district", "District", "zatca"],
  ["city", "City", "zatca"], ["postal_code", "Postal code (5 digits)", "zatca"], ["country", "Country code", "zatca"],
];
const SELLER_OPT: [string, string][] = [
  ["legal_name_ar", "Arabic business name"], ["additional_address", "Additional address"], ["phone", "Phone"], ["email", "Email"], ["website", "Website"], ["logo_url", "Logo image link"],
];

type Level = "ok" | "warn" | "error" | "info";
function Badge({ level, children }: { level: Level; children: React.ReactNode }) {
  const Icon = level === "ok" ? CheckCircle2 : level === "error" ? XCircle : level === "warn" ? AlertTriangle : Info;
  return <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", level === "ok" ? "bg-primary/15 text-primary" : level === "error" ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}><Icon className="h-3 w-3" />{children}</span>;
}
const Tag = ({ t }: { t: "zatca" | "std" | "opt" | "display" }) => (
  <span className="ms-1 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{t === "zatca" ? "Required for ZATCA" : t === "std" ? "Required for Standard invoice" : t === "opt" ? "Optional" : "Display only"}</span>
);
function Card({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <section className="rounded-2xl border bg-card p-4"><h2 className="font-semibold">{title}</h2>{desc && <p className="mb-3 text-xs text-muted-foreground">{desc}</p>}<div className={desc ? "" : "mt-3"}>{children}</div></section>;
}
function Row({ label, tag, children }: { label: string; tag?: "zatca" | "std" | "opt" | "display"; children: React.ReactNode }) {
  return <label className="block text-xs text-muted-foreground">{label}{tag && <Tag t={tag} />}<div className="mt-1 text-sm text-foreground">{children}</div></label>;
}
function Toggle({ label, checked, onChange, tag = "display" }: { label: string; checked: boolean; onChange: (v: boolean) => void; tag?: any }) {
  return <div className="flex items-center justify-between gap-3 py-2 text-sm"><span>{label}<Tag t={tag} /></span><Switch checked={checked} onCheckedChange={onChange} /></div>;
}

function sampleRecord(seller: any, st: InvoiceSettings, kind: "normal" | "long" | "arabic"): ZatcaInvoiceRecord {
  const names = kind === "arabic" ? ["مياه نوفا 330 مل × 40", "7up Dubba 330ml*18", "عصير المراعي برتقال 1 لتر × 6", "Almarai Laban 2L"] : ["7up Dubba 330ml*18", "Pepsi 250ml*30", "Nova Water 330ml*40", "Lipton Ice Tea Peach 320ml*24 — long product name to check wrapping inside the table"];
  const n = kind === "long" ? 70 : names.length;
  const items = Array.from({ length: n }, (_, i) => ({ name: kind === "long" ? `${names[i % names.length]} #${i + 1}` : names[i], qty: (i % 5) + 1, price: 12 + (i % 7) * 3.5 }));
  const total = items.reduce((s, it) => s + it.qty * it.price, 0);
  const { lines, totals } = computeFromSale({ items, total, paid_amount: 0 });
  const issued = new Date().toISOString();
  return {
    id: "test", uuid: "00000000-0000-0000-0000-000000000000", icv: 0, invoice_number: "TEST-PREVIEW", sale_id: null,
    invoice_type: "simplified", doc_type: "invoice", issued_at: issued, supply_date: issued.slice(0, 10), currency: "SAR", payment_means: "cash",
    seller, buyer: { name: kind === "arabic" ? "مؤسسة الاختبار" : "Test Customer", mobile: "0500000000" }, lines, totals,
    qr_tlv: null, zatca_status: "draft", validation: { signed: false }, display: displaySnapshot(st, seller, issued, true),
  } as any;
}

function InvoiceSettingsPage() {
  const { isAdmin, loading } = useUserAccess();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const router = useRouter();
  const confirm = useConfirm();
  const q = useQuery({
    queryKey: ["invoice-settings-page"],
    queryFn: async () => {
      const [st, seller, egs, next, hist] = await Promise.all([
        fetchInvoiceSettings(), fetchSeller(),
        (supabase as any).from("zatca_egs").select("*").eq("id", 1).maybeSingle().then((r: any) => r.data),
        (supabase as any).rpc("invoice_next_numbers").then((r: any) => r.data),
        (supabase as any).from("zatca_events").select("*").is("invoice_id", null).order("created_at", { ascending: false }).limit(40).then((r: any) => r.data ?? []),
      ]);
      const last = await (supabase as any).from("zatca_invoices").select("zatca_status,submitted_at").in("zatca_status", ["cleared", "reported", "failed", "rejected"]).order("submitted_at", { ascending: false }).limit(20).then((r: any) => r.data ?? []);
      return { st, seller, egs, next, hist, last };
    },
  });
  const [sec, setSec] = useState<Sec>("overview");
  const [st, setSt] = useState<InvoiceSettings | null>(null);
  const [seller, setSeller] = useState<Record<string, any> | null>(null);
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState("");
  const [newReason, setNewReason] = useState({ credit: "", debit: "" });

  useEffect(() => { if (q.data && !st) { setSt(q.data.st); setSeller(q.data.seller as any); } }, [q.data, st]);
  const dirtySt = !!st && !!q.data && JSON.stringify(st) !== JSON.stringify(q.data.st);
  const dirtySeller = !!seller && !!q.data && JSON.stringify(seller) !== JSON.stringify(q.data.seller);
  const dirty = dirtySt || dirtySeller;

  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (!dirty || current.pathname === next.pathname) return false;
      return !(await confirm({ title: "Discard unsaved changes?", description: "Your invoice setting changes have not been saved.", confirmText: "Discard Changes" }));
    },
    enableBeforeUnload: () => dirty,
  });
  const goBack = () => {
    const s = window.history.state as { __TSR_index?: number } | null;
    if ((s?.__TSR_index ?? 0) > 0) router.history.back(); else navigate({ to: "/store-admin" });
  };

  const sellerErrors = useMemo(() => {
    const e: string[] = [];
    if (!seller) return e;
    if (!seller.legal_name?.trim()) e.push("Legal business name is missing");
    if (!isValidVat(seller.vat_number)) e.push("VAT number must be 15 digits, starting and ending with 3");
    if (!seller.cr_number?.trim()) e.push("CR / registration number is missing");
    if (!/^\d{4}$/.test(seller.building_no ?? "")) e.push("Building number must be 4 digits");
    if (!seller.street?.trim()) e.push("Street is missing");
    if (!seller.district?.trim()) e.push("District is missing");
    if (!seller.city?.trim()) e.push("City is missing");
    if (!/^\d{5}$/.test(seller.postal_code ?? "")) e.push("Postal code must be 5 digits");
    if (!/^[A-Z]{2}$/.test(seller.country ?? "")) e.push("Country must be a 2-letter code (SA)");
    return e;
  }, [seller]);

  if (loading || q.isLoading || !st || !seller || !q.data) return <div className="flex justify-center py-20"><Loader2 className="h-6 w-6 animate-spin" /></div>;
  if (!isAdmin) return <div className="p-6 text-sm">Only admins can open Invoice Settings.</div>;
  const { egs, next, hist, last } = q.data;
  const set = <K extends keyof InvoiceSettings>(k: K, v: InvoiceSettings[K]) => setSt({ ...st, [k]: v });
  const setA4 = (k: string, v: any) => setSt({ ...st, a4: { ...st.a4, [k]: v } });
  const prefixOk = (p: string) => /^[A-Za-z0-9-]{1,10}$/.test(p);
  const numPreview = (p: string, n: number) => `${p}${st.year_in_number ? new Date().getFullYear() + "-" : ""}${String(n ?? 1).padStart(st.number_digits, "0")}`;
  const numberingChanged = ["inv_prefix", "cn_prefix", "dn_prefix", "number_digits", "year_in_number"].some((k) => (st as any)[k] !== (q.data!.st as any)[k]);
  const prefixErr = ![st.inv_prefix, st.cn_prefix, st.dn_prefix].every(prefixOk) || new Set([st.inv_prefix, st.cn_prefix, st.dn_prefix]).size < 3;

  async function save() {
    if (prefixErr) return toast.error("Prefixes must be different and use only letters, numbers and dashes.");
    if (numberingChanged && !(await confirm({ title: "Change invoice numbering?", description: "Only future documents will use the new format. Issued documents keep their numbers.", confirmText: "Save numbering" }))) return;
    setSaving(true);
    try {
      if (dirtySt) {
        const { updated_at, updated_by, id, ...rest } = st as any;
        const { error } = await (supabase as any).from("invoice_settings").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", 1);
        if (error) throw error;
      }
      if (dirtySeller) {
        const { updated_at, id, ...rest } = seller as any;
        const { error } = await (supabase as any).from("zatca_seller_profile").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", 1);
        if (error) throw error;
      }
      toast.success("Saved");
      setSt(null); setSeller(null);
      await qc.invalidateQueries({ queryKey: ["invoice-settings-page"] });
      qc.invalidateQueries({ queryKey: ["invoice-settings"] });
    } catch (e) { showActionError(e); } finally { setSaving(false); }
  }
  const reset = () => { setSt(q.data!.st); setSeller(q.data!.seller as any); };

  // ── readiness (computed from real configuration) ──
  const certDays = egs?.certificate_expires_at ? Math.round((new Date(egs.certificate_expires_at).getTime() - Date.now()) / 86400000) : null;
  const conn: [string, Level] = !egs || egs.onboarding_status === "not_configured" ? ["Not configured", "warn"]
    : egs.last_error ? ["Connection error", "error"]
    : egs.onboarding_status === "active" ? (certDays !== null && certDays < 30 ? ["Certificate expiring", "warn"] : ["Connected", "ok"])
    : ["Onboarding required", "warn"];
  const checks: [string, Level, string][] = [
    ["Business information", sellerErrors.length ? "error" : "ok", sellerErrors.length ? `${sellerErrors.length} item(s) to fix` : "Complete"],
    ["VAT number", isValidVat(seller.vat_number) ? "ok" : "error", isValidVat(seller.vat_number) ? "Valid format" : "Invalid"],
    ["Invoice numbering", prefixErr ? "error" : "ok", `Next: ${numPreview(st.inv_prefix, next?.inv)}`],
    ["A4 template", "ok", "Active, multi-page"],
    ["Credit notes", st.credit_reasons.length ? "ok" : "warn", st.credit_reasons.length ? "Ready" : "Add at least one reason"],
    ["Debit notes", st.debit_reasons.length ? "ok" : "warn", st.debit_reasons.length ? "Ready" : "Add at least one reason"],
    ["XML generation", sellerErrors.length ? "warn" : "ok", sellerErrors.length ? "Works, but business details are incomplete" : "Ready"],
    ["Digital signature / Phase 2 QR", egs?.onboarding_status === "active" ? "ok" : "warn", egs?.onboarding_status === "active" ? "Active" : "Needs Production CSID"],
    [`ZATCA ${egs?.environment ?? "sandbox"} connection`, conn[1], conn[0]],
    ["Certificate", certDays === null ? "info" : certDays < 0 ? "error" : certDays < 30 ? "warn" : "ok", certDays === null ? "No certificate yet" : certDays < 0 ? "Expired" : `Valid · ${certDays} days left`],
    ["Automatic submission", st.auto_submit ? (egs?.onboarding_status === "active" ? "ok" : "warn") : "info", st.auto_submit ? (egs?.onboarding_status === "active" ? "On" : "On, but ZATCA isn't connected") : "Off — submit from each invoice"],
  ];
  const lastOk = (s: string) => last.find((x: any) => x.zatca_status === s)?.submitted_at;

  async function openPreview(kind: "normal" | "long" | "arabic", mode: "view" | "print") {
    const html = await buildA4Html(sampleRecord(seller, st!, kind) as any);
    if (mode === "print") printHtml(html); else { setPreview(html); }
  }
  function testXml() {
    const r = sampleRecord(seller, st!, "normal");
    const xml = buildXml({ ...r, invoice_number: "TEST-ONLY", uuid: crypto.randomUUID(), icv: 1 } as any, { pih: INITIAL_PIH });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([`<!-- TEST DATA — NOT A REAL INVOICE -->\n${xml.replace(/^<\?xml[^>]*\?>\n?/, "")}`], { type: "application/xml" }));
    a.download = "TEST-invoice.xml"; document.body.appendChild(a); a.click(); a.remove();
  }

  const body: Record<Sec, React.ReactNode> = {
    overview: (
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {([["Invoice system", "A4 invoice", "ok"], ["ZATCA environment", egs?.environment === "production" ? "Production" : egs?.environment === "simulation" ? "Simulation" : "Sandbox", "info"], ["ZATCA connection", conn[0], conn[1]], ["Business profile", sellerErrors.length ? "Incomplete" : "Complete", sellerErrors.length ? "error" : "ok"], ["A4 template", "Active", "ok"], ["Credit / Debit notes", "Ready", "ok"]] as [string, string, Level][]).map(([l, v, lv]) => (
            <div key={l} className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1"><Badge level={lv}>{v}</Badge></div></div>
          ))}
        </div>
        <Card title="Invoice system readiness">
          <ul className="space-y-1.5">{checks.map(([l, lv, d]) => <li key={l} className="flex items-center justify-between gap-2 text-sm"><span>{l}</span><Badge level={lv}>{d}</Badge></li>)}</ul>
        </Card>
      </div>
    ),
    business: (
      <Card title="Business & seller information" desc="Used on every new invoice and in the ZATCA XML. Already issued invoices keep the details they were issued with.">
        {sellerErrors.length > 0 && <div className="mb-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">Business information is incomplete. Complete the required fields before issuing a compliant invoice.<ul className="mt-1 list-disc ps-4">{sellerErrors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        <h3 className="mb-2 text-sm font-semibold">ZATCA required information</h3>
        <div className="grid gap-2 sm:grid-cols-2">{SELLER_REQ.map(([k, l]) => <Row key={k} label={l} tag="zatca"><Input value={seller[k] ?? ""} onChange={(e) => setSeller({ ...seller, [k]: k === "country" ? e.target.value.toUpperCase() : e.target.value })} /></Row>)}</div>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Optional invoice display information</h3>
        <div className="grid gap-2 sm:grid-cols-2">{SELLER_OPT.map(([k, l]) => <Row key={k} label={l} tag="opt"><Input value={seller[k] ?? ""} onChange={(e) => setSeller({ ...seller, [k]: e.target.value })} /></Row>)}</div>
      </Card>
    ),
    numbering: (
      <Card title="Invoice numbering" desc="Human-readable numbers only. The technical counter, UUID and hash chain are controlled by the system and can't be edited or reset.">
        <div className="grid gap-3 sm:grid-cols-3">
          {([["inv_prefix", "Invoice prefix", "inv"], ["cn_prefix", "Credit note prefix", "cn"], ["dn_prefix", "Debit note prefix", "dn"]] as const).map(([k, l, n]) => (
            <Row key={k} label={l}><Input value={st[k]} maxLength={10} onChange={(e) => set(k, e.target.value.toUpperCase())} className={cn(!prefixOk(st[k]) && "border-destructive")} /><div className="mt-1 text-xs text-muted-foreground">Next: <b>{numPreview(st[k], next?.[n])}</b></div></Row>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Row label="Number of digits"><Input type="number" min={4} max={10} value={st.number_digits} onChange={(e) => set("number_digits", Math.min(10, Math.max(4, Number(e.target.value) || 6)))} /></Row>
          <Toggle label="Add year (e.g. INV-2026-000001)" checked={st.year_in_number} onChange={(v) => set("year_in_number", v)} tag="opt" />
        </div>
        {prefixErr && <p className="mt-2 text-xs text-destructive">Prefixes must be different and use only letters, numbers and dashes (max 10).</p>}
        <p className="mt-2 text-xs text-muted-foreground">Changes apply to future documents only. Numbers keep counting up and are never reused.</p>
      </Card>
    ),
    tax: (
      <Card title="VAT & tax" desc="All amounts come from one calculation used by the A4 invoice, notes and XML.">
        <ul className="space-y-2 text-sm">
          <li className="flex justify-between gap-2"><span>Price entry</span><b>Tax inclusive (wholesale prices include VAT)</b></li>
          <li className="flex justify-between gap-2"><span>VAT category</span><b>Standard rated (S)</b></li>
          <li className="flex justify-between gap-2"><span>VAT rate</span><b>15%</b></li>
          <li className="flex justify-between gap-2"><span>Rounding</span><b>Halala-exact; VAT = 15% of taxable total</b></li>
        </ul>
        <p className="mt-3 rounded-xl bg-muted p-3 text-xs text-muted-foreground">Zero-rated, exempt and out-of-scope sales aren't supported yet: wholesale products don't have their own VAT category. These settings are shown for reference and can't be changed here, so invoices, notes and XML can never calculate differently.</p>
      </Card>
    ),
    a4: (
      <div className="space-y-3">
        <Card title="A4 invoice design" desc="Changes how the A4 page looks for new documents. They never change amounts, the QR code or the XML.">
          <h3 className="text-sm font-semibold">Branding & seller</h3>
          <Toggle label="Show company logo" checked={!!st.a4.show_logo} onChange={(v) => setA4("show_logo", v)} />
          <Toggle label="Show Arabic business name" checked={!!st.a4.show_name_ar} onChange={(v) => setA4("show_name_ar", v)} />
          <Toggle label="Show phone" checked={!!st.a4.show_phone} onChange={(v) => setA4("show_phone", v)} />
          <Toggle label="Show email" checked={!!st.a4.show_email} onChange={(v) => setA4("show_email", v)} />
          <Toggle label="Show website" checked={!!st.a4.show_website} onChange={(v) => setA4("show_website", v)} />
          <p className="text-xs text-muted-foreground">Legal name, VAT number, address and the document title are always shown.</p>
          <h3 className="mt-3 text-sm font-semibold">Product table</h3>
          <p className="text-xs text-muted-foreground">#, product name, quantity and line total are always shown.</p>
          <Toggle label="Unit price (excl. VAT)" checked={!!st.a4.col_unit} onChange={(v) => setA4("col_unit", v)} />
          <Toggle label="Taxable amount" checked={!!st.a4.col_taxable} onChange={(v) => setA4("col_taxable", v)} />
          <Toggle label="VAT %" checked={!!st.a4.col_vat_pct} onChange={(v) => setA4("col_vat_pct", v)} />
          <Toggle label="VAT amount" checked={!!st.a4.col_vat} onChange={(v) => setA4("col_vat", v)} />
          <h3 className="mt-3 text-sm font-semibold">QR & footer</h3>
          <div className="flex items-center justify-between py-2 text-sm"><span>QR code position<Tag t="display" /></span>
            <div className="flex gap-1">{(["left", "right"] as const).map((p) => <Button key={p} size="sm" variant={st.a4.qr_position === p ? "default" : "outline"} onClick={() => setA4("qr_position", p)}>{p === "left" ? "Left" : "Right"}</Button>)}</div></div>
          <Toggle label="Show payment instructions" checked={!!st.a4.show_instructions} onChange={(v) => setA4("show_instructions", v)} />
          <Toggle label="Show bank details" checked={!!st.a4.show_bank} onChange={(v) => setA4("show_bank", v)} />
          <Toggle label="Show terms & conditions" checked={!!st.a4.show_terms} onChange={(v) => setA4("show_terms", v)} />
          <Toggle label="Signature area" checked={!!st.a4.show_signature} onChange={(v) => setA4("show_signature", v)} />
          <Toggle label="Stamp area" checked={!!st.a4.show_stamp} onChange={(v) => setA4("show_stamp", v)} />
          <Row label="Footer text" tag="display"><Textarea value={st.a4.footer_text ?? ""} onChange={(e) => setA4("footer_text", e.target.value)} /></Row>
        </Card>
        <Card title="Long invoices">
          <p className="text-sm">Always on: long invoices continue onto page 2, 3 and so on at normal size, with the table header repeated, "Page X of Y" at the bottom and totals kept together. This can't be turned off.</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => openPreview("normal", "view")}><Eye className="me-1 h-4 w-4" />Preview with these settings</Button>
        </Card>
      </div>
    ),
    am80: (
      <Card title="88mm invoice" desc="Current 88mm system: 80mm by AM">
        <p className="text-sm">The 88mm option on every invoice opens your existing 80mm by AM invoice, exactly as it works today. It has no settings here, and nothing about it is changed by this page.</p>
        <p className="mt-2 text-xs text-muted-foreground">To open it: Wholesale → a sale → 80mm by AM, or ZATCA → View / Print 80mm by AM.</p>
      </Card>
    ),
    notes: (
      <Card title="Credit & debit notes" desc={`Numbers: ${numPreview(st.cn_prefix, next?.cn)} / ${numPreview(st.dn_prefix, next?.dn)} (change in Invoice Numbering). Issued notes can't be edited or deleted.`}>
        <Toggle label="Allow partial credit (some lines or quantities)" checked={st.allow_partial_credit} onChange={(v) => set("allow_partial_credit", v)} tag="opt" />
        {(["credit", "debit"] as const).map((k) => {
          const key = k === "credit" ? "credit_reasons" : "debit_reasons";
          return (
            <div key={k} className="mt-3">
              <h3 className="text-sm font-semibold">{k === "credit" ? "Credit note reasons" : "Debit note reasons"}</h3>
              <div className="mt-1 flex flex-wrap gap-1">{st[key].map((r) => <span key={r} className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs">{r}<button aria-label={`Remove ${r}`} onClick={() => set(key, st[key].filter((x) => x !== r))}>×</button></span>)}</div>
              <div className="mt-2 flex gap-2"><Input placeholder="New reason" value={newReason[k]} onChange={(e) => setNewReason({ ...newReason, [k]: e.target.value })} />
                <Button size="sm" variant="outline" onClick={() => { const v = newReason[k].trim(); if (v && !st[key].includes(v)) set(key, [...st[key], v]); setNewReason({ ...newReason, [k]: "" }); }}>Add</Button></div>
              <p className="mt-1 text-xs text-muted-foreground">"Other" with a written explanation is always available.</p>
            </div>
          );
        })}
      </Card>
    ),
    payments: (
      <Card title="Payments & terms" desc="Defaults copied onto new invoices. Changing them later doesn't change issued invoices. Payment status and ZATCA status are separate — paying never marks an invoice as cleared.">
        <Row label="Default payment terms" tag="display">
          <div className="flex flex-wrap gap-1">{[[0, "Due immediately"], [7, "7 days"], [15, "15 days"], [30, "30 days"]].map(([d, l]) => <Button key={d} size="sm" variant={st.payment_terms_days === d ? "default" : "outline"} onClick={() => set("payment_terms_days", d as number)}>{l}</Button>)}
            <Input className="h-9 w-24" type="number" min={0} max={365} value={st.payment_terms_days} onChange={(e) => set("payment_terms_days", Math.min(365, Math.max(0, Number(e.target.value) || 0)))} /></div>
        </Row>
        <p className="mt-1 text-xs text-muted-foreground">Payment method comes from each sale.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <Row label="Bank name" tag="opt"><Input value={st.bank_name ?? ""} onChange={(e) => set("bank_name", e.target.value)} /></Row>
          <Row label="Account name" tag="opt"><Input value={st.bank_account_name ?? ""} onChange={(e) => set("bank_account_name", e.target.value)} /></Row>
          <Row label="IBAN" tag="opt"><Input value={st.iban ?? ""} onChange={(e) => set("iban", e.target.value.toUpperCase().replace(/\s/g, ""))} /></Row>
        </div>
        <div className="mt-2 space-y-2">
          <Row label="Payment instructions" tag="opt"><Textarea value={st.payment_instructions ?? ""} onChange={(e) => set("payment_instructions", e.target.value)} /></Row>
          <Row label="Default invoice note" tag="opt"><Textarea value={st.default_note ?? ""} onChange={(e) => set("default_note", e.target.value)} /></Row>
          <Row label="Default terms & conditions" tag="opt"><Textarea value={st.default_terms ?? ""} onChange={(e) => set("default_terms", e.target.value)} /></Row>
        </div>
      </Card>
    ),
    zatca: (
      <div className="space-y-3">
        <Card title="Submission behaviour">
          <ul className="space-y-1 text-sm">
            <li><b>Standard tax invoices & their notes:</b> ZATCA Clearance — must be cleared before they count as issued to the customer.</li>
            <li><b>Simplified tax invoices & their notes:</b> ZATCA Reporting — reported after issue.</li>
          </ul>
          <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
            <span className="text-muted-foreground">Last successful clearance</span><span>{lastOk("cleared") ? new Date(lastOk("cleared")).toLocaleString() : "—"}</span>
            <span className="text-muted-foreground">Last successful reporting</span><span>{lastOk("reported") ? new Date(lastOk("reported")).toLocaleString() : "—"}</span>
          </div>
        </Card>
        <ZatcaSettingsPanel hideSeller />
      </div>
    ),
    automation: (
      <Card title="Automation" desc="Automation never edits, deletes or re-numbers an issued document, and never hides ZATCA errors.">
        <Toggle label="Automatic ZATCA submission after issuing" checked={st.auto_submit} onChange={(v) => set("auto_submit", v)} tag="opt" />
        <p className="text-xs text-muted-foreground">Off: the file is generated, and you send it with "Generate / Submit" on the invoice. Only works once ZATCA is connected. Failed sends are not retried automatically — you retry from the invoice, so nothing is sent twice.</p>
        <Toggle label="Show failed / rejected submissions on this page" checked={st.failure_alert} onChange={(v) => set("failure_alert", v)} tag="opt" />
        <Toggle label="Certificate expiry warning (30 days before)" checked={st.cert_expiry_warning} onChange={(v) => set("cert_expiry_warning", v)} tag="opt" />
        <p className="mt-2 text-xs text-muted-foreground">Invoice date is always the moment you issue it; the supply date is the sale date.</p>
      </Card>
    ),
    permissions: (
      <Card title="Permissions & security">
        <ul className="space-y-1 text-sm">
          <li>Issue invoices, print, download XML and create credit/debit notes: staff who can open Wholesale sales.</li>
          <li>Invoice Settings, business details and the ZATCA connection: admins only.</li>
          <li>Private key and ZATCA secrets: kept on the server, never shown or sent to the browser.</li>
          <li>Issued documents, the counter and the hash chain: can't be edited, reset or deleted by anyone.</li>
        </ul>
        <Button asChild size="sm" variant="outline" className="mt-3"><Link to="/team">Manage in Team & Access</Link></Button>
      </Card>
    ),
    validation: (
      <Card title="Validation & readiness">
        <ul className="space-y-1.5">{checks.map(([l, lv, d]) => <li key={l} className="flex items-center justify-between gap-2 text-sm"><span>{l}</span><Badge level={lv}>{lv === "error" ? `Error · ${d}` : lv === "warn" ? `Warning · ${d}` : d}</Badge></li>)}</ul>
        {sellerErrors.length > 0 && <ul className="mt-3 list-disc ps-4 text-xs text-destructive">{sellerErrors.map((e) => <li key={e}>{e}</li>)}</ul>}
        {st.failure_alert && last.some((x: any) => ["failed", "rejected"].includes(x.zatca_status)) && <p className="mt-3 text-xs text-destructive">Some recent documents failed or were rejected by ZATCA. Open them from Wholesale sales to see why and retry.</p>}
        <p className="mt-3 text-xs text-muted-foreground">Errors must be fixed before issuing compliant invoices. Warnings can wait but need attention.</p>
      </Card>
    ),
    tests: (
      <Card title="Test & preview" desc="Uses sample data. Nothing here creates a real invoice or sends anything to Production.">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button variant="outline" onClick={() => openPreview("normal", "view")}><Eye className="me-1 h-4 w-4" />Preview A4 invoice</Button>
          <Button variant="outline" onClick={() => openPreview("long", "print")}><Printer className="me-1 h-4 w-4" />Test long invoice (70 lines)</Button>
          <Button variant="outline" onClick={() => openPreview("arabic", "view")}><Eye className="me-1 h-4 w-4" />Test Arabic + English</Button>
          <Button variant="outline" onClick={testXml}><FileCode2 className="me-1 h-4 w-4" />Download test XML</Button>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Compliance checks and the connection test are under ZATCA / FATOORA.</p>
      </Card>
    ),
    history: (
      <Card title="Settings history" desc="Who changed what. Secrets are never recorded.">
        {hist.length === 0 ? <p className="text-xs text-muted-foreground">No changes yet.</p> : (
          <ul className="space-y-2">{hist.map((h: any) => {
            const o = h.detail?.old ?? {}, n = h.detail?.new ?? {};
            const changed = Object.keys(n).filter((k) => JSON.stringify(o[k]) !== JSON.stringify(n[k]) && !["updated_by"].includes(k));
            return <li key={h.id} className="text-xs"><span className="text-muted-foreground">{new Date(h.created_at).toLocaleString()}</span> · <b>{h.event === "settings_changed" ? (h.status === "zatca_egs" ? "ZATCA connection" : h.status === "zatca_seller_profile" ? "Business information" : "Invoice settings") : h.event.replace(/^egs_/, "ZATCA: ").replace(/_/g, " ")}</b>{changed.length ? ` — ${changed.join(", ")}` : h.status && h.event !== "settings_changed" ? ` — ${h.status}` : ""}</li>;
          })}</ul>
        )}
      </Card>
    ),
  };

  return (
    <div className="mx-auto max-w-5xl pb-28">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur">
        <Button size="icon" variant="ghost" onClick={goBack} aria-label="Back"><ArrowLeft className="h-5 w-5" /></Button>
        <div><h1 className="text-base font-semibold leading-tight">Invoice Settings</h1><p className="text-xs text-muted-foreground">Wholesale · A4 / ZATCA invoices</p></div>
      </div>
      <div className="flex gap-2 overflow-x-auto px-3 py-2 md:hidden">
        {SECTIONS.map(([k, l]) => <button key={k} onClick={() => setSec(k)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs", sec === k ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>{l}</button>)}
      </div>
      <div className="flex gap-4 px-3 md:pt-3">
        <nav className="hidden w-52 shrink-0 md:block"><ul className="sticky top-16 space-y-0.5">
          {SECTIONS.map(([k, l]) => <li key={k}><button onClick={() => setSec(k)} className={cn("w-full rounded-lg px-3 py-2 text-start text-sm", sec === k ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>{l}</button></li>)}
        </ul></nav>
        <main className="min-w-0 flex-1 space-y-3">
          {body[sec]}
          {preview && (
            <div className="space-y-1">
              <iframe title="A4 preview" srcDoc={preview} className="h-[70vh] w-full rounded-xl border bg-background" />
              <div className="flex gap-2"><Button size="sm" onClick={() => printHtml(preview)}><Printer className="me-1 h-4 w-4" />Print</Button><Button size="sm" variant="ghost" onClick={() => setPreview("")}>Close preview</Button></div>
            </div>
          )}
        </main>
      </div>
      {dirty && (
        <div className="fixed inset-x-3 bottom-20 z-30 mx-auto flex max-w-xl items-center justify-between gap-2 rounded-2xl border bg-card p-2 shadow-lg md:bottom-4">
          <span className="ps-2 text-sm">Unsaved changes</span>
          <div className="flex gap-2"><Button size="sm" variant="ghost" onClick={reset}>Reset</Button><Button size="sm" disabled={saving} onClick={save}>{saving && <Loader2 className="me-1 h-4 w-4 animate-spin" />}Save Changes</Button></div>
        </div>
      )}
    </div>
  );
}
