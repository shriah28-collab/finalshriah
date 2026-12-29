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



export function CustomersTab({ onAdd }: { onAdd: () => void }) {
  const [q, setQ] = useState("");
  const [payCustomer, setPayCustomer] = useState<PosCustomer | null>(null);
  const [payOpen, setPayOpen] = useState(false);
  const [stmtCustomer, setStmtCustomer] = useState<PosCustomer | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [saleOpen, setSaleOpen] = useState(false);
  const [saleInitial, setSaleInitial] = useState<{ partyName?: string; partyMobile?: string } | undefined>(undefined);

  const customers = useQuery({
    queryKey: ["pos-customers-admin"],
    queryFn: async (): Promise<PosCustomer[]> => {
      const { data, error } = await fetchAllRows(() => supabase
        .from("pos_customers")
        .select("id,name,phone,alias,opening_due,notes,is_active,created_at,tags")
        .eq("is_active", true)
        .eq("is_deleted", false)
        .order("name"));
      if (error) throw error;
      return (data ?? []) as PosCustomer[];
    },
  });
  const dueMap = usePosDueMap();

  const filtered = (customers.data ?? []).filter((c) => {
    const s = q.trim().toLowerCase();
    if (!s) return true;
    return (
      c.name.toLowerCase().includes(s) ||
      (c.phone ?? "").toLowerCase().includes(s) ||
      (c.alias ?? "").toLowerCase().includes(s)
    );
  });

  const totals = (() => {
    let totalDue = 0, withDue = 0;
    for (const c of customers.data ?? []) {
      const d = dueMap.data?.get(c.id) ?? 0;
      if (d > 0) { totalDue += d; withDue++; }
    }
    return { totalDue, withDue };
  })();

  return (
    <div>
      <div className="mb-3 grid grid-cols-3 gap-2">
        <StatCard icon={Users} label="Customers" value={customers.data?.length ?? "—"} />
        <StatCard icon={AlertCircle} label="With due" value={totals.withDue} tone={totals.withDue > 0 ? "danger" : undefined} />
        <StatCard icon={Wallet} label="Total due" value={`SAR ${totals.totalDue.toFixed(0)}`} tone={totals.totalDue > 0 ? "danger" : undefined} />
      </div>

      <div className="mb-3 flex flex-wrap gap-2">
        <Input
          placeholder="Search by name, phone or alias…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="h-10 flex-1 min-w-[180px]"
        />
        <Button onClick={onAdd} className="gap-1.5"><UserPlus className="h-4 w-4" /> Add customer</Button>
        <Button variant="outline" onClick={() => { setPayCustomer(null); setPayOpen(true); }} className="gap-1.5">
          <Wallet className="h-4 w-4" /> Payment In
        </Button>
      </div>

      {customers.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> :
       filtered.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No customers match. <button onClick={onAdd} className="text-primary underline">Add a new customer</button>.
        </Card>
       ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {filtered.map((c) => {
            const due = dueMap.data?.get(c.id) ?? 0;
            const tags = ((c as any).tags ?? []) as string[];
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => setDetailsId(c.id)}
                className="text-left active:scale-[0.99] transition-transform"
              >
                <Card className="p-3 hover:border-primary/40 hover:shadow-sm transition">
                  <div className="flex items-start gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                      <Users className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{c.name}</p>
                      <p className="truncate text-xs text-muted-foreground">{c.phone ?? "—"}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        <Badge
                          variant="outline"
                          className={due > 0 ? "border-rose-500/40 text-rose-600" : "border-emerald-500/40 text-emerald-600"}
                        >
                          Due SAR {due.toFixed(2)}
                        </Badge>
                        {tags.includes("vip") && <Badge variant="outline" className="border-amber-500/40 text-amber-700 text-[10px]">VIP</Badge>}
                        {tags.includes("blocked") && <Badge variant="outline" className="border-rose-500/40 text-rose-600 text-[10px]">Blocked</Badge>}
                      </div>
                    </div>
                  </div>
                </Card>
              </button>
            );
          })}
        </div>
       )}

      <PosPaymentInDialog open={payOpen} onOpenChange={setPayOpen} initialCustomer={payCustomer} />
      <PosCustomerStatementDialog
        open={!!stmtCustomer}
        onOpenChange={(v) => !v && setStmtCustomer(null)}
        customer={stmtCustomer}
        onPaymentIn={() => { if (stmtCustomer) { setPayCustomer(stmtCustomer); setPayOpen(true); } }}
      />
      <PosCustomerDetailsDialog
        open={!!detailsId}
        onOpenChange={(v) => !v && setDetailsId(null)}
        customerId={detailsId}
        onPaymentIn={(c) => { setPayCustomer(c); setPayOpen(true); setDetailsId(null); }}
        onViewStatement={(c) => { setStmtCustomer(c); setDetailsId(null); }}
        onNewSale={(c) => {
          setSaleInitial({ partyName: c.name, partyMobile: c.phone ?? undefined });
          setSaleOpen(true);
          setDetailsId(null);
        }}
      />
      <TransactionDialog open={saleOpen} onOpenChange={setSaleOpen} kind="sale" initial={saleInitial} />

    </div>
  );
}

/* ============ DEMO CLEANUP ============ */

