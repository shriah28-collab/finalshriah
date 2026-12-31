import { fetchAllRows } from "@/lib/fetch-all-rows";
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
import { ProductImageUpload } from "@/components/product-image-upload";
import { ProductGalleryUpload } from "@/components/product-gallery-upload";
import { TransactionDialog } from "@/components/transaction-dialog";
import { openInvoiceShare } from "@/lib/invoice-formats";
import { useConfirm } from "@/hooks/use-confirm";
import { thumbUrl, thumbFallback } from "@/lib/thumb";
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
import { FileText as FileTextIcon } from "lucide-react";




import { getRouteApi } from "@tanstack/react-router";
import { Field, ToggleRow, SectionHeader, StatCard, ActionBtn, type Product, type Category, type Order, type Notif } from "./shared";



const Route = getRouteApi("/_app/store-admin");
const NOT_ALLOWED = "Not saved. You do not have permission to change this product.";
const STOCK_NOT_SAVED = "Not saved. The stock changed meanwhile, or you do not have permission. Open the product again.";
const ProductExportDialog = lazy(() => import("@/components/product-export-dialog").then((m) => ({ default: m.ProductExportDialog })));

export function ProductsTab({ onImport, onOpenBin }: { onImport: () => void; onOpenBin?: () => void }) {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const activeCategoryId = search.category ?? null;
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Product> | null>(null);
  // The product exactly as it was when the form opened, to see what was really changed.
  const openedRef = useRef<Partial<Product> | null>(null);
  useEffect(() => {
    openedRef.current = editing;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing?.id]);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scannerDup, setScannerDup] = useState<{ id: string; name: string; barcode: string } | null>(null);

  async function handleProductScan(code: string) {
    if (!editing) return;
    // Backward compat: a scanned code may live in item_code (Product Barcode)
    // or in the legacy barcode column. Check both.
    const { data } = await supabase
      .from("shop_products_safe")
      .select("id,name,item_code,barcode")
      .or(`item_code.eq.${code},barcode.eq.${code}`)
      .eq("is_deleted", false)
      .limit(1)
      .maybeSingle();
    if (data && data.id !== editing.id) {
      setScannerOpen(false);
      setScannerDup({ id: data.id as string, name: data.name as string, barcode: code });
      return;
    }
    setEditing({ ...editing, item_code: code });
    setScannerOpen(false);
    toast.success(`Product barcode set: ${code}`);
  }
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmBulk, setConfirmBulk] = useState(false);
  const [stockFilter, setStockFilter] = useState<"all" | "in" | "low" | "zero" | "negative">("all");
  // Inactive products are hidden from the default list and search until "Inactive" or "All" is chosen.
  const [statusFilter, setStatusFilter] = useState<"active" | "inactive" | "all">("active");
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 300);
  const [deleteTarget, setDeleteTarget] = useState<Product | null>(null);
  const [visibleCount, setVisibleCount] = useState(30);
  const [nameFocused, setNameFocused] = useState(false);
  const nextProductFieldRef = useRef<HTMLInputElement | null>(null);
  const [printOpen, setPrintOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);

  // Auto-open New Product dialog when arriving with ?newName=...
  useEffect(() => {
    const n = search.newName;
    if (!n || editing) return;
    setEditing({
      name: n,
      is_visible: true,
      show_stock: true,
      tax_rate: 15,
      compare_price: null,
      category_id: activeCategoryId,
    } as Partial<Product>);
    navigate({ search: (p: any) => ({ ...p, newName: undefined }), replace: true, resetScroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search.newName]);




  const products = useQuery({
    queryKey: ["admin-products"],
    queryFn: async (): Promise<Product[]> => {
      const { data, error } = await fetchAllRows(() => supabase.from("shop_products_safe").select("*").eq("is_deleted", false).order("sort_order").order("name"));
      if (error) throw error;
      return (data ?? []) as Product[];
    },
  });

  const cats = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase.from("shop_categories").select("*").order("sort_order");
      if (error) throw error;
      return (data ?? []) as Category[];
    },
  });
  const catMap = useMemo(
    () => new Map((cats.data ?? []).map((c) => [c.id, c])),
    [cats.data],
  );
  const activeCategory = activeCategoryId ? catMap.get(activeCategoryId) : null;

  const filtered = useMemo(() => {
    const list = products.data ?? [];
    const q = debouncedQuery.trim().toLowerCase();
    const matchScore = (p: Product): number => {
      if (!q) return 0;
      const cName = (p.category_id && catMap.get(p.category_id)?.name) || "";
      const fields = [p.name, p.name_bn, p.name_ar, p.item_code, p.barcode, cName];
      let best = 0;
      for (const f of fields) {
        const v = (f ?? "").toString().toLowerCase();
        if (!v) continue;
        if (v === q) { best = Math.max(best, 4); continue; }
        if (v.startsWith(q)) { best = Math.max(best, 3); continue; }
        if (v.includes(" " + q)) { best = Math.max(best, 2); continue; }
        if (v.includes(q)) { best = Math.max(best, 1); }
      }
      return best;
    };
    const productInCategory = (p: Product, catId: string) => {
      if (p.category_id === catId) return true;
      const ids = Array.isArray(p.category_ids) ? p.category_ids : [];
      return ids.includes(catId);
    };
    return list
      .filter((p) => {
        if (activeCategoryId && !productInCategory(p, activeCategoryId)) return false;
        const act = (p as any).is_active !== false;
        if (statusFilter === "active" && !act) return false;
        if (statusFilter === "inactive" && act) return false;
        const st = Number(p.stock ?? 0);
        const min = Number(p.min_stock ?? 0);
        if (stockFilter === "in") return st > 0 && !(min > 0 && st <= min);
        if (stockFilter === "low") return min > 0 && st > 0 && st <= min;
        if (stockFilter === "zero") return st === 0;
        if (stockFilter === "negative") return st < 0;
        return true;
      })
      .map((p, i) => ({ p, i, score: matchScore(p) }))
      .filter((x) => !q || x.score > 0)
      .sort((a, b) => (b.score - a.score) || (a.i - b.i))
      .map((x) => x.p);
  }, [products.data, catMap, debouncedQuery, activeCategoryId, stockFilter, statusFilter]);

  const openNewProductFromSearch = useCallback(() => {
    const name = query.trim();
    if (!name) return;
    setEditing({
      name,
      is_visible: true,
      show_stock: true,
      price: undefined as any,
      compare_price: null,
      purchase_price: undefined as any,
      stock: undefined as any,
      min_stock: undefined as any,
      tax_rate: 15,
      category_id: activeCategoryId ?? null,
      category_ids: activeCategoryId ? [activeCategoryId] : [],
    });
    window.setTimeout(() => nextProductFieldRef.current?.focus(), 0);
  }, [activeCategoryId, query]);

  // Reset progressive window when filters/search change
  useEffect(() => {
    setVisibleCount(30);
  }, [debouncedQuery, stockFilter, activeCategoryId, statusFilter]);

  const totalCount = filtered.length;
  const hasMore = visibleCount < totalCount;

  // Infinite-scroll sentinel.
  // IMPORTANT: re-create the observer whenever visibleCount/total changes so
  // it re-fires even when the sentinel never leaves the viewport between batches.
  const sentinelRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    if (!hasMore) return;
    const el = sentinelRef.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setVisibleCount((c) => (c < totalCount ? Math.min(c + 30, totalCount) : c));
        }
      },
      { rootMargin: "600px 0px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, visibleCount, totalCount]);

  const visible = useMemo(() => {
    // Slice + de-dupe by id as a safety net against any duplicate rows
    const slice = filtered.slice(0, visibleCount);
    const seen = new Set<string>();
    const out: Product[] = [];
    for (const p of slice) {
      if (seen.has(p.id)) continue;
      seen.add(p.id);
      out.push(p);
    }
    return out;
  }, [filtered, visibleCount]);


  // Live duplicate-name autocomplete for the New Product dialog.
  // Debounced to 500ms + minimum 4 chars to keep the form lightweight.
  const rawName = (!editing || editing.id) ? "" : (editing.name ?? "");
  const debouncedName = useDebouncedValue(rawName, 500);
  const nameSuggestions = useMemo(() => {
    if (!editing || editing.id) return [] as Product[];
    const q = debouncedName.trim().replace(/\s+/g, " ").toLowerCase();
    if (q.length < 4) return [];
    const list = products.data ?? [];
    const score = (p: Product) => {
      const v = (p.name ?? "").replace(/\s+/g, " ").toLowerCase();
      if (!v) return -1;
      if (v === q) return 4;
      if (v.startsWith(q)) return 3;
      if (v.includes(" " + q)) return 2;
      if (v.includes(q)) return 1;
      return -1;
    };
    return list
      .map((p) => ({ p, s: score(p) }))
      .filter((x) => x.s > 0)
      .sort((a, b) => b.s - a.s || (a.p.name ?? "").length - (b.p.name ?? "").length)
      .slice(0, 5)
      .map((x) => x.p);
  }, [editing, debouncedName, products.data]);


  const findDuplicate = useCallback((p: Partial<Product>): Product | null => {
    const list = products.data ?? [];
    const name = (p.name ?? "").trim().toLowerCase();
    const code = (p.item_code ?? "").trim().toLowerCase();
    const bc = (p.barcode ?? "").trim().toLowerCase();
    for (const x of list) {
      if (p.id && x.id === p.id) continue;
      if (name && (x.name ?? "").trim().toLowerCase() === name) return x;
      if (code) {
        if ((x.item_code ?? "").trim().toLowerCase() === code) return x;
        if ((x.barcode ?? "").trim().toLowerCase() === code) return x;
      }
      if (bc) {
        if ((x.barcode ?? "").trim().toLowerCase() === bc) return x;
        if ((x.item_code ?? "").trim().toLowerCase() === bc) return x;
      }
    }
    return null;
  }, [products.data]);

  const save = useMutation({

    mutationFn: async (p: Partial<Product>) => {
      const payload: any = {
        name: p.name?.trim() ?? "",
        name_bn: p.name_bn?.trim() || null,
        name_ar: p.name_ar?.trim() || null,
        description: p.description?.trim() || null,
        image_url: p.image_url?.trim() || null,
        gallery_image_urls: Array.isArray(p.gallery_image_urls)
          ? p.gallery_image_urls.filter((u): u is string => typeof u === "string" && u.length > 0)
          : [],
        item_code: p.item_code?.trim() || null,
        barcode: p.barcode?.trim() || null,
        price: Number(p.price ?? 0),
        compare_price: p.compare_price == null || (p.compare_price as any) === "" ? null : Number(p.compare_price),
        purchase_price: Number(p.purchase_price ?? 0),
        tax_rate: Number(p.tax_rate ?? 15),
        tax_inclusive: true,
        stock: Number(p.stock ?? 0),
        min_stock: Number(p.min_stock ?? 0),
        category_id: p.category_id || (Array.isArray(p.category_ids) && p.category_ids[0]) || null,
        category_ids: Array.isArray(p.category_ids) ? p.category_ids.filter(Boolean) : (p.category_id ? [p.category_id] : []),
        is_visible: p.is_visible ?? true,
        is_active: (p as any).is_active ?? true,
        is_featured: p.is_featured ?? false,
        show_stock: p.show_stock ?? true,
        sort_order: Number(p.sort_order ?? 0),
      };
      if (!payload.name) throw new Error("Name required");
      if (p.id) {
        const opened = openedRef.current?.id === p.id ? openedRef.current : null;
        // Cost was hidden from this user: never write it back as 0.
        if (opened && opened.purchase_price == null && p.purchase_price == null) delete payload.purchase_price;
        // Stock is written only when it was changed here, and only if nothing was sold or bought meanwhile.
        const stockChanged = !!opened && p.stock != null && Number(opened.stock ?? 0) !== payload.stock;
        if (!stockChanged) delete payload.stock;
        let q = supabase.from("shop_products").update(payload).eq("id", p.id);
        if (stockChanged) q = q.eq("stock", Number(opened?.stock ?? 0));
        const { data, error } = await q.select("id");
        if (error) throw error;
        if (!data?.length) throw new Error(stockChanged ? STOCK_NOT_SAVED : NOT_ALLOWED);
      } else {
        const { error } = await supabase.from("shop_products").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["store-products"] });
      setEditing(null);
      toast.success("Saved");
    },
    onError: (e: any) => {
      // Load the current stock, or opening the product again shows the old number and fails again.
      if (e?.message === STOCK_NOT_SAVED) qc.invalidateQueries({ queryKey: ["admin-products"] });
      toast.error(e?.message ?? "Failed");
    },
  });

  const invalidateProductLists = useCallback(() => {
    qc.invalidateQueries({ queryKey: ["admin-products"] });
    qc.invalidateQueries({ queryKey: ["store-products"] });
  }, [qc]);

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await softDelete("shop_products", id);
      if (error) throw new Error(error.message);
      return id;
    },
    onSuccess: (id) => {
      invalidateProductLists();
      setDeleteTarget(null);
      toast.success("Product deleted", {
        description: "Moved to Recycle Bin.",
        duration: 5000,
        action: {
          label: "Undo",
          onClick: async () => {
            const r = await restore("shop_products", id);
            if (r.error) toast.error(r.error.message);
            else { invalidateProductLists(); toast.success("Restored"); }
          },
        },
        cancel: onOpenBin
          ? { label: "View Bin", onClick: () => onOpenBin() }
          : undefined,
      });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });


  const bulkRemove = useMutation({
    mutationFn: async (ids: string[]) => {
      const results = await Promise.all(ids.map((id) => softDelete("shop_products", id)));
      const fail = results.find((r) => r.error);
      if (fail?.error) throw new Error(fail.error.message);
      return ids.length;
    },
    onSuccess: (count) => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["store-products"] });
      setSelected(new Set());
      setSelectMode(false);
      setConfirmBulk(false);
      toast.success(`${count} product(s) moved to Recycle Bin`);
    },
    onError: (e: any) => { setConfirmBulk(false); toast.error(e?.message ?? "Failed"); },
  });

  const toggle = useMutation({
    mutationFn: async ({ id, field, value }: { id: string; field: "is_visible" | "is_featured"; value: boolean }) => {
      const patch = field === "is_visible" ? { is_visible: value } : { is_featured: value };
      const { error } = await supabase.from("shop_products").update(patch).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-products"] }),
  });

  const allIds = filtered.map((p) => p.id);
  const allSelected = selectMode && allIds.length > 0 && allIds.every((id) => selected.has(id));

  const statusCounts = (() => {
    const list = products.data ?? [];
    const inactive = list.filter((p) => (p as any).is_active === false).length;
    return { active: list.length - inactive, inactive, all: list.length };
  })();
  const counts = (() => {
    const list = (products.data ?? []).filter((p) => statusFilter === "all" || ((p as any).is_active !== false) === (statusFilter === "active"));
    let inS = 0, low = 0, zero = 0, neg = 0;
    for (const p of list) {
      const st = Number(p.stock ?? 0);
      const min = Number(p.min_stock ?? 0);
      if (st < 0) neg++;
      else if (st === 0) zero++;
      else if (min > 0 && st <= min) low++;
      else inS++;
    }
    return { all: list.length, in: inS, low, zero, negative: neg };
  })();
  const filterChips: { key: typeof stockFilter; label: string; count: number; tone?: string }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "in", label: "In stock", count: counts.in, tone: "text-emerald-700 dark:text-emerald-300" },
    { key: "low", label: "Low", count: counts.low, tone: "text-amber-700 dark:text-amber-300" },
    { key: "zero", label: "Zero", count: counts.zero, tone: "text-orange-700 dark:text-orange-300" },
    { key: "negative", label: "Negative", count: counts.negative, tone: "text-rose-700 dark:text-rose-300" },
  ];
  const toggleOne = (id: string) => {
    const next = new Set(selected);
    next.has(id) ? next.delete(id) : next.add(id);
    setSelected(next);
  };
  const enterSelect = (id?: string) => {
    setSelectMode(true);
    if (id) setSelected(new Set([id]));
  };

  // Long-press handler (mobile)
  let pressTimer: any = null;
  const onPressStart = (id: string) => {
    pressTimer = setTimeout(() => enterSelect(id), 450);
  };
  const onPressEnd = () => { if (pressTimer) clearTimeout(pressTimer); };

  // Inactive products are hidden by default, but a search that only matches inactive ones must not
  // look like "nothing found" — otherwise the same product gets entered twice.
  const inactiveHits = useMemo(() => {
    const q = debouncedQuery.trim().toLowerCase();
    if (!q || statusFilter !== "active") return [] as Product[];
    return (products.data ?? []).filter((p) => (p as any).is_active === false && [p.name, p.name_bn, p.name_ar, p.item_code, p.barcode].some((v) => (v ?? "").toString().toLowerCase().includes(q)));
  }, [products.data, debouncedQuery, statusFilter]);
  const noMatch =
    !products.isLoading && debouncedQuery.trim().length > 0 && filtered.length === 0 && inactiveHits.length === 0;

  return (
    <div>
      {/* Compact sticky toolbar: search + 3-dot actions */}
      {/* Phones: below the fixed top bar and the sticky Wholesale tab row (about 3rem high) */}
      <div className="sticky top-[calc(var(--mobile-topbar-height)+3rem)] z-[9] -mx-1 md:top-14 mb-2 bg-background/95 px-1 pb-2 pt-1 backdrop-blur supports-[backdrop-filter]:bg-background/70">
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-3.5-3.5"/></svg>
            <Input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search name, barcode, SKU…"
              className="h-10 rounded-xl pl-9 pr-9 text-sm"
              inputMode="search"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck="false"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full p-1 text-muted-foreground hover:bg-muted"
                aria-label="Clear"
              >
                <XIcon className="h-4 w-4" />
              </button>
            )}
          </div>
          {noMatch && (
            <Button
              type="button"
              size="icon"
              onClick={openNewProductFromSearch}
              className="h-10 w-10 shrink-0 rounded-xl bg-emerald-600 text-white shadow-sm hover:bg-emerald-700"
              title={`Add "${debouncedQuery.trim()}" as new product`}
              aria-label="Add new product"
            >
              <Plus className="h-4 w-4" />
            </Button>
          )}
          {!selectMode ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-xl" aria-label="Product actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuItem onSelect={() => setEditing({ is_visible: true, show_stock: true, price: undefined as any, compare_price: null, purchase_price: undefined as any, stock: undefined as any, min_stock: undefined as any, tax_rate: 15, category_id: activeCategoryId ?? null, category_ids: activeCategoryId ? [activeCategoryId] : [] })}>
                  <Plus className="me-2 h-4 w-4" /> New product
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setSelectMode(true)}>
                  <CheckSquare className="me-2 h-4 w-4" /> Select / Bulk
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={onImport}>
                  <FileSpreadsheet className="me-2 h-4 w-4" /> Import Products
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setExportOpen(true)}>
                  <Download className="me-2 h-4 w-4" /> Export Products
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setPrintOpen(true)}>
                  <Printer className="me-2 h-4 w-4" /> Print Product List
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <div className="flex shrink-0 items-center gap-1.5">
              <Checkbox
                checked={allSelected}
                onCheckedChange={(v) => setSelected(v ? new Set(allIds) : new Set())}
                aria-label="Select all"
              />
              <span className="text-[11px] text-muted-foreground">{selected.size}</span>
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => { setSelectMode(false); setSelected(new Set()); }}>
                <XIcon className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
        {noMatch && (
          <p className="mt-1.5 px-1 text-[12px] text-muted-foreground">
            No Match Found —{" "}
            <button
              type="button"
              onClick={openNewProductFromSearch}
              className="font-medium text-emerald-600 hover:underline"
            >
              Add &quot;{debouncedQuery.trim()}&quot; as new product
            </button>
          </p>
        )}
        {inactiveHits.length > 0 && (
          <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-lg border border-rose-500/30 bg-rose-500/5 px-2.5 py-1.5 text-[12px] text-rose-700 dark:text-rose-300">
            <span>{inactiveHits.length} inactive match{inactiveHits.length > 1 ? "es" : ""}: {inactiveHits.slice(0, 2).map((p) => p.name).join(", ")}{inactiveHits.length > 2 ? "…" : ""}</span>
            <button type="button" onClick={() => setStatusFilter("inactive")} className="rounded-full border border-rose-500/40 bg-background px-2.5 py-0.5 font-semibold">Show</button>
          </p>
        )}
      </div>


      {activeCategory && (
        <div className="mb-2 flex items-center gap-2 rounded-xl border border-primary/30 bg-primary/5 px-3 py-1.5">
          <Tag className="h-3.5 w-3.5 text-primary" />
          <span className="text-[12px]">
            <b>{activeCategory.name}</b> · {filtered.length}
          </span>
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto h-7 px-2"
            onClick={() => navigate({ search: (p: any) => ({ ...p, category: undefined }), replace: true })}
          >
            <XIcon className="h-3.5 w-3.5" /> Clear
          </Button>
        </div>
      )}

      <div className="mb-2 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {([["active", "Active", statusCounts.active], ["inactive", "Inactive", statusCounts.inactive], ["all", "All", statusCounts.all]] as const).map(([k, l, n]) => (
          <button
            key={k}
            type="button"
            onClick={() => setStatusFilter(k)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11.5px] font-semibold transition-colors ${
              statusFilter === k ? "border-foreground bg-foreground text-background" : "border-border bg-background hover:bg-muted"
            }`}
          >
            {l} <span className="opacity-70">({n})</span>
          </button>
        ))}
        <span className="mx-0.5 w-px shrink-0 self-stretch bg-border" aria-hidden />
        {filterChips.filter((c) => c.key !== "all").map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setStockFilter(stockFilter === c.key ? "all" : c.key)}
            className={`shrink-0 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors ${
              stockFilter === c.key
                ? "border-primary bg-primary text-primary-foreground"
                : `border-border bg-background hover:bg-muted ${c.tone ?? ""}`
            }`}
          >
            {c.label} <span className="opacity-70">({c.count})</span>
          </button>
        ))}
      </div>


      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {products.isLoading
          ? Array.from({ length: 8 }).map((_, i) => <ProductCardSkeleton key={i} />)
          : visible.map((p) => (
              <ProductCard
                key={p.id}
                product={p}
                selectMode={selectMode}
                isSelected={selected.has(p.id)}
                onToggleSelect={toggleOne}
                onPressStart={onPressStart}
                onPressEnd={onPressEnd}
                onEdit={setEditing}
                onToggleVisible={(id, value) => toggle.mutate({ id, field: "is_visible", value })}
                onAskDelete={setDeleteTarget}
              />
            ))}
      </div>

      {/* Infinite-scroll sentinel */}
      {hasMore ? (
        <div ref={sentinelRef} className="grid grid-cols-1 gap-2 pt-2 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => <ProductCardSkeleton key={`more-${i}`} />)}
        </div>
      ) : (
        !products.isLoading && totalCount > 0 && (
          <div className="py-4 text-center text-[11px] text-muted-foreground">
            All products loaded · {totalCount}
          </div>
        )
      )}
      {!products.isLoading && filtered.length === 0 && !debouncedQuery.trim() && (
        <div className="rounded-2xl border border-dashed border-border/60 bg-muted/20 p-8 text-center">
          <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl bg-muted text-3xl">📦</div>
          <div className="text-base font-semibold">No products yet</div>
          <div className="mt-1 text-[12.5px] text-muted-foreground">Add your first product to get started.</div>
        </div>
      )}




      {/* Sticky bulk action bar */}
      {selectMode && selected.size > 0 && (
        <div className="fixed inset-x-0 bottom-4 z-50 mx-auto flex w-[min(95vw,32rem)] items-center justify-between gap-3 rounded-2xl border border-border bg-background/95 px-4 py-3 shadow-2xl backdrop-blur">
          <span className="text-sm font-medium">{selected.size} selected</span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={() => { setSelected(new Set()); setSelectMode(false); }}>Cancel</Button>
            <Button variant="destructive" size="sm" onClick={() => setConfirmBulk(true)} disabled={bulkRemove.isPending} className="gap-1.5">
              <Trash2 className="h-4 w-4" /> Delete {selected.size}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmBulk} onOpenChange={setConfirmBulk}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {selected.size} product(s)?</AlertDialogTitle>
            <AlertDialogDescription>
              They will be moved to the Recycle Bin. You can restore them later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => bulkRemove.mutate(Array.from(selected))} className="bg-destructive text-destructive-foreground">
              Move to Recycle Bin
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] max-w-lg overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit product" : "New product"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <Field label="Product images">
                <ProductGalleryUpload
                  mainUrl={editing.image_url}
                  gallery={editing.gallery_image_urls ?? []}
                  onMainChange={(url) => setEditing({ ...editing, image_url: url })}
                  onGalleryChange={(urls) => setEditing({ ...editing, gallery_image_urls: urls })}
                  searchHints={{ name: editing.name, barcode: editing.barcode, itemCode: editing.item_code }}
                />
              </Field>


              <Field label="Product name (English) *">
                <div className="relative">
                  <Input
                    value={editing.name ?? ""}
                    onChange={e => setEditing({ ...editing, name: e.target.value })}
                    onFocus={() => setNameFocused(true)}
                    onBlur={() => setTimeout(() => setNameFocused(false), 150)}
                    autoComplete="off"
                  />
                  {!editing.id && nameFocused && nameSuggestions.length > 0 && (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-lg border border-border bg-popover shadow-lg">
                      <div className="border-b border-border bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900">
                        ⚠️ Possible existing products — tap to edit instead
                      </div>
                      {nameSuggestions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setNameFocused(false);
                            setEditing(p as any);
                            toast.message("⚠️ এই প্রোডাক্টটি আগে থেকেই আছে। নতুন প্রোডাক্ট তৈরির পরিবর্তে বিদ্যমান প্রোডাক্টটি খোলা হয়েছে।");
                          }}
                          className="flex w-full items-center gap-2.5 px-2.5 py-2 text-left transition-colors hover:bg-muted"
                        >
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                            {p.image_url
                              ? <img src={thumbUrl(p.image_url)} onError={thumbFallback(p.image_url)} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
                              : <span className="text-[10px] text-muted-foreground">No img</span>}
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold">{p.name}{(p as any).is_active === false && <span className="ml-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-1.5 text-[9px] font-semibold text-rose-600">Inactive</span>}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {p.item_code ? `#${p.item_code}` : "No barcode"} • Stock: {Number(p.stock ?? 0)}
                            </p>
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {!editing.id && nameFocused && debouncedName.trim().length >= 4 && nameSuggestions.length === 0 && (
                    <div className="absolute left-0 right-0 top-full z-50 mt-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-[12px] font-medium text-emerald-800 shadow-sm">
                      ✅ নতুন প্রোডাক্ট তৈরি করা যাবে।

                    </div>
                  )}
                </div>
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Name (Bengali)"><Input ref={nextProductFieldRef} value={editing.name_bn ?? ""} onChange={e => setEditing({ ...editing, name_bn: e.target.value })} /></Field>
                <Field label="Name (Arabic)"><Input dir="rtl" className="text-right" value={editing.name_ar ?? ""} onChange={e => setEditing({ ...editing, name_ar: e.target.value })} /></Field>
              </div>





              <Field label="Product Barcode">
                <div className="flex gap-1.5">
                  <Input
                    value={editing.item_code ?? ""}
                    onChange={e => setEditing({ ...editing, item_code: e.target.value })}
                    placeholder="Scan or type barcode / SKU"
                  />
                  <Button type="button" variant="outline" size="icon" onClick={() => setScannerOpen(true)} title="Scan product barcode">
                    <ScanLine className="h-4 w-4" />
                  </Button>
                </div>
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Sale price (SAR, VAT incl.)">
                  <Input type="number" step="0.01" value={editing.price ?? ""} placeholder="" onChange={e => setEditing({ ...editing, price: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} />
                </Field>
                {(!editing.id || editing.purchase_price != null) && <Field label="Purchase price (SAR)">
                  <Input type="number" step="0.01" value={editing.purchase_price ?? ""} placeholder="" onChange={e => setEditing({ ...editing, purchase_price: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} />
                </Field>}
              </div>

              <Field label="Other Company Price (SAR) — optional, shown to customers as strike-through">
                <Input
                  type="number"
                  step="0.01"
                  value={editing.compare_price ?? ""}
                  placeholder="Leave empty to hide comparison"
                  onChange={e => setEditing({ ...editing, compare_price: e.target.value === "" ? null : Number(e.target.value) })}
                />
              </Field>

              <div className="grid grid-cols-3 gap-3">
                <Field label="Tax %"><Input type="number" step="0.01" value={editing.tax_rate ?? 15} onChange={e => setEditing({ ...editing, tax_rate: Number(e.target.value) })} /></Field>
                <Field label="Stock"><Input type="number" value={editing.stock ?? ""} placeholder="" onChange={e => setEditing({ ...editing, stock: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} /></Field>
                <Field label="Min stock"><Input type="number" value={editing.min_stock ?? ""} placeholder="" onChange={e => setEditing({ ...editing, min_stock: e.target.value === "" ? (undefined as any) : Number(e.target.value) })} /></Field>
              </div>

              <Field label="Categories (select one or more)">
                <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border p-2">
                  {(cats.data ?? []).length === 0 && (
                    <span className="text-xs text-muted-foreground">No categories yet.</span>
                  )}
                  {(cats.data ?? []).map((c) => {
                    const ids = new Set(Array.isArray(editing.category_ids) ? editing.category_ids : (editing.category_id ? [editing.category_id] : []));
                    const on = ids.has(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => {
                          on ? ids.delete(c.id) : ids.add(c.id);
                          const arr = Array.from(ids);
                          setEditing({ ...editing, category_ids: arr, category_id: arr[0] ?? null });
                        }}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted"}`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              </Field>

              <Field label="Description"><Textarea rows={2} value={editing.description ?? ""} onChange={e => setEditing({ ...editing, description: e.target.value })} /></Field>

              <div className="grid grid-cols-2 gap-2">
                <ToggleRow label="Active (shown in search)" value={(editing as any).is_active ?? true} onChange={(v) => setEditing({ ...editing, is_active: v } as any)} />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <ToggleRow label="Website visible" value={editing.is_visible ?? true} onChange={(v) => setEditing({ ...editing, is_visible: v })} />
                <ToggleRow label="Featured" value={editing.is_featured ?? false} onChange={(v) => setEditing({ ...editing, is_featured: v })} />
                <ToggleRow label="Show stock" value={editing.show_stock ?? true} onChange={(v) => setEditing({ ...editing, show_stock: v })} />
              </div>

              <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
                Sale price is the final price customers pay — 15% VAT is already included.
                If you enter <b>SAR 15</b>, the customer sees <b>SAR 15</b>.
              </p>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={save.isPending} onClick={() => {
              if (!editing) return;
              const dup = findDuplicate(editing);
              if (dup) {
                toast.error("⚠️ এই প্রোডাক্টটি ইতিমধ্যে রয়েছে। অনুগ্রহ করে বিদ্যমান প্রোডাক্টটি Edit করুন।");
                setEditing(dup as any);
                return;
              }
              save.mutate(editing);
            }}>Save</Button>

          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BarcodeScanner
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        mode="single"
        title="Scan product barcode"
        onDetected={handleProductScan}
      />

      <AlertDialog open={!!scannerDup} onOpenChange={(v) => !v && setScannerDup(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Barcode already exists</AlertDialogTitle>
            <AlertDialogDescription>
              The barcode <b>{scannerDup?.barcode}</b> is already assigned to <b>{scannerDup?.name}</b>. Duplicates are not allowed.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setScannerDup(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!scannerDup) return;
                const { data } = await supabase.from("shop_products_safe").select("*").eq("id", scannerDup.id).maybeSingle();
                if (data) setEditing(data as any);
                setScannerDup(null);
              }}
            >Open existing product</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <DeleteProductDialog
        product={deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
        onConfirm={() => deleteTarget && remove.mutate(deleteTarget.id)}
        pending={remove.isPending}
      />

      <PrintProductListDialog
        open={printOpen}
        onOpenChange={setPrintOpen}
        products={filtered as any}
        categoryMap={catMap as any}
      />

      {exportOpen && <Suspense fallback={null}><ProductExportDialog
        open={exportOpen}
        onOpenChange={setExportOpen}
        allProducts={(products.data ?? []) as any}
        filteredProducts={filtered as any}
        selectedProducts={(products.data ?? []).filter((p) => selected.has(p.id)) as any}
        categoryName={(id: string | null | undefined) => (id ? catMap.get(id)?.name ?? "" : "")}
      /></Suspense>}
    </div>
  );
}

/* ============ Product list helpers ============ */

type ProductCardProps = {
  product: Product;
  selectMode: boolean;
  isSelected: boolean;
  onToggleSelect: (id: string) => void;
  onPressStart: (id: string) => void;
  onPressEnd: () => void;
  onEdit: (p: Product) => void;
  onToggleVisible: (id: string, value: boolean) => void;
  onAskDelete: (p: Product) => void;
};

const ProductCard = memo(function ProductCard({
  product: p, selectMode, isSelected, onToggleSelect,
  onPressStart, onPressEnd, onEdit, onToggleVisible, onAskDelete,
}: ProductCardProps) {
  return (
    <Card
      className={`p-2 transition-colors ${isSelected ? "ring-2 ring-primary bg-primary/5" : ""} ${selectMode ? "cursor-pointer" : ""}`}
      onClick={selectMode ? () => onToggleSelect(p.id) : undefined}
      onTouchStart={() => onPressStart(p.id)}
      onTouchEnd={onPressEnd}
      onTouchMove={onPressEnd}
      onMouseDown={() => onPressStart(p.id)}
      onMouseUp={onPressEnd}
      onMouseLeave={onPressEnd}
    >
      <div className="flex gap-2">
        {selectMode && (
          <div className="flex items-center">
            <Checkbox checked={isSelected} onCheckedChange={() => onToggleSelect(p.id)} onClick={(e) => e.stopPropagation()} />
          </div>
        )}
        <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
          {p.image_url && <img src={thumbUrl(p.image_url)} onError={thumbFallback(p.image_url)} alt={p.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[14px] font-semibold leading-tight text-foreground">{p.name}</p>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] leading-tight">
            <span><span className="text-muted-foreground">Sale:</span> <span className="font-semibold text-emerald-600 dark:text-emerald-400">SAR {Number(p.price).toFixed(0)}</span></span>
            {p.purchase_price != null && <span><span className="text-muted-foreground">Purchase:</span> <span className="font-semibold text-blue-600 dark:text-blue-400">SAR {Number(p.purchase_price ?? 0).toFixed(0)}</span></span>}
            <span className="flex items-center gap-1">
              <span className="text-muted-foreground">Stock:</span> <span className="font-semibold text-violet-600 dark:text-violet-400">{p.stock}</span>
              {Number(p.stock) < 0 && <span className="inline-flex items-center rounded-full bg-rose-500 px-1.5 py-0 text-[9px] font-semibold text-white">Negative</span>}
              {Number(p.stock) === 0 && <span className="inline-flex items-center rounded-full bg-orange-500 px-1.5 py-0 text-[9px] font-semibold text-white">Out</span>}
              {Number(p.stock) > 0 && Number(p.min_stock) > 0 && Number(p.stock) <= Number(p.min_stock) && (
                <span className="inline-flex items-center rounded-full bg-amber-500 px-1.5 py-0 text-[9px] font-semibold text-white">Low</span>
              )}
              {!p.is_visible && <span className="inline-flex items-center rounded-full border border-border bg-background px-1.5 py-0 text-[9px] font-semibold text-muted-foreground">Hidden</span>}
              {(p as any).is_active === false && <span className="inline-flex items-center rounded-full border border-rose-500/40 bg-rose-500/10 px-1.5 py-0 text-[9px] font-semibold text-rose-600">Inactive</span>}
            </span>
            {p.is_featured && <span className="inline-flex items-center rounded-full bg-amber-500 px-1.5 py-0 text-[9px] font-semibold text-white">★</span>}
          </div>
        </div>
        {!selectMode && (
          <div className="flex items-center gap-1 self-center">
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); onEdit(p); }}><Pencil className="h-3.5 w-3.5" /></Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); onToggleVisible(p.id, !p.is_visible); }}>
              {p.is_visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
            </Button>
            <Button size="icon" variant="ghost" className="h-7 w-7" onClick={(e) => { e.stopPropagation(); onAskDelete(p); }}>
              <Trash2 className="h-3.5 w-3.5 text-rose-500" />
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
});

function ProductCardSkeleton() {
  return (
    <Card className="p-2">
      <div className="flex gap-2">
        <div className="h-12 w-12 flex-shrink-0 animate-pulse rounded-lg bg-muted" />
        <div className="min-w-0 flex-1 space-y-1.5 py-1">
          <div className="h-3 w-3/5 animate-pulse rounded bg-muted" />
          <div className="h-2.5 w-4/5 animate-pulse rounded bg-muted/70" />
        </div>
      </div>
    </Card>
  );
}

function DeleteProductDialog({
  product, onOpenChange, onConfirm, pending,
}: {
  product: Product | null;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => void;
  pending: boolean;
}) {
  return (
    <Dialog open={!!product} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm rounded-2xl border-border/60 bg-background/95 p-0 shadow-xl backdrop-blur supports-[backdrop-filter]:bg-background/80 sm:rounded-2xl">
        {product && (
          <div className="p-5">
            <div className="flex flex-col items-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-full bg-rose-500/10 text-rose-600 dark:text-rose-400 ring-1 ring-rose-500/20">
                <Trash2 className="h-5 w-5" />
              </div>
              <DialogHeader className="mt-3 space-y-1">
                <DialogTitle className="text-[15px] font-display">Delete Product?</DialogTitle>
              </DialogHeader>
              <p className="mt-1 text-[12.5px] leading-snug text-muted-foreground">
                This product will move to Recycle Bin.<br />You can restore it later.
              </p>
            </div>

            <div className="mt-4 flex items-center gap-3 rounded-xl border border-border/50 bg-muted/30 p-3">
              <div className="h-12 w-12 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
                {product.image_url && <img src={thumbUrl(product.image_url)} onError={thumbFallback(product.image_url)} alt={product.name} loading="lazy" decoding="async" className="h-full w-full object-cover" />}
              </div>
              <div className="min-w-0 flex-1 text-left">
                <p className="truncate text-[13px] font-semibold leading-tight">{product.name}</p>
                <div className="mt-1 flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] leading-tight text-muted-foreground">
                  <span>Stock <span className="font-semibold text-violet-600 dark:text-violet-400">{product.stock}</span></span>
                  <span>Sale <span className="font-semibold text-emerald-600 dark:text-emerald-400">SAR {Number(product.price).toFixed(0)}</span></span>
                  {product.purchase_price != null && <span>Purchase <span className="font-semibold text-blue-600 dark:text-blue-400">SAR {Number(product.purchase_price ?? 0).toFixed(0)}</span></span>}
                </div>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <Button variant="outline" className="flex-1 rounded-xl" onClick={() => onOpenChange(false)} disabled={pending}>
                Cancel
              </Button>
              <Button
                className="flex-1 rounded-xl bg-gradient-to-b from-rose-500 to-rose-600 text-white shadow-sm hover:brightness-110"
                onClick={onConfirm}
                disabled={pending}
              >
                {pending ? "Deleting…" : "Delete Product"}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}


/* ============ CATEGORIES ============ */

