import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Plus, Search, Filter, ShoppingBag, CheckCircle2, Clock, AlertCircle,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { SalesmanSaleDialog } from "@/components/salesman-sale-dialog";
import {
  SalesmanSaleDetailsDialog,
  type SalesmanSaleLike,
} from "@/components/salesman-sale-details-dialog";

export const Route = createFileRoute("/_app/salesman/sales")({
  component: SalesmanSales,
});

type SaleRow = SalesmanSaleLike & { salesman_id: string };

type StatusFilter = "all" | "paid" | "partial" | "due";

function SalesmanSales() {
  const { user } = useAuth();
  const [saleOpen, setSaleOpen] = useState(false);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [selected, setSelected] = useState<SaleRow | null>(null);

  const { data: sales = [], isLoading, refetch } = useQuery({
    queryKey: ["salesman-sales", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<SaleRow[]> => {
      const { data } = await supabase
        .from("salesman_sales")
        .select("id, salesman_id, invoice_number, customer_id, customer_name, customer_mobile, subtotal, discount, tax, total, paid_amount, due_amount, status, payment_method, notes, items, created_at, txn_date")
        .eq("is_deleted", false)
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(500);
      return ((data ?? []) as any) as SaleRow[];
    },
  });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return sales.filter((s) => {
      if (status !== "all") {
        const paid = Number(s.paid_amount || 0);
        const total = Number(s.total || 0);
        if (status === "paid" && !(paid >= total && total > 0)) return false;
        if (status === "partial" && !(paid > 0 && paid < total)) return false;
        if (status === "due" && !(paid <= 0)) return false;
      }
      if (!needle) return true;
      return (
        (s.invoice_number || "").toLowerCase().includes(needle) ||
        (s.customer_name || "").toLowerCase().includes(needle) ||
        (s.customer_mobile || "").toLowerCase().includes(needle)
      );
    });
  }, [sales, q, status]);

  const stats = useMemo(() => {
    const todayKey = new Date().toISOString().slice(0, 10);
    const today = sales.filter((s) => (s.txn_date || s.created_at).slice(0, 10) === todayKey);
    const sum = (rows: SaleRow[]) => rows.reduce((a, r) => a + Number(r.total || 0), 0);
    const due = sales.reduce((a, r) => a + Number(r.due_amount || 0), 0);
    return { todayCount: today.length, todayTotal: sum(today), monthTotal: sum(sales), due };
  }, [sales]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <div className="flex justify-end">
        <Button size="sm" className="gap-1.5 rounded-full" onClick={() => setSaleOpen(true)}>
          <Plus className="h-4 w-4" /> New Sale
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="Today" value={SAR_WHOLE(stats.todayTotal)} sub={`${stats.todayCount} invoices`} tone="primary" />
        <StatCard label="Total Sales" value={SAR_WHOLE(stats.monthTotal)} sub={`${sales.length} records`} />
        <StatCard label="Outstanding Due" value={SAR_WHOLE(stats.due)} sub="Across all invoices" tone="warn" />
        <StatCard label="Invoices" value={String(sales.length)} sub="This account" />
      </div>

      <Card className="border-border/60 p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Invoice #, customer name or mobile"
              className="h-9 pl-8"
            />
          </div>
          <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
            <SelectTrigger className="h-9 w-full sm:w-40">
              <div className="flex items-center gap-1.5">
                <Filter className="h-3.5 w-3.5" />
                <SelectValue />
              </div>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="partial">Partial</SelectItem>
              <SelectItem value="due">Due</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">Loading…</Card>
      ) : filtered.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 border-dashed p-10 text-center">
          <div className="rounded-full bg-primary/10 p-4">
            <ShoppingBag className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="font-medium">{sales.length === 0 ? "No sales yet" : "No matches"}</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {sales.length === 0
                ? "Tap New Sale to create your first invoice."
                : "Try a different search or filter."}
            </p>
          </div>
          {sales.length === 0 && (
            <Button size="sm" className="mt-1 gap-1.5 rounded-full" onClick={() => setSaleOpen(true)}>
              <Plus className="h-4 w-4" /> New Sale
            </Button>
          )}
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((s) => (
            <SaleCard key={s.id} sale={s} onOpen={() => setSelected(s)} />
          ))}
        </div>
      )}

      <SalesmanSaleDialog
        open={saleOpen}
        onOpenChange={(v) => {
          setSaleOpen(v);
          if (!v) refetch();
        }}
      />

      <SalesmanSaleDetailsDialog
        open={!!selected}
        onOpenChange={(v) => { if (!v) setSelected(null); }}
        sale={selected}
      />
    </div>
  );
}

function StatCard({
  label, value, sub, tone,
}: { label: string; value: string; sub?: string; tone?: "primary" | "warn" }) {
  return (
    <Card
      className={cn(
        "border-border/60 p-3",
        tone === "primary" && "bg-primary/5",
        tone === "warn" && "bg-amber-500/5",
      )}
    >
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="mt-0.5 text-[11px] text-muted-foreground">{sub}</p>}
    </Card>
  );
}

function SaleCard({ sale, onOpen }: { sale: SaleRow; onOpen: () => void }) {
  const paid = Number(sale.paid_amount || 0);
  const total = Number(sale.total || 0);
  const stKind: "paid" | "partial" | "due" =
    paid >= total && total > 0 ? "paid" : paid > 0 ? "partial" : "due";
  const tone =
    stKind === "paid" ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" :
    stKind === "partial" ? "bg-amber-500/10 text-amber-600 border-amber-500/20" :
    "bg-rose-500/10 text-rose-600 border-rose-500/20";
  const Icon = stKind === "paid" ? CheckCircle2 : stKind === "partial" ? Clock : AlertCircle;
  const dt = new Date(sale.txn_date || sale.created_at);

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block w-full text-left"
      aria-label={`Open sale ${sale.invoice_number}`}
    >
      <Card className="rounded-xl border-border/60 p-3 shadow-sm transition-colors hover:bg-muted/40 active:scale-[0.997]">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold tabular-nums">{sale.invoice_number}</span>
              <Badge variant="outline" className={cn("h-5 gap-1 rounded-full px-1.5 text-[10px] capitalize", tone)}>
                <Icon className="h-3 w-3" />
                {stKind}
              </Badge>
            </div>
            <p className="mt-0.5 truncate text-sm font-medium">{sale.customer_name || "Walk-in"}</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
              {dt.toLocaleDateString()} · {dt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
            </p>
          </div>
          <div className="shrink-0 text-right">
            <p className="text-sm font-semibold tabular-nums">{SAR_WHOLE(sale.total)}</p>
          </div>
        </div>
      </Card>
    </button>
  );
}

