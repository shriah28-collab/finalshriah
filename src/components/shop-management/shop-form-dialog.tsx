import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FeatureHint } from "@/components/feature-hint";
import { findDuplicateShops, type ShopRecord, type ShopStatus } from "@/lib/shops";
import { cn } from "@/lib/utils";
import {
  AlertTriangle, BadgeCheck, Building2, ChevronDown, Contact, FileText,
  ImagePlus, Info, Loader2, MapPin, Store, X,
} from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shop: ShopRecord | null; // null = create
  shops: ShopRecord[]; // for duplicate detection
}

type FormState = {
  // Identity
  name: string; display_name: string; name_en: string; name_ar: string;
  legal_name: string; legal_name_ar: string; status: ShopStatus;
  opening_cash: string; opening_credit: string; shop_type: "full_erp" | "simple_cash";
  // Legal & registration
  vat_number: string; cr_number: string; license_number: string;
  unified_number: string; reg_identifier: string; reg_expiry: string;
  // Contact
  mobile: string; alt_mobile: string; landline: string; whatsapp: string; email: string; website: string;
  // National address
  country: string; region: string; city: string; district: string;
  street_en: string; street_ar: string; building_number: string; additional_number: string;
  postal_code: string; short_address: string; address: string; address_ar: string;
  // Branding & invoice
  invoice_name_en: string; invoice_name_ar: string; invoice_contact: string;
  invoice_address_en: string; invoice_address_ar: string; invoice_notes: string;
  // Additional
  description: string; internal_notes: string;
};

const EMPTY: FormState = {
  name: "", display_name: "", name_en: "", name_ar: "", legal_name: "", legal_name_ar: "", status: "active", opening_cash: "0", opening_credit: "0", shop_type: "full_erp",
  vat_number: "", cr_number: "", license_number: "", unified_number: "", reg_identifier: "", reg_expiry: "",
  mobile: "", alt_mobile: "", landline: "", whatsapp: "", email: "", website: "",
  country: "Saudi Arabia", region: "", city: "", district: "",
  street_en: "", street_ar: "", building_number: "", additional_number: "",
  postal_code: "", short_address: "", address: "", address_ar: "",
  invoice_name_en: "", invoice_name_ar: "", invoice_contact: "",
  invoice_address_en: "", invoice_address_ar: "", invoice_notes: "",
  description: "", internal_notes: "",
};

const fromShop = (s: ShopRecord): FormState => ({
  name: s.name ?? "", display_name: s.display_name ?? "",
  name_en: s.name_en ?? "", name_ar: s.name_ar ?? "",
  legal_name: s.legal_name ?? "", legal_name_ar: s.legal_name_ar ?? "",
  status: s.status ?? "active",
  opening_cash: String(s.opening_cash ?? 0), opening_credit: String((s as any).opening_credit ?? 0), shop_type: s.shop_type ?? "full_erp",
  vat_number: s.vat_number ?? "", cr_number: s.cr_number ?? "", license_number: s.license_number ?? "",
  unified_number: s.unified_number ?? "", reg_identifier: s.reg_identifier ?? "", reg_expiry: s.reg_expiry ?? "",
  mobile: s.mobile ?? "", alt_mobile: s.alt_mobile ?? "", landline: s.landline ?? "",
  whatsapp: s.whatsapp ?? "", email: s.email ?? "", website: s.website ?? "",
  country: s.country ?? "Saudi Arabia", region: s.region ?? "", city: s.city ?? "", district: s.district ?? "",
  street_en: s.street_en ?? "", street_ar: s.street_ar ?? "",
  building_number: s.building_number ?? "", additional_number: s.additional_number ?? "",
  postal_code: s.postal_code ?? "", short_address: s.short_address ?? "",
  address: s.address ?? "", address_ar: s.address_ar ?? "",
  invoice_name_en: s.invoice_name_en ?? "", invoice_name_ar: s.invoice_name_ar ?? "",
  invoice_contact: s.invoice_contact ?? "",
  invoice_address_en: s.invoice_address_en ?? "", invoice_address_ar: s.invoice_address_ar ?? "",
  invoice_notes: s.invoice_notes ?? "",
  description: s.description ?? "", internal_notes: s.internal_notes ?? "",
});

