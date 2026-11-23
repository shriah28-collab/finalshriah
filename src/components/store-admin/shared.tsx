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





export type Product = {
  id: string; name: string; name_bn: string | null; name_ar: string | null; description: string | null;
  image_url: string | null; gallery_image_urls: string[]; price: number; compare_price: number | null; purchase_price: number; tax_rate: number;
  stock: number; min_stock: number; category_id: string | null; category_ids: string[] | null;
  item_code: string | null; barcode: string | null;
  warehouse_item_id: string | null; is_visible: boolean; is_featured: boolean;
  show_stock: boolean; sort_order: number;
};
export type Category = { id: string; name: string; name_bn: string | null; name_ar: string | null; icon: string | null; sort_order: number; is_active: boolean; slug: string | null };
export type Order = {
  id: string; order_number: number; customer_name: string; customer_mobile: string;
  customer_address: string | null; items: any[]; total: number;
  status: "pending" | "backorder" | "confirmed" | "preparing" | "delivered" | "cancelled";
  notes: string | null; admin_notes: string | null; created_at: string;
};
export type Notif = { id: string; title: string; message: string | null; type: string; is_active: boolean; is_pinned: boolean; expires_at: string | null };

export function SectionHeader({ title, icon: Icon, hint }: { title: string; icon?: any; hint?: string }) {
  return (
    <div className="mb-2 flex items-center justify-between px-0.5">
      <div className="flex items-center gap-2">
        {Icon && <Icon className="h-4 w-4 text-muted-foreground" />}
        <h2 className="text-[11px] font-bold uppercase tracking-[0.14em] text-muted-foreground">{title}</h2>
      </div>
      {hint && <span className="text-[10.5px] text-muted-foreground">{hint}</span>}
    </div>
  );
}

export function StatCard({ icon: Icon, label, value, tone }: { icon: any; label: string; value: number | string; tone?: "primary" | "danger" }) {
  const accent =
    tone === "primary" ? "bg-primary/10 text-primary"
    : tone === "danger" ? "bg-rose-500/10 text-rose-600 dark:text-rose-400"
    : "bg-muted text-muted-foreground";
  return (
    <Card className="flex items-center gap-2.5 p-2.5">
      <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${accent}`}>
        <Icon className="h-4.5 w-4.5" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="truncate text-[15px] font-bold leading-tight">{value}</p>
      </div>
    </Card>
  );
}

/* ============ QUICK ACTIONS ============ */

export function ActionBtn({ icon: Icon, label, onClick, accent, badge }: { icon: any; label: string; onClick?: () => void; accent?: boolean; badge?: number }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`relative flex flex-col items-center justify-center gap-1.5 rounded-xl border px-2 py-2.5 text-[11px] font-medium leading-tight transition-all active:scale-95 ${
        accent
          ? "border-primary/40 bg-primary/10 text-primary hover:bg-primary/15"
          : "border-border bg-background hover:bg-muted"
      }`}
    >
      {badge !== undefined && badge > 0 && (
        <span className="absolute -top-1.5 -right-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground shadow-sm">
          {badge}
        </span>
      )}

      <Icon className="h-5 w-5" />
      <span className="text-center">{label}</span>
    </button>
  );
}




/* ============ ORDERS ============ */

export const STATUS_COLORS: Record<string, string> = {
  pending: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200",
  backorder: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200",
  confirmed: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200",
  preparing: "bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200",
  delivered: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200",
  cancelled: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200",
};

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}

export function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
      <span className="text-xs">{label}</span>
      <Switch checked={value} onCheckedChange={onChange} />
    </div>
  );
}

/* ============ SALES / PURCHASES ============ */

