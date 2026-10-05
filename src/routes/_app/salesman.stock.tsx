import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search, Boxes, Plus, Minus, Undo2, History, AlertTriangle, PackageOpen, CheckCircle2, XCircle, Clock, ArrowDownToLine, ArrowUpFromLine, ShoppingBag, Wrench,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/stock")({
  component: SalesmanStock,
});


type StockRow = {
  id: string;
  product_id: string;
  quantity: number;
  min_stock: number;
  product?: {
    id: string;
    name: string;
    barcode: string | null;
    price: number;
    min_stock: number;
  } | null;
};

type RequestRow = {
  id: string; product_id: string; requested_qty: number; approved_qty: number | null;
  status: string; notes: string | null; admin_notes: string | null; created_at: string;
  product?: { name: string } | null;
};
type ReturnRow = {
  id: string; product_id: string; quantity: number; reason: string; status: string;
  notes: string | null; created_at: string; product?: { name: string } | null;
};
type MovementRow = {
  id: string; product_id: string; quantity: number; movement_type: string;
  notes: string | null; created_at: string; product?: { name: string } | null;
};

function SalesmanStock() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [retOpen, setRetOpen] = useState(false);
  const goRequest = () => navigate({ to: "/salesman/stock-request" as any });


  const { data: stock = [], isLoading } = useQuery({
    queryKey: ["salesman-stock", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<StockRow[]> => {
      const { data } = await supabase
        .from("salesman_stock")
        .select("id, product_id, quantity, min_stock, product:shop_products(id, name, barcode, price, min_stock)")
        .eq("salesman_id", user!.id)
        .order("id");
      return (data ?? []) as any;
    },
  });

  const { data: requests = [] } = useQuery({
    queryKey: ["salesman-stock-requests", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<RequestRow[]> => {
      const { data } = await supabase
        .from("salesman_stock_requests")
        .select("id, product_id, requested_qty, approved_qty, status, notes, admin_notes, created_at, product:shop_products(name)")
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false }).limit(100);
      return (data ?? []) as any;
    },
  });

  const { data: returns = [] } = useQuery({
    queryKey: ["salesman-stock-returns", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<ReturnRow[]> => {
      const { data } = await supabase
        .from("salesman_stock_returns")
        .select("id, product_id, quantity, reason, status, notes, created_at, product:shop_products(name)")
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false }).limit(100);
      return (data ?? []) as any;
    },
  });

  const { data: movements = [] } = useQuery({
    queryKey: ["salesman-stock-movements", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<MovementRow[]> => {
      const { data } = await supabase
        .from("salesman_stock_movements")
        .select("id, product_id, quantity, movement_type, notes, created_at, product:shop_products(name)")
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false }).limit(200);
      return (data ?? []) as any;
    },
  });

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return stock;
    return stock.filter((s) =>
      (s.product?.name || "").toLowerCase().includes(n) ||
      (s.product?.barcode || "").toLowerCase().includes(n)
    );
  }, [stock, q]);

  const totals = useMemo(() => {
    let qty = 0, value = 0, low = 0;
    for (const s of stock) {
      qty += Number(s.quantity || 0);
      value += Number(s.quantity || 0) * Number(s.product?.price || 0);
      const min = Number(s.min_stock || s.product?.min_stock || 0);
      if (min > 0 && Number(s.quantity || 0) <= min) low++;
    }
    return { qty, value, low, products: stock.length };
  }, [stock]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">
      <div className="flex justify-end gap-1.5">
        <Button size="sm" variant="outline" className="gap-1.5 rounded-full" onClick={() => setRetOpen(true)}>
          <Undo2 className="h-4 w-4" /> Return
        </Button>
        <Button size="sm" className="gap-1.5 rounded-full" onClick={goRequest}>
          <Plus className="h-4 w-4" /> Request
        </Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Products" value={String(totals.products)} sub="SKUs" tone="sky" />
        <StatCard label="Quantity" value={String(totals.qty)} sub="Units" tone="emerald" />
        <StatCard label="Value" value={SAR_WHOLE(totals.value)} sub={totals.low > 0 ? `${totals.low} low` : "All good"} tone={totals.low > 0 ? "amber" : "violet"} />
      </div>

      <Tabs defaultValue="stock">
        <TabsList className="grid w-full grid-cols-4">
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="requests">Requests{requests.filter(r => r.status === "pending").length ? ` (${requests.filter(r => r.status === "pending").length})` : ""}</TabsTrigger>
          <TabsTrigger value="returns">Returns</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="stock" className="mt-3 space-y-2">
          <Card className="border-border/60 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search product name or barcode" className="h-9 pl-8" />
            </div>
          </Card>
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-16 animate-pulse bg-muted/40" />)}</div>
          ) : filtered.length === 0 ? (
            <EmptyStock hasAny={stock.length > 0} onRequest={goRequest} />
          ) : (
            <div className="space-y-2">{filtered.map((s) => <StockCard key={s.id} row={s} />)}</div>
          )}
        </TabsContent>

        <TabsContent value="requests" className="mt-3 space-y-2">
          {requests.length === 0 ? <EmptyList icon={Clock} text="No stock requests yet" /> :
            requests.map((r) => <RequestCard key={r.id} row={r} />)}
        </TabsContent>

        <TabsContent value="returns" className="mt-3 space-y-2">
          {returns.length === 0 ? <EmptyList icon={Undo2} text="No returns yet" /> :
            returns.map((r) => <ReturnCard key={r.id} row={r} />)}
        </TabsContent>

        <TabsContent value="history" className="mt-3 space-y-2">
          {movements.length === 0 ? <EmptyList icon={History} text="No stock movements yet" /> :
            movements.map((m) => <MovementCard key={m.id} row={m} />)}
        </TabsContent>
      </Tabs>

      {/* Request flow moved to full page: /salesman/stock-request */}
      <ReturnDialog open={retOpen} onOpenChange={setRetOpen} stock={stock} />
    </div>
  );
}

