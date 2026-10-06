import { createFileRoute, Link, useBlocker, useNavigate, useRouter } from "@tanstack/react-router";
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
import { Type, Megaphone, MessageCircle } from "lucide-react";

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
    a.download = `website-settings-${new Date().toISOString().slice(0, 10)}.json`;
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
      { value: "customers", label: "Customers", icon: Users },
      { value: "homepage", label: "Homepage", icon: Home },
      { value: "product-page", label: "Product Page", icon: Tag },
      { value: "pricing", label: "Pricing", icon: BarChart3 },
      { value: "contact", label: "Contact", icon: Phone },
      { value: "delivery", label: "Delivery", icon: Truck },
      { value: "maintenance", label: "Maintenance", icon: AlertTriangle },
      { value: "seo", label: "SEO", icon: Search },
      { value: "theme", label: "Theme", icon: Palette },
      { value: "banners", label: "Banners", icon: ImageIcon },
      { value: "popups", label: "Popup Ads", icon: Megaphone },
      { value: "analytics", label: "Analytics", icon: BarChart3 },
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
    <div className="mx-auto w-full max-w-3xl space-y-3 pb-36">
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2">
        <Button size="icon" variant="ghost" className="h-9 w-9 rounded-full" aria-label="Back" onClick={goBack}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div className="min-w-0 leading-tight">
          <h1 className="truncate text-[17px] font-semibold tracking-tight">Website Settings</h1>
          <p className="truncate text-xs text-muted-foreground">Manage customer website</p>
        </div>
        <a href="/store" target="_blank" rel="noreferrer">
          <Button size="sm" variant="ghost" className="h-9 gap-1 rounded-full px-3 text-xs"><Eye className="h-4 w-4" /><span className="hidden sm:inline">Preview</span></Button>
        </a>
      </header>

      <Tabs value={tab} onValueChange={setTab} className="w-full">
        <div className="sticky top-0 z-20 -mx-4 border-b border-border/50 bg-background/95 px-4 py-2 backdrop-blur sm:mx-0 sm:px-0">
          <TabsList className="flex h-auto w-full justify-start gap-1.5 overflow-x-auto bg-transparent p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden snap-x">
            {tabs.map((t) => (
              <TabsTrigger key={t.value} value={t.value}
                className="h-8 shrink-0 snap-start gap-1.5 whitespace-nowrap rounded-full border border-border/60 bg-card px-3 text-xs font-medium text-muted-foreground data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-sm">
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
            <FieldRow label="Contact / Help Text"><Input value={draft.contactText} onChange={(e) => set("contactText", e.target.value)} placeholder="Chat with us on WhatsApp anytime." /></FieldRow>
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
            <ToggleRow label="Show Out of Stock Products" checked={draft.showOutOfStock} onChange={(v) => set("showOutOfStock", v)} />
            <ToggleRow label="Hide Out of Stock Products completely" checked={draft.hideOutOfStockCompletely} onChange={(v) => set("hideOutOfStockCompletely", v)} />
            <ToggleRow label="Show only In Stock Products" checked={draft.showOnlyInStock} onChange={(v) => set("showOnlyInStock", v)} />
            <ToggleRow label="Show Product Quantity on Website" checked={draft.showProductQty} onChange={(v) => set("showProductQty", v)} />
            <ToggleRow label="Show Product Price" checked={draft.showProductPrice} onChange={(v) => set("showProductPrice", v)} />
            <ToggleRow label="Show Discount Price" checked={draft.showDiscountPrice} onChange={(v) => set("showDiscountPrice", v)} />
            <ToggleRow label="Show New Arrival Badge" checked={draft.showNewArrivalBadge} onChange={(v) => set("showNewArrivalBadge", v)} />
            <ToggleRow label="Show Featured Products only" checked={draft.showFeaturedOnly} onChange={(v) => set("showFeaturedOnly", v)} />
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
            <ToggleRow label="Enable Cash on Delivery" checked={draft.enableCOD} onChange={(v) => set("enableCOD", v)} />
            <ToggleRow label="Enable Order Notes" checked={draft.enableOrderNotes} onChange={(v) => set("enableOrderNotes", v)} />
            <ToggleRow label="Allow Guest Checkout" checked={draft.allowGuestCheckout} onChange={(v) => set("allowGuestCheckout", v)} />
            <FieldRow label="Minimum Order Amount">
              <Input type="number" min={0} value={draft.minOrderAmount} onChange={(e) => set("minOrderAmount", Number(e.target.value) || 0)} />
            </FieldRow>
            <FieldRow label="Maximum Order Amount (0 = no limit)">
              <Input type="number" min={0} value={draft.maxOrderAmount} onChange={(e) => set("maxOrderAmount", Number(e.target.value) || 0)} />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Customers */}
        <TabsContent value="customers" className="mt-4 space-y-4">
          <SectionCard title="Customer Settings">
            <ToggleRow label="Customer Registration" checked={draft.customerRegistration} onChange={(v) => set("customerRegistration", v)} />
            <ToggleRow label="Customer Login Required" checked={draft.loginRequired} onChange={(v) => set("loginRequired", v)} />
            <ToggleRow label="OTP Verification" checked={draft.otpVerification} onChange={(v) => set("otpVerification", v)} />
            <ToggleRow label="Allow Wishlist" checked={draft.allowWishlist} onChange={(v) => set("allowWishlist", v)} />
            <ToggleRow label="Allow Product Reviews" checked={draft.allowReviews} onChange={(v) => set("allowReviews", v)} />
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
            <ToggleRow label="Show Brands" checked={draft.showBrands} onChange={(v) => set("showBrands", v)} />
            <ToggleRow label="Show Offers Section" checked={draft.showOffers} onChange={(v) => set("showOffers", v)} />
          </SectionCard>
        </TabsContent>

        {/* Product page */}
        <TabsContent value="product-page" className="mt-4 space-y-4">
          <SectionCard title="Product Page Settings">
            <ToggleRow label="Show Related Products" checked={draft.showRelatedProducts} onChange={(v) => set("showRelatedProducts", v)} />
            <ToggleRow label="Show Similar Products" checked={draft.showSimilarProducts} onChange={(v) => set("showSimilarProducts", v)} />
            <ToggleRow label="Show Product Description" checked={draft.showProductDescription} onChange={(v) => set("showProductDescription", v)} />
            <ToggleRow label="Show Product Specification" checked={draft.showProductSpecification} onChange={(v) => set("showProductSpecification", v)} />
            <ToggleRow label="Show Share Button" checked={draft.showShareButton} onChange={(v) => set("showShareButton", v)} />
            <ToggleRow label="Show WhatsApp Button" checked={draft.showWhatsappButton} onChange={(v) => set("showWhatsappButton", v)} />
          </SectionCard>
        </TabsContent>

        {/* Pricing */}
        <TabsContent value="pricing" className="mt-4 space-y-4">
          <SectionCard title="Pricing Settings">
            <ToggleRow label="Show Original Price" checked={draft.showOriginalPrice} onChange={(v) => set("showOriginalPrice", v)} />
            <ToggleRow label="Show Discount Percentage" checked={draft.showDiscountPercentage} onChange={(v) => set("showDiscountPercentage", v)} />
            <ToggleRow label="Show Savings Amount" checked={draft.showSavingsAmount} onChange={(v) => set("showSavingsAmount", v)} />
            <ToggleRow label="Show Stock Status" checked={draft.showStockStatus} onChange={(v) => set("showStockStatus", v)} />
            <ToggleRow label={`Show "Only X Left"`} checked={draft.showOnlyXLeft} onChange={(v) => set("showOnlyXLeft", v)} />
            <FieldRow label={`"Only X Left" threshold`}>
              <Input type="number" min={1} value={draft.onlyXLeftThreshold} onChange={(e) => set("onlyXLeftThreshold", Number(e.target.value) || 1)} />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Contact */}
        <TabsContent value="contact" className="mt-4 space-y-4">
          <SectionCard title="Contact Settings">
            <ToggleRow label="Enable WhatsApp Chat" checked={draft.enableWhatsappChat} onChange={(v) => set("enableWhatsappChat", v)} />
            <ToggleRow label="Enable Phone Call Button" checked={draft.enablePhoneCall} onChange={(v) => set("enablePhoneCall", v)} />
            <ToggleRow label="Enable Messenger Button" checked={draft.enableMessenger} onChange={(v) => set("enableMessenger", v)} />
            <ToggleRow label="Enable Contact Form" checked={draft.enableContactForm} onChange={(v) => set("enableContactForm", v)} />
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
            <ToggleRow label="Cash on Delivery Available" checked={draft.codAvailable} onChange={(v) => set("codAvailable", v)} />
          </SectionCard>
        </TabsContent>

        {/* Maintenance */}
        <TabsContent value="maintenance" className="mt-4 space-y-4">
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

        {/* SEO */}
        <TabsContent value="seo" className="mt-4 space-y-4">
          <SectionCard title="SEO">
            <FieldRow label="Website Title">
              <Input value={draft.websiteTitle} onChange={(e) => set("websiteTitle", e.target.value)} />
            </FieldRow>
            <FieldRow label="Meta Description">
              <Textarea rows={2} value={draft.metaDescription} onChange={(e) => set("metaDescription", e.target.value)} />
            </FieldRow>
            <FieldRow label="Meta Keywords">
              <Input value={draft.metaKeywords} onChange={(e) => set("metaKeywords", e.target.value)} placeholder="comma,separated" />
            </FieldRow>
            <FieldRow label="Open Graph Image URL">
              <Input value={draft.ogImage} onChange={(e) => set("ogImage", e.target.value)} placeholder="https://…" />
            </FieldRow>
            <FieldRow label="Favicon URL">
              <Input value={draft.favicon} onChange={(e) => set("favicon", e.target.value)} placeholder="https://…" />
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
            <FieldRow label="Secondary Color">
              <div className="flex items-center gap-2">
                <input type="color" value={draft.secondaryColor} onChange={(e) => set("secondaryColor", e.target.value)} className="h-9 w-12 cursor-pointer rounded border" />
                <Input value={draft.secondaryColor} onChange={(e) => set("secondaryColor", e.target.value)} />
              </div>
            </FieldRow>
            <FieldRow label="Button Style">
              <Select value={draft.buttonStyle} onValueChange={(v) => set("buttonStyle", v as WebsiteSettings["buttonStyle"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="square">Square</SelectItem>
                  <SelectItem value="rounded">Rounded</SelectItem>
                  <SelectItem value="pill">Pill</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
            <FieldRow label="Border Radius">
              <Select value={draft.borderRadius} onValueChange={(v) => set("borderRadius", v as WebsiteSettings["borderRadius"])}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="sm">Small</SelectItem>
                  <SelectItem value="md">Medium</SelectItem>
                  <SelectItem value="lg">Large</SelectItem>
                  <SelectItem value="xl">Extra Large</SelectItem>
                </SelectContent>
              </Select>
            </FieldRow>
            <FieldRow label="Font Family">
              <Select value={draft.fontFamily} onValueChange={(v) => set("fontFamily", v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["Inter", "Roboto", "Poppins", "Manrope", "System"].map((f) => (
                    <SelectItem key={f} value={f}>{f}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FieldRow>
            <ToggleRow label="Dark Mode Support" checked={draft.darkModeSupport} onChange={(v) => set("darkModeSupport", v)} />
          </SectionCard>
        </TabsContent>

        {/* Banners */}
        <TabsContent value="banners" className="mt-4 space-y-4">
          <SectionCard title="Banner Manager">
            <p className="text-xs text-muted-foreground">
              For advanced banner slots (multiple carousels, popups), use{" "}
              <Link to="/website-banners" className="text-primary underline">Website Banners</Link>.
            </p>
            <FieldRow label="Hero Banner URL">
              <Input value={draft.heroBannerUrl} onChange={(e) => set("heroBannerUrl", e.target.value)} placeholder="https://…" />
            </FieldRow>
            <ToggleRow label="Enable Hero Banner" checked={draft.heroBannerEnabled} onChange={(v) => set("heroBannerEnabled", v)} />
            <FieldRow label="Promotional Banner URL">
              <Input value={draft.promoBannerUrl} onChange={(e) => set("promoBannerUrl", e.target.value)} placeholder="https://…" />
            </FieldRow>
            <ToggleRow label="Enable Promotional Banner" checked={draft.promoBannerEnabled} onChange={(v) => set("promoBannerEnabled", v)} />
            <FieldRow label="Popup Banner URL">
              <Input value={draft.popupBannerUrl} onChange={(e) => set("popupBannerUrl", e.target.value)} placeholder="https://…" />
            </FieldRow>
            <ToggleRow label="Enable Popup Banner" checked={draft.popupBannerEnabled} onChange={(v) => set("popupBannerEnabled", v)} />
          </SectionCard>
        </TabsContent>

        {/* Analytics */}
        <TabsContent value="analytics" className="mt-4 space-y-4">
          <SectionCard title="Analytics">
            <FieldRow label="Facebook Pixel ID">
              <Input value={draft.facebookPixelId} onChange={(e) => set("facebookPixelId", e.target.value)} />
            </FieldRow>
            <FieldRow label="Google Analytics ID">
              <Input value={draft.googleAnalyticsId} onChange={(e) => set("googleAnalyticsId", e.target.value)} placeholder="G-XXXXXXXXXX" />
            </FieldRow>
            <FieldRow label="Google Tag Manager ID">
              <Input value={draft.googleTagManagerId} onChange={(e) => set("googleTagManagerId", e.target.value)} placeholder="GTM-XXXXXXX" />
            </FieldRow>
          </SectionCard>
        </TabsContent>

        {/* Footer */}
        <TabsContent value="footer" className="mt-4 space-y-4">
          <SectionCard title="Footer Settings">
            <FieldRow label="Company Information / Name">
              <Input value={draft.companyName} onChange={(e) => set("companyName", e.target.value)} />
            </FieldRow>
            <FieldRow label="Address">
              <Textarea rows={2} value={draft.companyAddress} onChange={(e) => set("companyAddress", e.target.value)} />
            </FieldRow>
            <FieldRow label="Email">
              <Input type="email" value={draft.companyEmail} onChange={(e) => set("companyEmail", e.target.value)} />
            </FieldRow>
            <FieldRow label="Phone">
              <Input value={draft.companyPhone} onChange={(e) => set("companyPhone", e.target.value)} />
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
                <Download className="h-4 w-4" /> Export Website Settings
              </Button>
              <Button variant="outline" className="gap-1" onClick={() => fileRef.current?.click()}>
                <Upload className="h-4 w-4" /> Import Website Settings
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

      {/* Compact floating save bar — sits above the bottom menu, only while needed */}
      {(dirty || saving || justSaved) && (
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(76px+env(safe-area-inset-bottom,0px))] z-30 px-3 md:bottom-5">
          <div className="pointer-events-auto mx-auto flex max-w-md items-center justify-between gap-2 rounded-full border border-border/60 bg-card/95 py-1.5 ps-4 pe-1.5 shadow-lg backdrop-blur animate-in fade-in-0 slide-in-from-bottom-2">
            {dirty || saving ? (
              <>
                <span className="flex min-w-0 items-center gap-1.5 truncate text-xs font-medium"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />Unsaved changes</span>
                <div className="flex shrink-0 gap-1">
                  <Button variant="ghost" size="sm" onClick={resetToSaved} disabled={saving} className="h-8 rounded-full px-3 text-xs">
                    <RotateCcw className="me-1 h-3.5 w-3.5" />Reset
                  </Button>
                  <Button size="sm" onClick={save} disabled={saving} className="h-8 rounded-full px-4 text-xs">
                    <Save className="me-1 h-3.5 w-3.5" />{saving ? "Saving…" : "Save Changes"}
                  </Button>
                </div>
              </>
            ) : (
              <span className="flex items-center gap-1.5 py-1.5 text-xs font-medium text-primary"><Check className="h-4 w-4" />All changes saved</span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function SectionCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1.5">
      <h2 className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</h2>
      <Card className="divide-y divide-border/50 overflow-hidden rounded-2xl border-border/60 bg-card shadow-none [&>p]:px-4 [&>p]:py-3 [&>.grid]:p-4 [&>.space-y-2]:p-3">{children}</Card>
    </section>
  );
}

function ToggleRow({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-[50px] cursor-pointer items-center justify-between gap-3 px-4 py-2.5">
      <span className="min-w-0 text-sm font-medium">{label}</span>
      <Switch checked={checked} onCheckedChange={onChange} />
    </label>
  );
}

function FieldRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5 px-4 py-3">
      <Label className="text-[13px] font-medium text-foreground/80">{label}</Label>
      {children}
    </div>
  );
}
