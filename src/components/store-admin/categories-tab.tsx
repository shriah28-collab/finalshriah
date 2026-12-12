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
import { FileText as FileTextIcon } from "lucide-react";




import { Field, ToggleRow, SectionHeader, StatCard, ActionBtn, type Product, type Category, type Order, type Notif } from "./shared";



export function CategoriesTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Category> | null>(null);
  const [drillCatId, setDrillCatId] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const cats = useQuery({
    queryKey: ["admin-categories"],
    queryFn: async (): Promise<Category[]> => {
      const { data, error } = await supabase.from("shop_categories").select("*").order("sort_order");
      if (error) throw error;
      return (data ?? []) as Category[];
    },
  });

  const products = useQuery({
    queryKey: ["admin-products"],
    queryFn: async (): Promise<Product[]> => {
      const { data, error } = await supabase.from("shop_products_safe").select("*").eq("is_deleted", false).order("name");
      if (error) throw error;
      return (data ?? []) as Product[];
    },
  });

  const inCat = (p: Product, id: string) => p.category_id === id || (Array.isArray(p.category_ids) && p.category_ids.includes(id));

  const counts = useMemo<Record<string, number>>(() => {
    const out: Record<string, number> = {};
    for (const p of products.data ?? []) {
      const ids = new Set<string>();
      if (p.category_id) ids.add(p.category_id);
      (p.category_ids ?? []).forEach((x) => x && ids.add(x));
      ids.forEach((id) => { out[id] = (out[id] ?? 0) + 1; });
    }
    return out;
  }, [products.data]);

  const save = useMutation({
    mutationFn: async (c: Partial<Category>) => {
      const payload = {
        name: c.name?.trim() ?? "",
        name_bn: c.name_bn?.trim() || null,
        name_ar: c.name_ar?.trim() || null,
        icon: c.icon?.trim() || null,
        sort_order: Number(c.sort_order ?? 0),
        is_active: c.is_active ?? true,
        slug: c.slug?.trim() ? c.slug.trim().toLowerCase() : null,
      };
      if (!payload.name) throw new Error("Name required");
      if (c.id) {
        const { error } = await supabase.from("shop_categories").update(payload).eq("id", c.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("shop_categories").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-categories"] }); setEditing(null); toast.success("Saved"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("shop_categories").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-categories"] }); toast.success("Deleted"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const reorder = useMutation({
    mutationFn: async ({ id, dir }: { id: string; dir: -1 | 1 }) => {
      const list = [...(cats.data ?? [])];
      const idx = list.findIndex((c) => c.id === id);
      const swap = idx + dir;
      if (idx < 0 || swap < 0 || swap >= list.length) return;
      const a = list[idx], b = list[swap];
      const aOrder = a.sort_order ?? 0, bOrder = b.sort_order ?? 0;
      const r1 = await supabase.from("shop_categories").update({ sort_order: bOrder }).eq("id", a.id);
      if (r1.error) throw r1.error;
      const r2 = await supabase.from("shop_categories").update({ sort_order: aOrder }).eq("id", b.id);
      if (r2.error) throw r2.error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-categories"] }),
    onError: (e: any) => { toast.error(e?.message ?? "Could not change the order"); qc.invalidateQueries({ queryKey: ["admin-categories"] }); },
  });

  // Drilldown view
  if (drillCatId) {
    const cat = cats.data?.find((c) => c.id === drillCatId);
    if (!cat) {
      return (
        <div className="p-6 text-center text-sm text-muted-foreground">
          Category not found.{" "}
          <button className="text-primary underline" onClick={() => setDrillCatId(null)}>Go back</button>
        </div>
      );
    }
    return (
      <CategoryDrilldown
        category={cat}
        allProducts={products.data ?? []}
        productsLoading={products.isLoading}
        inCat={inCat}
        onBack={() => setDrillCatId(null)}
        onEdit={() => setEditing(cat)}
      />
    );
  }

  // List view
  const filteredCats = (cats.data ?? []).filter((c) => {
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return (
      c.name.toLowerCase().includes(t) ||
      (c.name_bn ?? "").toLowerCase().includes(t) ||
      (c.name_ar ?? "").toLowerCase().includes(t)
    );
  });

  return (
    <div>
      <div className="mb-3 flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">{cats.data?.length ?? 0} categories</p>
        <Button onClick={() => setEditing({ is_active: true, sort_order: (cats.data?.length ?? 0) })}>
          <Plus className="me-1 h-4 w-4" /> New category
        </Button>
      </div>

      <div className="relative mb-3">
        <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-3.5-3.5"/></svg>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search categories…"
          className="h-11 rounded-xl pl-9 text-sm"
          inputMode="search"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {filteredCats.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">No categories.</p>
        ) : (
          <ul className="divide-y divide-border">
            {filteredCats.map((c, i) => {
              const count = counts[c.id] ?? 0;
              return (
                <li key={c.id} className="flex items-center gap-2 px-3 py-3">
                  <button
                    type="button"
                    onClick={() => setDrillCatId(c.id)}
                    className="flex min-w-0 flex-1 items-center gap-3 text-left"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-gradient-to-br from-primary/10 to-primary/5">
                      {c.icon
                        ? <img src={c.icon} alt="" loading="lazy" className="h-full w-full object-cover" />
                        : <Tag className="h-4 w-4 text-primary/60" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold leading-tight">{c.name}</p>
                      <p className="text-[12px] text-muted-foreground">
                        {count} product{count === 1 ? "" : "s"}{!c.is_active ? " · Hidden" : ""}
                      </p>
                    </div>
                  </button>
                  <div className="flex shrink-0 items-center gap-0.5">
                    <Button size="icon" variant="ghost" className="h-8 w-8" disabled={i === 0 || !!q.trim()} onClick={() => reorder.mutate({ id: c.id, dir: -1 })}>
                      <ChevronUp className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" disabled={i === filteredCats.length - 1 || !!q.trim()} onClick={() => reorder.mutate({ id: c.id, dir: 1 })}>
                      <ChevronDown className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => setEditing(c)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => confirm(`Delete "${c.name}"?`) && remove.mutate(c.id)}>
                      <Trash2 className="h-4 w-4 text-rose-500" />
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit category" : "New category"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <Field label="Category image / icon">
                <ProductImageUpload
                  value={editing.icon ?? null}
                  onChange={(url) => setEditing({ ...editing, icon: url })}
                  searchHints={{ name: editing.name }}
                />
              </Field>
              <Field label="Name *"><Input value={editing.name ?? ""} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Name (Bengali)"><Input value={editing.name_bn ?? ""} onChange={e => setEditing({ ...editing, name_bn: e.target.value })} /></Field>
                <Field label="Name (Arabic)"><Input dir="rtl" className="text-right" value={editing.name_ar ?? ""} onChange={e => setEditing({ ...editing, name_ar: e.target.value })} /></Field>
              </div>
              <Field label="Sort order"><Input type="number" value={editing.sort_order ?? 0} onChange={e => setEditing({ ...editing, sort_order: Number(e.target.value) })} /></Field>
              <Field label="Smart section (optional)">
                <select
                  className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
                  value={editing.slug ?? ""}
                  onChange={(e) => setEditing({ ...editing, slug: e.target.value || null })}
                >
                  <option value="">— None —</option>
                  <option value="recommended">⭐ Recommended (top of home)</option>
                  <option value="best-seller">🔥 Best Seller</option>
                  <option value="new-arrival">🆕 New Arrival</option>
                  <option value="offer">🏷 Offer Items</option>
                </select>
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Products assigned here automatically appear in the matching home section on the customer website.
                </p>
              </Field>
              <ToggleRow label="Active" value={editing.is_active ?? true} onChange={(v) => setEditing({ ...editing, is_active: v })} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Cancel</Button>
            <Button disabled={save.isPending} onClick={() => editing && save.mutate(editing)}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ============ CATEGORY DRILLDOWN ============ */

function CategoryDrilldown({
  category, allProducts, productsLoading, inCat, onBack, onEdit,
}: {
  category: Category;
  allProducts: Product[];
  productsLoading: boolean;
  inCat: (p: Product, id: string) => boolean;
  onBack: () => void;
  onEdit: () => void;
}) {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [stockFilter, setStockFilter] = useState<"all" | "in" | "low" | "zero" | "negative">("all");
  const [pickerOpen, setPickerOpen] = useState(false);

  const matches = (p: Product) => {
    const t = q.trim().toLowerCase();
    if (!t) return true;
    return [p.name, p.name_bn, p.name_ar, p.item_code, p.barcode].some((v) => (v ?? "").toString().toLowerCase().includes(t));
  };

  const inThisCat = allProducts.filter((p) => inCat(p, category.id));

  const counts = (() => {
    let inS = 0, low = 0, zero = 0, neg = 0;
    for (const p of inThisCat) {
      const st = Number(p.stock ?? 0), min = Number(p.min_stock ?? 0);
      if (st < 0) neg++;
      else if (st === 0) zero++;
      else if (min > 0 && st <= min) low++;
      else inS++;
    }
    return { all: inThisCat.length, in: inS, low, zero, negative: neg };
  })();

  const filtered = inThisCat.filter((p) => {
    if (!matches(p)) return false;
    const st = Number(p.stock ?? 0), min = Number(p.min_stock ?? 0);
    if (stockFilter === "in") return st > 0 && !(min > 0 && st <= min);
    if (stockFilter === "low") return min > 0 && st > 0 && st <= min;
    if (stockFilter === "zero") return st === 0;
    if (stockFilter === "negative") return st < 0;
    return true;
  });

  const chips: { key: typeof stockFilter; label: string; count: number; tone?: string }[] = [
    { key: "all", label: "All", count: counts.all },
    { key: "in", label: "In stock", count: counts.in, tone: "text-emerald-700 dark:text-emerald-300" },
    { key: "low", label: "Low", count: counts.low, tone: "text-amber-700 dark:text-amber-300" },
    { key: "zero", label: "Zero", count: counts.zero, tone: "text-orange-700 dark:text-orange-300" },
    { key: "negative", label: "Negative", count: counts.negative, tone: "text-rose-700 dark:text-rose-300" },
  ];

  const removeFromCat = useMutation({
    mutationFn: async (productId: string) => {
      const p = allProducts.find((x) => x.id === productId);
      if (!p) return;
      const current = new Set<string>(Array.isArray(p.category_ids) ? p.category_ids : []);
      if (p.category_id) current.add(p.category_id);
      current.delete(category.id);
      const arr = Array.from(current);
      const { error } = await supabase
        .from("shop_products")
        .update({ category_ids: arr, category_id: p.category_id === category.id ? (arr[0] ?? null) : p.category_id })
        .eq("id", productId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["store-products"] });
      toast.success("Removed from category");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const linkProducts = useMutation({
    mutationFn: async (ids: string[]) => {
      const ops = ids.map(async (pid) => {
        const p = allProducts.find((x) => x.id === pid);
        const current = new Set<string>(Array.isArray(p?.category_ids) ? p!.category_ids! : []);
        if (p?.category_id) current.add(p.category_id);
        current.add(category.id);
        const arr = Array.from(current);
        const patch: any = { category_ids: arr };
        if (!p?.category_id) patch.category_id = category.id;
        return supabase.from("shop_products").update(patch).eq("id", pid);
      });
      const res = await Promise.all(ops);
      const fail = res.find((r) => r.error);
      if (fail?.error) throw fail.error;
      return ids.length;
    },
    onSuccess: (n) => {
      qc.invalidateQueries({ queryKey: ["admin-products"] });
      qc.invalidateQueries({ queryKey: ["store-products"] });
      setPickerOpen(false);
      toast.success(`${n} product(s) added`);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <div className="relative pb-20">
      <div className="mb-3 flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={onBack} className="-ms-2 gap-1.5">
          <ChevronUp className="h-4 w-4 -rotate-90" /> Categories
        </Button>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-base font-semibold leading-tight">{category.name}</h3>
          <p className="text-[11px] text-muted-foreground">{inThisCat.length} product{inThisCat.length === 1 ? "" : "s"}</p>
        </div>
        <Button variant="ghost" size="icon" onClick={onEdit} className="h-8 w-8">
          <Pencil className="h-4 w-4" />
        </Button>
      </div>

      <div className="relative mb-3">
        <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-3.5-3.5"/></svg>
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search products in this category…"
          className="h-11 rounded-xl pl-9 text-sm"
          inputMode="search"
        />
      </div>

      <div className="mb-3 -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {chips.map((c) => (
          <button
            key={c.key}
            type="button"
            onClick={() => setStockFilter(c.key)}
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

      <div className="overflow-hidden rounded-xl border border-border bg-card">
        {productsLoading ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : filtered.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {inThisCat.length === 0 ? "No products in this category yet. Tap + to add some." : "No products match."}
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {filtered.map((p) => {
              const st = Number(p.stock ?? 0);
              const min = Number(p.min_stock ?? 0);
              const stockTone = st < 0 ? "text-rose-600" : st === 0 ? "text-orange-600" : (min > 0 && st <= min) ? "text-amber-600" : "text-emerald-700";
              return (
                <li key={p.id} className="flex items-center gap-2 px-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold leading-tight">{p.name}</p>
                    <p className="text-[12px] text-muted-foreground">
                      Stock: <b className={stockTone}>{p.stock}</b>
                      {p.purchase_price != null && <>{" | "}Purchase: SAR {Number(p.purchase_price ?? 0).toFixed(2)}</>}
                      {" | "}Sale: SAR {Number(p.price ?? 0).toFixed(2)}
                    </p>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="h-8 w-8 shrink-0"
                    onClick={() => confirm(`Remove "${p.name}" from ${category.name}?`) && removeFromCat.mutate(p.id)}
                    aria-label="Remove from category"
                  >
                    <XIcon className="h-4 w-4 text-muted-foreground" />
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <button
        type="button"
        onClick={() => setPickerOpen(true)}
        className="fixed bottom-6 right-6 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl transition-transform active:scale-95"
        aria-label="Add products"
      >
        <Plus className="h-6 w-6" />
      </button>

      <ProductPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        categoryName={category.name}
        candidates={allProducts.filter((p) => !inCat(p, category.id))}
        busy={linkProducts.isPending}
        onConfirm={(ids) => linkProducts.mutate(ids)}
      />
    </div>
  );
}

function ProductPickerDialog({
  open, onClose, categoryName, candidates, busy, onConfirm,
}: {
  open: boolean;
  onClose: () => void;
  categoryName: string;
  candidates: Product[];
  busy: boolean;
  onConfirm: (ids: string[]) => void;
}) {
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());

  useEffect(() => { if (!open) { setQ(""); setPicked(new Set()); } }, [open]);

  const t = q.trim().toLowerCase();
  const filtered = candidates.filter((p) =>
    !t || [p.name, p.name_bn, p.name_ar, p.item_code, p.barcode].some((v) => (v ?? "").toString().toLowerCase().includes(t))
  );

  const toggle = (id: string) => {
    const next = new Set(picked);
    next.has(id) ? next.delete(id) : next.add(id);
    setPicked(next);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col p-0">
        <DialogHeader className="border-b border-border p-4">
          <DialogTitle>Add products to {categoryName}</DialogTitle>
        </DialogHeader>

        <div className="border-b border-border p-3">
          <div className="relative">
            <svg className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7"/><path d="m21 21-3.5-3.5"/></svg>
            <Input
              autoFocus
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search products…"
              className="h-11 rounded-xl pl-9 text-sm"
              inputMode="search"
            />
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="p-6 text-center text-sm text-muted-foreground">
              {candidates.length === 0 ? "All products are already in this category." : "No matches."}
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {filtered.map((p) => {
                const on = picked.has(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => toggle(p.id)}
                      className={`flex w-full items-center gap-3 px-3 py-3 text-left transition-colors ${on ? "bg-primary/10" : "hover:bg-muted/60"}`}
                    >
                      <Checkbox checked={on} onCheckedChange={() => toggle(p.id)} onClick={(e) => e.stopPropagation()} />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[14px] font-semibold leading-tight">{p.name}</p>
                        <p className="text-[11.5px] text-muted-foreground">
                          Stock: {p.stock} · Sale: SAR {Number(p.price ?? 0).toFixed(2)}
                        </p>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <DialogFooter className="border-t border-border p-3">
          <Button variant="outline" onClick={onClose} className="flex-1">Cancel</Button>
          <Button
            disabled={picked.size === 0 || busy}
            onClick={() => onConfirm(Array.from(picked))}
            className="flex-1"
          >
            {busy ? "Adding…" : `Add ${picked.size || ""}`.trim()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ============ AD POPUP ============ */

