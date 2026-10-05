// Salesman Sale — Read-only details + Reprint / Reshare / Edit (permission-gated).
// Isolated to the Salesman Sale page; does not modify sale creation flow.
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Receipt, Printer, Share2, Pencil, X, CheckCircle2, Clock, AlertCircle, User2,
} from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";

export type SalesmanSaleLike = {
  id: string;
  invoice_number: string;
  customer_id?: string | null;
  customer_name: string;
  customer_mobile: string | null;
  subtotal?: number | null;
  discount?: number | null;
  tax?: number | null;
  total: number;
  paid_amount: number;
  due_amount: number;
  status: string;
  payment_method: string;
  notes?: string | null;
  items?: any;
  created_at: string;
  txn_date: string;
};

type Line = { name: string; qty: number; price: number; line_total: number };

export function SalesmanSaleDetailsDialog({
  open, onOpenChange, sale,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  sale: SalesmanSaleLike | null;
}) {
  const access = useUserAccess();
  const canEdit = access.isAdmin || access.isSuperAdmin;
  const canReprint = !access.isReadOnly;
  const canShare = !access.isReadOnly;

  // Load items — prefer the jsonb column; fall back to the child table.
  const { data: lines = [] } = useQuery({
    queryKey: ["salesman-sale-details-items", sale?.id],
    enabled: !!sale?.id && open,
    queryFn: async (): Promise<Line[]> => {
      if (Array.isArray(sale?.items) && (sale!.items as any[]).length) {
        return (sale!.items as any[]).map((r) => ({
          name: String(r.name ?? ""),
          qty: Number(r.qty ?? 0),
          price: Number(r.price ?? 0),
          line_total: Number(r.line_total ?? Number(r.qty ?? 0) * Number(r.price ?? 0)),
        }));
      }
      const { data } = await supabase
        .from("salesman_sale_items")
        .select("name, qty, price, line_total")
        .eq("sale_id", sale!.id);
      return (data ?? []).map((r: any) => ({
        name: String(r.name ?? ""), qty: Number(r.qty ?? 0),
        price: Number(r.price ?? 0), line_total: Number(r.line_total ?? 0),
      }));
    },
  });

  // Load salesman name + customer B2B info for the invoice reprint/reshare.
  const { data: extras } = useQuery({
    queryKey: ["salesman-sale-details-extras", sale?.id, sale?.customer_id],
    enabled: !!sale && open,
    queryFn: async () => {
      const salesmanId = (sale as any)?.salesman_id as string | undefined;
      const partyId = sale?.customer_id ?? null;
      const [smRes, custRes] = await Promise.all([
        salesmanId
          ? supabase.from("profiles").select("full_name").eq("id", salesmanId).maybeSingle()
          : Promise.resolve({ data: null } as any),
        partyId
          ? supabase
              .from("salesman_customer_assignments")
              .select("vat_number, cr_number, email, street_name, district, area, city")
              .eq("party_id", partyId)
              .maybeSingle()
          : Promise.resolve({ data: null } as any),
      ]);
      return {
        salesmanName: (smRes as any)?.data?.full_name ?? "",
        customer: (custRes as any)?.data ?? null,
      };
    },
  });

  const stKind: "paid" | "partial" | "due" = useMemo(() => {
    if (!sale) return "due";
    const paid = Number(sale.paid_amount || 0);
    const total = Number(sale.total || 0);
    return paid >= total && total > 0 ? "paid" : paid > 0 ? "partial" : "due";
  }, [sale]);

  const tone =
    stKind === "paid" ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" :
    stKind === "partial" ? "bg-amber-500/10 text-amber-600 border-amber-500/20" :
    "bg-rose-500/10 text-rose-600 border-rose-500/20";
  const Icon = stKind === "paid" ? CheckCircle2 : stKind === "partial" ? Clock : AlertCircle;

  async function buildInvoicePayload() {
    if (!sale) return null;
    const {
      shortSalesmanInvoiceNo,
    } = await import("@/lib/salesman-invoice-b2b/share");

    // Previous due BEFORE this sale.
    let previousDue = 0;
    try {
      if (sale.customer_id) {
        const [{ data: prevSales }, { data: prevPays }] = await Promise.all([
          supabase.from("salesman_sales")
            .select("due_amount,status,created_at")
            .eq("customer_id", sale.customer_id)
            .lt("created_at", sale.created_at),
          supabase.from("salesman_payments")
            .select("amount,created_at")
            .eq("customer_id", sale.customer_id)
            .lt("created_at", sale.created_at),
        ]);
        const sumSales = (prevSales ?? [])
          .filter((s: any) => s.status !== "cancelled")
          .reduce((a: number, s: any) => a + Number(s.due_amount || 0), 0);
        const sumPays = (prevPays ?? [])
          .reduce((a: number, p: any) => a + Number(p.amount || 0), 0);
        previousDue = Math.max(0, sumSales - sumPays);
      }
    } catch {}

    const discount = Number(sale.discount ?? 0);
    // Reconstruct excl-VAT line values from stored inclusive prices,
    // then distribute the invoice discount pro-rata (matches creation logic).
    const grossEx = lines.map((l) => (l.qty * l.price) / 1.15);
    const grossExTotal = grossEx.reduce((s, v) => s + v, 0) || 1;
    const invItems = lines.map((l, i) => ({
      name: l.name,
      qty: l.qty,
      unit: "PCS",
      unitPriceExVat: l.price / 1.15,
      discount: Math.max(0, discount * (grossEx[i] / grossExTotal)),
      vatRate: 15,
    }));

    const c = (extras?.customer ?? {}) as any;
    const addr = [c?.street_name, c?.district, c?.area, c?.city].filter(Boolean).join(", ");
    const paid = Number(sale.paid_amount ?? 0);
    return {
      invoiceNumber: shortSalesmanInvoiceNo(sale.invoice_number),
      date: new Date(sale.created_at).toLocaleDateString(),
      timestamp: sale.created_at,
      paymentMethod: String(sale.payment_method ?? ""),
      notes: sale.notes ?? undefined,
      customer: {
        name: sale.customer_name,
        vatNumber: String(c?.vat_number ?? ""),
        crNumber: c?.cr_number ? String(c.cr_number) : undefined,
        address: addr || undefined,
        mobile: sale.customer_mobile ?? undefined,
        email: c?.email ? String(c.email) : undefined,
      },
      items: invItems,
      paidAmount: paid,
      previousDue,
      newDue: Math.max(0, previousDue + Number(sale.total ?? 0) - paid),
    };
  }

  async function handleReprint() {
    if (!sale) return;
    try {
      const payload = await buildInvoicePayload();
      if (!payload) return;
      const { printSalesmanB2B } = await import("@/lib/salesman-invoice-b2b/share");
      await printSalesmanB2B(payload as any);
    } catch (e: any) {
      toast.error(`Print failed: ${e?.message ?? e}`);
    }
  }
  async function handleReshare() {
    if (!sale) return;
    try {
      const payload = await buildInvoicePayload();
      if (!payload) return;
      const { shareSalesmanB2BToCustomer } = await import("@/lib/salesman-invoice-b2b/share");
      await shareSalesmanB2BToCustomer(payload as any, sale.customer_mobile);
    } catch (e: any) {
      toast.error(`Share failed: ${e?.message ?? e}`);
    }
  }

  if (!sale) return null;
  const dt = new Date(sale.created_at || sale.txn_date);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[88dvh] sm:max-w-lg sm:rounded-2xl"
      >
        <DialogHeader className="border-b border-border/60 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <div className="rounded-xl bg-primary/10 p-1.5">
                <Receipt className="h-4 w-4 text-primary" />
              </div>
              <DialogTitle className="text-base font-semibold">Sale Details</DialogTitle>
            </div>
            <Badge variant="outline" className={cn("h-5 gap-1 rounded-full px-1.5 text-[10px]", tone)}>
              <Icon className="h-3 w-3" />
              {stKind}
            </Badge>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-4 py-3 text-sm">
          {/* Top summary */}
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Invoice</span>
              <span className="font-semibold tabular-nums">{sale.invoice_number}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Date & Time</span>
              <span className="tabular-nums">{dt.toLocaleString()}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Payment Method</span>
              <span className="capitalize">{sale.payment_method}</span>
            </div>
            {extras?.salesmanName && (
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Salesman</span>
                <span>{extras.salesmanName}</span>
              </div>
            )}
          </div>

          <Separator className="my-3" />

          {/* Customer */}
          <div className="flex items-start gap-2">
            <User2 className="mt-0.5 h-4 w-4 text-muted-foreground" />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{sale.customer_name || "Walk-in"}</p>
              {sale.customer_mobile && (
                <p className="text-xs text-muted-foreground">{sale.customer_mobile}</p>
              )}
            </div>
          </div>

          <Separator className="my-3" />

          {/* Items */}
          <p className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Items ({lines.length})
          </p>
          <div className="space-y-1.5">
            {lines.map((l, i) => (
              <div key={i} className="flex items-start justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm">{l.name}</p>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    {l.qty} × {SAR_WHOLE(l.price)}
                  </p>
                </div>
                <p className="text-sm font-medium tabular-nums">{SAR_WHOLE(l.line_total)}</p>
              </div>
            ))}
            {lines.length === 0 && (
              <p className="rounded-lg bg-muted/40 px-2.5 py-2 text-xs text-muted-foreground">
                No items recorded.
              </p>
            )}
          </div>

          <Separator className="my-3" />

          {/* Totals */}
          <div className="space-y-1">
            <Row label="Subtotal" value={SAR_WHOLE(Number(sale.subtotal ?? 0))} />
            <Row label="Discount" value={SAR_WHOLE(Number(sale.discount ?? 0))} />
            <Row label="VAT (15%)" value={SAR_WHOLE(Number(sale.tax ?? 0))} />
            <Row label="Grand Total" value={SAR_WHOLE(Number(sale.total ?? 0))} strong />
            <Row label="Paid" value={SAR_WHOLE(Number(sale.paid_amount ?? 0))} />
            <Row
              label="Due"
              value={SAR_WHOLE(Number(sale.due_amount ?? 0))}
              tone={Number(sale.due_amount ?? 0) > 0 ? "warn" : undefined}
            />
          </div>

          {sale.notes && (
            <>
              <Separator className="my-3" />
              <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Notes</p>
              <p className="mt-1 whitespace-pre-wrap text-sm">{sale.notes}</p>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="border-t border-border/60 bg-background px-3 py-2">
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              <X className="mr-1 h-4 w-4" /> Close
            </Button>
            {canEdit && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => toast.info("Edit Sale — coming soon")}
              >
                <Pencil className="mr-1 h-4 w-4" /> Edit Sale
              </Button>
            )}
            {canShare && (
              <Button variant="outline" size="sm" onClick={handleReshare}>
                <Share2 className="mr-1 h-4 w-4" /> Share Again
              </Button>
            )}
            {canReprint && (
              <Button size="sm" onClick={handleReprint}>
                <Printer className="mr-1 h-4 w-4" /> Print Again
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Row({
  label, value, strong, tone,
}: { label: string; value: string; strong?: boolean; tone?: "warn" }) {
  return (
    <div className="flex items-center justify-between">
      <span className={cn("text-muted-foreground", strong && "text-foreground")}>{label}</span>
      <span
        className={cn(
          "tabular-nums",
          strong && "text-base font-semibold",
          tone === "warn" && "text-amber-600 font-medium",
        )}
      >
        {value}
      </span>
    </div>
  );
}