const trim = (v: string) => v.trim();
const nullable = (v: string) => trim(v) || null;

type SectionId = "identity" | "legal" | "contact" | "address" | "branding" | "additional";

const SECTIONS: { id: SectionId; title: string; desc: string; icon: React.ReactNode; hint?: string }[] = [
  { id: "identity", title: "Shop Identity", desc: "Names, logo and status", icon: <Store className="h-4 w-4" />, hint: "sm.basic" },
  { id: "legal", title: "Legal & Registration", desc: "VAT, CR and official numbers", icon: <BadgeCheck className="h-4 w-4" />, hint: "sm.legal" },
  { id: "contact", title: "Contact Information", desc: "Phone, WhatsApp, email and website", icon: <Contact className="h-4 w-4" />, hint: "sm.contact" },
  { id: "address", title: "National Address", desc: "Location and street details", icon: <MapPin className="h-4 w-4" />, hint: "sm.address" },
  { id: "branding", title: "Branding & Invoice", desc: "Optional invoice display overrides", icon: <FileText className="h-4 w-4" />, hint: "sm.branding" },
  { id: "additional", title: "Additional Details", desc: "Notes and record information", icon: <Info className="h-4 w-4" />, hint: "sm.notes" },
];

/** Which section owns each validatable field — used for error badges and auto-scroll. */
const FIELD_SECTION: Record<string, SectionId> = {
  name: "identity",
  vat_number: "legal", cr_number: "legal",
  email: "contact", website: "contact",
};

function Field({ label, hint, error, children, full, rtl }: {
  label: string; hint?: string; error?: string; children: React.ReactNode; full?: boolean; rtl?: boolean;
}) {
  return (
    <div className={cn(full && "sm:col-span-2")} dir={rtl ? "rtl" : undefined}>
      <Label className="flex items-center gap-1 text-xs">
        {label}
        {hint && <FeatureHint id={hint} />}
      </Label>
      <div className="mt-1.5">{children}</div>
      {error && <p className="mt-1 text-[11px] font-medium text-destructive">{error}</p>}
    </div>
  );
}