function StatCard({ label, value, sub, tone }: { label: string; value: string; sub: string; tone: "emerald" | "sky" | "violet" | "amber" }) {
  const toneCls =
    tone === "emerald" ? "from-emerald-500/10 to-emerald-500/0 text-emerald-600" :
    tone === "sky" ? "from-sky-500/10 to-sky-500/0 text-sky-600" :
    tone === "amber" ? "from-amber-500/10 to-amber-500/0 text-amber-600" :
    "from-violet-500/10 to-violet-500/0 text-violet-600";
  return (
    <Card className={`overflow-hidden border-border/60 bg-gradient-to-br ${toneCls} p-2.5`}>
      <p className="text-[10px] font-medium uppercase tracking-wide opacity-80">{label}</p>
      <p className="mt-0.5 truncate text-base font-bold text-foreground">{value}</p>
      <p className="text-[10px] text-muted-foreground">{sub}</p>
    </Card>
  );
}

function StockCard({ row }: { row: StockRow }) {
  const qty = Number(row.quantity || 0);
  const min = Number(row.min_stock || row.product?.min_stock || 0);
  const isLow = min > 0 && qty <= min;
  const value = qty * Number(row.product?.price || 0);
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start gap-3">
        <div className={`flex h-11 w-11 flex-none items-center justify-center rounded-xl ${isLow ? "bg-amber-500/15 text-amber-600" : "bg-sky-500/10 text-sky-600"}`}>
          {isLow ? <AlertTriangle className="h-5 w-5" /> : <Boxes className="h-5 w-5" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{row.product?.name || "—"}</p>
              <p className="text-[11px] text-muted-foreground">
                {row.product?.barcode ? `Barcode ${row.product.barcode} · ` : ""}Price {SAR_WHOLE(row.product?.price || 0)}
              </p>
            </div>
            <div className="text-right">
              <p className="text-base font-bold">{qty}</p>
              <p className="text-[11px] text-muted-foreground">{SAR_WHOLE(value)}</p>
            </div>
          </div>
          {isLow && (
            <Badge variant="outline" className="mt-1.5 border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-700 dark:text-amber-300">
              Low stock · min {min}
            </Badge>
          )}
        </div>
      </div>
    </Card>
  );
}

