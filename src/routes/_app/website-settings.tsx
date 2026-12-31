import { createFileRoute, Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
import { FeatureHint } from "@/components/feature-hint";
import { useConfirm } from "@/hooks/use-confirm";
import { Check } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import {
  ArrowLeft, Settings2, Save, RotateCcw, Download, Upload, RefreshCw,
  Eye, ShoppingCart, Users, Home, Package, Tag, Phone, Truck, AlertTriangle,
  Search, Palette, Image as ImageIcon, BarChart3, Layout as LayoutIcon, Wrench,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useUserAccess } from "@/hooks/use-user-access";
import {
  useWebsiteSettings, saveWebsiteSettings, DEFAULT_WEBSITE_SETTINGS,
  type WebsiteSettings,
} from "@/hooks/use-website-settings";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { PopupAdsManager } from "@/components/popup-ads-manager";
import { WebsiteBannersManager } from "@/components/website-banners-manager";
import { Type, Megaphone, MessageCircle } from "lucide-react";
import { riyadhToday } from "@/lib/riyadh-time";

export const Route = createFileRoute("/_app/website-settings")({
  component: WebsiteSettingsPage,
  head: () => ({
    meta: [
      { title: "Website Settings · Store Admin" },
      { name: "description", content: "Central control panel for the customer website." },
    ],
  }),
});

function WebsiteSettingsPage() {
  const { isAdmin, loading: accessLoading } = useUserAccess();
  const { data, isLoading } = useWebsiteSettings();
  const qc = useQueryClient();

  const [draft, setDraft] = useState<WebsiteSettings>(DEFAULT_WEBSITE_SETTINGS);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const loadedOnce = useRef(false);
  const [justSaved, setJustSaved] = useState(false);
  const navigate = useNavigate();
  const router = useRouter();
  const confirm = useConfirm();
  const skipBlock = useRef(false);
  useBlocker({
    shouldBlockFn: async ({ current, next }) => {
      if (skipBlock.current || !dirty || current.pathname === next.pathname) return false;
      const ok = await confirm({ title: "Discard unsaved changes?", description: "Your website setting changes have not been saved.", confirmText: "Discard Changes" });
      return !ok;
    },
    enableBeforeUnload: () => dirty,
  });
  const goBack = () => {
    const st = window.history.state as { __TSR_index?: number } | null;
    if ((st?.__TSR_index ?? 0) > 0) router.history.back();
    else navigate({ to: "/store-admin", search: { tab: "website" } as any });
  };

  useEffect(() => {
    if (data && !loadedOnce.current) {
      setDraft(data);
      loadedOnce.current = true;
    }
  }, [data]);

  const set = <K extends keyof WebsiteSettings>(key: K, value: WebsiteSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  };

  const save = async () => {
    setSaving(true);
    try {
      await saveWebsiteSettings(draft);
      setDirty(false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 2500);
      qc.invalidateQueries({ queryKey: ["website-settings"] });
      toast.success("Website settings saved — changes are live now.");
    } catch (e: any) {
      toast.error(e?.message || "Failed to save settings");
    } finally {
      setSaving(false);
    }
  };

  const resetToSaved = () => {
    if (data) setDraft(data);
    setDirty(false);
  };

  const exportSettings = () => {
    const blob = new Blob([JSON.stringify(draft, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `website-settings-${riyadhToday()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fileRef = useRef<HTMLInputElement>(null);
  const importSettings = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      setDraft({ ...DEFAULT_WEBSITE_SETTINGS, ...parsed });
      setDirty(true);
      toast.success("Settings imported — click Save to apply.");
    } catch {
      toast.error("Invalid settings file");
    }
  };

  const [tab, setTabState] = useState("branding");
  useEffect(() => {
    const t = new URLSearchParams(window.location.search).get("tab");
    if (t) setTabState(t);
  }, []);
  const setTab = (v: string) => {
    setTabState(v);
    // Remember the category in the address (replace — Back still returns to the Website tab).
    navigate({ to: "/website-settings", search: { tab: v } as any, replace: true, resetScroll: false });
  };

  // Order WhatsApp number lives in app_settings (single row id=1) — the store already reads it.
  const wa = useQuery({
    queryKey: ["app-settings-whatsapp"],
    queryFn: async () => {
      const { data } = await (supabase as any).from("app_settings").select("store_whatsapp").eq("id", 1).maybeSingle();
      return (data?.store_whatsapp as string | null) ?? "";
    },
  });
  const [waDraft, setWaDraft] = useState<string | null>(null);
  const [waSaving, setWaSaving] = useState(false);
  const saveWa = async () => {
    setWaSaving(true);
    try {
      await (supabase as any).rpc("ensure_app_settings").then(() => null, () => null);
      const { error } = await (supabase as any).from("app_settings").update({ store_whatsapp: (waDraft ?? "").trim() || null }).eq("id", 1);
      if (error) throw error;
      setWaDraft(null);
      qc.invalidateQueries({ queryKey: ["app-settings-whatsapp"] });
      qc.invalidateQueries({ queryKey: ["store-settings"] });
      toast.success("Order WhatsApp number saved");
    } catch (e: any) { toast.error(e?.message || "Could not save number"); } finally { setWaSaving(false); }
  };

  const tabs = useMemo(
    () => [
      { value: "branding", label: "Branding & Text", icon: Type },
      { value: "products", label: "Products", icon: Package },
      { value: "orders", label: "Orders", icon: ShoppingCart },
      { value: "homepage", label: "Homepage", icon: Home },
      { value: "pricing", label: "Pricing", icon: BarChart3 },
      { value: "contact", label: "Contact", icon: Phone },
      { value: "delivery", label: "Delivery", icon: Truck },
      { value: "maintenance", label: "Maintenance", icon: AlertTriangle },
      { value: "theme", label: "Theme", icon: Palette },
      { value: "banners", label: "Banners", icon: ImageIcon },
      { value: "popups", label: "Popup Ads", icon: Megaphone },
      { value: "footer", label: "Footer", icon: LayoutIcon },
      { value: "advanced", label: "Advanced", icon: Wrench },
    ],
    [],
  );

  if (accessLoading || isLoading) {
    return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  }
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <Settings2 className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <h2 className="font-display text-xl font-semibold">Admin only</h2>
        <p className="mt-1 text-sm text-muted-foreground">Only admins can manage website settings.</p>
      </div>
    );
  }


  return (
    <div className="mx-auto w-full max-w-3xl space-y-3.5 pb-36 [&_input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])]:h-11 [&_input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])]:rounded-xl [&_textarea]:rounded-xl">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2.5">
        <Button size="icon" variant="outline" className="h-10 w-10 rounded-xl bg-card" aria-label="Back" onClick={goBack}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <h1 className="truncate text-xl font-semibold leading-none tracking-tight">Website</h1>
        <a href="/store" target="_blank" rel="noreferrer">
          <Button size="sm" variant="outline" className="h-10 gap-1.5 rounded-xl bg-card px-3.5 text-[13px] font-semibold text-primary"><Eye className="h-4 w-4" />Preview<FeatureHint id="g:/website-settings|Preview" /></Button>
        </a>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <div className="sticky top-[var(--mobile-topbar-height)] z-10 -mx-4 md:top-14 border-b border-border/50 bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0">
          <TabsList className="flex h-auto w-full justify-start gap-1.5 overflow-x-auto bg-transparent p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value}
                className="h-9 shrink-0 snap-start gap-1.5 whitespace-nowrap rounded-full border border-border/60 bg-card px-3.5 text-[12.5px] font-semibold text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm">
                <t.icon className="h-3.5 w-3.5" /> {t.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        {/* Branding & Text */}
        <TabsContent value="branding" className="mt-4 space-y-4">
          <SectionCard title="Header">
            <FieldRow label="Company Name"><Input value={draft.companyName} onChange={(e) => set("companyName", e.target.value)} /></FieldRow>
            <FieldRow label="Website Header Title"><Input value={draft.headerTitle} onChange={(e) => set("headerTitle", e.target.value)} placeholder="Leave empty to use the default" /></FieldRow>
            <FieldRow label="Header Subtitle / Tagline"><Input value={draft.headerTagline} onChange={(e) => set("headerTagline", e.target.value)} placeholder="Leave empty to use the default" /></FieldRow>
            <FieldRow label="Announcement Text (thin bar under the header)"><Input value={draft.announcementText} onChange={(e) => set("announcementText", e.target.value)} placeholder="e.g. Free delivery above SAR 500" /></FieldRow>
          </SectionCard>
          <SectionCard title="Homepage">
            <FieldRow label="Homepage Hero Title"><Input value={draft.heroTitle} onChange={(e) => set("heroTitle", e.target.value)} /></FieldRow>
            <FieldRow label="Homepage Hero Subtitle"><Textarea rows={2} value={draft.heroSubtitle} onChange={(e) => set("heroSubtitle", e.target.value)} /></FieldRow>
          </SectionCard>
          <SectionCard title="Contact & Footer">
            <FieldRow label="Footer Text"><Textarea rows={2} value={draft.footerText} onChange={(e) => set("footerText", e.target.value)} /></FieldRow>
            <FieldRow label="Copyright Text"><Input value={draft.copyrightText} onChange={(e) => set("copyrightText", e.target.value)} /></FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Popup Ads */}
        <TabsContent value="popups" className="mt-4 space-y-4">
          <Card className="rounded-2xl border-border/60 p-4 shadow-none"><PopupAdsManager /></Card>
        </TabsContent>

        {/* Products */}
        <TabsContent value="products" className="mt-4 space-y-4">
          <SectionCard title="Product Visibility">
            <FieldRow label="Out of stock products" hint="What customers see when a product has no stock.">
              <Select value={draft.showOutOfStock && !draft.hideOutOfStockCompletely && !draft.showOnlyInStock ? "show" : "hide"} onValueChange={(v) => setDraft((d) => { setDirty(true); return { ...d, showOutOfStock: v === "show", hideOutOfStockCompletely: v === "hide", showOnlyInStock: false }; })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="show">Show with an "Out of stock" label</SelectItem>
                  <SelectItem value="hide">Hide them completely</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
            <ToggleRow label="Show stock quantity" hint="Shows how many are left on products that allow it." checked={draft.showProductQty} onChange={(v) => set("showProductQty", v)} />
            <ToggleRow label="Show prices" hint="Turn off to hide all prices on the website." checked={draft.showProductPrice} onChange={(v) => set("showProductPrice", v)} />
            <ToggleRow label="Show discounted prices" hint="Shows the reduced price when a product has a compare price." checked={draft.showDiscountPrice} onChange={(v) => set("showDiscountPrice", v)} />
            <ToggleRow label="Show featured products only" hint="Only products marked as Featured appear on the website." checked={draft.showFeaturedOnly} onChange={(v) => set("showFeaturedOnly", v)} />
          </SectionCard>

          {draft.showOutOfStock && (
            <SectionCard title="Out of Stock Ordering">
              <ToggleRow
                label="Allow Ordering Out of Stock Products (Backorder / Pre-Order)"
                checked={draft.allowBackorder}
                onChange={(v) => set("allowBackorder", v)}
              />
              {draft.allowBackorder && (
                <>
                  <ToggleRow
                    label="Allow Unlimited Backorder Quantity"
                    checked={draft.backorderUnlimited}
                    onChange={(v) => set("backorderUnlimited", v)}
                  />
                  {!draft.backorderUnlimited && (
                    <FieldRow label="Maximum Backorder Quantity (per item)">
                      <Input
                        type="number"
                        min={1}
                        value={draft.backorderMaxQty}
                        onChange={(e) => set("backorderMaxQty", Math.max(1, Number(e.target.value) || 1))}
                      />
                    </FieldRow>
                  )}
                  <FieldRow label="Backorder Price">
                    <Select
                      value={draft.backorderPriceMode}
                      onValueChange={(v) => set("backorderPriceMode", v as WebsiteSettings["backorderPriceMode"])}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="sale">Use Sale Price (default)</SelectItem>
                        <SelectItem value="special">Use Special / Compare Price</SelectItem>
                        <SelectItem value="custom">Use Custom Price</SelectItem>
                      </SelectContent>
                    </Select>
                  </FieldRow>
                  {draft.backorderPriceMode === "custom" && (
                    <FieldRow label="Custom Backorder Price (SAR)">
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={draft.backorderCustomPrice}
                        onChange={(e) => set("backorderCustomPrice", Math.max(0, Number(e.target.value) || 0))}
                      />
                    </FieldRow>
                  )}
                  <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11.5px] text-amber-700 dark:text-amber-300">
                    A "Pre-Order" badge is shown on out-of-stock products instead of "Out of Stock". Customers can add up to {draft.backorderUnlimited ? "unlimited" : draft.backorderMaxQty} pcs when stock is 0.
                  </p>
                </>
              )}
            </SectionCard>
          )}
        </TabsContent>

        {/* Orders */}
        <TabsContent value="orders" className="mt-4 space-y-4">
          <SectionCard title="Order WhatsApp">
            <FieldRow label="Order WhatsApp Number (opens when a customer places an order)">
              <div className="flex gap-2">
                <Input inputMode="tel" value={waDraft ?? wa.data ?? ""} onChange={(e) => setWaDraft(e.target.value)} placeholder="05XXXXXXXX" />
                <Button onClick={saveWa} disabled={waDraft === null || waSaving} className="shrink-0 gap-1"><MessageCircle className="h-4 w-4" />{waSaving ? "Saving…" : "Save"}</Button>
              </div>
              <p className="text-[11px] text-muted-foreground">Currently active: {wa.data || "default store number"}</p>
            </FieldRow>
            <FieldRow label="Default Order WhatsApp Message (added above the order details)">
              <Textarea rows={2} value={draft.orderWhatsappMessage} onChange={(e) => set("orderWhatsappMessage", e.target.value)} placeholder="Assalamu alaikum, I'd like to place this order:" />
            </FieldRow>
          </SectionCard>
          <SectionCard title="Order Settings">
            <ToggleRow label="Enable Online Orders" checked={draft.enableOnlineOrders} onChange={(v) => set("enableOnlineOrders", v)} />
            <ToggleRow label="Enable Order Notes" checked={draft.enableOrderNotes} onChange={(v) => set("enableOrderNotes", v)} />
            <FieldRow label="Minimum Order Amount">
              <Input type="number" min={0} value={draft.minOrderAmount} onChange={(e) => set("minOrderAmount", Number(e.target.value) || 0)} />
            </FieldRow>
            <FieldRow label="Maximum Order Amount (0 = no limit)">
              <Input type="number" min={0} value={draft.maxOrderAmount} onChange={(e) => set("maxOrderAmount", Number(e.target.value) || 0)} />
            </FieldRow>
          </SectionCard>
        </TabsContent>


        {/* Homepage */}
        <TabsContent value="homepage" className="mt-4 space-y-4">
          <SectionCard title="Homepage Settings">
            <ToggleRow label="Show Hero Banner" checked={draft.showHeroBanner} onChange={(v) => set("showHeroBanner", v)} />
            <ToggleRow label="Show Categories" checked={draft.showCategories} onChange={(v) => set("showCategories", v)} />
            <ToggleRow label="Show Featured Products" checked={draft.showFeaturedProducts} onChange={(v) => set("showFeaturedProducts", v)} />
            <ToggleRow label="Show Best Selling Products" checked={draft.showBestSelling} onChange={(v) => set("showBestSelling", v)} />
            <ToggleRow label="Show New Arrival Section" checked={draft.showNewArrivals} onChange={(v) => set("showNewArrivals", v)} />
            <ToggleRow label="Show Offers Section" checked={draft.showOffers} onChange={(v) => set("showOffers", v)} />
          </SectionCard>
        </TabsContent>


        {/* Pricing */}
        <TabsContent value="pricing" className="mt-4 space-y-4">
          <SectionCard title="Pricing Settings">
            <ToggleRow label="Show Original Price" checked={draft.showOriginalPrice} onChange={(v) => set("showOriginalPrice", v)} />
            <ToggleRow label="Show Discount Percentage" checked={draft.showDiscountPercentage} onChange={(v) => set("showDiscountPercentage", v)} />
            <ToggleRow label="Show Savings Amount" checked={draft.showSavingsAmount} onChange={(v) => set("showSavingsAmount", v)} />
            <ToggleRow label={`Show "Only X Left"`} checked={draft.showOnlyXLeft} onChange={(v) => set("showOnlyXLeft", v)} />
            <FieldRow label={`"Only X Left" threshold`}>
              <Input type="number" min={1} value={draft.onlyXLeftThreshold} onChange={(e) => set("onlyXLeftThreshold", Number(e.target.value) || 1)} />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Contact */}
        <TabsContent value="contact" className="mt-4 space-y-4">
          <SectionCard title="Contact Section">
            <ToggleRow label="Show contact section on the website" hint="A contact card near the bottom of the store." checked={draft.showContactSection} onChange={(v) => set("showContactSection", v)} />
            <FieldRow label="Section title"><Input value={draft.contactTitle} onChange={(e) => set("contactTitle", e.target.value)} placeholder="Contact us" /></FieldRow>
            <FieldRow label="Section description"><Textarea rows={2} value={draft.contactText} onChange={(e) => set("contactText", e.target.value)} placeholder="Chat with us on WhatsApp anytime." /></FieldRow>
          </SectionCard>
          <SectionCard title="Contact Details">
            <FieldRow label="Phone number"><Input inputMode="tel" value={draft.companyPhone} onChange={(e) => set("companyPhone", e.target.value)} placeholder="05XXXXXXXX" /></FieldRow>
            <ToggleRow label="Show Call button" checked={draft.enablePhoneCall} onChange={(v) => set("enablePhoneCall", v)} />
            <FieldRow label="Contact WhatsApp number" hint="For general questions. Leave empty to use the Order WhatsApp number."><Input inputMode="tel" value={draft.contactWhatsapp} onChange={(e) => set("contactWhatsapp", e.target.value)} placeholder={wa.data || "05XXXXXXXX"} /></FieldRow>
            <ToggleRow label="Show WhatsApp button" checked={draft.enableWhatsappChat} onChange={(v) => set("enableWhatsappChat", v)} />
            <FieldRow label="Email address"><Input type="email" value={draft.companyEmail} onChange={(e) => set("companyEmail", e.target.value)} /></FieldRow>
            <FieldRow label="Business address"><Textarea rows={2} value={draft.companyAddress} onChange={(e) => set("companyAddress", e.target.value)} /></FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Delivery */}
        <TabsContent value="delivery" className="mt-4 space-y-4">
          <SectionCard title="Delivery Settings">
            <FieldRow label="Delivery Charge">
              <Input type="number" min={0} value={draft.deliveryCharge} onChange={(e) => set("deliveryCharge", Number(e.target.value) || 0)} />
            </FieldRow>
            <FieldRow label="Free Delivery Limit (0 = disabled)">
              <Input type="number" min={0} value={draft.freeDeliveryLimit} onChange={(e) => set("freeDeliveryLimit", Number(e.target.value) || 0)} />
            </FieldRow>
            <FieldRow label="Estimated Delivery Time">
              <Input value={draft.estimatedDeliveryTime} onChange={(e) => set("estimatedDeliveryTime", e.target.value)} placeholder="e.g. 1-3 days" />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Maintenance */}
        <TabsContent value="maintenance" className="mt-4 space-y-4">
          {draft.maintenanceMode && (
            <div role="alert" className="flex items-start gap-2 rounded-2xl border border-amber-300/60 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />Maintenance mode is ON — customers cannot open the website until you turn it off and save.
            </div>
          )}
          <SectionCard title="Maintenance">
            <ToggleRow label="Maintenance Mode (site offline)" checked={draft.maintenanceMode} onChange={(v) => set("maintenanceMode", v)} />
            <FieldRow label="Maintenance Message">
              <Textarea rows={3} value={draft.maintenanceMessage} onChange={(e) => set("maintenanceMessage", e.target.value)} />
            </FieldRow>
            <FieldRow label="Estimated Reopen Time">
              <Input value={draft.estimatedReopenTime} onChange={(e) => set("estimatedReopenTime", e.target.value)} placeholder="e.g. Tomorrow 9 AM" />
            </FieldRow>
          </SectionCard>
        </TabsContent>


        {/* Theme */}
        <TabsContent value="theme" className="mt-4 space-y-4">
          <SectionCard title="Theme">
            <FieldRow label="Primary Color">
              <div className="flex items-center gap-2">
                <input type="color" value={draft.primaryColor} onChange={(e) => set("primaryColor", e.target.value)} className="h-9 w-12 cursor-pointer rounded border" />
                <Input value={draft.primaryColor} onChange={(e) => set("primaryColor", e.target.value)} />
              </div>
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Banners */}
        <TabsContent value="banners" className="mt-4 space-y-4">
          <Card className="rounded-2xl border-border/60 p-4 shadow-none"><WebsiteBannersManager /></Card>
        </TabsContent>


        {/* Footer */}
        <TabsContent value="footer" className="mt-4 space-y-4">
          <SectionCard title="Footer Settings">
            <FieldRow label="Company Information / Name">
              <Input value={draft.companyName} onChange={(e) => set("companyName", e.target.value)} />
            </FieldRow>
            <FieldRow label="Facebook URL">
              <Input value={draft.socialFacebook} onChange={(e) => set("socialFacebook", e.target.value)} />
            </FieldRow>
            <FieldRow label="Instagram URL">
              <Input value={draft.socialInstagram} onChange={(e) => set("socialInstagram", e.target.value)} />
            </FieldRow>
            <FieldRow label="Twitter / X URL">
              <Input value={draft.socialTwitter} onChange={(e) => set("socialTwitter", e.target.value)} />
            </FieldRow>
            <FieldRow label="YouTube URL">
              <Input value={draft.socialYoutube} onChange={(e) => set("socialYoutube", e.target.value)} />
            </FieldRow>
            <FieldRow label="TikTok URL">
              <Input value={draft.socialTiktok} onChange={(e) => set("socialTiktok", e.target.value)} />
            </FieldRow>
            <FieldRow label="Copyright Text">
              <Input value={draft.copyrightText} onChange={(e) => set("copyrightText", e.target.value)} placeholder="© 2026 Your Company. All rights reserved." />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Advanced */}
        <TabsContent value="advanced" className="mt-4 space-y-4">
          <SectionCard title="Advanced">
            <div className="grid gap-2 sm:grid-cols-2">
              <Button variant="outline" className="gap-1" onClick={() => {
                qc.invalidateQueries();
                toast.success("Client cache cleared");
              }}>
                <RefreshCw className="h-4 w-4" /> Cache Clear
              </Button>
              <Button variant="outline" className="gap-1" onClick={() => {
                qc.invalidateQueries({ queryKey: ["website-settings"] });
                qc.invalidateQueries({ queryKey: ["store-admin-overview"] });
                toast.success("Website cache rebuilt");
              }}>
                <RefreshCw className="h-4 w-4" /> Rebuild Website Cache
              </Button>
              <Button variant="outline" className="gap-1" onClick={() => {
                qc.invalidateQueries({ queryKey: ["shop_products"] });
                toast.success("Products synced");
              }}>
                <RefreshCw className="h-4 w-4" /> Sync Products Now
              </Button>
              <Button variant="outline" className="gap-1" onClick={exportSettings}>
                <Download className="h-4 w-4" /> Export Website Settings <FeatureHint id="g:/website-settings|Export / Import settings" />
              </Button>
              <Button variant="outline" className="gap-1" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Import Website Settings <FeatureHint id="g:/website-settings|Export / Import settings" />
              </Button>
              <input
                ref={fileRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importSettings(f);
                  e.target.value = "";
                }}
              />
            </div>
          </SectionCard>
        </TabsContent>
      </Tabs>

      {/* Save bar — always visible above the bottom menu */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] z-30 px-3 md:bottom-5">
        <div className="pointer-events-auto mx-auto flex max-w-md items-center gap-2">
          {(dirty || saving) && (
            <Button variant="outline" onClick={resetToSaved} disabled={saving} className="h-12 shrink-0 rounded-2xl bg-card px-4 text-sm">
              <RotateCcw className="me-1.5 h-4 w-4" />Reset
            </Button>
          )}
          <Button onClick={save} disabled={saving || !dirty} className="h-12 min-w-0 flex-1 rounded-2xl text-[15px] font-bold shadow-lg">
            {saving ? "Saving…" : dirty ? <><Save className="me-1.5 h-4 w-4" />Save changes</> : justSaved ? <><Check className="me-1.5 h-4 w-4" />Saved</> : <><Check className="me-1.5 h-4 w-4" />All changes saved</>}
          </Button>
        </div>
      </div>
    </div>
  );
}

const SECTION_META: Record<string, { icon: any; tone: string; desc: string }> = {
  "Header": { icon: Type, tone: "violet", desc: "Name and tagline shown at the top of the website" },
  "Homepage": { icon: Home, tone: "sky", desc: "Main banner text" },
  "Contact & Footer": { icon: Phone, tone: "emerald", desc: "Footer text and contact info" },
  "Product Visibility": { icon: Package, tone: "violet", desc: "Which products customers can see" },
  "Out of Stock Ordering": { icon: ShoppingCart, tone: "amber", desc: "What happens when stock runs out" },
  "Order WhatsApp": { icon: MessageCircle, tone: "emerald", desc: "Number that receives website orders" },
  "Order Settings": { icon: ShoppingCart, tone: "sky", desc: "How customers place orders" },
  "Homepage Settings": { icon: Home, tone: "sky", desc: "Sections shown on the homepage" },
  "Pricing Settings": { icon: BarChart3, tone: "emerald", desc: "How prices are shown" },
  "Contact Section": { icon: Phone, tone: "emerald", desc: "Contact card near the bottom of the store" },
  "Contact Details": { icon: Phone, tone: "sky", desc: "Phone, email and address" },
  "Delivery Settings": { icon: Truck, tone: "amber", desc: "Delivery options and fees" },
  "Maintenance": { icon: AlertTriangle, tone: "amber", desc: "Temporarily close the website" },
  "Theme": { icon: Palette, tone: "violet", desc: "Colors and look of the website" },
  "Footer Settings": { icon: LayoutIcon, tone: "sky", desc: "Footer links and text" },
  "Advanced": { icon: Wrench, tone: "rose", desc: "Import, export and reset" },
};
const SECTION_TONES: Record<string, string> = {
  violet: "bg-violet-500/15 text-violet-600 dark:text-violet-300", sky: "bg-sky-500/15 text-sky-600 dark:text-sky-300",
  amber: "bg-amber-500/15 text-amber-600 dark:text-amber-300", emerald: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-300",
  rose: "bg-rose-500/15 text-rose-600 dark:text-rose-300",
};

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  const meta = SECTION_META[title];
  const Icon = meta?.icon;
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2.5 px-1">
        {Icon && <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${SECTION_TONES[meta.tone]}`}><Icon className="h-4 w-4" /></span>}
        <div className="min-w-0 leading-tight">
          <h2 className="text-[13.5px] font-semibold">{title}</h2>
          {meta && <p className="truncate text-[11px] text-muted-foreground">{meta.desc}</p>}
        </div>
      </div>
      <Card className="divide-y divide-border/50 overflow-hidden rounded-[20px] border-border/60 bg-card shadow-sm [&>p]:px-4 [&>p]:py-3 [&>.grid]:p-4 [&>.space-y-2]:p-3">{children}</Card>
    </section>
  );
}

function ToggleRow({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5">
      <span className="min-w-0"><span className="block text-sm font-medium">{label}</span>{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function FieldRow({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5 px-4 py-3">
      <Label className="text-xs font-semibold text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}
    </div>
  );
}
