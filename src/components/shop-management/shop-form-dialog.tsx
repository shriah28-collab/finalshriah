import { useEffect, useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FeatureHint } from "@/components/feature-hint";
import { findDuplicateShops, type ShopRecord, type ShopStatus } from "@/lib/shops";
import { cn } from "@/lib/utils";
import { AlertTriangle, ImagePlus, Loader2, Store, X } from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shop: ShopRecord | null; // null = create
  shops: ShopRecord[]; // for duplicate detection
}

type FormState = {
  name: string;
  display_name: string;
  status: ShopStatus;
  vat_number: string;
  cr_number: string;
  license_number: string;
  legal_name: string;
  mobile: string;
  alt_mobile: string;
  whatsapp: string;
  email: string;
  country: string;
  city: string;
  region: string;
  district: string;
  postal_code: string;
  address: string;
  description: string;
};

const EMPTY: FormState = {
  name: "", display_name: "", status: "active",
  vat_number: "", cr_number: "", license_number: "", legal_name: "",
  mobile: "", alt_mobile: "", whatsapp: "", email: "",
  country: "Saudi Arabia", city: "", region: "", district: "", postal_code: "", address: "",
  description: "",
};

const fromShop = (s: ShopRecord): FormState => ({
  name: s.name ?? "", display_name: s.display_name ?? "", status: s.status ?? "active",
  vat_number: s.vat_number ?? "", cr_number: s.cr_number ?? "", license_number: s.license_number ?? "",
  legal_name: s.legal_name ?? "",
  mobile: s.mobile ?? "", alt_mobile: s.alt_mobile ?? "", whatsapp: s.whatsapp ?? "", email: s.email ?? "",
  country: s.country ?? "Saudi Arabia", city: s.city ?? "", region: s.region ?? "", district: s.district ?? "",
  postal_code: s.postal_code ?? "", address: s.address ?? "", description: s.description ?? "",
});

