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

export function ScanDetailDialog({
  open, scanId, live, onClose,
}: {
  open: boolean;
  scanId?: string;
  live?: (OcrResult & { file_url?: string | null });
  onClose: () => void;
}) {
  const [loaded, setLoaded] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open) { setLoaded(null); return; }
    if (live) return;
    if (!scanId) return;
    setLoading(true);
    (supabase as any)
      .from("ai_scans")
      .select("id, created_at, file_url, file_type, raw_text, extracted, status")
      .eq("id", scanId)
      .maybeSingle()
      .then((r: any) => { setLoaded(r.data ?? null); setLoading(false); });
  }, [open, scanId, live]);

  const ex: OcrResult = (live ?? loaded?.extracted ?? {}) as OcrResult;
  const fileUrl: string | null = live?.file_url ?? loaded?.file_url ?? null;
  const fileType: string | null = loaded?.file_type ?? null;
  const isImg = fileUrl ? /\.(png|jpe?g|webp|gif)($|\?)/i.test(fileUrl) || (fileType?.startsWith("image/") ?? false) : false;
  const isPdf = fileUrl ? /\.pdf($|\?)/i.test(fileUrl) || fileType === "application/pdf" : false;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanLine className="h-4 w-4 text-primary" /> OCR Scan Details
          </DialogTitle>
        </DialogHeader>
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        ) : (
          <div className="space-y-3">
            {fileUrl && (
              <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
                {isImg ? (
                  <img loading="lazy" decoding="async" src={fileUrl} alt="" className="max-h-72 w-full object-contain" />
                ) : isPdf ? (
                  <iframe src={fileUrl} className="h-72 w-full" />
                ) : (
                  <a href={fileUrl} target="_blank" rel="noreferrer" className="block p-3 text-sm text-primary">
                    Open file
                  </a>
                )}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <ScanStat label="Cash Buy" value={ex.cash_buy_total ?? 0} />
              <ScanStat label="Due Buy" value={ex.due_buy_total ?? 0} />
              <ScanStat label="Cost" value={ex.cost ?? 0} />
              <ScanStat label="Grand Total" value={ex.grand_total ?? 0} highlight />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {ex.date && <Badge variant="outline">Date: {ex.date}</Badge>}
              <Badge variant="outline">Confidence: {ex.confidence ?? "—"}</Badge>
              {loaded?.created_at && (
                <Badge variant="outline">Scanned: {new Date(loaded.created_at).toLocaleString()}</Badge>
              )}
            </div>

            {!!ex.rows?.length && (
              <div className="rounded-xl border border-border p-2">
                <p className="px-1 pb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Line items
                </p>
                <div className="space-y-1.5">
                  {ex.rows.map((r, i) => (
                    <div key={i} className="flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2 text-sm">
                      <span className="truncate pr-3">{r.description}</span>
                      <SARAmount value={r.amount} size="sm" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {ex.raw_text && (
              <details className="rounded-xl border border-border p-3">
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
                  Raw OCR text
                </summary>
                <pre className="mt-2 whitespace-pre-wrap break-words text-xs text-muted-foreground">
                  {ex.raw_text}
                </pre>
              </details>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ScanStat({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={cn(
      "rounded-xl border p-3",
      highlight ? "border-primary/30 bg-primary/5" : "border-border bg-muted/30",
    )}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <div className="mt-1"><SARAmount value={value} size="md" /></div>
    </div>
  );
}


