import { FeatureHint } from "@/components/feature-hint";
import { SalesDeliveryPermissionsPanel } from "@/components/sales-delivery-permissions-panel";
import { StockValidationSection } from "@/components/wholesale/stock-validation-settings";
import { ModuleSettingsSheet } from "@/components/module-settings-sheet";
import { SD_MESSAGES } from "@/lib/sales-delivery-permissions";
import { useSalesDeliveryPermissions } from "@/hooks/use-sales-delivery-permissions";
import { showPermissionWarning } from "@/lib/permission-warning";
import { Receipt as ReceiptIcon } from "lucide-react";
import { WholesaleExpensesView } from "@/components/wholesale-expenses-view";
import { WebsiteBannersManager } from "@/components/website-banners-manager";
import { PopupAdsManager } from "@/components/popup-ads-manager";
import { useWebsiteSettings } from "@/hooks/use-website-settings";
import { Globe } from "lucide-react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, memo, lazy, Suspense } from "react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";


import {
  Package, Tag, Megaphone, Bell, ClipboardList, Plus, Pencil, Trash2, ExternalLink, MessageCircle, RefreshCw, Eye, EyeOff, Star,
  FileSpreadsheet, ShoppingCart, AlertCircle, Wallet,
  ShoppingBag, Truck, ArrowRight, Users, FileText, UserPlus, LayoutGrid, Undo2,
  ChevronUp, ChevronDown, Image,
} from "lucide-react";



import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { buildOrderMessage, whatsappLink } from "@/lib/whatsapp";
const OrdersTab = lazy(() => import("@/components/store-admin/orders-tab").then((m) => ({ default: m.OrdersTab })));
const ProductsTab = lazy(() => import("@/components/store-admin/products-tab").then((m) => ({ default: m.ProductsTab })));
const CategoriesTab = lazy(() => import("@/components/store-admin/categories-tab").then((m) => ({ default: m.CategoriesTab })));
const AdsTab = lazy(() => import("@/components/store-admin/ads-tab").then((m) => ({ default: m.AdsTab })));
const NotificationsTab = lazy(() => import("@/components/store-admin/notifications-tab").then((m) => ({ default: m.NotificationsTab })));
const CustomersTab = lazy(() => import("@/components/store-admin/customers-tab").then((m) => ({ default: m.CustomersTab })));
import { Field, ToggleRow, SectionHeader, StatCard, ActionBtn, type Product, type Category, type Order, type Notif } from "@/components/store-admin/shared";
const VyaparImportDialog = lazy(() => import("@/components/vyapar-import-dialog").then((m) => ({ default: m.VyaparImportDialog })));
const ProductExportDialog = lazy(() => import("@/components/product-export-dialog").then((m) => ({ default: m.ProductExportDialog })));
import { ProductImageUpload } from "@/components/product-image-upload";
import { ProductGalleryUpload } from "@/components/product-gallery-upload";
import { TransactionDialog } from "@/components/transaction-dialog";
import { openInvoiceShare } from "@/lib/invoice-formats";
import { useConfirm } from "@/hooks/use-confirm";
import { PosSaleDetailsDialog } from "@/components/pos-sale-details-dialog";
import { PurchaseDetailsDialog } from "@/components/purchase-details-dialog";
import { WholesaleTotalSaleCard } from "@/components/wholesale-total-sale-card";
import { WholesaleReturnsMiniCard } from "@/components/wholesale-returns-mini-card";
import { PosPaymentInDialog } from "@/components/pos-payment-in-dialog";
import { PosCustomerStatementDialog } from "@/components/pos-customer-statement";
import { PosCustomerAddDialog } from "@/components/pos-customer-add-dialog";
import { PosCustomerDetailsDialog } from "@/components/pos-customer-details-dialog";
import { RecycleBin } from "@/components/recycle-bin";
import { softDelete } from "@/lib/soft-delete";
import { useWorkingDate } from "@/hooks/use-working-date";
import { PartyManager } from "@/components/party-manager";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { ScanLine } from "lucide-react";

import { WholesaleDashboard } from "@/components/wholesale-dashboard";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { MoreVertical, Trash, Database, FileSpreadsheet as FileSheet, Activity, Settings as SettingsIcon, BarChart3, Sparkles } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { usePosDueMap } from "@/hooks/use-pos-due-map";
import { Checkbox } from "@/components/ui/checkbox";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CheckSquare, X as XIcon } from "lucide-react";
import type { PosCustomer } from "@/lib/pos-ledger";
import { useUserAccess } from "@/hooks/use-user-access";
import { restore } from "@/lib/soft-delete";
import { WholesaleTabsCustomizer, useTabPrefs, applyTabPrefs, COLORS as TAB_COLORS } from "@/components/wholesale-tabs-customizer";
import { Settings2, Printer, Download } from "lucide-react";
import { PrintProductListDialog } from "@/components/print-product-list-dialog";
const WholesaleReportExportDialog = lazy(() => import("@/components/wholesale-report-export-dialog").then((m) => ({ default: m.WholesaleReportExportDialog })));
import { FileText as FileTextIcon } from "lucide-react";




