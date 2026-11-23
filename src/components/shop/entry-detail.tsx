import { useHighlightRecord } from "@/hooks/use-highlight-record";
import { prepareUpload } from "@/lib/compress-upload";
import { createFileRoute } from "@tanstack/react-router";
import { memo, useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { sortShops, isSimpleShop } from "@/lib/shop-order";
import { useShopPositions, assertShopPositionMatch } from "@/hooks/use-shop-positions";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { SARAmount } from "@/components/sar-amount";
import {
  Store, ShoppingCart, Package, Banknote, Save, Trash2, Pencil,
  Maximize2, X, FileText, ScanLine, Sparkles, Loader2, AlertTriangle,
  CheckCircle2, Eye, Camera, Upload, Info, FileSpreadsheet, Plus,
  ChevronRight, TrendingUp, TrendingDown, Wallet, MoreVertical, MoreHorizontal,
  FileDown, ImageDown, Share2, BarChart3, RefreshCw, User as UserIcon,
} from "lucide-react";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { toast } from "sonner";
import { useWorkingDate } from "@/hooks/use-working-date";
import { cn } from "@/lib/utils";
import { useSignedAttachmentUrl } from "@/lib/attachment-url";
import { scanDocument } from "@/lib/ai-scan.functions";
import { scanDocumentCached } from "@/lib/ocr-cache";
import { EditHistoryButton } from "@/components/edit-history";
import { shareToWhatsApp } from "@/lib/whatsapp-share";
import { SAR } from "@/lib/format";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent,
  DropdownMenuItem, DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import {
  buildShopReportImage, printShopReportPDF, downloadShopReportExcel,
  downloadShopReportImage, shareShopReportWhatsApp, totalsOf,
  type ShopReportInput, type ShopReportRow,
} from "@/components/shop-report-share";
import { InfoButton } from "@/components/info-button";
import { sendAuditEmail } from "@/lib/audit-email";

const SHOP_KIND_MODULE = {
  sale: "Shop Sale",
  purchase: "Shop Purchase",
  expense: "Shop Expense",
  withdraw: "Shop Withdraw",
} as const;
function shopEntryAmount(e: any): number {
  const k = e?.entry_type;
  if (k === "sale") return (+e.pos_sale || 0) + (+e.cash_sale || 0) + (+e.bank_sale || 0) + (+e.credit_sale || 0);
  if (k === "purchase") return +e.purchase_amount || 0;
  if (k === "expense") return +e.expense_amount || 0;
  if (k === "withdraw") return +e.withdraw_amount || 0;
  return 0;
}
import { WithdrawSlipScan } from "@/components/withdraw-slip-scan";
import { DuplicateWarningDialog, type DuplicateWarningKind } from "@/components/duplicate-warning-dialog";
import { useUserAccess } from "@/hooks/use-user-access";
import { showActionError } from "@/lib/permission-warning";


type EntryKind = "sale" | "purchase" | "expense" | "withdraw";
type Shop = { id: string; name: string; shop_type?: "full_erp" | "simple_cash" | null };
type Cashier = { id: string; name: string; shop_id: string };
type ShopCardSummary = {
  shop: Shop;
  simple: boolean;
  balance: number;
  primary: number;
  secondary: number;
  cashPosition: number;
  expectedBank: number;
  cashTot: number;
  bankTot: number;
  withdrawTot: number;
  purchaseTot: number;
  expenseTot: number;
  lastDate: string | null;
};
type OcrResult = {
  date?: string | null;
  cash_buy_total?: number | null;
  due_buy_total?: number | null;
  cost?: number | null;
  grand_total?: number | null;
  rows?: { description: string; amount: number; confidence?: "low" | "medium" | "high" }[];
  raw_text?: string;
  confidence?: "low" | "medium" | "high";
  field_confidence?: {
    totals?: "low" | "medium" | "high";
    rows?: "low" | "medium" | "high";
    date?: "low" | "medium" | "high";
  };
  notes?: string | null;
};

// Sum of detected line items (ignoring NaN/null)

const ENTRY_TYPE_META: Record<string, { label: string; color: string; badge: string }> = {
  sale:     { label: "Sale Entry",     color: "#059669", badge: "Sale Entry" },
  purchase: { label: "Purchase Entry", color: "#ea580c", badge: "Purchase Entry" },
  expense:  { label: "Expense Entry",  color: "#dc2626", badge: "Expense Entry" },
  withdraw: { label: "Withdraw Entry", color: "#2563eb", badge: "Withdraw Entry" },
};

function shareShopEntryAsImage(entry: any, shopName?: string, cashierName?: string) {
  const type = String(entry?.entry_type ?? "entry").toLowerCase();
  const meta = ENTRY_TYPE_META[type] ?? { label: "Entry", color: "#0f172a", badge: "Entry" };

  const amountNum =
    type === "sale"
      ? Number(entry?.cash_sale ?? 0) + Number(entry?.bank_sale ?? 0) + Number(entry?.credit_sale ?? 0)
      : type === "purchase" ? Number(entry?.purchase_amount ?? 0)
      : type === "expense"  ? Number(entry?.expense_amount ?? 0)
      : Number(entry?.withdraw_amount ?? 0);

  const amountLabel =
    type === "sale" ? "Total Sale"
      : type === "purchase" ? "Purchase Amount"
      : type === "expense" ? "Expense Amount"
      : "Withdraw Amount";

  const rows: { label: string; value: string }[] = [];
  if (entry?.txn_date) rows.push({ label: "Date", value: String(entry.txn_date) });
  const created = entry?.created_at ? new Date(entry.created_at) : null;
  if (created && !isNaN(created.getTime())) {
    rows.push({ label: "Time", value: created.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) });
  }

  // Sale-specific breakdown + Difference highlight (Total Sale − POS Sale)
  let highlight: { label: string; amount: string; tone: "positive" | "negative" | "neutral" } | undefined;
  if (type === "sale") {
    const cash = Number(entry?.cash_sale ?? 0);
    const bank = Number(entry?.bank_sale ?? 0);
    const credit = Number(entry?.credit_sale ?? 0);
    const dueReceivable = Number(entry?.due_receivable ?? 0);
    const pos = Number(entry?.pos_sale ?? 0);
    const totalSale = cash + bank + credit - dueReceivable;
    rows.push({ label: "Cash Sale",   value: SAR(cash) });
    rows.push({ label: "Bank Sale",   value: SAR(bank) });
    rows.push({ label: "POS Sale",    value: SAR(pos) });
    rows.push({ label: "Credit Sale", value: SAR(credit) });
    const diff = totalSale - pos;
    const sign = diff > 0 ? "+" : diff < 0 ? "−" : "";
    highlight = {
      label: "Plus / Minus (Total Sale − POS Sale)",
      amount: `${sign}${SAR(Math.abs(diff))}`,
      tone: diff > 0.001 ? "positive" : diff < -0.001 ? "negative" : "neutral",
    };
  }
  if (entry?.attachment_url) rows.push({ label: "Attachment", value: "Yes" });

  const dateStr = entry?.txn_date
    ? new Date(entry.txn_date).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })
    : new Date().toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });

  const accountantName = "AhsAN";
  const subtitle = [shopName, `Accountant: ${accountantName}`].filter(Boolean).join(" • ");

  void shareToWhatsApp({
    title: "ShRiAh Group",
    subtitle: subtitle || meta.label,
    subtitleSecondary: meta.label,
    amount: SAR(amountNum),
    amountLabel,
    date: dateStr,
    badge: meta.badge,
    accentColor: meta.color,
    rows,
    highlight,
    notes: entry?.notes ?? null,
    brand: `Accountant: ${accountantName}`,
    footerNote: "Shop Entry By ShRiAh Group",
    caption: "Shop Entry By ShRiAh Group",
  });
}