function statusBadge(status: string) {
  const map: Record<string, { label: string; cls: string; Icon: any }> = {
    pending: { label: "Pending", cls: "border-amber-500/40 bg-amber-500/10 text-amber-700", Icon: Clock },
    approved: { label: "Approved", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700", Icon: CheckCircle2 },
    received: { label: "Received", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700", Icon: CheckCircle2 },
    rejected: { label: "Rejected", cls: "border-rose-500/40 bg-rose-500/10 text-rose-700", Icon: XCircle },
  };
  const it = map[status] ?? map.pending;
  const { Icon } = it;
  return <Badge variant="outline" className={`gap-1 ${it.cls}`}><Icon className="h-3 w-3" />{it.label}</Badge>;
}

function RequestCard({ row }: { row: RequestRow }) {
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{row.product?.name || "—"}</p>
          <p className="text-[11px] text-muted-foreground">
            Requested {row.requested_qty}{row.approved_qty != null ? ` · Approved ${row.approved_qty}` : ""} · {new Date(row.created_at).toLocaleDateString()}
          </p>
          {row.notes && <p className="mt-1 text-[11px] text-muted-foreground">{row.notes}</p>}
          {row.admin_notes && <p className="mt-1 text-[11px] italic text-muted-foreground">Admin: {row.admin_notes}</p>}
        </div>
        {statusBadge(row.status)}
      </div>
    </Card>
  );
}

const REASON_LABEL: Record<string, string> = {
  unsold: "Unsold", damaged: "Damaged", expired: "Expired", wrong_product: "Wrong product", other: "Other",
};

function ReturnCard({ row }: { row: ReturnRow }) {
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{row.product?.name || "—"}</p>
          <p className="text-[11px] text-muted-foreground">
            Qty {row.quantity} · {REASON_LABEL[row.reason] || row.reason} · {new Date(row.created_at).toLocaleDateString()}
          </p>
          {row.notes && <p className="mt-1 text-[11px] text-muted-foreground">{row.notes}</p>}
        </div>
        {statusBadge(row.status)}
      </div>
    </Card>
  );
}

function MovementCard({ row }: { row: MovementRow }) {
  const meta: Record<string, { Icon: any; cls: string; label: string; sign: string }> = {
    received: { Icon: ArrowDownToLine, cls: "bg-emerald-500/10 text-emerald-600", label: "Received", sign: "+" },
    sold: { Icon: ShoppingBag, cls: "bg-sky-500/10 text-sky-600", label: "Sold", sign: "−" },
    returned: { Icon: ArrowUpFromLine, cls: "bg-amber-500/10 text-amber-600", label: "Returned", sign: "−" },
    adjustment: { Icon: Wrench, cls: "bg-violet-500/10 text-violet-600", label: "Adjustment", sign: "±" },
  };
  const m = meta[row.movement_type] ?? meta.adjustment;
  const Icon = m.Icon;
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start gap-3">
        <div className={`flex h-9 w-9 flex-none items-center justify-center rounded-xl ${m.cls}`}>
          <Icon className="h-4 w-4" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{row.product?.name || "—"}</p>
              <p className="text-[11px] text-muted-foreground">{m.label} · {new Date(row.created_at).toLocaleString()}</p>
            </div>
            <p className="text-sm font-bold">{m.sign}{Math.abs(Number(row.quantity))}</p>
          </div>
          {row.notes && <p className="mt-1 text-[11px] text-muted-foreground">{row.notes}</p>}
        </div>
      </div>
    </Card>
  );
}

