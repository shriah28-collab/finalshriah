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




import { STATUS_COLORS, Field, ToggleRow, SectionHeader, StatCard, ActionBtn, type Product, type Category, type Order, type Notif } from "./shared";



export function OrdersTab({ onConvert }: { onConvert: (o: Order) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { isAdmin, isSuperAdmin } = useUserAccess();
  const canDelete = isAdmin || isSuperAdmin;
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selected, setSelected] = useState<Order | null>(null);

  const orders = useQuery({
    queryKey: ["admin-orders", statusFilter],
    queryFn: async (): Promise<Order[]> => {
      let q = supabase.from("shop_orders").select("*").eq("is_deleted", false).order("created_at", { ascending: false }).limit(200);
      if (statusFilter !== "all") q = q.eq("status", statusFilter as Order["status"]);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Order[];
    },
  });

  const updateStatus = useMutation({
    mutationFn: async ({ id, status }: { id: string; status: Order["status"] }) => {
      const { error } = await supabase.from("shop_orders").update({ status }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-orders"] });
      setSelected(null);
      toast.success("Order updated");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const handleShareWhatsApp = (o: Order) => {
    const url = whatsappLink(o.customer_mobile, buildOrderMessage({
      customerName: o.customer_name,
      customerMobile: o.customer_mobile,
      items: o.items,
      total: Number(o.total),
      orderNumber: o.order_number,
      status: o.status,
    }));
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleDelete = async (o: Order) => {
    const ok = await confirm({
      title: "Delete Order?",
      description: "This order will move to Recycle Bin. You can restore it later.",
      confirmText: "Delete Order",
      cancelText: "Cancel",
      tone: "warning",
      icon: "warning",
      details: [
        { label: "Order No", value: `#${o.order_number}` },
        { label: "Customer", value: o.customer_name },
        { label: "Mobile", value: o.customer_mobile || "—" },
        { label: "Total", value: `SAR ${Number(o.total).toFixed(2)}` },
        { label: "Items", value: `${o.items?.length ?? 0}` },
        { label: "Date", value: new Date(o.created_at).toLocaleString() },
        { label: "Status", value: o.status },
      ],
    });
    if (!ok) return;
    const { error } = await softDelete("shop_orders", o.id);
    if (error) { toast.error(error.message ?? "Failed to delete"); return; }
    qc.invalidateQueries({ queryKey: ["admin-orders"] });
    setSelected(null);
    toast.success("Order deleted", {
      description: `#${o.order_number} moved to Recycle Bin`,
      duration: 5000,
      action: {
        label: "Undo",
        onClick: async () => {
          const r = await restore("shop_orders", o.id);
          if (r.error) { toast.error(r.error.message ?? "Restore failed"); return; }
          qc.invalidateQueries({ queryKey: ["admin-orders"] });
          toast.success("Order restored");
        },
      },
    });
  };

  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-48"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="backorder">Backorder / Pre-Order</SelectItem>
            <SelectItem value="confirmed">Confirmed</SelectItem>
            <SelectItem value="preparing">Preparing</SelectItem>
            <SelectItem value="delivered">Delivered</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
        <Button variant="outline" size="sm" onClick={() => qc.invalidateQueries({ queryKey: ["admin-orders"] })}>
          <RefreshCw className="h-4 w-4" />
        </Button>
      </div>

      {orders.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> :
       orders.data?.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">No orders yet.</Card>
       ) : (
        <div className="space-y-2">
          {orders.data?.map(o => (
            <Card key={o.id} className="relative cursor-pointer p-4 hover:bg-muted/40" onClick={() => setSelected(o)}>
              <div className="flex items-start gap-3">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold">#{o.order_number}</span>
                    <Badge className={STATUS_COLORS[o.status]}>{o.status}</Badge>
                  </div>
                  <p className="mt-0.5 truncate text-sm font-medium">{o.customer_name}</p>
                  <p className="truncate text-xs text-muted-foreground">{o.customer_mobile} · {o.items.length} items · {new Date(o.created_at).toLocaleString()}</p>
                </div>
                <div className="flex items-start gap-1">
                  <div className="text-right">
                    <p className="text-lg font-bold">SAR {Number(o.total).toFixed(2)}</p>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2">
                        <MoreVertical className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                      <DropdownMenuLabel>Order #{o.order_number}</DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelected(o); }}>
                        <Eye className="mr-2 h-4 w-4" /> View Details
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setSelected(o); }}>
                        <RefreshCw className="mr-2 h-4 w-4" /> Change Status
                      </DropdownMenuItem>
                      <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleShareWhatsApp(o); }}>
                        <MessageCircle className="mr-2 h-4 w-4" /> Share WhatsApp
                      </DropdownMenuItem>
                      {canDelete && (
                        <>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-red-600 focus:text-red-600"
                            onClick={(e) => { e.stopPropagation(); handleDelete(o); }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" /> Delete Order
                          </DropdownMenuItem>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>
            </Card>
          ))}
        </div>
       )}


      <Dialog open={!!selected} onOpenChange={(v) => !v && setSelected(null)}>
        <DialogContent className="max-w-lg p-0 gap-0 flex flex-col max-h-[90dvh] overflow-hidden">
          {selected && (
            <>
              <DialogHeader className="shrink-0 border-b border-border px-5 py-3">
                <DialogTitle>Order #{selected.order_number}</DialogTitle>
              </DialogHeader>
              <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-5 py-3 space-y-3 text-sm">
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0"><p className="text-xs text-muted-foreground">Customer</p><p className="font-medium break-words">{selected.customer_name}</p></div>
                  <div className="min-w-0"><p className="text-xs text-muted-foreground">Mobile</p><p className="font-medium break-words">{selected.customer_mobile}</p></div>
                </div>
                {selected.customer_address && <div><p className="text-xs text-muted-foreground">Address</p><p className="break-words">{selected.customer_address}</p></div>}
                {selected.notes && <div><p className="text-xs text-muted-foreground">Customer notes</p><p className="break-words">{selected.notes}</p></div>}
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Status</p>
                  <Select value={selected.status} onValueChange={(v) => updateStatus.mutate({ id: selected.id, status: v as Order["status"] })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="pending">Pending</SelectItem>
                      <SelectItem value="backorder">Backorder / Pre-Order</SelectItem>
                      <SelectItem value="confirmed">Confirmed</SelectItem>
                      <SelectItem value="preparing">Preparing</SelectItem>
                      <SelectItem value="delivered">Delivered</SelectItem>
                      <SelectItem value="cancelled">Cancelled</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Items ({selected.items.length})</p>
                  <div className="rounded-lg border border-border divide-y">
                    {selected.items.map((it: any, idx: number) => (
                      <div key={idx} className="flex items-start justify-between gap-3 p-2">
                        <span className="min-w-0 flex-1 break-words text-[13px] leading-snug">{it.name} <span className="text-muted-foreground">× {it.qty}</span></span>
                        <span className="shrink-0 whitespace-nowrap font-medium tabular-nums text-[13px]">SAR {(it.qty * it.price).toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                  <div className="mt-2 flex justify-between border-t border-border pt-2">
                    <span className="font-semibold">Total</span>
                    <span className="font-bold tabular-nums">SAR {Number(selected.total).toFixed(2)}</span>
                  </div>
                </div>
              </div>
              <DialogFooter className="shrink-0 sticky bottom-0 z-10 flex-row flex-wrap gap-2 border-t border-border bg-background/95 backdrop-blur px-4 py-3 pb-[calc(env(safe-area-inset-bottom,0px)+0.75rem)] sm:gap-2">
                <Button variant="default" size="sm" className="gap-1" onClick={() => { onConvert(selected); }}>
                  <ArrowRight className="h-4 w-4" /> Convert
                </Button>
                <a
                  href={whatsappLink(selected.customer_mobile, buildOrderMessage({
                    customerName: selected.customer_name,
                    customerMobile: selected.customer_mobile,
                    items: selected.items,
                    total: Number(selected.total),
                    orderNumber: selected.order_number,
                    status: selected.status,
                  }))}
                  target="_blank" rel="noopener noreferrer"
                  className="inline-flex h-9 items-center gap-2 rounded-md bg-emerald-600 px-3 text-sm font-medium text-white"
                >
                  <MessageCircle className="h-4 w-4" /> WhatsApp
                </a>
                <Button variant="outline" size="sm" onClick={() => setSelected(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

/* ============ PRODUCTS ============ */

