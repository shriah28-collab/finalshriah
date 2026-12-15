import { handleEntryRuleError, useEntryRules } from "@/lib/entry-rules";
import { useEffect, useMemo, useRef, useState } from "react";
import { prepareUpload } from "@/lib/compress-upload";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2, ChevronDown, Download, Eye, FileText, Languages, Loader2, Paperclip, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase as sb } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { COMPANY_DIR_KEY, companyLines, searchCompanies, type DirCompany } from "@/lib/company-directory";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { FeatureHint } from "@/components/feature-hint";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import { translateSupplierName } from "@/lib/purchase-tax/translate.functions";

export const SUPPLIER_TYPES: Record<string, string> = {
  saudi_company: "Saudi Company",
  saudi_individual: "Saudi Individual Establishment",
  foreign_supplier: "Foreign Company",
  government_entity: "Government Entity",
  other: "Other",
};
export const VAT_STATUSES: Record<string, string> = {
  registered: "VAT Registered",
  not_registered: "Not VAT Registered",
  unknown: "Unknown / Not Provided",
  pending_verification: "Pending Verification",
};
export const VERIFICATION_STATUSES: Record<string, string> = {
  not_checked: "Not Checked",
  format_validated: "Format Validated",
  verification_pending: "Verification Pending",
  manually_verified: "Manually Verified",
  verification_failed: "Verification Failed",
};
const DOC_TYPES: Record<string, string> = {
  vat_certificate: "VAT Registration Certificate",
  cr_certificate: "Commercial Registration Certificate",
  supporting: "Supporting Document",
};

/** Saudi VAT Registration Number format check: 15 digits, expected to start and end with 3. Format check only — not official ZATCA verification. */
export function saudiVatFormat(v: string): { ok: boolean; warning?: string; error?: string } {
  const d = v.replace(/\s/g, "");
  if (!d) return { ok: true };
  if (!/^\d+$/.test(d)) return { ok: false, error: "VAT number must contain digits only." };
  if (d.length !== 15) return { ok: false, error: `Saudi VAT numbers are 15 digits — this has ${d.length}.` };
  if (d[0] !== "3" || d[14] !== "3") return { ok: true, warning: "Saudi VAT numbers usually start and end with 3. Please double-check." };
  return { ok: true };
}
/** Saudi CR numbers are 10 digits. Other formats are allowed with a warning. */
export function saudiCrFormat(v: string): { ok: boolean; warning?: string; error?: string } {
  const d = v.replace(/\s/g, "");
  if (!d) return { ok: true };
  if (!/^\d+$/.test(d)) return { ok: false, error: "CR number must contain digits only." };
  if (d.length !== 10) return { ok: true, warning: `Saudi CR numbers are usually 10 digits — this has ${d.length}.` };
  return { ok: true };
}
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type SupplierRow = {
  id: string; name: string; code: string | null; phone: string | null; description: string | null;
  is_active: boolean; vat_number?: string | null; legal_name?: string | null; arabic_name?: string | null;
  supplier_type?: string | null; vat_status?: string | null; cr_number?: string | null;
  country?: string | null; building_number?: string | null; street_name?: string | null; district?: string | null;
  city?: string | null; postal_code?: string | null; additional_number?: string | null; full_address?: string | null;
  contact_person?: string | null; mobile_number?: string | null; whatsapp_number?: string | null;
  email?: string | null; website?: string | null;
  verification_status?: string | null; verified_by?: string | null; verified_at?: string | null; verification_notes?: string | null;
};

export type SupplierPrefill = Partial<Form>;
type Form = {
  code: string; legal_name: string; arabic_name: string; supplier_type: string; vat_status: string;
  vat_number: string; cr_number: string;
  country: string; building_number: string; street_name: string; district: string; city: string;
  postal_code: string; additional_number: string; full_address: string;
  contact_person: string; mobile_number: string; whatsapp_number: string; email: string; website: string;
  verification_status: string; verification_notes: string; is_active: boolean; description: string;
};
const EMPTY: Form = {
  code: "", legal_name: "", arabic_name: "", supplier_type: "saudi_company", vat_status: "registered",
  vat_number: "", cr_number: "",
  country: "Saudi Arabia", building_number: "", street_name: "", district: "", city: "",
  postal_code: "", additional_number: "", full_address: "",
  contact_person: "", mobile_number: "", whatsapp_number: "", email: "", website: "",
  verification_status: "not_checked", verification_notes: "", is_active: true, description: "",
};