export const Route = createFileRoute("/_app/store-admin")({
  validateSearch: (s: Record<string, unknown>): { tab?: string; wsub?: string; newSale?: "1"; paymentIn?: "1"; category?: string; newName?: string } => ({
    tab: typeof s.tab === "string" ? s.tab : undefined,
    wsub: typeof s.wsub === "string" ? s.wsub : undefined,
    newSale: s.newSale === "1" || s.newSale === true ? "1" : undefined,
    paymentIn: s.paymentIn === "1" || s.paymentIn === true ? "1" : undefined,
    category: typeof s.category === "string" ? s.category : undefined,
    newName: typeof s.newName === "string" ? s.newName : undefined,
  }),

  component: StoreAdmin,
  head: () => ({ meta: [
    { title: "Wholesale — Shriah ERP" },
    { name: "description", content: "Manage wholesale stock, sales, purchases and delivery settings." },
    { property: "og:title", content: "Wholesale — Shriah ERP" },
    { property: "og:description", content: "Wholesale stock, sales, purchases and delivery settings." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});




function StoreAdmin() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const { isSalesDelivery, isAdmin, can: rbaCan } = useUserAccess();
  const [moduleSetting, setModuleSetting] = useState<"delivery" | "stock" | null>(null);
  // Rules By Ahsan: each Wholesale tab / menu item has its own permission (always true for old-system users).
  const TAB_KEY: Record<string, string> = {
    dashboard: "wholesale.dashboard.view", sales: "wholesale.sale.view", purchases: "wholesale.purchase.view",
    customers: "wholesale.customers.view", payments: "wholesale.payment.view", orders: "wholesale.orders.view",
    wexpense: "wholesale.expense.view", website: "wholesale.website.view", products: "wholesale.products.view",
    categories: "wholesale.more_menu.categories", notifications: "wholesale.more_menu.alerts",
    suppliers: "wholesale.suppliers.view", ads: "wholesale.website.ads_manage",
  };
  const tabOk = (t: string) => !TAB_KEY[t] || rbaCan(TAB_KEY[t]);
  const menuOk = (item: string) => rbaCan("wholesale.more_menu.view") && rbaCan(`wholesale.more_menu.${item}`);
  const sdCost = useSalesDeliveryPermissions();
  const canViewCost = sdCost.can("view_purchase_rate");
  const openPurchase = () => (canViewCost ? setPurchaseOpen(true) : showPermissionWarning("view_purchase_rate"));
  const [tab, setTab] = useState(search.tab ?? "dashboard");
  const [salesSubTab, setSalesSubTab] = useState<"completed" | "bin">("completed");
  const [websiteSubTab, setWebsiteSubTab] = useState<"banners" | "ads" | "popups" | "notifications">(((["banners", "ads", "popups", "notifications"] as const).find((x) => x === search.wsub)) ?? "banners");


  const [importOpen, setImportOpen] = useState(false);
  const [saleOpen, setSaleOpen] = useState(false);
  const [purchaseOpen, setPurchaseOpen] = useState(false);
  const [saleInitial, setSaleInitial] = useState<any>(undefined);
  const [payOpen, setPayOpen] = useState(false);
  const [addCustomerOpen, setAddCustomerOpen] = useState(false);

  const openSale = (initial?: any) => { setSaleInitial(initial); setSaleOpen(true); };

  // Sync from deep-link search params
  useEffect(() => {
    if (search.tab && search.tab !== tab) setTab(search.tab);
    if (search.newSale === "1") {
      openSale(undefined);
      navigate({ search: (p: any) => ({ ...p, newSale: undefined }), replace: true, resetScroll: false });
    }
    if (search.paymentIn === "1") {
      setPayOpen(true);
      navigate({ search: (p: any) => ({ ...p, paymentIn: undefined }), replace: true, resetScroll: false });
    }
  }, [search.tab, search.newSale, search.paymentIn]);

  const sdTab = useSalesDeliveryPermissions();
  const handleTabChange = (v: string) => {
    if (v === "wexpense" && !sdTab.can("allow_expense")) return showPermissionWarning("allow_expense");
    setTab(v);
    navigate({ search: (p: any) => ({ ...p, tab: v }), replace: true, resetScroll: false });
  };

  const [recycleOpen, setRecycleOpen] = useState(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [tabsCustomizerOpen, setTabsCustomizerOpen] = useState(false);
  const [reportExportOpen, setReportExportOpen] = useState(false);
  const tabPrefs = useTabPrefs();

  const { data: activeBannerCount = 0 } = useQuery({
    queryKey: ["shop-ads-active-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("shop_ads")
        .select("*", { count: "exact", head: true })
        .eq("is_active", true);
      if (error) throw error;
      return count ?? 0;
    },
  });


  const advanced = !!search.tab;

  const moreMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full text-muted-foreground hover:text-foreground" aria-label="More actions">
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-56 rounded-2xl p-1.5">
        {isAdmin && <>
          <DropdownMenuItem onSelect={() => setModuleSetting("delivery")}><Settings2 className="me-2 h-4 w-4" />Delivery &amp; Sales permissions</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setModuleSetting("stock")}><Package className="me-2 h-4 w-4" />Stock Validation</DropdownMenuItem>
          <DropdownMenuSeparator />
        </>}
        {menuOk("categories") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => handleTabChange("categories")}>
          <Tag className="me-2 h-4 w-4" /> Category
        </DropdownMenuItem>)}
        {menuOk("customer_ledger") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => handleTabChange("customers")}>
          <Users className="me-2 h-4 w-4" /> Customer Ledger
        </DropdownMenuItem>)}
        {menuOk("alerts") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => handleTabChange("notifications")}>
          <Bell className="me-2 h-4 w-4" /> Alert
        </DropdownMenuItem>)}
        {menuOk("banner_ads") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => navigate({ to: "/banner-ads" })}>
          <Image className="me-2 h-4 w-4" /> Banner Ads
        </DropdownMenuItem>)}
        {menuOk("website_banners") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => navigate({ to: "/website-banners" })}>
          <Image className="me-2 h-4 w-4" /> Website Banners
        </DropdownMenuItem>)}
        {menuOk("website_settings") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => navigate({ to: "/website-settings" })}>
          <Settings2 className="me-2 h-4 w-4" /> Website Settings
        </DropdownMenuItem>)}
        {menuOk("invoice_settings") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => navigate({ to: "/invoice-settings" })}>
          <Settings2 className="me-2 h-4 w-4" /> Invoice Settings
        </DropdownMenuItem>)}
        {menuOk("suppliers_menu") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => handleTabChange("suppliers")}>
          <Truck className="me-2 h-4 w-4" /> Suppliers
        </DropdownMenuItem>)}
        {menuOk("stock_count") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => navigate({ to: "/stock-count" })}>
          <ClipboardList className="me-2 h-4 w-4" /> Stock Count
        </DropdownMenuItem>)}
        {menuOk("import_vyapar") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => setImportOpen(true)}>
          <FileSpreadsheet className="me-2 h-4 w-4" /> Import (Vyapar)
        </DropdownMenuItem>)}
        <DropdownMenuSeparator />
        {menuOk("report_export") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => setReportExportOpen(true)}>
          <FileTextIcon className="me-2 h-4 w-4" /> Export Wholesale Report
        </DropdownMenuItem>)}
        {menuOk("customize_tabs") && (
        <DropdownMenuItem className="cursor-pointer rounded-xl px-3 py-2.5 text-sm" onSelect={() => setTabsCustomizerOpen(true)}>
          <Settings2 className="me-2 h-4 w-4" /> Customize Tabs <FeatureHint id="g:/store-admin|Customize Tabs" className="ml-auto" />
        </DropdownMenuItem>)}

      </DropdownMenuContent>
    </DropdownMenu>
  );


  const tabContent: Record<string, React.ReactNode> = {
    dashboard: isSalesDelivery ? (
      <SalesDeliveryDashboard
        onNewSale={() => openSale(undefined)}
        onPaymentIn={() => setPayOpen(true)}
        onPurchase={openPurchase}
        onViewOrders={() => handleTabChange("orders")}
        onViewCustomers={() => handleTabChange("customers")}
        onViewProducts={() => handleTabChange("products")}
      />
    ) : (
      <DashboardTab
        activeBannerCount={activeBannerCount}
        onNewSale={() => openSale(undefined)}
        onPaymentIn={() => setPayOpen(true)}
        onViewOrders={() => handleTabChange("orders")}
        onAddProduct={() => handleTabChange("products")}
        onImport={() => setImportOpen(true)}
        onAddCustomer={() => setAddCustomerOpen(true)}
        onPurchase={openPurchase}
      />
    ),

    sales: (
      <SalesUnified
        sub={salesSubTab}
        onSubChange={setSalesSubTab}
        onNew={() => openSale(undefined)}
      />
    ),
    purchases: canViewCost ? <PurchasesTab onNew={openPurchase} /> : (
      <div className="rounded-xl border border-border/60 bg-muted/30 p-6 text-center text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">{SD_MESSAGES.view_purchase_rate.title}</p>
        <p className="mt-1">{SD_MESSAGES.view_purchase_rate.message}</p>
      </div>
    ),
    customers: <CustomersTab onAdd={() => setAddCustomerOpen(true)} />,
    payments: <PaymentsTab onPaymentIn={() => setPayOpen(true)} />,
    orders: (
      <OrdersTab
        onConvert={(o: Order) => openSale({
          partyName: o.customer_name, partyMobile: o.customer_mobile, orderId: o.id, notes: o.notes ?? "",
          items: (o.items ?? []).map((it: any) => ({ product_id: it.id ?? it.product_id ?? "", name: it.name, qty: Number(it.qty) || 1, price: Number(it.price) || 0 })),
        })}
      />
    ),
    wexpense: <WholesaleExpensesView embedded />,
    website: (
      <WebsiteSection sub={websiteSubTab} onSubChange={(v) => { setWebsiteSubTab(v); navigate({ search: (p: any) => ({ ...p, wsub: v }), replace: true, resetScroll: false }); }} activeBannerCount={activeBannerCount} />
    ),
    // legacy / secondary deep-links still supported
    products: <ProductsTab onImport={() => setImportOpen(true)} onOpenBin={() => setRecycleOpen(true)} />,
    categories: <CategoriesTab />,
    ads: <AdsTab />,
    notifications: <NotificationsTab />,
    suppliers: <SuppliersTab />,

  };

  const ALL_TOP_TABS: { value: string; label: string; icon: any }[] = [
    { value: "dashboard", label: "Dashboard", icon: LayoutGrid },
    { value: "sales",     label: "Sale",      icon: ShoppingBag },
    { value: "purchases", label: "Purchase",  icon: Truck },
    { value: "customers", label: "Customer",  icon: Users },
    { value: "payments",  label: "Payment",   icon: Wallet },
    { value: "orders",    label: "Order",     icon: ShoppingCart },
    { value: "wexpense",  label: "W. Expense", icon: ReceiptIcon },
    { value: "website",   label: "Website",   icon: Image },
  ];
  const BASE_TOP_TABS = (isSalesDelivery
    ? ALL_TOP_TABS.filter((t) => t.value !== "website")
    : ALL_TOP_TABS).filter((t) => tabOk(t.value));
  const TOP_TABS = applyTabPrefs(BASE_TOP_TABS, tabPrefs);
  const activeTopTab = TOP_TABS.find((t) => t.value === tab)?.value ?? BASE_TOP_TABS[0]?.value ?? "dashboard";
  const activeColorCls = TAB_COLORS[tabPrefs.activeColor] ?? TAB_COLORS.emerald;



  return (
    <div className="mx-auto w-full max-w-5xl space-y-3 pb-24">
      {/* Compact sticky ERP-style top tab bar */}
      <div className="sticky top-[var(--mobile-topbar-height,0px)] z-10 -mx-4 border-b border-border/50 bg-background/90 px-3 py-1.5 backdrop-blur supports-[backdrop-filter]:bg-background/75 md:static md:mx-0 md:border-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none">
        <div className="flex items-center gap-1.5">
          <div className="-mx-1 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <div className="inline-flex w-auto min-w-full gap-1 px-1">
              {TOP_TABS.map((t) => {
                const Icon = t.icon;
                const active = activeTopTab === t.value;
                return (
                  <button
                    key={t.value}
                    type="button"
                    onClick={() => handleTabChange(t.value)}
                    className={`flex items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] font-medium transition-colors duration-150 ${
                      active
                        ? `${activeColorCls.bg} ${activeColorCls.text}`
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    <span>{t.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
          {!isSalesDelivery && rbaCan("wholesale.more_menu.view") && moreMenu}
        </div>
      </div>


      {/* Active tab content (lazy: only the active one is rendered) */}
      <Suspense fallback={<div role="status" className="py-10 text-center text-sm text-muted-foreground">Loading…</div>}><>{!tabOk(tab) || (tab === "wexpense" && !sdTab.can("allow_expense")) ? (
        BASE_TOP_TABS.length && tabOk(activeTopTab) && activeTopTab !== tab ? tabContent[activeTopTab] : (
          <div className="rounded-xl border border-border/60 bg-muted/30 p-6 text-center text-sm text-muted-foreground">You don't have permission to access this page.</div>
        )) : (tabContent[tab] ?? (tabOk("dashboard") ? tabContent.dashboard : tabContent[activeTopTab] ?? null))}</></Suspense>







      {importOpen && <Suspense fallback={null}><VyaparImportDialog open={importOpen} onOpenChange={setImportOpen} /></Suspense>}
      {isAdmin && <ModuleSettingsSheet open={moduleSetting !== null} onOpenChange={(open) => { if (!open) setModuleSetting(null); }} title={moduleSetting === "delivery" ? "Delivery & Sales permissions" : "Stock Validation"}>
        {moduleSetting === "delivery" ? <SalesDeliveryPermissionsPanel /> : <StockValidationSection />}
      </ModuleSettingsSheet>}
      {reportExportOpen && <Suspense fallback={null}><WholesaleReportExportDialog open={reportExportOpen} onOpenChange={setReportExportOpen} /></Suspense>}
      <TransactionDialog open={saleOpen} onOpenChange={setSaleOpen} kind="sale" initial={saleInitial} />
      <TransactionDialog open={purchaseOpen} onOpenChange={setPurchaseOpen} kind="purchase" />
      <PosPaymentInDialog open={payOpen} onOpenChange={setPayOpen} initialCustomer={null} />
      <PosCustomerAddDialog open={addCustomerOpen} onOpenChange={setAddCustomerOpen} />

      {/* Recycle Bin sheet */}
      <Sheet open={recycleOpen} onOpenChange={setRecycleOpen}>
        <SheetContent side="right" className="w-full sm:max-w-xl overflow-y-auto">
          <SheetHeader><SheetTitle className="flex items-center gap-1">Recycle Bin <FeatureHint id="g:/store-admin|Delete sale" /></SheetTitle></SheetHeader>
          <div className="mt-4"><RecycleBin /></div>
        </SheetContent>
      </Sheet>

      <DemoCleanupDialog open={demoOpen} onOpenChange={setDemoOpen} />

      <WholesaleTabsCustomizer
        open={tabsCustomizerOpen}
        onOpenChange={setTabsCustomizerOpen}
        allTabs={BASE_TOP_TABS}
      />
    </div>
  );
}



/* ============ SECTION WRAPPER ============ */

function SectionTabs({
  title, value, onValueChange, tabs, children,
}: {
  title: string;
  value: string;
  onValueChange: (v: string) => void;
  tabs: { value: string; label: string; icon: any }[];
  children: React.ReactNode;
}) {
  const isActive = tabs.some((t) => t.value === value);
  // Default to first tab if current isn't in this group (each section keeps its own children visible only when active)
  return (
    <section>
      <Tabs value={isActive ? value : tabs[0].value} onValueChange={onValueChange}>

        <div className="-mx-1 overflow-x-auto">
          <TabsList className="inline-flex w-auto min-w-full gap-1 rounded-2xl">
            {tabs.map((t) => {
              const Icon = t.icon;
              return (
                <TabsTrigger key={t.value} value={t.value} className="rounded-xl px-3">
                  <Icon className="me-1.5 h-4 w-4" />
                  <span>{t.label}</span>
                </TabsTrigger>
              );
            })}
          </TabsList>
        </div>
        {isActive ? children : null}
      </Tabs>
    </section>
  );
}

/* ============ BUSINESS OVERVIEW ============ */

function BusinessOverview() {
  const { workingDate } = useWorkingDate();
  const stats = useQuery({
    queryKey: ["store-admin-overview", workingDate],
    staleTime: 60_000,
    queryFn: async () => {
      const [wy, wm, wd] = workingDate.split("-").map(Number);
      const dayStart = new Date(wy, (wm || 1) - 1, wd || 1); dayStart.setHours(0, 0, 0, 0);
      const dayEnd = new Date(dayStart); dayEnd.setHours(23, 59, 59, 999);
      const iso = dayStart.toISOString();
      const isoEnd = dayEnd.toISOString();
      const [orders, products, sales, purchases, customers, payments] = await Promise.all([
        supabase.from("shop_orders").select("status", { count: "exact", head: true }).eq("status", "pending").eq("is_deleted", false),
        supabase.from("shop_products_safe").select("price,purchase_price,stock,min_stock").eq("is_deleted", false),
        supabase.from("shop_sales" as any).select("total,created_at").gte("created_at", iso).lte("created_at", isoEnd).eq("is_deleted", false),
        supabase.from("shop_purchases").select("total,created_at").gte("created_at", iso).lte("created_at", isoEnd).eq("is_deleted", false),
        supabase.from("pos_customers").select("opening_due").eq("is_active", true).eq("is_deleted", false),
        supabase.from("pos_payments" as any).select("amount,kind"),
      ]);
      const pendingOrders = orders.count ?? 0;
      // Vyapar parity: clamp negative stock to 0 in valuation (still visible elsewhere).
      const stockValue = (products.data ?? []).reduce((s, p: any) => {
        const qty = Math.max(0, Number(p.stock ?? 0));
        const cost = Number(p.purchase_price ?? 0) || Number(p.price ?? 0);
        return s + qty * cost;
      }, 0);
      const lowStock = (products.data ?? []).filter((p: any) => {
        const st = Number(p.stock ?? 0);
        const min = Number(p.min_stock ?? 0);
        return st <= 0 || (min > 0 && st <= min);
      }).length;
      const negativeStock = (products.data ?? []).filter((p: any) => Number(p.stock ?? 0) < 0).length;
      const todaySales = (sales.data ?? []).reduce((s: number, r: any) => s + Number(r.total ?? 0), 0);
      const todayPurchases = (purchases.data ?? []).reduce((s: number, r: any) => s + Number(r.total ?? 0), 0);

      // Customer due (approximation): sum of opening_due + (sales totals) – (payment_in totals)
      // Use sales totals + opening due − payments for a rough but cheap snapshot.
      const opening = (customers.data ?? []).reduce((s: number, r: any) => s + Number(r.opening_due ?? 0), 0);
      const allSalesQ = await supabase.from("shop_sales" as any).select("total,due_amount,customer_id").eq("is_deleted", false);
      const dueSum = (allSalesQ.data ?? []).reduce((s: number, r: any) => s + Number(r.due_amount ?? 0), 0);
      const paidIn = (payments.data ?? []).filter((p: any) => p.kind === "payment_in").reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);
      const customerDue = Math.max(0, opening + dueSum - paidIn);

      return { pendingOrders, stockValue, lowStock, negativeStock, todaySales, todayPurchases, customerDue };
    },
  });

  const d = stats.data;
  return (
    <section>
      <SectionHeader title="Business overview" icon={LayoutGrid} hint="Today" />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <StatCard icon={ShoppingBag} label="Today sales"     value={d ? `SAR ${Math.round(d.todaySales).toLocaleString()}` : "—"} tone="primary" />
        <StatCard icon={Truck}       label="Today purchase"  value={d ? `SAR ${Math.round(d.todayPurchases).toLocaleString()}` : "—"} />
        <StatCard icon={Wallet}      label="Customer due"    value={d ? `SAR ${Math.round(d.customerDue).toLocaleString()}` : "—"} tone={d && d.customerDue > 0 ? "danger" : undefined} />
        <StatCard icon={Package}     label="Stock value"     value={d ? `SAR ${Math.round(d.stockValue).toLocaleString()}` : "—"} />
        <StatCard icon={ShoppingCart} label="Pending orders" value={d?.pendingOrders ?? "—"} tone={d && d.pendingOrders > 0 ? "primary" : undefined} />
      </div>
      {d && d.negativeStock > 0 && (
        <Link to="/low-stock" className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-500/40 bg-rose-500/5 px-3 py-2 text-[12px] text-rose-700 dark:text-rose-300 hover:bg-rose-500/10">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" /> ⚠ {d.negativeStock} product{d.negativeStock === 1 ? "" : "s"} need stock update (negative stock)</span>
          <span className="text-[11px] font-medium underline">Open Low Stock</span>
        </Link>
      )}
      {d && d.lowStock > 0 && (
        <Link to="/low-stock" className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2 text-[12px] text-amber-700 dark:text-amber-300 hover:bg-amber-500/10">
          <span className="flex items-center gap-2"><AlertCircle className="h-4 w-4" /> {d.lowStock} product{d.lowStock === 1 ? "" : "s"} low or out of stock</span>
          <span className="text-[11px] font-medium underline">View</span>
        </Link>
      )}
    </section>
  );
}

function QuickActions({
  onImport, onOrders, onSale, onPurchase, onPaymentIn, onAddCustomer, onBannerAds, activeBannerCount,
}: {
  onImport: () => void; onOrders: () => void; onSale: () => void;
  onPurchase: () => void; onPaymentIn: () => void; onAddCustomer: () => void;
  onBannerAds?: () => void; activeBannerCount?: number;
}) {
  return (
    <section>
      <SectionHeader title="Quick actions" />
      <Card className="p-2.5">
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
          <ActionBtn icon={ShoppingBag} label="New sale"     onClick={onSale} accent />
          <ActionBtn icon={Truck}       label="New purchase" onClick={onPurchase} />
          <ActionBtn icon={Wallet}      label="Payment In"   onClick={onPaymentIn} />
          <ActionBtn icon={UserPlus}    label="Add customer" onClick={onAddCustomer} />
          <ActionBtn icon={FileSpreadsheet} label="Import Vyapar" onClick={onImport} />
          <ActionBtn icon={ShoppingCart} label="Open orders" onClick={onOrders} />
          <ActionBtn icon={Image} label="Banner Ads" onClick={onBannerAds} badge={activeBannerCount} />
          <WholesaleExpensesAction render={(go) => <ActionBtn icon={ReceiptIcon} label="Expenses" onClick={go} />} />
        </div>
      </Card>
    </section>
  );
}

/** Opens Wholesale Expenses; restricted users without permission get the top warning instead. */
function WholesaleExpensesAction({ render }: { render: (go: () => void) => React.ReactNode }) {
  const navigate = useNavigate();
  const sd = useSalesDeliveryPermissions();
  return <>{render(() => (sd.can("allow_expense") ? navigate({ to: "/store-admin/expenses" }) : showPermissionWarning("allow_expense")))}</>;
}

type TxnRow = {
  id: string; invoice_number: number; txn_date: string; created_at: string;
  items: any[]; subtotal: number; tax: number; total: number; status: string;
  notes: string | null; discount?: number;
  customer_name?: string; customer_mobile?: string | null;
  supplier_name?: string; supplier_mobile?: string | null;
};

function SalesTab({ onNew }: { onNew: () => void }) {
  return <TxnList kind="sale" onNew={onNew} />;
}

function SalesUnified({
  sub, onSubChange, onNew,
}: {
  sub: "completed" | "bin";
  onSubChange: (v: "completed" | "bin") => void;
  onNew: () => void;
}) {
  return (
    <div className="space-y-3">
      <WholesaleTotalSaleCard />
      <WholesaleReturnsMiniCard />

      <div className="-mx-1 overflow-x-auto">
        <div className="inline-flex w-auto min-w-full gap-1 rounded-2xl bg-muted/50 p-1">
          {[
            { v: "completed", label: "Completed Sales" },
            { v: "bin",       label: "Recycle Bin" },
          ].map((t) => (
            <button
              key={t.v}
              type="button"
              onClick={() => onSubChange(t.v as any)}
              className={`flex-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                sub === t.v ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {sub === "completed" && <TxnList kind="sale" onNew={onNew} />}
      {sub === "bin"       && <div className="rounded-xl border border-border bg-card p-1"><RecycleBin /></div>}
    </div>
  );
}

function PaymentsTab({ onPaymentIn }: { onPaymentIn: () => void }) {
  return (
    <div className="space-y-3">
      <Card className="flex items-center justify-between gap-3 p-3">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">Record customer payment</p>
          <p className="text-[11px] text-muted-foreground">Apply a payment against open dues or as advance.</p>
        </div>
        <Button onClick={onPaymentIn} className="rounded-xl">
          <Wallet className="me-1.5 h-4 w-4" /> Payment In
        </Button>
      </Card>
      <CustomersTab onAdd={() => undefined} />
    </div>
  );
}

function WebsiteSection({
  sub, onSubChange, activeBannerCount,
}: {
  sub: "banners" | "ads" | "popups" | "notifications";
  onSubChange: (v: "banners" | "ads" | "popups" | "notifications") => void;
  activeBannerCount: number;
}) {
  const { can } = useUserAccess();
  const subOk = (v: string) => can(`wholesale.website.${v}_manage`);
  return (
    <div className="space-y-3">
      <WebsiteOverviewCard activeAds={activeBannerCount} />
      <div className="-mx-1 overflow-x-auto">
        <div className="inline-flex w-auto min-w-full gap-1 rounded-2xl bg-muted/50 p-1">
          {[
            { v: "banners", label: "Website Banners" },
            { v: "ads", label: `Website Ads${activeBannerCount ? ` (${activeBannerCount})` : ""}` },
            { v: "popups", label: "Popup Ads" },
            { v: "notifications", label: "Notifications" },
          ].filter((t) => subOk(t.v)).map((t) => (
            <button
              key={t.v}
              type="button"
              onClick={() => onSubChange(t.v as any)}
              className={`flex-1 whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-medium transition-colors ${
                sub === t.v ? "bg-background shadow-sm text-foreground" : "text-muted-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {sub === "banners" && subOk("banners") && <WebsiteBannersManager />}
      {sub === "ads" && subOk("ads") && <AdsTab />}
      {sub === "popups" && subOk("popups") && <PopupAdsManager />}
      {sub === "notifications" && subOk("notifications") && <NotificationsTab />}
    </div>
  );
}

function WebsiteOverviewCard({ activeAds }: { activeAds: number }) {
  const navigate = useNavigate();
  const { data: ws } = useWebsiteSettings();
  const meta = useQuery({
    queryKey: ["website-hub-meta"],
    staleTime: 30_000,
    queryFn: async () => {
      const now = new Date().toISOString();
      const [b, p, w] = await Promise.all([
        (supabase as any).from("shop_banners").select("id,start_date,end_date").eq("is_active", true),
        supabase.from("shop_products_safe").select("id", { count: "exact", head: true }).eq("is_deleted", false),
        (supabase as any).from("website_settings").select("updated_at").eq("id", 1).maybeSingle(),
      ]);
      const banners = ((b.data ?? []) as any[]).filter((x) => (!x.start_date || x.start_date <= now) && (!x.end_date || x.end_date >= now)).length;
      return { banners, products: p.count ?? 0, updated: (w.data as any)?.updated_at as string | null | undefined };
    },
  });
  const live = !ws?.maintenanceMode && ws?.enableOnlineOrders !== false;
  const offline = !!ws?.maintenanceMode;
  const url = typeof window !== "undefined" ? `${window.location.origin}/store` : "/store";
  const name = ws?.websiteTitle || ws?.companyName || "Wholesale Store";
  const stats = [
    { label: "Status", value: offline ? "Offline" : "Live" },
    { label: "Active banners", value: meta.data?.banners ?? "—" },
    { label: "Active ads", value: activeAds },
    { label: "Products", value: meta.data?.products ?? "—" },
  ];
  return (
    <Card className="overflow-hidden rounded-[22px] p-0">
      <div className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <div className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-primary/10 text-primary"><Globe className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <p className="truncate text-base font-bold">{name}</p>
              <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ${offline ? "bg-destructive/10 text-destructive" : "bg-success/10 text-success"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${offline ? "bg-destructive" : "bg-success animate-pulse"}`} />{offline ? "Offline" : "Live"}
              </span>
            </div>
            <p className="truncate text-[11px] text-muted-foreground">{url.replace(/^https?:\/\//, "")}</p>
            {meta.data?.updated && <p className="text-[11px] text-muted-foreground">Settings updated {new Date(meta.data.updated).toLocaleString()}</p>}
            {live === false && !offline && <p className="text-[11px] text-warning-foreground dark:text-warning">Online orders are turned off</p>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-10 rounded-xl" onClick={() => window.open("/store", "_blank", "noopener")}><ExternalLink className="me-1.5 h-4 w-4" />Visit Website</Button>
          <Button variant="outline" className="h-10 rounded-xl" onClick={() => navigate({ to: "/website-settings" })}><Settings2 className="me-1.5 h-4 w-4" />Website Settings</Button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button onClick={() => navigate({ to: "/website-settings", search: { tab: "branding" } as any })} className="rounded-xl bg-muted/50 px-3 py-2 text-start text-xs font-medium hover:bg-muted">Branding & Text</button>
          <button onClick={() => navigate({ to: "/website-settings", search: { tab: "orders" } as any })} className="rounded-xl bg-muted/50 px-3 py-2 text-start text-xs font-medium hover:bg-muted">WhatsApp Order Number</button>
        </div>
      </div>
      <div className="grid grid-cols-4 divide-x divide-border/60 border-t border-border/60 bg-muted/30">
        {stats.map((x) => (
          <div key={x.label} className="min-w-0 px-2 py-2 text-center">
            <p className="truncate text-sm font-bold">{x.value}</p>
            <p className="truncate text-[10px] text-muted-foreground">{x.label}</p>
          </div>
        ))}
      </div>
    </Card>
  );
}

function PurchasesTab({ onNew }: { onNew: () => void }) {
  return <TxnList kind="purchase" onNew={onNew} />;
}

function TxnList({ kind, onNew }: { kind: "sale" | "purchase"; onNew: () => void }) {
  const qc = useQueryClient();
  const navigateRoot = useNavigate();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const table = kind === "sale" ? "shop_sales" : "shop_purchases";

  const rows = useQuery({
    queryKey: [`admin-${kind}s`],
    queryFn: async (): Promise<TxnRow[]> => {
      const { data, error } = await supabase.from(table)
        .select("*")
        .eq("is_deleted", false)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as any;
    },
  });

  const cancel = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await softDelete(table as any, id);
      if (error) throw new Error(error.message);
      return id;
    },
    onMutate: async (id: string) => {
      const key = [`admin-${kind}s`];
      await qc.cancelQueries({ queryKey: key });
      const prev = qc.getQueryData<TxnRow[]>(key);
      qc.setQueryData<TxnRow[]>(key, (old) => (old ?? []).filter((r) => r.id !== id));
      return { prev };
    },
    onError: (e: any, _id, ctx: any) => {
      if (ctx?.prev) qc.setQueryData([`admin-${kind}s`], ctx.prev);
      toast.error(e?.message ?? "Failed");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: [`admin-${kind}s`] });
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["store-admin-overview"] });
      qc.invalidateQueries({ queryKey: ["pos-customer-due-map"] });
      qc.invalidateQueries({ queryKey: ["pos-balance"] });
      qc.invalidateQueries({ queryKey: ["pos-customer-statement"] });
      qc.invalidateQueries({ queryKey: ["warehouse-value"] });
      toast.success("Moved to Recycle Bin — stock restored");
    },
  });

  const share = async (r: TxnRow) => {
    let partyTaxNo: string | undefined;
    if (kind === "sale") {
      const { fetchCustomerVatForSale } = await import("@/lib/pos-ledger");
      const vat = await fetchCustomerVatForSale({
        customer_id: (r as any).customer_id,
        customer_mobile: (r as any).customer_mobile,
      });
      partyTaxNo = vat ?? undefined;
    }
    openInvoiceShare({
      kind,
      invoiceNumber: r.invoice_number,
      date: new Date(r.txn_date ?? r.created_at).toLocaleDateString(),
      timestamp: r.created_at ?? r.txn_date,
      partyLabel: kind === "sale" ? "Customer" : "Supplier",
      partyName: (kind === "sale" ? r.customer_name : r.supplier_name) ?? "",
      partyMobile: (kind === "sale" ? r.customer_mobile : r.supplier_mobile) ?? undefined,
      partyTaxNo,
      items: r.items as any,
      subtotal: Number(r.subtotal),
      discount: Number(r.discount ?? 0),
      tax: Number(r.tax),
      total: Number(r.total),
      notes: r.notes ?? undefined,
    });
  };

  return (
    <div>
      <div className="mb-3 flex justify-end">
        {kind === "sale" ? (
          <div className="grid w-full grid-cols-2 gap-2 sm:w-[24rem]">
            <Button onClick={onNew} className="h-10 min-w-0 rounded-xl px-3 text-xs font-semibold sm:text-sm">
              <Plus className="h-4 w-4" /> New Sale
            </Button>
            <Button
              onClick={() => navigateRoot({ to: "/sales-return", search: { new: 1 } as any })}
              className="h-10 min-w-0 rounded-xl px-3 text-xs font-semibold sm:text-sm"
            >
              <Undo2 className="h-4 w-4" /> New Sales Return <FeatureHint id="g:/store-admin|New Sales Return" />
            </Button>
          </div>
        ) : (
          <Button onClick={onNew} className="h-10 rounded-xl gap-1"><Plus className="h-4 w-4" /> New {kind}</Button>
        )}
      </div>
      {rows.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> :
       rows.data?.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">No {kind}s yet.</Card>
       ) : (
        <div className="space-y-2">
          {rows.data?.map(r => {
            const name = kind === "sale" ? r.customer_name : r.supplier_name;
            return (
              <Card
                key={r.id}
                className="cursor-pointer p-3 transition-colors hover:bg-muted/40"
                onClick={() => setDetailId(r.id)}
              >
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold">#{r.invoice_number}</span>
                    </div>
                    <p className="truncate text-sm font-medium">{name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {r.items.length} items · {new Date(r.created_at).toLocaleString()}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-base font-bold">SAR {Number(r.total).toFixed(2)}</p>
                    <div className="mt-1 flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Share to WhatsApp" onClick={() => share(r)}>
                        <MessageCircle className="h-4 w-4 text-emerald-600" />
                      </Button>
                      <Button size="icon" variant="ghost" className="h-7 w-7" title="Move to Recycle Bin"
                        onClick={() => confirm(`Delete this ${kind}? Stock will be restored. You can recover it from Recycle Bin.`) && cancel.mutate(r.id)}>
                        <Trash2 className="h-4 w-4 text-rose-500" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
       )}

      {kind === "sale" ? (
        <PosSaleDetailsDialog open={!!detailId} onOpenChange={(v) => !v && setDetailId(null)} saleId={detailId} />
      ) : (
        <PurchaseDetailsDialog open={!!detailId} onOpenChange={(v) => !v && setDetailId(null)} purchaseId={detailId} />
      )}
    </div>
  );
}

/* ============ CUSTOMERS ============ */

function DemoCleanupDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const [confirmText, setConfirmText] = useState("");
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const tables: { t: string; col: string }[] = [
        { t: "shop_sales", col: "notes" },
        { t: "shop_purchases", col: "notes" },
        { t: "shop_orders", col: "notes" },
        { t: "pos_customers", col: "notes" },
        { t: "shop_products", col: "description" },
      ];
      let total = 0, failed = 0;
      for (const { t, col } of tables) {
        const { data, error } = await (supabase as any).from(t).select("id").ilike(col, "%demo%").eq("is_deleted", false);
        if (error) { failed++; continue; }
        for (const r of (data ?? []) as { id: string }[]) {
          const res = await softDelete(t as any, r.id);
          if (res.error) failed++; else total++;
        }
      }
      toast.success(`Cleared ${total} demo/test record${total === 1 ? "" : "s"}${failed ? ` · ${failed} failed` : ""}`);
      qc.invalidateQueries();
      onOpenChange(false);
      setConfirmText("");
    } finally { setBusy(false); }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!busy) { onOpenChange(v); if (!v) setConfirmText(""); } }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-destructive">Clear demo / test data</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 text-sm">
          <p className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-[13px] text-destructive">
            This will move every <strong>sale, purchase, order, customer, and product</strong> whose notes or description contain the word
            <code className="mx-1 rounded bg-destructive/10 px-1.5">demo</code>
            to the Recycle Bin. Stock will reverse automatically. You can restore from the Recycle Bin.
          </p>
          <div>
            <label className="text-xs font-medium text-muted-foreground">Type <code className="rounded bg-muted px-1">DELETE</code> to confirm</label>
            <Input value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder="DELETE" autoFocus />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancel</Button>
          <Button variant="destructive" disabled={busy || confirmText !== "DELETE"} onClick={run}>
            {busy ? "Clearing…" : "Move demo data to Recycle Bin"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}




function DashboardTab({
  activeBannerCount,
  onNewSale, onPaymentIn, onViewOrders, onAddProduct, onImport, onAddCustomer, onPurchase,
}: {
  activeBannerCount: number;
  onNewSale: () => void;
  onPaymentIn: () => void;
  onViewOrders: () => void;
  onAddProduct: () => void;
  onImport: () => void;
  onAddCustomer: () => void;
  onPurchase: () => void;
}) {
  return <WholesaleDashboard />;
}

function SuppliersTab() {
  return <PartyManager defaultType="supplier" />;
}


/* ============ SALES & DELIVERY DASHBOARD (no financial KPIs) ============ */

function SalesDeliveryDashboard({
  onNewSale, onPaymentIn, onPurchase, onViewOrders, onViewCustomers, onViewProducts,
}: {
  onNewSale: () => void;
  onPaymentIn: () => void;
  onPurchase: () => void;
  onViewOrders: () => void;
  onViewCustomers: () => void;
  onViewProducts: () => void;
}) {
  const { workingDate } = useWorkingDate();
  const { dayIso, dayEndIso } = useMemo(() => {
    const [wy, wm, wd] = workingDate.split("-").map(Number);
    const s = new Date(wy, (wm || 1) - 1, wd || 1); s.setHours(0, 0, 0, 0);
    const e = new Date(s); e.setHours(23, 59, 59, 999);
    return { dayIso: s.toISOString(), dayEndIso: e.toISOString() };
  }, [workingDate]);

  const ops = useQuery({
    queryKey: ["sales-delivery-overview", dayIso],
    staleTime: 60_000,
    queryFn: async () => {
      const [pending, salesToday, purchasesToday] = await Promise.all([
        supabase.from("shop_orders").select("id", { count: "exact", head: true }).eq("status", "pending").eq("is_deleted", false),
        supabase.from("shop_sales" as any).select("id", { count: "exact", head: true }).gte("created_at", dayIso).lte("created_at", dayEndIso).eq("is_deleted", false),
        supabase.from("shop_purchases").select("id", { count: "exact", head: true }).gte("created_at", dayIso).lte("created_at", dayEndIso).eq("is_deleted", false),
      ]);
      return {
        pendingOrders: pending.count ?? 0,
        salesCount: salesToday.count ?? 0,
        purchaseCount: purchasesToday.count ?? 0,
      };
    },
  });

  const recent = useQuery({
    queryKey: ["sales-delivery-recent"],
    staleTime: 30_000,
    queryFn: async () => {
      const [sales, purchases, payments] = await Promise.all([
        supabase.from("shop_sales" as any).select("id,invoice_number,total,created_at,customer_name").eq("is_deleted", false).order("created_at", { ascending: false }).limit(8),
        supabase.from("shop_purchases").select("id,total,created_at,party_name").eq("is_deleted", false).order("created_at", { ascending: false }).limit(8),
        supabase.from("pos_payments" as any).select("id,amount,created_at,kind,notes").eq("kind", "payment_in").order("created_at", { ascending: false }).limit(8),
      ]);
      const items: { id: string; kind: string; title: string; subtitle: string; amount: number; at: string }[] = [
        ...((sales.data ?? []) as any[]).map((r) => ({ id: `s-${r.id}`, kind: "Sale", title: r.customer_name ?? `Invoice #${r.invoice_number ?? ""}`, subtitle: r.invoice_number ? `#${r.invoice_number}` : "Sale", amount: Number(r.total ?? 0), at: r.created_at })),
        ...((purchases.data ?? []) as any[]).map((r) => ({ id: `p-${r.id}`, kind: "Purchase", title: r.party_name ?? "Purchase", subtitle: "Purchase", amount: Number(r.total ?? 0), at: r.created_at })),
        ...((payments.data ?? []) as any[]).map((r) => ({ id: `pi-${r.id}`, kind: "Payment In", title: r.notes ?? "Payment received", subtitle: "Payment In", amount: Number(r.amount ?? 0), at: r.created_at })),
      ];
      return items.sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 12);
    },
  });

  const d = ops.data;

  return (
    <div className="space-y-4">
      <section>
        <SectionHeader title="Quick actions" icon={LayoutGrid} hint="Sales & Delivery" />
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <ActionTile icon={ShoppingBag} label="New Sale" onClick={onNewSale} tone="primary" />
          <ActionTile icon={Truck} label="Purchase" onClick={onPurchase} />
          <ActionTile icon={Wallet} label="Payment In" onClick={onPaymentIn} />
          <ActionTile icon={Users} label="Customers" onClick={onViewCustomers} />
          <ActionTile icon={ShoppingCart} label="Pending Orders" onClick={onViewOrders} badge={d?.pendingOrders} />
          <ActionTile icon={Package} label="Products" onClick={onViewProducts} />
          <WholesaleExpensesAction render={(go) => <ActionTile icon={ReceiptIcon} label="Expenses" onClick={go} />} />
        </div>
      </section>

      <section>
        <SectionHeader title="Today's activity" icon={Activity} hint="Counts only" />
        <div className="grid grid-cols-3 gap-2">
          <Card className="p-3"><div className="text-[11px] text-muted-foreground">Sales today</div><div className="text-xl font-bold">{d ? d.salesCount : "—"}</div></Card>
          <Card className="p-3"><div className="text-[11px] text-muted-foreground">Purchases today</div><div className="text-xl font-bold">{d ? d.purchaseCount : "—"}</div></Card>
          <Card className="p-3"><div className="text-[11px] text-muted-foreground">Pending orders</div><div className="text-xl font-bold">{d ? d.pendingOrders : "—"}</div></Card>
        </div>
      </section>

      <section>
        <SectionHeader title="Recent entries" icon={ClipboardList} hint="Latest 12" />
        <Card className="divide-y divide-border/60">
          {(recent.data ?? []).length === 0 ? (
            <div className="p-4 text-center text-sm text-muted-foreground">No recent activity</div>
          ) : (recent.data ?? []).map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium">{r.title}</div>
                <div className="text-[11px] text-muted-foreground">{r.kind} • {new Date(r.at).toLocaleString()}</div>
              </div>
              <div className="text-sm font-bold tabular-nums">SAR {r.amount.toFixed(2)}</div>
            </div>
          ))}
        </Card>
      </section>
    </div>
  );
}




function ActionTile({ icon: Icon, label, onClick, tone, badge }: { icon: any; label: string; onClick: () => void; tone?: "primary" | "return"; badge?: number }) {
  const toneClasses =
    tone === "primary"
      ? "bg-primary/5"
      : tone === "return"
        ? "bg-rose-500/5 border-rose-500/30"
        : "bg-card";
  const iconClasses =
    tone === "primary"
      ? "bg-primary/15 text-primary"
      : tone === "return"
        ? "bg-rose-500/15 text-rose-600"
        : "bg-muted text-muted-foreground";
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex flex-col items-start gap-2 rounded-2xl border border-border/60 p-3 text-left transition-colors hover:bg-muted/50 ${toneClasses}`}
    >
      <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${iconClasses}`}>
        <Icon className="h-4.5 w-4.5" />
      </div>
      <div className="text-sm font-semibold">{label}</div>
      {typeof badge === "number" && badge > 0 && (
        <span className="absolute right-2 top-2 rounded-full bg-rose-500 px-1.5 py-0.5 text-[10px] font-bold text-white">{badge}</span>
      )}
    </button>
  );
}
