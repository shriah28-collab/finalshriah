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



type ShopAdRow = {
  id: string;
  title: string | null;
  image_url: string | null;
  placement: "home" | "success" | "both";
  link_type: "none" | "product" | "category" | "url";
  link_value: string | null;
  is_active: boolean;
  sort_order: number;
};

export function AdsTab() {
  return (
    <div className="space-y-6">
      <ShopAdsManager />
    </div>
  );
}

function ShopAdsManager() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<ShopAdRow> | null>(null);

  const list = useQuery({
    queryKey: ["admin-shop-ads"],
    queryFn: async (): Promise<ShopAdRow[]> => {
      const { data, error } = await (supabase as any)
        .from("shop_ads").select("id,title,image_url,placement,link_type,link_value,is_active,sort_order")
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as ShopAdRow[];
    },
  });

  const products = useQuery({
    queryKey: ["admin-shop-ads-products"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_products_safe").select("id,name").eq("is_deleted", false).order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const categories = useQuery({
    queryKey: ["admin-shop-ads-cats"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_categories").select("id,name").order("sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["admin-shop-ads"] });
    qc.invalidateQueries({ queryKey: ["store-ads"] });
  };

  const save = useMutation({
    mutationFn: async (a: Partial<ShopAdRow>) => {
      const linkType = (a.link_type ?? "none") as ShopAdRow["link_type"];
      const payload: any = {
        title: a.title?.trim() || null,
        image_url: a.image_url?.trim() || null,
        placement: (a.placement ?? "home") as ShopAdRow["placement"],
        link_type: linkType,
        link_value: linkType === "none" ? null : (a.link_value?.trim() || null),
        is_active: a.is_active ?? true,
        sort_order: Number(a.sort_order ?? (list.data?.length ?? 0)),
      };
      if (a.id) {
        const { error } = await (supabase as any).from("shop_ads").update(payload).eq("id", a.id);
        if (error) throw error;
      } else {
        const { error } = await (supabase as any).from("shop_ads").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => { invalidate(); setEditing(null); toast.success("Saved"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const toggle = useMutation({
    mutationFn: async (a: ShopAdRow) => {
      const { error } = await (supabase as any).from("shop_ads").update({ is_active: !a.is_active }).eq("id", a.id);
      if (error) throw error;
    },
    onSuccess: invalidate,
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("shop_ads").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); toast.success("Deleted"); },
  });

  const reorder = useMutation({
    mutationFn: async ({ a, b }: { a: ShopAdRow; b: ShopAdRow }) => {
      const { error: e1 } = await (supabase as any).from("shop_ads").update({ sort_order: b.sort_order }).eq("id", a.id);
      if (e1) throw e1;
      const { error: e2 } = await (supabase as any).from("shop_ads").update({ sort_order: a.sort_order }).eq("id", b.id);
      if (e2) throw e2;
    },
    onSuccess: invalidate,
  });

  const move = (idx: number, dir: -1 | 1) => {
    const rows = list.data ?? [];
    const target = idx + dir;
    if (target < 0 || target >= rows.length) return;
    const a = rows[idx], b = rows[target];
    // ensure unique sort order
    if (a.sort_order === b.sort_order) {
      (supabase as any).from("shop_ads").update({ sort_order: idx }).eq("id", a.id).then(() => {
        (supabase as any).from("shop_ads").update({ sort_order: target }).eq("id", b.id).then(invalidate);
      });
      return;
    }
    reorder.mutate({ a, b });
  };

  const placementLabel = (p: string) => p === "home" ? "Home" : p === "success" ? "Order Success" : "Both";
  const linkLabel = (a: ShopAdRow) => {
    if (a.link_type === "none" || !a.link_value) return "No link";
    if (a.link_type === "product") return "Product: " + (products.data?.find(p => p.id === a.link_value)?.name ?? "—");
    if (a.link_type === "category") return "Category: " + (categories.data?.find(c => c.id === a.link_value)?.name ?? "—");
    return a.link_value;
  };

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold">Banner ads</h3>
          <p className="text-xs text-muted-foreground">Simple banners for the home page and order success page.</p>
        </div>
        <Button onClick={() => setEditing({ is_active: true, placement: "home", link_type: "none", sort_order: (list.data?.length ?? 0) })}>
          <Plus className="me-1 h-4 w-4" /> New banner
        </Button>
      </div>

      {list.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : !list.data?.length ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">
          No banners yet. Click <strong>New banner</strong> to add one.
        </Card>
      ) : (
        <div className="space-y-2">
          {list.data.map((a, idx) => (
            <Card key={a.id} className="flex items-start gap-3 p-3">
              <div className="flex flex-col gap-1">
                <Button size="icon" variant="ghost" className="h-7 w-7" disabled={idx === 0} onClick={() => move(idx, -1)}><ChevronUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" disabled={idx === (list.data?.length ?? 0) - 1} onClick={() => move(idx, 1)}><ChevronDown className="h-4 w-4" /></Button>
              </div>
              <div className="h-16 w-24 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
                {a.image_url ? (
                  <img src={a.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <div className="flex h-full items-center justify-center text-[10px] text-muted-foreground">No image</div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <p className="truncate font-medium">{a.title || "(untitled)"}</p>
                  <Badge variant="outline" className="text-[10px]">{placementLabel(a.placement)}</Badge>
                  {!a.is_active && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
                </div>
                <p className="mt-1 truncate text-[11px] text-muted-foreground">{linkLabel(a)}</p>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Switch checked={a.is_active} onCheckedChange={() => toggle.mutate(a)} />
                <div className="flex gap-1">
                  <Button size="icon" variant="ghost" onClick={() => setEditing(a)}><Pencil className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" onClick={() => confirm("Delete this banner?") && remove.mutate(a.id)}>
                    <Trash2 className="h-4 w-4 text-rose-500" />
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit banner" : "New banner"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <Field label="Banner image">
                <ProductImageUpload
                  value={editing.image_url ?? null}
                  onChange={(url) => setEditing({ ...editing, image_url: url })}
                  searchHints={{ name: editing.title ?? undefined }}
                />
              </Field>
              <Field label="Title (optional)">
                <Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Weekend sale" />
              </Field>
              <Field label="Show on">
                <Select value={editing.placement ?? "home"} onValueChange={(v) => setEditing({ ...editing, placement: v as any })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="home">Home Page</SelectItem>
                    <SelectItem value="success">Order Success Page</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <Field label="When tapped">
                <Select value={editing.link_type ?? "none"} onValueChange={(v) => setEditing({ ...editing, link_type: v as any, link_value: null })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Nothing</SelectItem>
                    <SelectItem value="product">Open a product</SelectItem>
                    <SelectItem value="category">Open a category</SelectItem>
                    <SelectItem value="url">Open a custom link</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              {editing.link_type === "product" && (
                <Field label="Product">
                  <Select value={editing.link_value ?? ""} onValueChange={(v) => setEditing({ ...editing, link_value: v })}>
                    <SelectTrigger><SelectValue placeholder="Choose product…" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {(products.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {editing.link_type === "category" && (
                <Field label="Category">
                  <Select value={editing.link_value ?? ""} onValueChange={(v) => setEditing({ ...editing, link_value: v })}>
                    <SelectTrigger><SelectValue placeholder="Choose category…" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {(categories.data ?? []).map((c) => (
                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {editing.link_type === "url" && (
                <Field label="Custom link">
                  <Input value={editing.link_value ?? ""} onChange={(e) => setEditing({ ...editing, link_value: e.target.value })} placeholder="https://..." />
                </Field>
              )}
              <div className="flex items-center gap-2">
                <Switch checked={editing.is_active ?? true} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} />
                <span className="text-sm">{editing.is_active ? "Active" : "Inactive"}</span>
              </div>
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


function PromoPopupEditor() {
  const qc = useQueryClient();
  const ad = useQuery({
    queryKey: ["admin-ad"],
    queryFn: async () => {
      const { data, error } = await supabase.from("shop_ad_popup").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const [draft, setDraft] = useState<any | null>(null);
  const current = draft ?? ad.data;

  const save = useMutation({
    mutationFn: async () => {
      if (!current) return;
      const payload = {
        title: current.title?.trim() || null,
        message: current.message?.trim() || null,
        image_url: current.image_url?.trim() || null,
        button_text: current.button_text?.trim() || null,
        button_link: current.button_link?.trim() || null,
        is_active: !!current.is_active,
      };
      const { error } = await supabase.from("shop_ad_popup").update(payload).eq("id", 1);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-ad"] }); toast.success("Popup updated"); setDraft(null); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  if (!current) return null;

  return (
    <Card className="max-w-xl p-5">
      <div className="mb-4 flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold">Sticky promo popup</h3>
          <p className="text-xs text-muted-foreground">Shown once after the storefront loads.</p>
        </div>
        <div className="flex items-center gap-2">
          <Switch checked={!!current.is_active} onCheckedChange={(v) => setDraft({ ...current, is_active: v })} />
          <span className="text-sm">{current.is_active ? "Active" : "Inactive"}</span>
        </div>
      </div>
      <div className="space-y-3">
        <Field label="Title"><Input value={current.title ?? ""} onChange={e => setDraft({ ...current, title: e.target.value })} /></Field>
        <Field label="Message"><Textarea rows={3} value={current.message ?? ""} onChange={e => setDraft({ ...current, message: e.target.value })} /></Field>
        <Field label="Image URL"><Input value={current.image_url ?? ""} onChange={e => setDraft({ ...current, image_url: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Button text"><Input value={current.button_text ?? ""} onChange={e => setDraft({ ...current, button_text: e.target.value })} /></Field>
          <Field label="Button link"><Input value={current.button_link ?? ""} onChange={e => setDraft({ ...current, button_link: e.target.value })} /></Field>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2">
        {draft && <Button variant="outline" onClick={() => setDraft(null)}>Reset</Button>}
        <Button disabled={save.isPending || !draft} onClick={() => save.mutate()}>Save</Button>
      </div>
    </Card>
  );
}

/* ============ NOTIFICATIONS ============ */