export function ShopFormDialog({ open, onOpenChange, shop, shops }: Props) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [form, setForm] = useState<FormState>(EMPTY);
  const [initial, setInitial] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openSection, setOpenSection] = useState<SectionId | null>("identity");
  const fileRef = useRef<HTMLInputElement>(null);
  const sectionRefs = useRef<Partial<Record<SectionId, HTMLDivElement | null>>>({});

  useEffect(() => {
    if (open) {
      const start = shop ? fromShop(shop) : EMPTY;
      setForm(start);
      setInitial(start);
      setErrors({});
      setLogoFile(null);
      setLogoPreview(shop?.logo_url ?? null);
      setOpenSection("identity");
    }
  }, [open, shop]);

  const dirty = useMemo(() => !!logoFile || JSON.stringify(form) !== JSON.stringify(initial), [form, initial, logoFile]);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const duplicates = useMemo(
    () =>
      findDuplicateShops(
        shops,
        { name: form.name, name_en: form.name_en, name_ar: form.name_ar, vat_number: form.vat_number, cr_number: form.cr_number, mobile: form.mobile },
        shop?.id,
      ),
    [shops, form.name, form.name_en, form.name_ar, form.vat_number, form.cr_number, form.mobile, shop?.id],
  );

  const sectionErrors = useMemo(() => {
    const map = new Map<SectionId, number>();
    for (const key of Object.keys(errors)) {
      const sec = FIELD_SECTION[key];
      if (sec) map.set(sec, (map.get(sec) ?? 0) + 1);
    }
    return map;
  }, [errors]);

  const requestClose = async () => {
    if (busy) return;
    if (dirty) {
      const ok = await confirm({
        title: "Discard unsaved changes?",
        description: "You have unsaved changes in this shop form. Closing now will lose them.",
        confirmText: "Discard changes",
        tone: "warning",
      });
      if (!ok) return;
    }
    onOpenChange(false);
  };

  const pickLogo = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) {
      toast.error("Logo must be a JPG, PNG or WebP image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Logo must be 5 MB or smaller.");
      return;
    }
    setLogoFile(file);
    setLogoPreview(URL.createObjectURL(file));
  };

  const validate = (): Record<string, string> => {
    const next: Record<string, string> = {};
    if (!trim(form.name)) next.name = "Shop Display Name is required.";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trim(form.email))) next.email = "Enter a valid email address.";
    if (form.website && !/^[^\s]+\.[^\s]{2,}$/.test(trim(form.website))) next.website = "Enter a valid website address.";
    if (form.vat_number && !/^\d{15}$/.test(trim(form.vat_number))) next.vat_number = "Saudi VAT numbers are 15 digits.";
    if (form.cr_number && !/^\d{10}$/.test(trim(form.cr_number))) next.cr_number = "CR numbers are 10 digits.";
    setErrors(next);
    return next;
  };

  const uploadLogo = async (shopId: string): Promise<string | null | undefined> => {
    if (!logoFile) return undefined; // unchanged
    const ext = logoFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = `${shopId}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("shop-logos").upload(path, logoFile, { upsert: true });
    if (error) throw error;
    // Store the object path; the UI signs URLs on display.
    return path;
  };

  const save = async () => {
    if (!user || busy) return;
    const result = validate();
    if (Object.keys(result).length > 0) {
      toast.error("Please fix the highlighted fields.");
      // Expand and scroll to the first section containing an error.
      const target = SECTIONS.find((s) => Object.keys(result).some((k) => FIELD_SECTION[k] === s.id));
      if (target) {
        setOpenSection(target.id);
        requestAnimationFrame(() => {
          sectionRefs.current[target.id]?.scrollIntoView({ behavior: "smooth", block: "start" });
        });
      }
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: trim(form.name),
        display_name: nullable(form.display_name),
        name_en: nullable(form.name_en),
        name_ar: nullable(form.name_ar),
        legal_name: nullable(form.legal_name),
        legal_name_ar: nullable(form.legal_name_ar),
        status: form.status,
        opening_cash: Number(form.opening_cash) || 0,
        opening_credit: Number(form.opening_credit) || 0,
        shop_type: form.shop_type,
        vat_number: nullable(form.vat_number),
        cr_number: nullable(form.cr_number),
        license_number: nullable(form.license_number),
        unified_number: nullable(form.unified_number),
        reg_identifier: nullable(form.reg_identifier),
        reg_expiry: nullable(form.reg_expiry),
        mobile: nullable(form.mobile),
        alt_mobile: nullable(form.alt_mobile),
        landline: nullable(form.landline),
        whatsapp: nullable(form.whatsapp),
        email: nullable(form.email),
        website: nullable(form.website),
        country: nullable(form.country),
        region: nullable(form.region),
        city: nullable(form.city),
        district: nullable(form.district),
        street_en: nullable(form.street_en),
        street_ar: nullable(form.street_ar),
        building_number: nullable(form.building_number),
        additional_number: nullable(form.additional_number),
        postal_code: nullable(form.postal_code),
        short_address: nullable(form.short_address),
        address: nullable(form.address),
        address_ar: nullable(form.address_ar),
        invoice_name_en: nullable(form.invoice_name_en),
        invoice_name_ar: nullable(form.invoice_name_ar),
        invoice_contact: nullable(form.invoice_contact),
        invoice_address_en: nullable(form.invoice_address_en),
        invoice_address_ar: nullable(form.invoice_address_ar),
        invoice_notes: nullable(form.invoice_notes),
        description: nullable(form.description),
        internal_notes: nullable(form.internal_notes),
      };
      let shopId = shop?.id;
      if (shop) {
        const logoPath = await uploadLogo(shop.id);
        const { error } = await supabase
          .from("shops")
          .update({ ...payload, ...(logoPath ? { logo_url: logoPath } : {}) })
          .eq("id", shop.id);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from("shops")
          .insert({ ...payload, created_by: user.id })
          .select("id")
          .single();
        if (error) throw error;
        shopId = data.id;
        const logoPath = await uploadLogo(data.id);
        if (logoPath) {
          const { error: upErr } = await supabase.from("shops").update({ logo_url: logoPath }).eq("id", data.id);
          if (upErr) throw upErr;
        }
      }
      toast.success(shop ? "Shop updated" : "Shop created");
      qc.invalidateQueries({ queryKey: ["shops"] });
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message ?? "Could not save the shop.");
    } finally {
      setBusy(false);
    }
  };

  const err = (k: string) => (errors[k] ? cn("border-destructive") : undefined);

  const renderSection = (id: SectionId) => {
    const meta = SECTIONS.find((s) => s.id === id)!;
    const isOpen = openSection === id;
    const errCount = sectionErrors.get(id) ?? 0;
    return (
      <div
        key={id}
        ref={(el) => { sectionRefs.current[id] = el; }}
        className={cn(
          "overflow-hidden rounded-xl border transition",
          errCount > 0 ? "border-destructive/60" : isOpen ? "border-primary/40" : "border-border/50",
        )}
      >
        <button
          type="button"
          onClick={() => setOpenSection(isOpen ? null : id)}
          aria-expanded={isOpen}
          className="flex w-full items-center gap-3 px-3.5 py-3 text-left transition hover:bg-muted/40"
        >
          <span className={cn(
            "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
            isOpen ? "bg-primary/15 text-primary" : "bg-muted/60 text-muted-foreground",
          )}>
            {meta.icon}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-sm font-semibold">
              {meta.title}
              {meta.hint && <FeatureHint id={meta.hint} />}
              {errCount > 0 && (
                <span className="ml-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-bold text-destructive-foreground">
                  {errCount}
                </span>
              )}
            </span>
            <span className="block truncate text-[11px] text-muted-foreground">{meta.desc}</span>
          </span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform", isOpen && "rotate-180")} />
        </button>
        {isOpen && (
          <div className="grid grid-cols-1 gap-3 border-t border-border/40 px-3.5 py-4 sm:grid-cols-2">
            {id === "identity" && (
              <>
                <div className="flex items-center gap-3 sm:col-span-2">
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    className="relative flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-dashed border-border bg-muted/40 text-muted-foreground transition hover:border-primary/50 hover:text-primary"
                    aria-label="Upload shop logo"
                  >
                    {logoPreview ? (
                      <LogoImage path={logoPreview} className="h-full w-full object-cover" />
                    ) : (
                      <ImagePlus className="h-5 w-5" />
                    )}
                  </button>
                  <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={pickLogo} />
                  <div className="min-w-0 flex-1">
                    <Field label="Shop Display Name *" hint="sm.name" error={errors.name}>
                      <Input value={form.name} onChange={set("name")} placeholder="e.g. Azzouz" className={err("name")} />
                    </Field>
                  </div>
                  {shop?.shop_code && (
                    <div className="shrink-0 text-right">
                      <Label className="text-xs">Shop Code</Label>
                      <p className="mt-1.5 rounded-md bg-muted/60 px-2 py-1.5 font-mono text-xs">{shop.shop_code}</p>
                    </div>
                  )}
                </div>
                <Field label="Shop English Name" hint="sm.nameen">
                  <Input value={form.name_en} onChange={set("name_en")} placeholder="Optional English name" />
                </Field>
                <Field label="Shop Arabic Name" hint="sm.namear" rtl>
                  <Input value={form.name_ar} onChange={set("name_ar")} placeholder="الاسم بالعربية (اختياري)" dir="rtl" />
                </Field>
                <Field label="Legal Business Name (English)" hint="sm.legalname">
                  <Input value={form.legal_name} onChange={set("legal_name")} placeholder="Optional registered name" />
                </Field>
                <Field label="Legal Business Name (Arabic)" rtl>
                  <Input value={form.legal_name_ar} onChange={set("legal_name_ar")} placeholder="الاسم القانوني بالعربية" dir="rtl" />
                </Field>
                <Field label="App Display Name" hint="sm.displayname">
                  <Input value={form.display_name} onChange={set("display_name")} placeholder="Optional short name shown in the app" />
                </Field>
                <Field label="Opening Cash (SAR)">
                  <Input type="number" inputMode="decimal" step="0.01" value={form.opening_cash} onChange={set("opening_cash")} placeholder="0" />
                </Field>
                <Field label="Opening Credit / Baki (SAR)">
                  <Input type="number" inputMode="decimal" step="0.01" value={form.opening_credit} onChange={set("opening_credit")} placeholder="0" />
                  <p className="mt-1 text-[11px] text-muted-foreground">Total customer baki before this shop started using the app. Credit Sale adds to it, Due Receivable reduces it. Not counted as sale.</p>
                </Field>
                <Field label="Shop Type">
                  <div className="flex gap-1.5" role="radiogroup" aria-label="Shop type">
                    {([["full_erp", "Full ERP"], ["simple_cash", "Simple Cash"]] as const).map(([v, l]) => (
                      <button key={v} type="button" role="radio" aria-checked={form.shop_type === v}
                        onClick={() => setForm((f) => ({ ...f, shop_type: v }))}
                        className={cn("flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition", form.shop_type === v ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:bg-muted")}>{l}</button>
                    ))}
                  </div>
                </Field>
                <Field label="Shop Status" hint="sm.status">
                  <div className="flex gap-1.5" role="radiogroup" aria-label="Shop status">
                    {(["active", "inactive"] as const).map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setForm((f) => ({ ...f, status: s }))}
                        className={cn(
                          "h-9 flex-1 rounded-full border px-3 text-xs font-medium capitalize transition",
                          form.status === s
                            ? s === "active"
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-amber-500 bg-amber-500 text-white"
                            : "border-border text-muted-foreground hover:border-foreground/30",
                        )}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </Field>
              </>
            )}

            {id === "legal" && (
              <>
                <Field label="VAT Registration Number" hint="sm.vat" error={errors.vat_number}>
                  <Input value={form.vat_number} onChange={set("vat_number")} inputMode="numeric" placeholder="15-digit VAT number" className={err("vat_number")} />
                </Field>
                <Field label="Commercial Registration (CR)" hint="sm.cr" error={errors.cr_number}>
                  <Input value={form.cr_number} onChange={set("cr_number")} inputMode="numeric" placeholder="10-digit CR number" className={err("cr_number")} />
                </Field>
                <Field label="Business License Number">
                  <Input value={form.license_number} onChange={set("license_number")} placeholder="Optional" />
                </Field>
                <Field label="Unified National Number" hint="sm.unified">
                  <Input value={form.unified_number} onChange={set("unified_number")} inputMode="numeric" placeholder="Optional" />
                </Field>
                <Field label="Additional Registration Identifier">
                  <Input value={form.reg_identifier} onChange={set("reg_identifier")} placeholder="Optional" />
                </Field>
                <Field label="Registration Expiry Date" hint="sm.regexpiry">
                  <Input type="date" value={form.reg_expiry} onChange={set("reg_expiry")} />
                </Field>
              </>
            )}

            {id === "contact" && (
              <>
                <Field label="Primary Mobile Number" hint="sm.mobile">
                  <Input value={form.mobile} onChange={set("mobile")} inputMode="tel" placeholder="+966 5x xxx xxxx" />
                </Field>
                <Field label="Alternative Mobile Number">
                  <Input value={form.alt_mobile} onChange={set("alt_mobile")} inputMode="tel" placeholder="Optional" />
                </Field>
                <Field label="Landline Number">
                  <Input value={form.landline} onChange={set("landline")} inputMode="tel" placeholder="Optional" />
                </Field>
                <Field label="WhatsApp Number">
                  <Input value={form.whatsapp} onChange={set("whatsapp")} inputMode="tel" placeholder="Optional" />
                </Field>
                <Field label="Email Address" error={errors.email}>
                  <Input value={form.email} onChange={set("email")} inputMode="email" placeholder="Optional" className={err("email")} />
                </Field>
                <Field label="Website URL" error={errors.website}>
                  <Input value={form.website} onChange={set("website")} inputMode="url" placeholder="https://example.com" className={err("website")} />
                </Field>
              </>
            )}

            {id === "address" && (
              <>
                <Field label="Country">
                  <Input value={form.country} onChange={set("country")} />
                </Field>
                <Field label="Region / Province">
                  <Input value={form.region} onChange={set("region")} />
                </Field>
                <Field label="City">
                  <Input value={form.city} onChange={set("city")} />
                </Field>
                <Field label="District">
                  <Input value={form.district} onChange={set("district")} placeholder="Optional" />
                </Field>
                <Field label="Street Name (English)">
                  <Input value={form.street_en} onChange={set("street_en")} placeholder="Optional" />
                </Field>
                <Field label="Street Name (Arabic)" rtl>
                  <Input value={form.street_ar} onChange={set("street_ar")} placeholder="اسم الشارع" dir="rtl" />
                </Field>
                <Field label="Building Number">
                  <Input value={form.building_number} onChange={set("building_number")} inputMode="numeric" placeholder="Optional" />
                </Field>
                <Field label="Additional Number">
                  <Input value={form.additional_number} onChange={set("additional_number")} inputMode="numeric" placeholder="Optional" />
                </Field>
                <Field label="Postal Code">
                  <Input value={form.postal_code} onChange={set("postal_code")} inputMode="numeric" placeholder="Optional" />
                </Field>
                <Field label="Short National Address" hint="sm.shortaddr">
                  <Input value={form.short_address} onChange={set("short_address")} placeholder="e.g. RARA1234" />
                </Field>
                <Field label="Full Address (English)" full>
                  <Textarea value={form.address} onChange={set("address")} rows={2} placeholder="Street, building, landmark…" />
                </Field>
                <Field label="Full Address (Arabic)" full rtl>
                  <Textarea value={form.address_ar} onChange={set("address_ar")} rows={2} placeholder="العنوان الكامل بالعربية" dir="rtl" />
                </Field>
              </>
            )}

            {id === "branding" && (
              <>
                <p className="rounded-lg bg-muted/50 px-3 py-2 text-[11px] text-muted-foreground sm:col-span-2">
                  These are optional invoice display overrides. When left empty, invoices fall back to the Shop Identity and Address information. The same Shop Logo is used for branding and invoices — no separate upload needed.
                </p>
                <Field label="Invoice Display Name (English)">
                  <Input value={form.invoice_name_en} onChange={set("invoice_name_en")} placeholder="Defaults to shop name" />
                </Field>
                <Field label="Invoice Display Name (Arabic)" rtl>
                  <Input value={form.invoice_name_ar} onChange={set("invoice_name_ar")} placeholder="اسم الفاتورة بالعربية" dir="rtl" />
                </Field>
                <Field label="Invoice Contact Number">
                  <Input value={form.invoice_contact} onChange={set("invoice_contact")} inputMode="tel" placeholder="Defaults to shop mobile" />
                </Field>
                <Field label="Invoice Address (English)" full>
                  <Textarea value={form.invoice_address_en} onChange={set("invoice_address_en")} rows={2} placeholder="Defaults to shop address" />
                </Field>
                <Field label="Invoice Address (Arabic)" full rtl>
                  <Textarea value={form.invoice_address_ar} onChange={set("invoice_address_ar")} rows={2} placeholder="عنوان الفاتورة بالعربية" dir="rtl" />
                </Field>
                <Field label="Additional Invoice Notes" full>
                  <Textarea value={form.invoice_notes} onChange={set("invoice_notes")} rows={2} placeholder="Optional notes shown on invoices" />
                </Field>
              </>
            )}

            {id === "additional" && (
              <>
                <Field label="Shop Description" full>
                  <Textarea value={form.description} onChange={set("description")} rows={2} placeholder="Optional description" />
                </Field>
                <Field label="Internal Notes" hint="sm.internal" full>
                  <Textarea value={form.internal_notes} onChange={set("internal_notes")} rows={2} placeholder="Internal only — never shown to customers" />
                </Field>
                {shop && (
                  <div className="grid grid-cols-1 gap-2 rounded-lg bg-muted/40 p-3 text-[11px] text-muted-foreground sm:col-span-2 sm:grid-cols-3">
                    <p><span className="font-medium text-foreground">Created</span><br />{new Date(shop.created_at).toLocaleString()}</p>
                    <p><span className="font-medium text-foreground">Last Updated</span><br />{new Date(shop.updated_at).toLocaleString()}</p>
                    <p><span className="font-medium text-foreground">Shop Code</span><br /><span className="font-mono">{shop.shop_code ?? "—"}</span></p>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) void requestClose(); }}>
      <DialogContent className="flex max-h-[94dvh] w-[min(760px,96vw)] flex-col gap-0 overflow-hidden p-0 max-sm:h-[100dvh] max-sm:w-screen max-sm:max-w-none max-sm:rounded-none">
        <DialogHeader className="shrink-0 border-b border-border/50 px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Building2 className="h-4 w-4 text-primary" />
            {shop ? "Edit Shop" : "Add New Shop"}
            <FeatureHint id="sm.form" />
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
          {SECTIONS.map((s) => renderSection(s.id))}

          {duplicates.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
                <AlertTriangle className="h-3.5 w-3.5" /> Possible duplicate shop
              </p>
              <ul className="mt-1.5 space-y-1 text-[11px] text-amber-800 dark:text-amber-200">
                {duplicates.map((d) => (
                  <li key={d.shop.id}>
                    <span className="font-medium">{d.shop.name}</span> ({d.shop.shop_code}) — {d.reasons.join(", ")}
                  </li>
                ))}
              </ul>
              <p className="mt-1.5 text-[10px] text-amber-700/80 dark:text-amber-300/70">
                Review before saving. Shops are never merged automatically.
              </p>
            </div>
          )}
        </div>

        <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/50 px-4 py-3 sm:px-5">
          <Button variant="ghost" onClick={() => void requestClose()} disabled={busy}>
            <X className="mr-1 h-4 w-4" /> Cancel
          </Button>
          <Button onClick={save} disabled={busy} className="h-11 min-w-36 flex-1 text-sm sm:flex-none">
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {shop ? "Update Shop" : "Save Shop"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Renders a shop logo stored as a private storage path (or a blob preview URL). */
export function LogoImage({ path, className }: { path: string; className?: string }) {
  const [url, setUrl] = useState<string | null>(path.startsWith("blob:") || path.startsWith("http") ? path : null);
  useEffect(() => {
    let alive = true;
    if (path.startsWith("blob:") || path.startsWith("http")) {
      setUrl(path);
      return;
    }
    supabase.storage
      .from("shop-logos")
      .createSignedUrl(path, 60 * 60)
      .then(({ data }) => {
        if (alive && data?.signedUrl) setUrl(data.signedUrl);
      });
    return () => {
      alive = false;
    };
  }, [path]);
  if (!url) return <Store className="h-5 w-5" />;
  return <img src={url} alt="Shop logo" className={className} />;
}