const inputCls = "h-11 w-full rounded-xl border border-input bg-background px-3 text-sm";
const cardCls = "rounded-2xl border border-border/60 bg-card p-4 shadow-sm space-y-3";

export function supplierVatStatus(value?: SupplierRow | null) {
  return value ? value.vat_status ?? "unknown" : EMPTY.vat_status;
}

export function supplierVatError(status: string, number: string, isSaudi: boolean) {
  const vat = number.trim();
  if (status === "registered" && !vat) return "VAT number is required for a VAT Registered company.";
  return vat && isSaudi ? saudiVatFormat(vat).error : undefined;
}

function SupplierSection({ id, title, hint, openSection, onOpenChange, children }: {
  id: string; title: string; hint: string; openSection: string; onOpenChange: (section: string) => void; children: React.ReactNode;
}) {
  const open = openSection === id;
  return (
    <Collapsible open={open} onOpenChange={(expanded) => onOpenChange(expanded ? id : "")}>
      <section className={cn(cardCls, "space-y-0")}>
        <div className="flex items-center gap-1">
          <CollapsibleTrigger asChild>
            <Button type="button" variant="ghost" className="h-auto min-h-11 min-w-0 flex-1 justify-between p-0 text-sm font-bold hover:bg-transparent">
              {title}<ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} />
            </Button>
          </CollapsibleTrigger>
          <FeatureHint id={hint} />
        </div>
        <CollapsibleContent forceMount className="grid transition-[grid-template-rows] duration-200 data-[state=closed]:grid-rows-[0fr] data-[state=open]:grid-rows-[1fr] motion-reduce:transition-none">
          <div className="min-h-0 overflow-hidden" inert={!open} aria-hidden={!open}>
            <div className="space-y-3 pt-3">{children}</div>
          </div>
        </CollapsibleContent>
      </section>
    </Collapsible>
  );
}

