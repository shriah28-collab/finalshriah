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



export function NotificationsTab() {
  const qc = useQueryClient();
  const [editing, setEditing] = useState<Partial<Notif> | null>(null);

  const list = useQuery({
    queryKey: ["admin-notifications"],
    queryFn: async (): Promise<Notif[]> => {
      const { data, error } = await supabase.from("shop_notifications").select("*").order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as Notif[];
    },
  });

  const save = useMutation({
    mutationFn: async (n: Partial<Notif>) => {
      const payload = {
        title: n.title?.trim() ?? "",
        message: n.message?.trim() || null,
        type: (n.type as any) ?? "important",
        is_active: n.is_active ?? true,
        is_pinned: n.is_pinned ?? false,
        expires_at: n.expires_at || null,
      };
      if (!payload.title) throw new Error("Title required");
      if (n.id) {
        const { error } = await supabase.from("shop_notifications").update(payload).eq("id", n.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("shop_notifications").insert(payload);
        if (error) throw error;
      }
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-notifications"] }); setEditing(null); toast.success("Saved"); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const remove = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("shop_notifications").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["admin-notifications"] }); toast.success("Deleted"); },
  });

  return (
    <div>
      <div className="mb-3 flex justify-end">
        <Button onClick={() => setEditing({ is_active: true, type: "important" })}><Plus className="me-1 h-4 w-4" /> New notification</Button>
      </div>
      <div className="space-y-2">
        {list.data?.map(n => (
          <Card key={n.id} className="flex items-start gap-3 p-3">
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <p className="font-medium">{n.title}</p>
                <Badge variant="outline" className="text-[10px] capitalize">{n.type.replace("_", " ")}</Badge>
                {n.is_pinned && <Badge className="text-[10px]">Pinned</Badge>}
                {!n.is_active && <Badge variant="outline" className="text-[10px]">Inactive</Badge>}
              </div>
              {n.message && <p className="mt-1 text-xs text-muted-foreground line-clamp-2">{n.message}</p>}
            </div>
            <Button size="icon" variant="ghost" onClick={() => setEditing(n)}><Pencil className="h-4 w-4" /></Button>
            <Button size="icon" variant="ghost" onClick={() => confirm("Delete?") && remove.mutate(n.id)}>
              <Trash2 className="h-4 w-4 text-rose-500" />
            </Button>
          </Card>
        ))}
      </div>

      <Dialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{editing?.id ? "Edit notification" : "New notification"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <Field label="Title *"><Input value={editing.title ?? ""} onChange={e => setEditing({ ...editing, title: e.target.value })} /></Field>
              <Field label="Message"><Textarea rows={3} value={editing.message ?? ""} onChange={e => setEditing({ ...editing, message: e.target.value })} /></Field>
              <Field label="Type">
                <Select value={editing.type ?? "important"} onValueChange={(v) => setEditing({ ...editing, type: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="offer">Offer</SelectItem>
                    <SelectItem value="stock">Stock update</SelectItem>
                    <SelectItem value="new_product">New product</SelectItem>
                    <SelectItem value="important">Important</SelectItem>
                  </SelectContent>
                </Select>
              </Field>
              <div className="grid grid-cols-2 gap-2">
                <ToggleRow label="Active" value={editing.is_active ?? true} onChange={(v) => setEditing({ ...editing, is_active: v })} />
                <ToggleRow label="Pinned (banner)" value={editing.is_pinned ?? false} onChange={(v) => setEditing({ ...editing, is_pinned: v })} />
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

/* ============ shared ============ */