function EmptyStock({ hasAny, onRequest }: { hasAny: boolean; onRequest: () => void }) {
  return (
    <Card className="border-dashed border-border/60 p-10 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/10">
        <PackageOpen className="h-7 w-7 text-sky-600" />
      </div>
      <h3 className="mt-3 text-sm font-semibold">{hasAny ? "No matching products" : "No stock assigned yet"}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {hasAny ? "Try a different search." : "Request stock from your admin to start selling."}
      </p>
      {!hasAny && (
        <Button size="sm" className="mt-4 gap-1.5" onClick={onRequest}>
          <Plus className="h-4 w-4" /> Request stock
        </Button>
      )}
    </Card>
  );
}

function EmptyList({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <Card className="border-dashed border-border/60 p-8 text-center">
      <Icon className="mx-auto h-8 w-8 text-muted-foreground/60" />
      <p className="mt-2 text-xs text-muted-foreground">{text}</p>
    </Card>
  );
}

// -------------------- Dialogs --------------------

type ProductPickerItem = { id: string; name: string; barcode: string | null };

function useAssignedProducts(stock: StockRow[]) {
  // Salesman can only request/return products they already know about — assigned stock.
  return useMemo<ProductPickerItem[]>(() =>
    stock
      .filter((s) => s.product)
      .map((s) => ({ id: s.product!.id, name: s.product!.name, barcode: s.product!.barcode })),
    [stock]);
}


function ReturnDialog({ open, onOpenChange, stock }: { open: boolean; onOpenChange: (v: boolean) => void; stock: StockRow[] }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [productId, setProductId] = useState<string>("");
  const [qty, setQty] = useState("");
  const [reason, setReason] = useState<string>("unsold");
  const [notes, setNotes] = useState("");

  const available = useMemo(() => {
    const s = stock.find((s) => s.product_id === productId);
    return s ? Number(s.quantity || 0) : 0;
  }, [productId, stock]);

  const save = useMutation({
    mutationFn: async () => {
      if (!productId) throw new Error("Pick a product");
      const q = Number(qty);
      if (!q || q <= 0) throw new Error("Enter a quantity");
      if (q > available) throw new Error(`Cannot return more than available (${available})`);
      const { error } = await supabase.from("salesman_stock_returns").insert({
        salesman_id: user!.id, product_id: productId, quantity: q, reason, notes: notes.trim() || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Return submitted for admin verification");
      qc.invalidateQueries({ queryKey: ["salesman-stock-returns", user?.id] });
      onOpenChange(false); setProductId(""); setQty(""); setReason("unsold"); setNotes("");
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const products = useAssignedProducts(stock).filter((p) => (stock.find((s) => s.product_id === p.id)?.quantity ?? 0) > 0);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Return stock</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Product *</label>
            <Select value={productId} onValueChange={(v) => { setProductId(v); setQty(""); }}>
              <SelectTrigger className="h-10"><SelectValue placeholder={products.length ? "Choose product" : "No returnable stock"} /></SelectTrigger>
              <SelectContent>
                {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Quantity * {productId && <span className="text-muted-foreground/70">· Available {available}</span>}</label>
            <Input value={qty} onChange={(e) => setQty(e.target.value)} type="number" inputMode="numeric" step="1" min="1" max={available || undefined} placeholder="0" className="h-10" />
          </div>
          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Reason *</label>
            <Select value={reason} onValueChange={setReason}>
              <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="unsold">Unsold</SelectItem>
                <SelectItem value="damaged">Damaged</SelectItem>
                <SelectItem value="expired">Expired</SelectItem>
                <SelectItem value="wrong_product">Wrong product</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Textarea placeholder="Notes (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending || !products.length} onClick={() => save.mutate()}>Submit return</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
