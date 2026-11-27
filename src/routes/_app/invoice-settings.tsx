import { createFileRoute, Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { A4_COLUMNS, AM80_FIELDS, normalizeCols, invalidateSharedInvoiceSettings, type ColPref } from "@/lib/invoice-shared-settings";
import { ArrowUp, ArrowDown, Lock } from "lucide-react";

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
  ["overview", "Overview"], ["business", "Business Information"], ["footer", "Footer & Terms"], ["balance", "Customer Balance"], ["columns", "Invoice Columns"], ["numbering", "Invoice Numbering"], ["tax", "VAT & Tax"],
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
  return <span className={cn("inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium break-words text-start", level === "ok" ? "bg-primary/15 text-primary" : level === "error" ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}><Icon className="h-3 w-3 shrink-0" /><span className="min-w-0">{children}</span></span>;
}
const Tag = ({ t }: { t: "zatca" | "std" | "opt" | "display" }) => (
  <span className="ms-1 inline-block rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground">{t === "zatca" ? "Required for ZATCA" : t === "std" ? "Required for Standard invoice" : t === "opt" ? "Optional" : "Display only"}</span>
);
function Card({ title, desc, children }: { title: string; desc?: string; children: React.ReactNode }) {
  return <section className="min-w-0 max-w-full overflow-hidden rounded-2xl border bg-card p-3 sm:p-4 [overflow-wrap:anywhere]"><h2 className="font-semibold">{title}</h2>{desc && <p className="mb-3 text-xs text-muted-foreground">{desc}</p>}<div className={cn("min-w-0", desc ? "" : "mt-3")}>{children}</div></section>;
}
function Row({ label, tag, children }: { label: string; tag?: "zatca" | "std" | "opt" | "display"; children: React.ReactNode }) {
  return <label className="block min-w-0 text-xs text-muted-foreground">{label}{tag && <Tag t={tag} />}<div className="mt-1 min-w-0 text-sm text-foreground">{children}</div></label>;
}
function Toggle({ label, checked, onChange, tag = "display" }: { label: string; checked: boolean; onChange: (v: boolean) => void; tag?: any }) {
  return <div className="flex min-w-0 items-center justify-between gap-3 py-2 text-sm"><span className="min-w-0 flex-1">{label}<Tag t={tag} /></span><Switch className="shrink-0" checked={checked} onCheckedChange={onChange} /></div>;
}
/** Order-independent serialization for dirty checks (ignores bookkeeping fields). */
const IGNORE = new Set(["updated_at", "updated_by", "created_at"]);
function stable(v: any): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).filter((k) => !IGNORE.has(k) && v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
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
  const { isAdmin, hasPage, loading } = useUserAccess();
  const canManage = isAdmin || hasPage("invoice-settings" as any);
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

  // Last confirmed-saved snapshots (normalized). Dirty = draft differs from these.
  const [savedSt, setSavedSt] = useState<string | null>(null);
  const [savedSeller, setSavedSeller] = useState<string | null>(null);
  const [savedObj, setSavedObj] = useState<{ st: any; seller: any } | null>(null);
  const normSt = (raw: any) => ({ ...raw, a4_columns: normalizeCols(raw?.a4_columns, A4_COLUMNS), am80_fields: normalizeCols(raw?.am80_fields, AM80_FIELDS) });
  useEffect(() => {
    // Initialize once from loaded data; loading is never treated as a change.
    if (q.data && !st) {
      const x: any = normSt(q.data.st);
      setSt(x); setSeller(q.data.seller as any);
      setSavedSt(stable(x)); setSavedSeller(stable(q.data.seller)); setSavedObj({ st: x, seller: q.data.seller });
    }
  }, [q.data, st]);
  const dirtySt = !!st && savedSt !== null && stable(st) !== savedSt;
  const dirtySeller = !!seller && savedSeller !== null && stable(seller) !== savedSeller;
  const dirty = dirtySt || dirtySeller;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (!dirtyRef.current || current.pathname === next.pathname) return false;
      return !(await confirm({ title: "Discard unsaved changes?", description: "Your invoice setting changes have not been saved.", confirmText: "Discard Changes" }));
    },
    enableBeforeUnload: () => dirtyRef.current,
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

  if (loading || q.isLoading || !st || !seller || !q.data) return <div className="flex flex-col items-center gap-2 py-20 text-sm text-muted-foreground"><Loader2 className="h-6 w-6 animate-spin" />Loading settings…</div>;
  if (!canManage) return <div className="p-6 text-sm">You don't have permission to manage Invoice Settings. Ask an admin to grant "Manage Invoice Settings" in Rules & Permission.</div>;
  const S = st as any;
  const setK = (k: string, v: any) => setSt({ ...st, [k]: v } as any);
  const moveCol = (k: "a4_columns" | "am80_fields", i: number, d: -1 | 1) => { const a = [...S[k]] as ColPref[]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setK(k, a); };
  const toggleCol = (k: "a4_columns" | "am80_fields", key: string, on: boolean) => setK(k, (S[k] as ColPref[]).map((c) => (c.key === key ? { ...c, on } : c)));
  const emailErr = !!seller.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seller.email);
  const labelErr = !S.old_balance_label?.trim() || !S.outstanding_label?.trim() || S.old_balance_label.length > 40 || S.outstanding_label.length > 40;
  const { egs, next, hist, last } = q.data;
  const set = <K extends keyof InvoiceSettings>(k: K, v: InvoiceSettings[K]) => setSt({ ...st, [k]: v });
  const setA4 = (k: string, v: any) => setSt({ ...st, a4: { ...st.a4, [k]: v } });
  const prefixOk = (p: string) => /^[A-Za-z0-9-]{1,10}$/.test(p);
  const numPreview = (p: string, n: number) => `${p}${st.year_in_number ? new Date().getFullYear() + "-" : ""}${String(n ?? 1).padStart(st.number_digits, "0")}`;
  const numberingChanged = ["inv_prefix", "cn_prefix", "dn_prefix", "number_digits", "year_in_number"].some((k) => (st as any)[k] !== (q.data!.st as any)[k]);
  const prefixErr = ![st.inv_prefix, st.cn_prefix, st.dn_prefix].every(prefixOk) || new Set([st.inv_prefix, st.cn_prefix, st.dn_prefix]).size < 3;

  async function save() {
    if (prefixErr) return toast.error("Prefixes must be different and use only letters, numbers and dashes.");
    if (emailErr) return toast.error("Email address is not valid.");
    if (labelErr) return toast.error("Balance labels are required (max 40 characters).");
    if ((S.footer_text ?? "").length > 1000) return toast.error("Footer text is too long (max 1000 characters).");
    if (numberingChanged && !(await confirm({ title: "Change invoice numbering?", description: "Only future documents will use the new format. Issued documents keep their numbers.", confirmText: "Save numbering" }))) return;
    setSaving(true);
    try {
      // Each part updates its "last saved" snapshot only after the database confirms it.
      if (dirtySt) {
        const { updated_at, updated_by, id, ...rest } = st as any;
        const { data, error } = await (supabase as any).from("invoice_settings").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", 1).select("*").single();
        if (error) throw error;
        if (!data) throw new Error("Settings were not saved. Please try again.");
        const x = normSt(data);
        setSt(x); setSavedSt(stable(x)); setSavedObj((o) => ({ st: x, seller: o?.seller }));
      }
      if (dirtySeller) {
        const { updated_at, id, ...rest } = seller as any;
        const { data, error } = await (supabase as any).from("zatca_seller_profile").update({ ...rest, updated_at: new Date().toISOString() }).eq("id", 1).select("*").single();
        if (error) throw error;
        if (!data) throw new Error("Business details were not saved. Please try again.");
        setSeller(data); setSavedSeller(stable(data)); setSavedObj((o) => ({ st: o?.st, seller: data }));
      }
      invalidateSharedInvoiceSettings();
      toast.success("Saved — new invoices and prints (A4 and 88mm by AM) use these settings now");
      qc.invalidateQueries({ queryKey: ["invoice-settings-page"] });
      qc.invalidateQueries({ queryKey: ["invoice-settings"] });
    } catch (e) { showActionError(e); } finally { setSaving(false); }
  }
  const reset = () => { if (savedObj) { setSt(savedObj.st); setSeller(savedObj.seller); } };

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
    const rec = sampleRecord(seller, st!, kind);
    const cur = rec.totals.total / 100;
    const html = await buildA4Html(rec as any, undefined, undefined, { st: st as any, balance: { previous: 500, current: cur, outstanding: 500 + cur } });
    if (mode === "print") printHtml(html); else { setPreview(html); }
  }
  async function previewAm80() {
    const { buildInvoiceAm80Node } = await import("@/lib/invoice-am80/html");
    const items = [{ name: "7up Dubba 330ml*18", qty: 2, price: 38 }, { name: "Pepsi 250ml*30", qty: 3, price: 45 }, { name: "Nova Water 330ml*40", qty: 1, price: 19 }];
    const total = items.reduce((a, i) => a + i.qty * i.price, 0);
    const { node } = await buildInvoiceAm80Node({
      invoiceNumber: "TEST-PREVIEW", date: new Date().toLocaleDateString(), timestamp: new Date().toISOString(),
      customerName: "Test Customer", customerMobile: "0500000000", paymentMethod: "credit", items,
      subtotal: total, vat: total - total / 1.15, total, paidAmount: 0, previousDue: 500, newDue: 500 + total,
    }, undefined, { st: st as any, seller });
    const w = (node as any).__wrapper as HTMLElement | undefined;
    const html = node.outerHTML; w?.remove();
    setPreview(`<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;background:#f3f4f6;display:flex;justify-content:center;padding:12px">${html}</body></html>`);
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
        <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3">
          {([["Invoice system", "A4 invoice", "ok"], ["ZATCA environment", egs?.environment === "production" ? "Production" : egs?.environment === "simulation" ? "Simulation" : "Sandbox", "info"], ["ZATCA connection", conn[0], conn[1]], ["Business profile", sellerErrors.length ? "Incomplete" : "Complete", sellerErrors.length ? "error" : "ok"], ["A4 template", "Active", "ok"], ["Credit / Debit notes", "Ready", "ok"]] as [string, string, Level][]).map(([l, v, lv]) => (
            <div key={l} className="rounded-xl border p-3"><div className="text-xs text-muted-foreground">{l}</div><div className="mt-1"><Badge level={lv}>{v}</Badge></div></div>
          ))}
        </div>
        <Card title="Default Invoice" desc="This determines which invoice format opens from the normal Invoice / Print Invoice actions. The other format remains available manually.">
          <div className="text-xs text-muted-foreground">Current: <b className="text-foreground">{(q.data.st as any).default_format === "a4" ? "A4 Invoice" : "88mm by AM"}</b></div>
          <div role="radiogroup" className="mt-2 grid gap-2 sm:grid-cols-2">
            {([["a4", "A4 Invoice"], ["am80", "88mm by AM"]] as const).map(([v, l]) => (
              <button key={v} role="radio" aria-checked={S.default_format === v} onClick={() => setK("default_format", v)}
                className={cn("flex items-center gap-2 rounded-xl border p-3 text-start text-sm", S.default_format === v ? "border-primary bg-primary/10" : "bg-card")}>
                <span className={cn("h-4 w-4 rounded-full border-2", S.default_format === v ? "border-primary bg-primary" : "border-muted-foreground")} />{l}
              </button>))}
          </div>
        </Card>
        <Card title="Invoice system readiness">
          <ul className="space-y-1.5">{checks.map(([l, lv, d]) => <li key={l} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm"><span className="min-w-0">{l}</span><Badge level={lv}>{d}</Badge></li>)}</ul>
        </Card>
      </div>
    ),
    business: (
      <Card title="Business & seller information" desc="Used on every new invoice and in the ZATCA XML. Already issued invoices keep the details they were issued with.">
        {sellerErrors.length > 0 && <div className="mb-3 rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-xs text-destructive">Business information is incomplete. Complete the required fields before issuing a compliant invoice.<ul className="mt-1 list-disc ps-4">{sellerErrors.map((e) => <li key={e}>{e}</li>)}</ul></div>}
        <h3 className="mb-2 text-sm font-semibold">ZATCA required information</h3>
        <div className="grid gap-2 sm:grid-cols-2">{SELLER_REQ.map(([k, l]) => <Row key={k} label={l} tag="zatca"><Input value={seller[k] ?? ""} onChange={(e) => setSeller({ ...seller, [k]: k === "country" ? e.target.value.toUpperCase() : e.target.value })} /></Row>)}</div>
        <h3 className="mb-2 mt-4 text-sm font-semibold">Optional invoice display information</h3>
        <div className="grid gap-2 sm:grid-cols-2">{SELLER_OPT.map(([k, l]) => <Row key={k} label={l} tag="opt"><Input value={seller[k] ?? ""} className={cn(k === "email" && emailErr && "border-destructive")} onChange={(e) => setSeller({ ...seller, [k]: e.target.value })} /></Row>)}</div>
        {seller.logo_url && <img src={seller.logo_url} alt="Logo preview" className="mt-2 h-14 rounded border object-contain" />}
        <p className="mt-2 text-xs text-muted-foreground">Used by both the A4 invoice and 88mm by AM. Already issued A4 tax invoices keep the legal details they were issued with.</p>
        <div className="mt-2 flex gap-2"><Button size="sm" variant="outline" onClick={() => openPreview("normal", "view")}><Eye className="me-1 h-4 w-4" />Preview A4</Button><Button size="sm" variant="outline" onClick={previewAm80}><Eye className="me-1 h-4 w-4" />Preview 88mm by AM</Button></div>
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
          <p className="text-xs text-muted-foreground">Contact details, footer and product columns are set in Footer & Terms and Invoice Columns (shared with 88mm by AM).</p>
          <h3 className="mt-3 text-sm font-semibold">QR position</h3>

          <div className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0">QR code position<Tag t="display" /></span>
            <div className="flex gap-1">{(["left", "right"] as const).map((p) => <Button key={p} size="sm" variant={st.a4.qr_position === p ? "default" : "outline"} onClick={() => setA4("qr_position", p)}>{p === "left" ? "Left" : "Right"}</Button>)}</div></div>
        </Card>
        <Card title="Long invoices">
          <p className="text-sm">Always on: long invoices continue onto page 2, 3 and so on at normal size, with the table header repeated, "Page X of Y" at the bottom and totals kept together. This can't be turned off.</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => openPreview("normal", "view")}><Eye className="me-1 h-4 w-4" />Preview with these settings</Button>
        </Card>
      </div>
    ),
    am80: (
      <Card title="88mm by AM" desc="Your existing 88mm by AM receipt — same layout, now reading the shared settings.">
        <ul className="list-disc space-y-1 ps-4 text-sm">
          <li>Business name, Arabic name, address, phone, VAT and CR come from Business Information.</li>
          <li>Footer text, contact lines, bank, terms, signature and stamp come from Footer & Terms.</li>
          <li>Previous balance / total outstanding follow Customer Balance.</li>
          <li>Which product details show is set under Invoice Columns → 88mm by AM Fields.</li>
          <li>Subtotal, VAT and total use the same calculation as the A4 invoice and the ZATCA XML.</li>
        </ul>
        <Button size="sm" variant="outline" className="mt-3" onClick={previewAm80}><Eye className="me-1 h-4 w-4" />Preview 88mm by AM</Button>
      </Card>
    ),
    footer: (
      <Card title="Footer & Terms" desc="Shared content. A4 and 88mm by AM each lay it out to fit their size.">
        <Toggle label="Show footer" checked={!!S.show_footer} onChange={(v) => setK("show_footer", v)} tag="display" />
        <div className={cn(!S.show_footer && "pointer-events-none opacity-50")}>
          <Row label="Footer text" tag="display"><Textarea maxLength={1000} value={S.footer_text ?? ""} onChange={(e) => setK("footer_text", e.target.value)} /></Row>
          <Toggle label="Show phone" checked={!!S.footer_show_phone} onChange={(v) => setK("footer_show_phone", v)} />
          <Toggle label="Show email" checked={!!S.footer_show_email} onChange={(v) => setK("footer_show_email", v)} />
          <Toggle label="Show website" checked={!!S.footer_show_website} onChange={(v) => setK("footer_show_website", v)} />
          <Toggle label="Show payment instructions" checked={!!S.footer_show_instructions} onChange={(v) => setK("footer_show_instructions", v)} />
          <Toggle label="Show bank information" checked={!!S.footer_show_bank} onChange={(v) => setK("footer_show_bank", v)} />
          <Toggle label="Show terms & conditions" checked={!!S.footer_show_terms} onChange={(v) => setK("footer_show_terms", v)} />
          <Toggle label="Signature area" checked={!!S.footer_show_signature} onChange={(v) => setK("footer_show_signature", v)} />
          <Toggle label="Stamp area" checked={!!S.footer_show_stamp} onChange={(v) => setK("footer_show_stamp", v)} />
          <div className="mt-2 space-y-2">
            <Row label="Terms & conditions" tag="opt"><Textarea value={st.default_terms ?? ""} onChange={(e) => set("default_terms", e.target.value)} /></Row>
            <Row label="Payment instructions" tag="opt"><Textarea value={st.payment_instructions ?? ""} onChange={(e) => set("payment_instructions", e.target.value)} /></Row>
          </div>
          <p className="mt-1 text-xs text-muted-foreground">Bank details are under Payments & Terms. Phone / email / website come from Business Information.</p>
        </div>
        <div className="mt-3 flex gap-2"><Button size="sm" variant="outline" onClick={() => openPreview("normal", "view")}><Eye className="me-1 h-4 w-4" />Preview A4</Button><Button size="sm" variant="outline" onClick={previewAm80}><Eye className="me-1 h-4 w-4" />Preview 88mm by AM</Button></div>
      </Card>
    ),
    balance: (
      <Card title="Customer Balance" desc="Previous Balance is shown for account information only and is not included in current invoice VAT/ZATCA totals.">
        <Toggle label="Show previous balance" checked={!!S.show_old_balance} onChange={(v) => setK("show_old_balance", v)} />
        <Toggle label="Show total outstanding" checked={!!S.show_total_outstanding} onChange={(v) => setK("show_total_outstanding", v)} />
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          <Row label="Balance label"><Input maxLength={40} value={S.old_balance_label ?? ""} onChange={(e) => setK("old_balance_label", e.target.value)} className={cn(!S.old_balance_label?.trim() && "border-destructive")} /></Row>
          <Row label="Total outstanding label"><Input maxLength={40} value={S.outstanding_label ?? ""} onChange={(e) => setK("outstanding_label", e.target.value)} className={cn(!S.outstanding_label?.trim() && "border-destructive")} /></Row>
        </div>
        <div className={cn("mt-3 rounded-xl border bg-muted/40 p-3 font-mono text-sm", !S.show_old_balance && "opacity-50")}>
          <div className="flex justify-between"><span>{S.old_balance_label}</span><span>SAR 500.00</span></div>
          <div className="flex justify-between"><span>Current Invoice</span><span>SAR 250.00</span></div>
          {S.show_total_outstanding && <div className="flex justify-between font-bold"><span>{S.outstanding_label}</span><span>SAR 750.00</span></div>}
          <div className="mt-2 border-t pt-2 text-xs">Tax invoice total (ZATCA): <b>SAR 250.00</b></div>
        </div>
        <p className="mt-2 text-xs text-muted-foreground">The balance comes from the customer ledger (opening balance, sales, payments, returns and adjustments) — the same figure shown in customer due.</p>
      </Card>
    ),
    columns: (
      <div className="space-y-3">
        {([["a4_columns", "A4 Product Columns", A4_COLUMNS], ["am80_fields", "88mm by AM Fields", AM80_FIELDS]] as const).map(([k, title, cat]) => (
          <Card key={k} title={title} desc={k === "am80_fields" ? "88mm stays a compact stacked receipt; these choose which details show." : "Turn columns on/off and set their order. Hidden columns stay in the invoice data and XML."}>
            <ul className="divide-y">{(S[k] as ColPref[]).map((c, i) => {
              const def = cat.find((x) => x.key === c.key)!;
              return <li key={c.key} className="flex min-w-0 items-center justify-between gap-2 py-2 text-sm">
                <span className="flex min-w-0 flex-wrap items-center gap-2">{def.label}{def.req && <span className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-[10px]"><Lock className="h-3 w-3" />Required</span>}</span>
                <span className="flex shrink-0 items-center gap-1">
                  {k === "a4_columns" && <><Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move up" onClick={() => moveCol(k, i, -1)}><ArrowUp className="h-3.5 w-3.5" /></Button>
                  <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Move down" onClick={() => moveCol(k, i, 1)}><ArrowDown className="h-3.5 w-3.5" /></Button></>}
                  <Switch checked={c.on} disabled={!!def.req} onCheckedChange={(v) => toggleCol(k, c.key, v)} />
                </span>
              </li>;
            })}</ul>
            {k === "a4_columns" && <div className="mt-2 overflow-x-auto rounded-lg border"><table className="w-full text-xs"><thead><tr className="bg-muted">{(S.a4_columns as ColPref[]).filter((c) => c.on).map((c) => <th key={c.key} className="whitespace-nowrap px-2 py-1 text-start">{A4_COLUMNS.find((x) => x.key === c.key)?.label}</th>)}</tr></thead></table></div>}
            <Button size="sm" variant="outline" className="mt-2" onClick={() => (k === "a4_columns" ? openPreview("normal", "view") : previewAm80())}><Eye className="me-1 h-4 w-4" />Preview</Button>
          </Card>
        ))}
      </div>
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
          <li>Invoice Settings and business details: admins, and users given "Manage Invoice Settings" in Rules & Permission. Everyone else only uses the settings when printing.</li>
          <li>Private key and ZATCA secrets: kept on the server, never shown or sent to the browser.</li>
          <li>Issued documents, the counter and the hash chain: can't be edited, reset or deleted by anyone.</li>
        </ul>
        <Button asChild size="sm" variant="outline" className="mt-3"><Link to="/rules-by-ahsan">Manage in Rules & Permission</Link></Button>
      </Card>
    ),
    validation: (
      <Card title="Validation & readiness">
        <ul className="space-y-1.5">{checks.map(([l, lv, d]) => <li key={l} className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-sm"><span className="min-w-0">{l}</span><Badge level={lv}>{lv === "error" ? `Error · ${d}` : lv === "warn" ? `Warning · ${d}` : d}</Badge></li>)}</ul>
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
          <Button variant="outline" onClick={previewAm80}><Eye className="me-1 h-4 w-4" />Preview 88mm by AM</Button>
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
            return <li key={h.id} className="text-xs"><span className="text-muted-foreground">{new Date(h.created_at).toLocaleString()}</span> · <b>{h.event === "settings_changed" && Array.isArray(h.detail?.summary) && h.detail.summary.length ? h.detail.summary.join(" · ") : h.event === "settings_changed" ? (h.status === "zatca_egs" ? "ZATCA connection" : h.status === "zatca_seller_profile" ? "Business information" : "Invoice settings") : h.event.replace(/^egs_/, "ZATCA: ").replace(/_/g, " ")}</b>{changed.length ? ` — ${changed.join(", ")}` : h.status && h.event !== "settings_changed" ? ` — ${h.status}` : ""}</li>;
          })}</ul>
        )}
      </Card>
    ),
  };

  return (
    <div className="mx-auto w-full max-w-5xl overflow-x-hidden pb-28 [overflow-wrap:anywhere]">
      <div className="sticky top-0 z-20 flex items-center gap-2 border-b bg-background/95 px-3 py-2 backdrop-blur">
        <Button size="icon" variant="ghost" onClick={goBack} aria-label="Back"><ArrowLeft className="h-5 w-5" /></Button>
        <div><h1 className="text-base font-semibold leading-tight">Invoice Settings</h1><p className="text-xs text-muted-foreground">Wholesale · A4 / ZATCA invoices</p></div>
      </div>
      <div className="flex gap-2 overflow-x-auto px-3 py-2 md:hidden">
        {SECTIONS.map(([k, l]) => <button key={k} onClick={() => setSec(k)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-xs", sec === k ? "border-primary bg-primary text-primary-foreground" : "bg-card")}>{l}</button>)}
      </div>
      <div className="flex min-w-0 gap-4 px-3 md:pt-3">
        <nav className="hidden w-52 shrink-0 md:block"><ul className="sticky top-16 space-y-0.5">
          {SECTIONS.map(([k, l]) => <li key={k}><button onClick={() => setSec(k)} className={cn("w-full rounded-lg px-3 py-2 text-start text-sm", sec === k ? "bg-primary/10 font-medium text-primary" : "hover:bg-muted")}>{l}</button></li>)}
        </ul></nav>
        <main className="min-w-0 flex-1 space-y-3">
          {body[sec]}
          {preview && (
            <div className="space-y-1">
              <iframe title="A4 preview" srcDoc={preview} className="h-[70dvh] w-full rounded-xl border bg-background" />
              <div className="flex flex-wrap gap-2"><Button size="sm" onClick={() => printHtml(preview)}><Printer className="me-1 h-4 w-4" />Print</Button><Button size="sm" variant="ghost" onClick={() => setPreview("")}>Close preview</Button></div>
            </div>
          )}
        </main>
      </div>
      {dirty && (
        <div className="fixed inset-x-3 bottom-20 z-30 mx-auto flex max-w-xl items-center justify-between gap-2 rounded-2xl border bg-card p-2 shadow-lg md:bottom-4">
          <span className="ps-2 text-sm">Unsaved changes</span>
          <div className="flex shrink-0 gap-2"><Button size="sm" variant="ghost" onClick={reset}>Reset</Button><Button size="sm" disabled={saving} onClick={save}>{saving && <Loader2 className="me-1 h-4 w-4 animate-spin" />}Save Changes</Button></div>
        </div>
      )}
    </div>
  );
}
