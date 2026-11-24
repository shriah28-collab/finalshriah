import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { FeatureHint } from "@/components/feature-hint";
import { DeliveryMenManager } from "@/components/shop-delivery";
import { ShopFormDialog, LogoImage } from "@/components/shop-management/shop-form-dialog";
import { ShopCashiers } from "@/components/shop-management/shop-cashiers";
import {
  SHOP_STATUS_LABEL, shopDisplayName, shopMatchesQuery, useShops,
  type ShopRecord, type ShopStatus,
} from "@/lib/shops";
import { cn } from "@/lib/utils";
import {
  Archive, ArchiveRestore, CheckCircle2, CircleOff, Mail, MapPin,
  Phone, Plus, Search, Store, Pencil, MessageCircle,
} from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/shop-management")({
  component: ShopManagementPage,
  head: () => ({
    meta: [
      { title: "Shop Management — Central Shop Directory" },
      { name: "description", content: "Centralized shop directory: create, edit, activate, deactivate and archive shops with full contact, registration and address details." },
      { property: "og:title", content: "Shop Management — Central Shop Directory" },
      { property: "og:description", content: "One authoritative shop list used by every module: employees, purchase tax, daily report, vault, roles and reports." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
});

type StatusFilter = "all" | ShopStatus;

function ShopManagementPage() {
  const { isAdmin } = useUserAccess();
  const qc = useQueryClient();
  const { data: shops = [], isLoading } = useShops({ includeArchived: true });
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ShopRecord | null>(null);
  const [viewing, setViewing] = useState<ShopRecord | null>(null);
  const [busy, setBusy] = useState(false);

  const counts = useMemo(() => ({
    total: shops.length,
    active: shops.filter((s) => s.status === "active").length,
    inactive: shops.filter((s) => s.status === "inactive").length,
    archived: shops.filter((s) => s.status === "archived").length,
  }), [shops]);

  const visible = useMemo(
    () => shops.filter((s) => (filter === "all" || s.status === filter) && shopMatchesQuery(s, query)),
    [shops, filter, query],
  );

  const setStatus = async (shop: ShopRecord, status: ShopStatus, label: string) => {
    if (busy) return;
    setBusy(true);
    const { error } = await supabase.from("shops").update({ status }).eq("id", shop.id);
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success(label);
      qc.invalidateQueries({ queryKey: ["shops"] });
      setViewing((v) => (v?.id === shop.id ? { ...v, status } : v));
    }
  };

  const openCreate = () => { setEditing(null); setFormOpen(true); };
  const openEdit = (s: ShopRecord) => { setViewing(null); setEditing(s); setFormOpen(true); };

  return (
    <div className="w-full max-w-none min-w-0 animate-in fade-in-0 duration-300 pb-24">
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 font-display text-3xl font-semibold tracking-tight">
            Shop Management <FeatureHint id="sm.page" />
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            One central shop directory used by every module — employees, purchase tax, daily report, vault, roles and reports.
          </p>
        </div>
        {isAdmin && (
          <Button onClick={openCreate} className="hidden sm:inline-flex">
            <Plus className="mr-1 h-4 w-4" /> Add New Shop
          </Button>
        )}
      </div>

      {/* Stats */}
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="Total Shops" value={counts.total} icon={<Store className="h-4 w-4" />} hint="sm.stat.total" />
        <StatCard label="Active" value={counts.active} icon={<CheckCircle2 className="h-4 w-4" />} tone="text-emerald-600 dark:text-emerald-400" hint="sm.stat.active" />
        <StatCard label="Inactive" value={counts.inactive} icon={<CircleOff className="h-4 w-4" />} tone="text-amber-600 dark:text-amber-400" hint="sm.stat.inactive" />
        <StatCard label="Archived" value={counts.archived} icon={<Archive className="h-4 w-4" />} tone="text-muted-foreground" hint="sm.stat.archived" />
      </div>

      {/* Search + filter */}
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by name, code, VAT, CR, mobile or city…"
            className="pl-9"
            aria-label="Search shops"
          />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {(["all", "active", "inactive", "archived"] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={cn(
                "h-9 shrink-0 rounded-full border px-3 text-xs font-medium capitalize transition",
                filter === f ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:border-foreground/30",
              )}
            >
              {f === "all" ? `All (${counts.total})` : SHOP_STATUS_LABEL[f]}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      <div className="overflow-hidden rounded-xl border border-border/40">
        {isLoading && <p className="py-10 text-center text-sm text-muted-foreground">Loading shops…</p>}
        {!isLoading && visible.length === 0 && (
          <p className="py-10 text-center text-sm text-muted-foreground">
            {shops.length === 0 ? "No shops yet. Add your first shop to get started." : "No shops match your search."}
          </p>
        )}
        <ul className="divide-y divide-border/50">
          {visible.map((s) => (
            <li key={s.id}>
              <button
                onClick={() => setViewing(s)}
                className="flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-muted/40"
              >
                <span className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-border/50 bg-muted/40 text-muted-foreground">
                  {s.logo_url ? (
                    <LogoImage path={s.logo_url} className="h-full w-full object-cover" />
                  ) : (
                    <span className="text-sm font-bold text-primary">{initials(s.name)}</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-sm font-medium">{shopDisplayName(s)}</span>
                    <StatusBadge status={s.status} />
                  </span>
                  <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                    <span className="font-mono">{s.shop_code}</span>
                    {s.city && <span className="inline-flex items-center gap-0.5"><MapPin className="h-3 w-3" />{s.city}</span>}
                    {s.mobile && <span className="inline-flex items-center gap-0.5"><Phone className="h-3 w-3" />{s.mobile}</span>}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      {/* Mobile FAB */}
      {isAdmin && (
        <button
          onClick={openCreate}
          aria-label="Add new shop"
          className="fixed bottom-20 right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition hover:scale-105 sm:hidden"
        >
          <Plus className="h-6 w-6" />
        </button>
      )}

      <ShopFormDialog open={formOpen} onOpenChange={setFormOpen} shop={editing} shops={shops} />

      {/* Detail sheet */}
      <Sheet open={!!viewing} onOpenChange={(o) => !o && setViewing(null)}>
        <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
          {viewing && (
            <>
              <SheetHeader className="mb-4">
                <SheetTitle className="flex items-center gap-3">
                  <span className="flex h-12 w-12 items-center justify-center overflow-hidden rounded-xl border border-border/50 bg-muted/40">
                    {viewing.logo_url ? (
                      <LogoImage path={viewing.logo_url} className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-base font-bold text-primary">{initials(viewing.name)}</span>
                    )}
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-base">{shopDisplayName(viewing)}</span>
                    <span className="block font-mono text-[11px] font-normal text-muted-foreground">{viewing.shop_code}</span>
                  </span>
                  <StatusBadge status={viewing.status} />
                </SheetTitle>
              </SheetHeader>

              <div className="space-y-4 text-sm">
                <ShopCashiers shopId={viewing.id} shopName={shopDisplayName(viewing)} />
                {isAdmin && <DeliveryMenManager shopId={viewing.id} />}
                <DetailGroup title="Identity">
                  <DetailRow label="English Name" value={viewing.name_en} />
                  <DetailRow label="Arabic Name" value={viewing.name_ar} rtl />
                  <DetailRow label="Legal Name (EN)" value={viewing.legal_name} />
                  <DetailRow label="Legal Name (AR)" value={viewing.legal_name_ar} rtl />
                </DetailGroup>
                <DetailGroup title="Registration & Legal">
                  <DetailRow label="VAT Number" value={viewing.vat_number} mono />
                  <DetailRow label="CR Number" value={viewing.cr_number} mono />
                  <DetailRow label="License" value={viewing.license_number} mono />
                  <DetailRow label="Unified Number" value={viewing.unified_number} mono />
                  <DetailRow label="Reg. Identifier" value={viewing.reg_identifier} mono />
                  <DetailRow label="Reg. Expiry" value={viewing.reg_expiry ? new Date(viewing.reg_expiry).toLocaleDateString() : null} />
                </DetailGroup>
                <DetailGroup title="Contact">
                  <DetailRow label="Mobile" value={viewing.mobile} icon={<Phone className="h-3 w-3" />} />
                  <DetailRow label="Alt. Mobile" value={viewing.alt_mobile} icon={<Phone className="h-3 w-3" />} />
                  <DetailRow label="Landline" value={viewing.landline} icon={<Phone className="h-3 w-3" />} />
                  <DetailRow label="WhatsApp" value={viewing.whatsapp} icon={<MessageCircle className="h-3 w-3" />} />
                  <DetailRow label="Email" value={viewing.email} icon={<Mail className="h-3 w-3" />} />
                  <DetailRow label="Website" value={viewing.website} />
                </DetailGroup>
                <DetailGroup title="Address">
                  <DetailRow label="Country" value={viewing.country} />
                  <DetailRow label="Region" value={viewing.region} />
                  <DetailRow label="City" value={viewing.city} />
                  <DetailRow label="District" value={viewing.district} />
                  <DetailRow label="Street (EN)" value={viewing.street_en} />
                  <DetailRow label="Street (AR)" value={viewing.street_ar} rtl />
                  <DetailRow label="Building No." value={viewing.building_number} mono />
                  <DetailRow label="Additional No." value={viewing.additional_number} mono />
                  <DetailRow label="Postal Code" value={viewing.postal_code} mono />
                  <DetailRow label="Short Address" value={viewing.short_address} mono />
                  <DetailRow label="Full Address" value={viewing.address} />
                  <DetailRow label="Address (AR)" value={viewing.address_ar} rtl />
                </DetailGroup>
                {(viewing.invoice_name_en || viewing.invoice_name_ar || viewing.invoice_contact || viewing.invoice_address_en || viewing.invoice_address_ar || viewing.invoice_notes) && (
                  <DetailGroup title="Invoice Overrides">
                    <DetailRow label="Name (EN)" value={viewing.invoice_name_en} />
                    <DetailRow label="Name (AR)" value={viewing.invoice_name_ar} rtl />
                    <DetailRow label="Contact" value={viewing.invoice_contact} />
                    <DetailRow label="Address (EN)" value={viewing.invoice_address_en} />
                    <DetailRow label="Address (AR)" value={viewing.invoice_address_ar} rtl />
                    <DetailRow label="Notes" value={viewing.invoice_notes} />
                  </DetailGroup>
                )}
                {(viewing.description || viewing.internal_notes) && (
                  <DetailGroup title="Notes">
                    {viewing.description && <p className="text-xs text-muted-foreground">{viewing.description}</p>}
                    {viewing.internal_notes && <p className="text-xs italic text-muted-foreground/80">Internal: {viewing.internal_notes}</p>}
                  </DetailGroup>
                )}
                <DetailGroup title="Record">
                  <DetailRow label="Created" value={new Date(viewing.created_at).toLocaleDateString()} />
                  <DetailRow label="Last Updated" value={new Date(viewing.updated_at).toLocaleString()} />
                </DetailGroup>
              </div>

              {isAdmin && (
                <div className="mt-6 space-y-2 border-t border-border/50 pt-4">
                  <Button variant="outline" className="w-full" onClick={() => openEdit(viewing)}>
                    <Pencil className="mr-1.5 h-4 w-4" /> Edit Shop
                  </Button>
                  {viewing.status !== "active" && (
                    <Button variant="outline" className="w-full" disabled={busy} onClick={() => setStatus(viewing, "active", "Shop activated")}>
                      <CheckCircle2 className="mr-1.5 h-4 w-4" /> Activate
                    </Button>
                  )}
                  {viewing.status === "active" && (
                    <Button variant="outline" className="w-full" disabled={busy} onClick={() => setStatus(viewing, "inactive", "Shop deactivated")}>
                      <CircleOff className="mr-1.5 h-4 w-4" /> Deactivate
                    </Button>
                  )}
                  {viewing.status !== "archived" ? (
                    <Button variant="outline" className="w-full text-destructive hover:text-destructive" disabled={busy} onClick={() => setStatus(viewing, "archived", "Shop archived — hidden from new entries, history kept")}>
                      <Archive className="mr-1.5 h-4 w-4" /> Archive Shop
                    </Button>
                  ) : (
                    <Button variant="outline" className="w-full" disabled={busy} onClick={() => setStatus(viewing, "active", "Shop restored")}>
                      <ArchiveRestore className="mr-1.5 h-4 w-4" /> Restore from Archive
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "S";
}

function StatusBadge({ status }: { status: ShopStatus }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
        status === "active" && "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
        status === "inactive" && "bg-amber-500/15 text-amber-600 dark:text-amber-300",
        status === "archived" && "bg-muted text-muted-foreground",
      )}
    >
      {SHOP_STATUS_LABEL[status]}
    </span>
  );
}

function StatCard({ label, value, icon, tone, hint }: { label: string; value: number; icon: React.ReactNode; tone?: string; hint: string }) {
  return (
    <div className="rounded-xl border border-border/40 bg-card p-3">
      <p className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
        <span className={tone}>{icon}</span> {label} <FeatureHint id={hint} />
      </p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone)}>{value}</p>
    </div>
  );
}

function DetailGroup({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h3>
      <div className="space-y-1 rounded-lg border border-border/40 p-2.5">{children}</div>
    </section>
  );
}

function DetailRow({ label, value, mono, icon, rtl }: { label: string; value?: string | null; mono?: boolean; icon?: React.ReactNode; rtl?: boolean }) {
  if (!value) return null;
  return (
    <p className="flex items-center justify-between gap-3 text-xs">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span dir={rtl ? "rtl" : undefined} className={cn("flex min-w-0 items-center gap-1 truncate text-right font-medium", mono && "font-mono")}>
        {icon}{value}
      </span>
    </p>
  );
}