const trim = (v: string) => v.trim();

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3">
      <h3 className="flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
        {hint && <FeatureHint id={hint} />}
      </h3>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, hint, error, children, full }: { label: string; hint?: string; error?: string; children: React.ReactNode; full?: boolean }) {
  return (
    <div className={cn(full && "sm:col-span-2")}>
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
  const [form, setForm] = useState<FormState>(EMPTY);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setForm(shop ? fromShop(shop) : EMPTY);
      setErrors({});
      setLogoFile(null);
      setLogoPreview(shop?.logo_url ?? null);
    }
  }, [open, shop]);

  const set = (k: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [k]: e.target.value }));

  const duplicates = useMemo(
    () =>
      findDuplicateShops(
        shops,
        { name: form.name, vat_number: form.vat_number, cr_number: form.cr_number, mobile: form.mobile },
        shop?.id,
      ),
    [shops, form.name, form.vat_number, form.cr_number, form.mobile, shop?.id],
  );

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

  const validate = (): boolean => {
    const next: Record<string, string> = {};
    if (!trim(form.name)) next.name = "Shop Name is required.";
    if (form.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trim(form.email))) next.email = "Enter a valid email address.";
    if (form.vat_number && !/^\d{15}$/.test(trim(form.vat_number))) next.vat_number = "Saudi VAT numbers are 15 digits.";
    if (form.cr_number && !/^\d{10}$/.test(trim(form.cr_number))) next.cr_number = "CR numbers are 10 digits.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const uploadLogo = async (shopId: string): Promise<string | null | undefined> => {
    if (!logoFile) return undefined; // unchanged
    const ext = logoFile.name.split(".").pop()?.toLowerCase() || "png";
    const path = `${shopId}/logo-${Date.now()}.${ext}`;
    const { error } = await supabase.storage.from("shop-logos").upload(path, logoFile, { upsert: true });
    if (error) throw error;
    const { data } = await supabase.storage.from("shop-logos").createSignedUrl(path, 60 * 60 * 24 * 365);
    // Store the object path; the UI signs URLs on display.
    return path;
  };

  const save = async () => {
    if (!user || busy) return;
    if (!validate()) {
      toast.error("Please fix the highlighted fields.");
      return;
    }
    setBusy(true);
    try {
      const payload = {
        name: trim(form.name),
        display_name: trim(form.display_name) || null,
        status: form.status,
        vat_number: trim(form.vat_number) || null,
        cr_number: trim(form.cr_number) || null,
        license_number: trim(form.license_number) || null,
        legal_name: trim(form.legal_name) || null,
        mobile: trim(form.mobile) || null,
        alt_mobile: trim(form.alt_mobile) || null,
        whatsapp: trim(form.whatsapp) || null,
        email: trim(form.email) || null,
        country: trim(form.country) || null,
        city: trim(form.city) || null,
        region: trim(form.region) || null,
        district: trim(form.district) || null,
        postal_code: trim(form.postal_code) || null,
        address: trim(form.address) || null,
        description: trim(form.description) || null,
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

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[min(680px,94vw)] flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-5 py-4">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Store className="h-4 w-4 text-primary" />
            {shop ? "Edit Shop" : "Add New Shop"}
            <FeatureHint id="sm.form" />
          </DialogTitle>
        </DialogHeader>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4">
          {/* Basic */}
          <Section title="Basic Information" hint="sm.basic">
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
                <Field label="Shop Name *" hint="sm.name" error={errors.name}>
                  <Input value={form.name} onChange={set("name")} placeholder="e.g. Azzouz" className={cn(errors.name && "border-destructive")} />
                </Field>
              </div>
              {shop?.shop_code && (
                <div className="shrink-0 text-right">
                  <Label className="text-xs">Shop Code</Label>
                  <p className="mt-1.5 rounded-md bg-muted/60 px-2 py-1.5 font-mono text-xs">{shop.shop_code}</p>
                </div>
              )}
            </div>
            <Field label="Shop Display Name" hint="sm.displayname">
              <Input value={form.display_name} onChange={set("display_name")} placeholder="Optional short name shown in the app" />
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
          </Section>

          {/* Registration */}
          <Section title="Registration & Legal" hint="sm.legal">
            <Field label="VAT Registration Number" hint="sm.vat" error={errors.vat_number}>
              <Input value={form.vat_number} onChange={set("vat_number")} inputMode="numeric" placeholder="15-digit VAT number" className={cn(errors.vat_number && "border-destructive")} />
            </Field>
            <Field label="Commercial Registration (CR)" hint="sm.cr" error={errors.cr_number}>
              <Input value={form.cr_number} onChange={set("cr_number")} inputMode="numeric" placeholder="10-digit CR number" className={cn(errors.cr_number && "border-destructive")} />
            </Field>
            <Field label="Business License Number">
              <Input value={form.license_number} onChange={set("license_number")} placeholder="Optional" />
            </Field>
            <Field label="Legal Business Name">
              <Input value={form.legal_name} onChange={set("legal_name")} placeholder="Optional registered name" />
            </Field>
          </Section>

          {/* Contact */}
          <Section title="Contact" hint="sm.contact">
            <Field label="Primary Mobile Number" hint="sm.mobile">
              <Input value={form.mobile} onChange={set("mobile")} inputMode="tel" placeholder="05xxxxxxxx" />
            </Field>
            <Field label="Alternative Mobile Number">
              <Input value={form.alt_mobile} onChange={set("alt_mobile")} inputMode="tel" placeholder="Optional" />
            </Field>
            <Field label="WhatsApp Number">
              <Input value={form.whatsapp} onChange={set("whatsapp")} inputMode="tel" placeholder="Optional" />
            </Field>
            <Field label="Email Address" error={errors.email}>
              <Input value={form.email} onChange={set("email")} inputMode="email" placeholder="Optional" className={cn(errors.email && "border-destructive")} />
            </Field>
          </Section>

          {/* Address */}
          <Section title="Address" hint="sm.address">
            <Field label="Country">
              <Input value={form.country} onChange={set("country")} />
            </Field>
            <Field label="City">
              <Input value={form.city} onChange={set("city")} />
            </Field>
            <Field label="Region / Province">
              <Input value={form.region} onChange={set("region")} />
            </Field>
            <Field label="District">
              <Input value={form.district} onChange={set("district")} placeholder="Optional" />
            </Field>
            <Field label="Postal Code">
              <Input value={form.postal_code} onChange={set("postal_code")} inputMode="numeric" placeholder="Optional" />
            </Field>
            <Field label="Full Shop Address" full>
              <Textarea value={form.address} onChange={set("address")} rows={2} placeholder="Street, building, landmark…" />
            </Field>
          </Section>

          {/* Additional */}
          <Section title="Additional" hint="sm.notes">
            <Field label="Shop Description / Notes" full>
              <Textarea value={form.description} onChange={set("description")} rows={2} placeholder="Optional internal notes" />
            </Field>
          </Section>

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

        <div className="flex items-center justify-end gap-2 border-t border-border/50 px-5 py-3">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={busy}>
            <X className="mr-1 h-4 w-4" /> Cancel
          </Button>
          <Button onClick={save} disabled={busy} className="min-w-28">
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
            {shop ? "Save Changes" : "Create Shop"}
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