export function EntryDetail({
  entry, shops, cashiers, onClose, onEdit, onDelete, onViewScan, canEdit = true, canDelete = true, canShare = true,
}: {
  entry: any | null;
  shops: Shop[];
  cashiers: Cashier[];
  onClose: () => void;
  onEdit: (e: any) => void;
  onDelete: (id: string) => void;
  canEdit?: boolean;
  canDelete?: boolean;
  canShare?: boolean;
  onViewScan: (scanId: string) => void;
}) {
  const [fullscreen, setFullscreen] = useState(false);
  const url: string | null = useSignedAttachmentUrl(entry?.attachment_url ?? null);
  const entryId = typeof entry?.id === "string" && entry.id.length > 0 ? entry.id : null;
  const entryType = typeof entry?.entry_type === "string" ? entry.entry_type : "entry";
  const hasEntry = !!entry && !!entryId;

  useEffect(() => {
    setFullscreen(false);
  }, [entryId]);

  if (!entry) return null;
  const shop = shops.find((s) => s.id === entry?.shop_id);
  const cashier = cashiers.find((c) => c.id === entry?.cashier_id);
  const isImg = url ? /\.(png|jpe?g|webp|gif|svg)($|\?)/i.test(url) : false;
  const isPdf = url ? /\.pdf($|\?)/i.test(url) : false;
  const totalSale = Number(entry?.cash_sale ?? 0) + Number(entry?.bank_sale ?? 0) + Number(entry?.credit_sale ?? 0) - Number(entry?.due_receivable ?? 0);

  const syncedCash =
    entryType === "sale" ? Number(entry?.cash_sale ?? 0) + Number(entry?.bank_sale ?? 0)
      : entryType === "purchase" ? -Number(entry?.purchase_amount ?? 0)
      : entryType === "expense" ? -Number(entry?.expense_amount ?? 0)
      : Number(entry?.withdraw_amount ?? 0);

  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="capitalize">{entryType} entry</DialogTitle>
        </DialogHeader>
        {!hasEntry ? (
          <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm text-muted-foreground">
            Entry details unavailable
          </div>
        ) : (
        <div className="space-y-3 text-sm">
          <Row k="Date" v={entry?.txn_date ?? "—"} />
          <Row k="Shop" v={shop?.name ?? "—"} />
          <Row k="Cashier" v={cashier?.name ?? "—"} />
          {entryType === "sale" && (
            <>
              <Row k="POS Sale" v={<SARAmount value={entry?.pos_sale ?? 0} size="sm" />} />
              <Row k="Total Sale" v={<SARAmount value={totalSale} size="sm" />} />
              <Row k="Cash Sale" v={<SARAmount value={entry?.cash_sale ?? 0} size="sm" />} />
              <Row k="Bank Sale" v={<SARAmount value={entry?.bank_sale ?? 0} size="sm" />} />
              <Row k="Credit Sale" v={<SARAmount value={entry?.credit_sale ?? 0} size="sm" />} />
              <Row k="Plus / Minus" v={<SARAmount value={entry?.difference ?? 0} size="sm" showSign />} />
            </>
          )}
          {entryType === "purchase" && (
            <>
              <Row k="Purchase Amount" v={<SARAmount value={entry?.purchase_amount ?? 0} size="sm" />} />
              {entry.ocr_scan_id && (() => {
                const edited =
                  entry.ocr_original_amount != null &&
                  Math.abs(Number(entry.purchase_amount) - Number(entry.ocr_original_amount)) > 0.001;
                const low = entry.ocr_confidence === "low";
                return (
                  <div className="flex flex-wrap items-center gap-2 rounded-md border border-border/60 bg-muted/40 p-2">
                    {edited ? (
                      <Badge className="gap-1 bg-amber-500/15 text-amber-600 hover:bg-amber-500/20 dark:text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> Modified from OCR
                      </Badge>
                    ) : low ? (
                      <Badge className="gap-1 bg-amber-500/15 text-amber-600 hover:bg-amber-500/20 dark:text-amber-300">
                        <AlertTriangle className="h-3 w-3" /> Low Confidence
                      </Badge>
                    ) : (
                      <Badge className="gap-1 bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/20 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" /> OCR Verified
                      </Badge>
                    )}
                    {edited && entry.ocr_original_amount != null && (
                      <span className="text-[11px] text-muted-foreground">
                        OCR: <SARAmount value={Number(entry.ocr_original_amount)} size="sm" />
                      </span>
                    )}
                    <Button
                      type="button" variant="outline" size="sm" className="ml-auto h-7 px-2 text-xs"
                      onClick={() => onViewScan(entry.ocr_scan_id)}
                    >
                      <Eye className="mr-1 h-3 w-3" /> View Scan
                    </Button>
                  </div>
                );
              })()}
            </>
          )}
          {entryType === "expense" && (
            <Row k="Expense Amount" v={<SARAmount value={entry?.expense_amount ?? 0} size="sm" />} />
          )}
          {entryType === "withdraw" && (
            <Row k="Withdraw Amount" v={<SARAmount value={entry?.withdraw_amount ?? 0} size="sm" />} />
          )}
          {entry.notes && <Row k="Notes" v={entry.notes} />}

          <div className="rounded-md border border-primary/20 bg-primary/5 p-3 text-xs">
              <p className="font-semibold text-primary">Synced to Transactions</p>
            <p className="mt-1 text-muted-foreground">
              {entryType === "sale" && "Cash sale → Cash In · Bank sale → Bank balance · Credit → no cash effect"}
              {entryType === "purchase" && "Recorded as Warehouse Purchase (Cash Out)"}
              {entryType === "expense" && "Recorded as Shop Expense (Cash Out)"}
              {entryType === "withdraw" && "Recorded as Bank Withdraw (adds to Cash in Hand)"}
            </p>
            {syncedCash !== 0 && (
              <p className="mt-1">
                Cash effect: <SARAmount value={syncedCash} size="sm" showSign />
              </p>
            )}
          </div>

          {url && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Attachment</span>
                <button onClick={() => setFullscreen(true)} className="text-xs text-primary hover:underline">
                  <Maximize2 className="mr-1 inline h-3 w-3" /> Fullscreen
                </button>
              </div>
              {isImg ? (
                <img loading="lazy" decoding="async" src={url} alt="" className="max-h-64 w-full rounded-md object-contain" />
              ) : isPdf ? (
                <iframe src={url} className="h-64 w-full rounded-md border border-border" />
              ) : (
                <a href={url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">
                  Open attachment
                </a>
              )}
            </div>
          )}
        </div>
        )}
        <DialogFooter className="gap-2 sm:!justify-between">
          {entryId ? <EditHistoryButton entityType="shop_entries" entityId={entryId} variant="outline" label="History" /> : <span />}
          <div className="flex flex-wrap gap-2">
            {canShare !== false && <Button
              variant="outline"
              onClick={() => entry && shareShopEntryAsImage(entry, shop?.name, cashier?.name)}
              disabled={!hasEntry}
            >
              <Share2 className="mr-1 h-4 w-4" /> Share as Image
            </Button>}
            {canEdit && <Button variant="outline" onClick={() => entry && onEdit(entry)} disabled={!hasEntry}>
              <Pencil className="mr-1 h-4 w-4" /> Edit
            </Button>}
            {canDelete && <Button variant="destructive" onClick={() => entryId && onDelete(entryId)} disabled={!entryId}>
              <Trash2 className="mr-1 h-4 w-4" /> Delete
            </Button>}
          </div>
        </DialogFooter>

        {fullscreen && url && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
            <button onClick={() => setFullscreen(false)} className="absolute right-4 top-4 text-white">
              <X className="h-6 w-6" />
            </button>
            {isImg ? (
              <img loading="lazy" decoding="async" src={url} className="max-h-full max-w-full object-contain" alt="" />
            ) : (
              <iframe src={url} className="h-full w-full bg-white" />
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