function F({ label, hint, required, error, children }: { label: string; hint?: string; required?: boolean; error?: string | null; children: React.ReactNode }) {
  const fieldId = `supplier-${label.toLowerCase().replace(/\s+/g, "-")}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId} className="flex items-center gap-1 text-xs font-semibold">{label}{required && <span className="text-destructive">*</span>}{hint && <FeatureHint id={hint} />}</Label>
      <div data-supplier-field={label} ref={(node) => {
        const control = node?.querySelector("input, select, textarea");
        if (control) {
          control.id = fieldId;
          control.setAttribute("aria-invalid", String(!!error));
          control.setAttribute("aria-required", String(!!required));
          if (error) control.setAttribute("aria-describedby", `${fieldId}-error`);
          else control.removeAttribute("aria-describedby");
        }
      }}>{children}</div>
      {error && <p id={`${fieldId}-error`} className="text-xs text-destructive">{error}</p>}
    </div>
  );
}

/** Live duplicate supplier detection across short name, legal name, Arabic name, VAT and CR numbers. */
function useDuplicates(f: Form, selfId?: string) {
  const [matches, setMatches] = useState<{ row: any; fields: string[] }[]>([]);
  const key = [f.code, f.legal_name, f.arabic_name, f.vat_number, f.cr_number].map((s) => s.trim().toLowerCase()).join("|");
  useEffect(() => {
    const t = setTimeout(async () => {
      const probes: { col: string; val: string; label: string }[] = [
        { col: "code", val: f.code.trim(), label: "Short Name" },
        { col: "name", val: f.legal_name.trim(), label: "Legal Name" },
        { col: "arabic_name", val: f.arabic_name.trim(), label: "Arabic Name" },
        { col: "vat_number", val: f.vat_number.trim(), label: "VAT Number" },
        { col: "cr_number", val: f.cr_number.trim(), label: "CR Number" },
      ].filter((p) => p.val.length >= 2);
      if (!probes.length) return setMatches([]);
      const or = probes.map((p) => `${p.col}.ilike.${p.val.replace(/[%,]/g, "")}`).join(",");
      const { data } = await sb.from("purchaser_companies").select("id,name,code,vat_number,cr_number,arabic_name").or(or).limit(8);
      const rows = (data ?? []).filter((r: any) => r.id !== selfId);
      setMatches(rows.map((r: any) => ({
        row: r,
        fields: probes.filter((p) => String(r[p.col === "name" ? "name" : p.col] ?? "").trim().toLowerCase() === p.val.toLowerCase()).map((p) => p.label),
      })).filter((m) => m.fields.length));
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, selfId]);
  return matches;
}

/** As you type a name, lists existing companies whose name contains those letters (Short Name on top, English name below). */
function NameMatches({ field, value, selfId, onOpen }: { field: "code" | "name" | "arabic_name"; value: string; selfId?: string; onOpen?: (id: string) => void }) {
  const [rows, setRows] = useState<DirCompany[]>([]);
  const q = value.trim();
  useEffect(() => {
    if (!q) { setRows([]); return; }
    const t = setTimeout(() => { searchCompanies(q, field).then((r) => setRows(r.filter((x) => x.id !== selfId))).catch(() => setRows([])); }, 250);
    return () => clearTimeout(t);
  }, [q, field, selfId]);
  if (!q || !rows.length) return null;
  const exact = rows.some((r) => [r.code, r.name, r.arabic_name].some((v) => (v ?? "").trim().toLowerCase() === q.toLowerCase()));
  return (
    <div className={cn("mt-1.5 rounded-xl border p-1.5", exact ? "border-destructive/40 bg-destructive/5" : "border-amber-300/60 bg-amber-50/60 dark:bg-amber-500/10")}>
      <p className={cn("px-1 pb-1 text-[11px] font-semibold", exact ? "text-destructive" : "text-amber-700 dark:text-amber-400")}>{exact ? "This name already exists" : `Existing companies with “${q}”`}</p>
      <div className="max-h-40 space-y-0.5 overflow-y-auto">
        {rows.map((r) => { const l = companyLines(r); return (
          <div key={r.id} className="flex items-center gap-2 rounded-lg bg-background/70 px-2 py-1">
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-semibold">{l.top}</span>{l.sub && <span className="block truncate text-[10.5px] text-muted-foreground">{l.sub}</span>}</span>
            {!r.is_active && <span className="text-[10px] text-muted-foreground">inactive</span>}
            {onOpen && <Button type="button" size="sm" variant="outline" className="h-6 rounded-lg px-2 text-[10px]" onClick={() => onOpen(r.id)}>Open</Button>}
          </div>
        ); })}
      </div>
    </div>
  );
}

export function SupplierFormDialog({ value, onClose, onOpenExisting, onSaved, prefill }: {
  value: SupplierRow | "new" | null;
  onClose: () => void;
  onOpenExisting?: (row: SupplierRow) => void;
  /** Called with the saved company's English name (used to fill the picker). */
  onSaved?: (name: string) => void;
  /** New company only: values to start with (e.g. read from a scanned invoice). */
  prefill?: SupplierPrefill;
}) {
  const erRulesRev = useEntryRules();
  const isAdminRev = !!erRulesRev.isAdminUser;
  const needsRev = erRulesRev.rules.modules.purchase_tax.sup_needs_approval === true;
  const isNew = value === "new";
  const [reason, setReason] = useState("");
  const c = value && value !== "new" ? value : null;
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [form, setForm] = useState<Form>(EMPTY);
  const [initial, setInitial] = useState<Form>(EMPTY);
  const [saving, setSaving] = useState(false);
  const [translating, setTranslating] = useState<"ar" | "en" | null>(null);
  const [openSection, setOpenSection] = useState("business");
  const dialogRef = useRef<HTMLDivElement>(null);
  const [key, setKey] = useState<string | null>(null);
  const k = isNew ? "new" : c?.id ?? null;
  if (k !== key) {
    setKey(k);
    const base: Form = c ? {
      code: c.code ?? "", legal_name: c.legal_name ?? c.name ?? "", arabic_name: c.arabic_name ?? "",
      supplier_type: c.supplier_type ?? "saudi_company", vat_status: supplierVatStatus(c),
      vat_number: c.vat_number ?? "", cr_number: c.cr_number ?? "",
      country: c.country ?? "Saudi Arabia", building_number: c.building_number ?? "", street_name: c.street_name ?? "",
      district: c.district ?? "", city: c.city ?? "", postal_code: c.postal_code ?? "",
      additional_number: c.additional_number ?? "", full_address: c.full_address ?? "",
      contact_person: c.contact_person ?? "", mobile_number: c.mobile_number ?? c.phone ?? "",
      whatsapp_number: c.whatsapp_number ?? "", email: c.email ?? "", website: c.website ?? "",
      verification_status: c.verification_status ?? "not_checked", verification_notes: c.verification_notes ?? "",
      is_active: c.is_active ?? true, description: c.description ?? "",
    } : { ...EMPTY, ...(prefill ?? {}) };
    setForm(base); setInitial(base); setOpenSection("business");
  }
  const dirty = JSON.stringify(form) !== JSON.stringify(initial);
  const set = <K extends keyof Form>(kk: K, v: Form[K]) => setForm((p) => ({ ...p, [kk]: v }));
  const isSaudi = form.supplier_type !== "foreign_supplier";
  const dupes = useDuplicates(form, c?.id);

  // Validation
  const errors = useMemo(() => {
    const e: Partial<Record<keyof Form, string>> = {};
    if (!form.code.trim()) e.code = "Short name is required.";
    if (!form.legal_name.trim()) e.legal_name = "English legal name is required.";
    if (!form.supplier_type) e.supplier_type = "Choose a company type.";
    if (!form.vat_status) e.vat_status = "Choose a VAT status.";
    const vatError = supplierVatError(form.vat_status, form.vat_number, isSaudi);
    if (vatError) e.vat_number = vatError;
    const cr = form.cr_number.trim();
    if (cr) { const r = saudiCrFormat(cr); if (r.error) e.cr_number = r.error; }
    if (form.email.trim() && !EMAIL_RE.test(form.email.trim())) e.email = "Enter a valid email address.";
    return e;
  }, [form, isSaudi]);
  const warnings = useMemo(() => {
    const w: Partial<Record<keyof Form, string>> = {};
    const vat = form.vat_number.trim();
    if (vat && isSaudi && !errors.vat_number) { const r = saudiVatFormat(vat); if (r.warning) w.vat_number = r.warning; }
    const cr = form.cr_number.trim();
    if (cr && isSaudi && !errors.cr_number) { const r = saudiCrFormat(cr); if (r.warning) w.cr_number = r.warning; }
    if (isSaudi && form.postal_code.trim() && !/^\d{5}$/.test(form.postal_code.trim())) w.postal_code = "Saudi postal codes are 5 digits.";
    return w;
  }, [form, isSaudi, errors]);

  async function translate(target: "ar" | "en") {
    const source = target === "ar" ? form.legal_name : form.arabic_name;
    if (!source.trim()) return toast.error(target === "ar" ? "Enter the English legal name first." : "Enter the Arabic legal name first.");
    const targetVal = target === "ar" ? form.arabic_name : form.legal_name;
    if (targetVal.trim()) {
      const ok = await confirm({ title: "Replace existing name?", description: "The translated name will replace what is currently written in the target field.", confirmText: "Replace", tone: "warning" });
      if (!ok) return;
    }
    setTranslating(target);
    try {
      const { translation } = await translateSupplierName({ data: { text: source.trim(), target } });
      set(target === "ar" ? "arabic_name" : "legal_name", translation);
      toast.success("Translation added — please review it before saving.");
    } catch (e: any) {
      toast.error(e?.message ?? "Translation service is unavailable right now.");
    } finally { setTranslating(null); }
  }

  async function save(addAnother: boolean) {
    const firstError = Object.entries(errors)[0];
    if (firstError) {
      const [field, message] = firstError;
      const labels: Record<string, string> = { code: "Short Name", legal_name: "English Legal Name", supplier_type: "Company Type", vat_status: "VAT Status", vat_number: "VAT Number", cr_number: "CR Number", email: "Email Address" };
      setOpenSection(field === "email" ? "contact" : "business");
      requestAnimationFrame(() => {
        const control = dialogRef.current?.querySelector<HTMLElement>(`[data-supplier-field="${labels[field]}"] input, [data-supplier-field="${labels[field]}"] select`);
        control?.focus({ preventScroll: true });
        control?.scrollIntoView({ block: "center", behavior: "instant" });
      });
      return toast.error(message);
    }
    if (!isNew && !c) return;
    if (!isNew && needsRev && !isAdminRev && !reason.trim()) return toast.error("Please write the reason for this edit");
    if (dupes.length && isNew) {
      const ok = await confirm({
        title: "Possible duplicate company",
        description: `${dupes.map((d) => d.row.name).slice(0, 3).join(", ")} already match on ${[...new Set(dupes.flatMap((d) => d.fields))].join(", ")}. Save anyway?`,
        confirmText: "Save Anyway", tone: "warning",
      });
      if (!ok) return;
    }
    setSaving(true);
    const t = (s: string) => s.trim().replace(/\s+/g, " ") || null;
    const row: any = {
      name: form.legal_name.trim().replace(/\s+/g, " "),
      legal_name: t(form.legal_name), arabic_name: t(form.arabic_name), code: t(form.code),
      supplier_type: form.supplier_type, vat_status: form.vat_status,
      vat_number: form.vat_number.replace(/\s/g, "") || null, cr_number: form.cr_number.replace(/\s/g, "") || null,
      country: t(form.country), building_number: t(form.building_number), street_name: t(form.street_name),
      district: t(form.district), city: t(form.city), postal_code: t(form.postal_code),
      additional_number: t(form.additional_number), full_address: t(form.full_address),
      contact_person: t(form.contact_person), mobile_number: t(form.mobile_number), whatsapp_number: t(form.whatsapp_number),
      email: t(form.email), website: t(form.website), phone: t(form.mobile_number),
      verification_status: form.verification_status, verification_notes: t(form.verification_notes),
      description: t(form.description),
    };
    if (form.verification_status === "manually_verified" && c?.verification_status !== "manually_verified") {
      row.verified_at = new Date().toISOString();
      row.verified_by = (await sb.auth.getUser()).data.user?.id ?? null;
    }
    const res = isNew
      ? await sb.from("purchaser_companies").insert({ ...row, is_active: form.is_active })
      : await sb.from("purchaser_companies").update(!isAdminRev && needsRev ? { ...row, review_reason: reason.trim() } : row).eq("id", c?.id ?? "");
    setSaving(false);
    if (res.error) {
      if (handleEntryRuleError(res.error)) return;
      const msg = res.error.code === "23505" ? "A company with this exact name or short name already exists." : res.error.message;
      return toast.error(msg);
    }
    toast.success(!isAdminRev && needsRev ? "Saved — waiting for admin review. Entries can be added after approval." : isNew ? "Company saved" : "Company updated");
    qc.invalidateQueries({ queryKey: ["pt", "companies"] });
    qc.invalidateQueries({ queryKey: COMPANY_DIR_KEY });
    qc.invalidateQueries({ queryKey: ["price-compare-suppliers"] });
    onSaved?.(String(row.name ?? ""));
    if (addAnother) { setForm(EMPTY); setInitial(EMPTY); setKey("new"); setOpenSection("business"); }
    else onClose();
  }

  // "Open" on a matching company: load its full record and show it in this form (only where Purchase Tax opens companies).
  const openById = onOpenExisting ? async (id: string) => {
    const { data } = await sb.from("purchaser_companies").select("*").eq("id", id).maybeSingle();
    if (data) onOpenExisting(data as any); else toast.error("You can't open this company");
  } : undefined;

  async function tryClose() {
    if (dirty) {
      const ok = await confirm({ title: "Discard unsaved changes?", description: "You have unsaved changes in this company form.", confirmText: "Discard", tone: "warning" });
      if (!ok) return;
    }
    onClose();
  }

  const TranslateBtn = ({ target, hint }: { target: "ar" | "en"; hint: string }) => (
    <div className="flex shrink-0 items-center gap-1">
      <Button type="button" variant="outline" size="sm" aria-label={target === "ar" ? "Translate English name to Arabic" : "Translate Arabic name to English"} title={target === "ar" ? "Translate English name to Arabic" : "Translate Arabic name to English"} className="h-11 min-w-11 shrink-0 gap-1 rounded-xl px-2 text-xs" disabled={translating !== null} onClick={() => translate(target)}>
        {translating === target ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Languages className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">Translate</span>
      </Button>
      <FeatureHint id={hint} />
    </div>
  );

  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && tryClose()}>
      <DialogContent ref={dialogRef} className="max-h-[92dvh] max-w-lg overflow-y-auto rounded-2xl p-4 sm:p-6" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><Building2 className="h-5 w-5 text-emerald-600" />{isNew ? "Add Company" : "Edit Company"}<FeatureHint id="pt.s.form" /></DialogTitle>
          <DialogDescription>Company master record for Saudi VAT recordkeeping and tax invoice verification.</DialogDescription>
        </DialogHeader>

        {/* Business Information */}
        <SupplierSection id="business" title="Business Information" hint="pt.s.business" openSection={openSection} onOpenChange={setOpenSection}>
          <F label="Short Name" required hint="pt.s.code" error={errors.code}>
            <Input className={inputCls} maxLength={40} placeholder="e.g. ALM" value={form.code} onChange={(e) => set("code", e.target.value)} />
            <NameMatches field="code" value={form.code} selfId={c?.id} onOpen={openById} />
          </F>
          <F label="English Legal Name" required hint="pt.s.legal" error={errors.legal_name}>
            <div className="flex gap-2">
              <Input className={cn(inputCls, "min-w-0 flex-1")} dir="ltr" maxLength={300} value={form.legal_name} onChange={(e) => set("legal_name", e.target.value)} />
              <TranslateBtn target="en" hint="pt.s.translate" />
            </div>
            <NameMatches field="name" value={form.legal_name} selfId={c?.id} onOpen={openById} />
          </F>
          <F label="Arabic Legal Name" hint="pt.s.arabic">
            <div className="flex gap-2">
              <Input className={cn(inputCls, "min-w-0 flex-1")} dir="rtl" maxLength={300} value={form.arabic_name} onChange={(e) => set("arabic_name", e.target.value)} />
              <TranslateBtn target="ar" hint="pt.s.translate" />
            </div>
            <NameMatches field="arabic_name" value={form.arabic_name} selfId={c?.id} onOpen={openById} />
          </F>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <F label="Company Type" required hint="pt.s.type" error={errors.supplier_type}>
              <select className={inputCls} value={form.supplier_type} onChange={(e) => { set("supplier_type", e.target.value); if (e.target.value === "foreign_supplier") set("country", ""); else if (!form.country) set("country", "Saudi Arabia"); }}>
                {Object.entries(SUPPLIER_TYPES).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}
              </select>
            </F>
            <F label="VAT Status" required hint="pt.s.vatstatus" error={errors.vat_status}>
              <select className={inputCls} value={form.vat_status} onChange={(e) => set("vat_status", e.target.value)}>
                {Object.entries(VAT_STATUSES).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}
              </select>
            </F>
          </div>
          <F label="VAT Number" required={form.vat_status === "registered"} hint="pt.s.vatno" error={errors.vat_number}>
            <Input className={inputCls} inputMode="numeric" maxLength={15} placeholder="15-digit Saudi VAT number" value={form.vat_number} onChange={(e) => set("vat_number", e.target.value.replace(/[^\d\s]/g, ""))} />
            {warnings.vat_number && <p className="text-xs text-amber-600">{warnings.vat_number}</p>}
          </F>
          <F label="CR Number" hint="pt.s.cr" error={errors.cr_number}>
            <Input className={inputCls} inputMode="numeric" maxLength={20} placeholder="Commercial Registration Number" value={form.cr_number} onChange={(e) => set("cr_number", e.target.value.replace(/[^\d\s]/g, ""))} />
            {warnings.cr_number && <p className="text-xs text-amber-600">{warnings.cr_number}</p>}
          </F>
        </SupplierSection>

        {/* Duplicate suggestions */}
        {dupes.length > 0 && (
          <div className="rounded-2xl border border-amber-300 bg-amber-50 p-3 dark:border-amber-500/40 dark:bg-amber-500/10">
            <p className="mb-1.5 text-xs font-bold text-amber-700 dark:text-amber-400">Possible duplicate companies<FeatureHint id="pt.s.dupes" /></p>
            <div className="space-y-1">
              {dupes.slice(0, 4).map((d) => (
                <div key={d.row.id} className="flex items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{d.row.code || d.row.name}</span>{d.row.code && <span className="block truncate text-[10.5px] text-muted-foreground">{d.row.name}</span>}</span>
                  <span className="shrink-0 text-amber-700/80 dark:text-amber-400/80">{d.fields.join(", ")}</span>
                  {onOpenExisting && <Button type="button" size="sm" variant="outline" className="h-6 rounded-lg px-2 text-[10px]" onClick={() => onOpenExisting(d.row)}>Open</Button>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Business Address */}
        <SupplierSection id="address" title="Business Address" hint="pt.s.address" openSection={openSection} onOpenChange={setOpenSection}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <F label="Country" hint="pt.s.country"><Input className={inputCls} maxLength={80} value={form.country} onChange={(e) => set("country", e.target.value)} /></F>
            <F label="City" hint="pt.s.city"><Input className={inputCls} maxLength={120} value={form.city} onChange={(e) => set("city", e.target.value)} /></F>
            <F label="Building Number" hint="pt.s.building"><Input className={inputCls} maxLength={40} inputMode="numeric" value={form.building_number} onChange={(e) => set("building_number", e.target.value)} /></F>
            <F label="Street Name" hint="pt.s.street"><Input className={inputCls} maxLength={160} value={form.street_name} onChange={(e) => set("street_name", e.target.value)} /></F>
            <F label="District" hint="pt.s.district"><Input className={inputCls} maxLength={120} value={form.district} onChange={(e) => set("district", e.target.value)} /></F>
            <F label="Postal Code" hint="pt.s.postal"><Input className={inputCls} maxLength={20} inputMode="numeric" value={form.postal_code} onChange={(e) => set("postal_code", e.target.value)} />
              {warnings.postal_code && <p className="text-xs text-amber-600">{warnings.postal_code}</p>}</F>
            <F label="Additional Number" hint="pt.s.additional"><Input className={inputCls} maxLength={40} inputMode="numeric" value={form.additional_number} onChange={(e) => set("additional_number", e.target.value)} /></F>
          </div>
          <F label="Full Business Address" hint="pt.s.fulladdr"><Textarea rows={2} maxLength={500} className="rounded-xl" value={form.full_address} onChange={(e) => set("full_address", e.target.value)} /></F>
        </SupplierSection>

        {/* Contact Information */}
        <SupplierSection id="contact" title="Contact Information" hint="pt.s.contact" openSection={openSection} onOpenChange={setOpenSection}>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <F label="Contact Person" hint="pt.s.person"><Input className={inputCls} maxLength={160} value={form.contact_person} onChange={(e) => set("contact_person", e.target.value)} /></F>
            <F label="Mobile Number" hint="pt.s.mobile"><Input className={inputCls} inputMode="tel" maxLength={40} placeholder="+966 5x xxx xxxx" value={form.mobile_number} onChange={(e) => set("mobile_number", e.target.value)} /></F>
            <F label="WhatsApp Number" hint="pt.s.whatsapp"><Input className={inputCls} inputMode="tel" maxLength={40} placeholder="+966 5x xxx xxxx" value={form.whatsapp_number} onChange={(e) => set("whatsapp_number", e.target.value)} /></F>
            <F label="Email Address" hint="pt.s.email" error={errors.email}><Input className={inputCls} type="email" maxLength={200} value={form.email} onChange={(e) => set("email", e.target.value)} /></F>
            <F label="Website" hint="pt.s.website"><Input className={inputCls} maxLength={300} placeholder="https://…" value={form.website} onChange={(e) => set("website", e.target.value)} /></F>
          </div>
        </SupplierSection>

        {/* Tax Documents — edit mode only (needs a saved supplier) */}
        <SupplierSection id="documents" title="Tax Documents" hint="pt.s.docs" openSection={openSection} onOpenChange={setOpenSection}>
              {c ? <SupplierDocuments companyId={c.id} /> : <p className="text-xs text-muted-foreground">Save the company first, then attach VAT / CR certificates and supporting documents here.</p>}
        </SupplierSection>

        {/* Supplier Tax Verification Status */}
        <SupplierSection id="verification" title="Company Tax Verification" hint="pt.s.verification" openSection={openSection} onOpenChange={setOpenSection}>
          <F label="Verification Status" hint="pt.s.vstatus">
            <select className={inputCls} value={form.verification_status} onChange={(e) => set("verification_status", e.target.value)}>
              {Object.entries(VERIFICATION_STATUSES).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}
            </select>
          </F>
          {c?.verification_status === "manually_verified" && c.verified_at && (
            <p className="text-xs text-muted-foreground">Manually verified on {new Date(c.verified_at).toLocaleDateString()} — internal review only, not an official ZATCA verification.</p>
          )}
          <F label="Verification Notes" hint="pt.s.vnotes"><Textarea rows={2} maxLength={1000} className="rounded-xl" value={form.verification_notes} onChange={(e) => set("verification_notes", e.target.value)} /></F>
        </SupplierSection>

        {!isNew && needsRev && !isAdminRev && (
          <F label="Reason for edit *" hint="pt.s.reason"><Textarea rows={2} maxLength={300} className="rounded-xl" placeholder="Why are you changing this company?" value={reason} onChange={(e) => setReason(e.target.value)} /></F>
        )}

        {/* Actions */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button className="h-11 flex-1 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" disabled={saving} onClick={() => save(false)}>
            {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}{isNew ? "Save Company" : "Save Changes"}<FeatureHint id="pt.s.save" />
          </Button>
          {isNew && <Button variant="outline" className="h-11 rounded-xl" disabled={saving} onClick={() => save(true)}>Save & Add Another<FeatureHint id="pt.s.saveanother" /></Button>}
          <Button variant="ghost" className="h-11 rounded-xl" disabled={saving} onClick={tryClose}>Cancel</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Doc = { id: string; doc_type: string; file_path: string; file_name: string; file_size: number | null; mime_type: string | null; created_at: string };
const BUCKET = "pt-company-documents";

function SupplierDocuments({ companyId }: { companyId: string }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const fileRef = useRef<HTMLInputElement>(null);
  const [docType, setDocType] = useState("vat_certificate");
  const [replaceId, setReplaceId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: docs = [] } = useQuery<Doc[]>({
    queryKey: ["pt", "company-docs", companyId],
    queryFn: async () => {
      const { data, error } = await sb.from("pt_company_documents").select("*").eq("company_id", companyId).order("created_at", { ascending: false });
      if (error) throw error;
      return data as Doc[];
    },
  });

  async function signedUrl(path: string) {
    const { data, error } = await sb.storage.from(BUCKET).createSignedUrl(path, 600);
    if (error || !data?.signedUrl) { toast.error("Could not open the document."); return null; }
    return data.signedUrl;
  }

  async function upload(file: File) {
    if (file.size > 10 * 1024 * 1024) return toast.error("File is larger than 10 MB.");
    const okType = /pdf|image\//i.test(file.type) || /\.(pdf|png|jpe?g|webp|heic|heif)$/i.test(file.name);
    if (!okType) return toast.error("Only PDF and image files are allowed.");
    setBusy(true);
    const upF = await prepareUpload(file);
    const path = `${companyId}/${docType}/${crypto.randomUUID()}-${upF.name.replace(/[^\w.()-]/g, "_")}`;
    const up = await sb.storage.from(BUCKET).upload(path, upF);
    if (up.error) { setBusy(false); return toast.error(up.error.message); }
    if (replaceId) {
      const old = docs.find((d) => d.id === replaceId);
      const { error } = await sb.from("pt_company_documents").update({ file_path: path, file_name: file.name, file_size: file.size, mime_type: file.type || null }).eq("id", replaceId);
      if (error) toast.error(error.message); else { toast.success("Document replaced"); if (old) await sb.storage.from(BUCKET).remove([old.file_path]); }
      setReplaceId(null);
    } else {
      const { error } = await sb.from("pt_company_documents").insert({ company_id: companyId, doc_type: docType, file_path: path, file_name: file.name, file_size: file.size, mime_type: file.type || null });
      if (error) toast.error(error.message); else toast.success("Document uploaded");
    }
    setBusy(false);
    qc.invalidateQueries({ queryKey: ["pt", "company-docs", companyId] });
  }

  async function remove(d: Doc) {
    const ok = await confirm({ title: "Remove document?", description: `"${d.file_name}" will be permanently removed from this company.`, confirmText: "Remove", tone: "warning" });
    if (!ok) return;
    const { error } = await sb.from("pt_company_documents").delete().eq("id", d.id);
    if (error) return toast.error(error.message);
    await sb.storage.from(BUCKET).remove([d.file_path]);
    toast.success("Document removed");
    qc.invalidateQueries({ queryKey: ["pt", "company-docs", companyId] });
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <select className={cn(inputCls, "flex-1")} value={docType} onChange={(e) => setDocType(e.target.value)}>
          {Object.entries(DOC_TYPES).map(([k2, v]) => <option key={k2} value={k2}>{v}</option>)}
        </select>
        <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={busy} onClick={() => { setReplaceId(null); fileRef.current?.click(); }}>
          {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Upload className="mr-1 h-4 w-4" />}Upload<FeatureHint id="pt.s.upload" />
        </Button>
        <input ref={fileRef} type="file" accept="application/pdf,image/*" className="hidden" onChange={(e) => { const fl = e.target.files?.[0]; if (fl) upload(fl); e.target.value = ""; }} />
      </div>
      {replaceId && <p className="text-xs text-amber-600">Choose a file to replace the selected document. <button className="underline" onClick={() => setReplaceId(null)}>Cancel replace</button></p>}
      {!docs.length ? <p className="text-xs text-muted-foreground">No documents attached yet.</p> : (
        <div className="space-y-1.5">
          {docs.map((d) => (
            <div key={d.id} className="flex items-center gap-2 rounded-xl border border-border/50 p-2 text-xs">
              {d.mime_type?.startsWith("image/") ? <Paperclip className="h-4 w-4 shrink-0 text-muted-foreground" /> : <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />}
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{d.file_name}</p>
                <p className="text-muted-foreground">{DOC_TYPES[d.doc_type]} · {new Date(d.created_at).toLocaleDateString()}</p>
              </div>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Preview" onClick={async () => { const u = await signedUrl(d.file_path); if (u) window.open(u, "_blank"); }}><Eye className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Download" onClick={async () => { const u = await signedUrl(d.file_path); if (u) { const a = document.createElement("a"); a.href = u; a.download = d.file_name; a.click(); } }}><Download className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7" aria-label="Replace" onClick={() => { setReplaceId(d.id); fileRef.current?.click(); }}><Upload className="h-3.5 w-3.5" /></Button>
              <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" aria-label="Remove" onClick={() => remove(d)}><Trash2 className="h-3.5 w-3.5" /></Button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
