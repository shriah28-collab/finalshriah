import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Search, HandCoins, Wallet, CreditCard, Landmark, Smartphone, Phone, Receipt,
  AlertTriangle, Users, TrendingDown, CalendarClock, ChevronRight, Loader2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet, SheetContent, SheetHeader, SheetTitle,
} from "@/components/ui/sheet";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/collections")({
  component: SalesmanCollections,
});

type SaleRow = {
  id: string;
  invoice_number: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_mobile: string | null;
  total: number;
  paid_amount: number;
  due_amount: number;
  status: string | null;
  txn_date: string;
  created_at: string;
};

type PaymentRow = {
  id: string;
  sale_id: string | null;
  customer_id: string | null;
  amount: number;
  method: string;
  notes: string | null;
  created_at: string;
};

type CustomerGroup = {
  customer_id: string;
  name: string;
  mobile: string | null;
  invoiceCount: number;
  totalOutstanding: number;
  currentDue: number;   // this month
  oldBalance: number;   // older than this month
  lastSaleDate: string;
  lastCollectionDate: string | null;
  overdue: boolean;
  sales: SaleRow[];
};

type Filter = "all" | "overdue" | "today" | "week" | "month";
type Method = "cash" | "bank" | "card" | "wallet";

const methodMeta: Record<Method, { label: string; icon: any; tone: string }> = {
  cash:   { label: "Cash",          icon: Wallet,     tone: "bg-emerald-500/10 text-emerald-600" },
  bank:   { label: "Bank",          icon: Landmark,   tone: "bg-violet-500/10 text-violet-600" },
  card:   { label: "Card",          icon: CreditCard, tone: "bg-sky-500/10 text-sky-600" },
  wallet: { label: "Mobile Wallet", icon: Smartphone, tone: "bg-amber-500/10 text-amber-600" },
};

const todayISO = () => new Date().toISOString().slice(0, 10);
const monthStartISO = () => { const d = new Date(); d.setDate(1); return d.toISOString().slice(0, 10); };
const weekStartISO = () => { const d = new Date(); d.setDate(d.getDate() - 6); return d.toISOString().slice(0, 10); };
const OVERDUE_DAYS = 30;

function SalesmanCollections() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [openCustomer, setOpenCustomer] = useState<CustomerGroup | null>(null);
  const [payForSale, setPayForSale] = useState<SaleRow | null>(null);
  const [payForCustomer, setPayForCustomer] = useState<CustomerGroup | null>(null);

  const salesQ = useQuery({
    queryKey: ["sm-coll-sales", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<SaleRow[]> => {
      const { data, error } = await supabase
        .from("salesman_sales")
        .select("id, invoice_number, customer_id, customer_name, customer_mobile, total, paid_amount, due_amount, status, txn_date, created_at")
        .eq("salesman_id", user!.id)
        .eq("is_deleted", false)
        .gt("due_amount", 0)
        .order("txn_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any;
    },
  });

  const paymentsQ = useQuery({
    queryKey: ["sm-coll-payments", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<PaymentRow[]> => {
      const { data, error } = await supabase
        .from("salesman_payments")
        .select("id, sale_id, customer_id, amount, method, notes, created_at")
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data ?? []) as any;
    },
  });

  useEffect(() => {
    if (!user) return;
    const ch = supabase
      .channel(`sm-coll-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_sales", filter: `salesman_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["sm-coll-sales", user.id] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_payments", filter: `salesman_id=eq.${user.id}` },
        () => {
          qc.invalidateQueries({ queryKey: ["sm-coll-payments", user.id] });
          qc.invalidateQueries({ queryKey: ["sm-coll-sales", user.id] });
        })
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user, qc]);

  const sales = salesQ.data ?? [];
  const payments = paymentsQ.data ?? [];

  const groups = useMemo<CustomerGroup[]>(() => {
    const monthStart = monthStartISO();
    const paymentsBySale = new Map<string, PaymentRow[]>();
    const paymentsByCustomer = new Map<string, PaymentRow[]>();
    for (const p of payments) {
      if (p.sale_id) {
        const arr = paymentsBySale.get(p.sale_id) ?? [];
        arr.push(p); paymentsBySale.set(p.sale_id, arr);
      }
      if (p.customer_id) {
        const arr = paymentsByCustomer.get(p.customer_id) ?? [];
        arr.push(p); paymentsByCustomer.set(p.customer_id, arr);
      }
    }

    const m = new Map<string, CustomerGroup>();
    for (const s of sales) {
      const cid = s.customer_id ?? `_walkin_${s.id}`;
      const due = Number(s.due_amount || 0);
      if (due <= 0) continue;
      const d = (s.txn_date || s.created_at).slice(0, 10);
      const isCurrent = d >= monthStart;
      let g = m.get(cid);
      if (!g) {
        const lastColl = paymentsByCustomer.get(cid)?.[0]?.created_at ?? null;
        g = {
          customer_id: cid,
          name: s.customer_name || "Walk-in",
          mobile: s.customer_mobile,
          invoiceCount: 0,
          totalOutstanding: 0,
          currentDue: 0,
          oldBalance: 0,
          lastSaleDate: d,
          lastCollectionDate: lastColl,
          overdue: false,
          sales: [],
        };
        m.set(cid, g);
      }
      g.invoiceCount += 1;
      g.totalOutstanding += due;
      if (isCurrent) g.currentDue += due; else g.oldBalance += due;
      if (d > g.lastSaleDate) g.lastSaleDate = d;
      const ageDays = Math.floor((Date.now() - new Date(d).getTime()) / 86400000);
      if (ageDays >= OVERDUE_DAYS) g.overdue = true;
      g.sales.push(s);
    }
    for (const g of m.values()) g.sales.sort((a, b) => (b.txn_date || b.created_at).localeCompare(a.txn_date || a.created_at));
    return Array.from(m.values()).sort((a, b) => b.totalOutstanding - a.totalOutstanding);
  }, [sales, payments]);

  const stats = useMemo(() => {
    const today = todayISO();
    const totalOutstanding = groups.reduce((s, g) => s + g.totalOutstanding, 0);
    const customersWithDue = groups.length;
    const collectedToday = payments
      .filter((p) => (p.created_at || "").slice(0, 10) === today)
      .reduce((s, p) => s + Number(p.amount || 0), 0);
    return { totalOutstanding, customersWithDue, collectedToday, remaining: totalOutstanding };
  }, [groups, payments]);

  const filtered = useMemo(() => {
    const today = todayISO();
    const wStart = weekStartISO();
    const mStart = monthStartISO();
    const needle = q.trim().toLowerCase();
    return groups.filter((g) => {
      if (filter === "overdue" && !g.overdue) return false;
      if (filter !== "all" && filter !== "overdue") {
        const bar = filter === "today" ? today : filter === "week" ? wStart : mStart;
        if (!g.sales.some((s) => (s.txn_date || s.created_at).slice(0, 10) >= bar)) return false;
      }
      if (!needle) return true;
      if (g.name.toLowerCase().includes(needle)) return true;
      if ((g.mobile ?? "").toLowerCase().includes(needle)) return true;
      if (g.sales.some((s) => (s.invoice_number ?? "").toLowerCase().includes(needle))) return true;
      return false;
    });
  }, [groups, q, filter]);

  const loading = salesQ.isLoading || paymentsQ.isLoading;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">
      <div className="grid grid-cols-2 gap-2">
        <StatCard label="Outstanding" value={SAR_WHOLE(stats.totalOutstanding)} sub="Total receivable" icon={AlertTriangle} tone="rose" />
        <StatCard label="Customers Due" value={String(stats.customersWithDue)} sub="With balance" icon={Users} tone="violet" />
        <StatCard label="Collected Today" value={SAR_WHOLE(stats.collectedToday)} sub="Today's receipts" icon={HandCoins} tone="emerald" />
        <StatCard label="Remaining" value={SAR_WHOLE(stats.remaining)} sub="Still to collect" icon={TrendingDown} tone="sky" />
      </div>

      <Card className="border-border/60 p-2.5 space-y-2">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search customer, mobile, invoice #" className="h-9 pl-8" />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(["all", "overdue", "today", "week", "month"] as Filter[]).map((f) => (
            <Button key={f} size="sm" variant={filter === f ? "default" : "outline"}
              className="h-7 rounded-full px-3 text-[11px] capitalize" onClick={() => setFilter(f)}>
              {f === "week" ? "This week" : f === "month" ? "This month" : f}
            </Button>
          ))}
        </div>
      </Card>

      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-20 animate-pulse border-border/60 bg-muted/40" />)}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed border-border/60 p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-500/10">
            <HandCoins className="h-7 w-7 text-emerald-600" />
          </div>
          <h3 className="mt-3 text-sm font-semibold">
            {groups.length === 0 ? "All caught up!" : "No matching customers"}
          </h3>
          <p className="mt-1 text-xs text-muted-foreground">
            {groups.length === 0 ? "No outstanding dues from your customers." : "Try a different search or filter."}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((g) => (
            <CustomerCard key={g.customer_id} g={g} onOpen={() => setOpenCustomer(g)} />
          ))}
        </div>
      )}

      <CustomerSheet
        group={openCustomer}
        payments={payments}
        onOpenChange={(v) => !v && setOpenCustomer(null)}
        onCollect={(sale) => setPayForSale(sale)}
        onCollectCustomer={() => {
          if (openCustomer) {
            setPayForCustomer(openCustomer);
          }
        }}
      />

      <CollectDialog
        sale={payForSale}
        onOpenChange={(v) => !v && setPayForSale(null)}
        onSaved={() => {
          setPayForSale(null);
          qc.invalidateQueries({ queryKey: ["sm-coll-sales", user?.id] });
          qc.invalidateQueries({ queryKey: ["sm-coll-payments", user?.id] });
        }}
      />

      <CustomerCollectDialog
        group={payForCustomer}
        onOpenChange={(v) => !v && setPayForCustomer(null)}
        onSaved={() => {
          setPayForCustomer(null);
          setOpenCustomer(null);
          qc.invalidateQueries({ queryKey: ["sm-coll-sales", user?.id] });
          qc.invalidateQueries({ queryKey: ["sm-coll-payments", user?.id] });
        }}
      />
    </div>
  );
}

function StatCard({ label, value, sub, icon: Icon, tone }: {
  label: string; value: string; sub: string; icon: any;
  tone: "emerald" | "sky" | "violet" | "rose";
}) {
  const map = {
    emerald: "from-emerald-500/15 to-emerald-500/0 text-emerald-600",
    sky:     "from-sky-500/15 to-sky-500/0 text-sky-600",
    violet:  "from-violet-500/15 to-violet-500/0 text-violet-600",
    rose:    "from-rose-500/15 to-rose-500/0 text-rose-600",
  } as const;
  return (
    <Card className={`overflow-hidden border-border/60 bg-gradient-to-br ${map[tone]} p-2.5`}>
      <div className="flex items-center justify-between">
        <p className="text-[10px] font-medium uppercase tracking-wide opacity-80">{label}</p>
        <Icon className="h-3.5 w-3.5 opacity-70" />
      </div>
      <p className="mt-0.5 truncate text-base font-bold text-foreground">{value}</p>
      <p className="text-[10px] text-muted-foreground">{sub}</p>
    </Card>
  );
}

function CustomerCard({ g, onOpen }: { g: CustomerGroup; onOpen: () => void }) {
  return (
    <Card className="border-border/60 p-3 active:scale-[0.99]" onClick={onOpen}>
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-rose-500/10 text-rose-600">
          <Receipt className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{g.name}</p>
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {g.mobile ? <><Phone className="h-3 w-3" />{g.mobile}</> : "No mobile"}
                <span>·</span>
                <span>{g.invoiceCount} inv</span>
              </p>
            </div>
            <div className="text-right">
              <p className="font-bold text-rose-600">{SAR_WHOLE(g.totalOutstanding)}</p>
              {g.overdue && <Badge variant="destructive" className="mt-0.5 h-4 px-1.5 text-[9px]">Overdue</Badge>}
            </div>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[10px] text-muted-foreground">
            {g.oldBalance > 0 && <span>Old: <b className="text-foreground">{SAR_WHOLE(g.oldBalance)}</b></span>}
            {g.currentDue > 0 && <span>Current: <b className="text-foreground">{SAR_WHOLE(g.currentDue)}</b></span>}
            <span className="flex items-center gap-0.5"><CalendarClock className="h-3 w-3" />Sale {g.lastSaleDate}</span>
            {g.lastCollectionDate && <span>Coll {g.lastCollectionDate.slice(0, 10)}</span>}
            <ChevronRight className="ml-auto h-3.5 w-3.5" />
          </div>
        </div>
      </div>
    </Card>
  );
}

function CustomerSheet({ group, payments, onOpenChange, onCollect, onCollectCustomer }: {
  group: CustomerGroup | null;
  payments: PaymentRow[];
  onOpenChange: (v: boolean) => void;
  onCollect: (sale: SaleRow) => void;
  onCollectCustomer: () => void;
}) {
  if (!group) return null;
  const custPayments = payments.filter((p) => p.customer_id === group.customer_id);
  return (
    <Sheet open={!!group} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
        <SheetHeader>
          <SheetTitle className="text-left">{group.name}</SheetTitle>
        </SheetHeader>
        <div className="mt-3 space-y-3">
          <Card className="border-border/60 bg-gradient-to-br from-rose-500/10 to-rose-500/0 p-3 text-center">
            <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Outstanding</p>
            <p className="mt-0.5 text-2xl font-bold text-rose-600">{SAR_WHOLE(group.totalOutstanding)}</p>
            <div className="mt-1 flex flex-wrap items-center justify-center gap-3 text-[10px] text-muted-foreground">
              <span>{group.invoiceCount} unpaid invoice{group.invoiceCount === 1 ? "" : "s"}</span>
              {group.oldBalance > 0 && <span>Old: <b className="text-foreground">{SAR_WHOLE(group.oldBalance)}</b></span>}
              {group.currentDue > 0 && <span>Current: <b className="text-foreground">{SAR_WHOLE(group.currentDue)}</b></span>}
            </div>
            <Button
              size="sm"
              className="mt-3 h-9 w-full gap-1.5 rounded-full bg-emerald-600 text-white hover:bg-emerald-700"
              onClick={onCollectCustomer}
            >
              <HandCoins className="h-4 w-4" /> Receive Amount (auto-adjust)
            </Button>
          </Card>


          <div>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Or pay a specific invoice</p>
            <div className="space-y-1.5">
              {group.sales.map((s) => (
                <Card key={s.id} className="border-border/60 p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{s.invoice_number || `#${s.id.slice(0, 8)}`}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {(s.txn_date || s.created_at).slice(0, 10)} · Total {SAR_WHOLE(s.total)} · Paid {SAR_WHOLE(s.paid_amount)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-rose-600">{SAR_WHOLE(s.due_amount)}</p>
                      <Button size="sm" className="mt-1 h-6 gap-1 rounded-full px-2 text-[10px]" onClick={() => onCollect(s)}>
                        <HandCoins className="h-3 w-3" /> Receive
                      </Button>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          {custPayments.length > 0 && (
            <div>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Payment History</p>
              <div className="space-y-1.5">
                {custPayments.map((p) => {
                  const meta = methodMeta[(p.method as Method)] ?? methodMeta.cash;
                  const Icon = meta.icon;
                  return (
                    <div key={p.id} className="flex items-center gap-2 rounded-lg border border-border/60 p-2">
                      <div className={`flex h-8 w-8 flex-none items-center justify-center rounded-lg ${meta.tone}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-[11px] font-medium">{meta.label}</p>
                        <p className="text-[10px] text-muted-foreground">{new Date(p.created_at).toLocaleString()}</p>
                      </div>
                      <p className="text-sm font-bold text-emerald-600">{SAR_WHOLE(p.amount)}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function CollectDialog({ sale, onOpenChange, onSaved }: {
  sale: SaleRow | null;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (sale) { setAmount(String(sale.due_amount)); setMethod("cash"); setNotes(""); }
  }, [sale]);

  if (!sale) return null;

  const submit = async () => {
    const amt = Number(amount);
    if (!amt || amt <= 0) { toast.error("Enter a valid amount"); return; }
    if (amt > Number(sale.due_amount) + 0.001) { toast.error(`Amount exceeds due (${SAR_WHOLE(sale.due_amount)})`); return; }
    setSaving(true);
    try {
      const { error: pErr } = await supabase.from("salesman_payments").insert({
        salesman_id: user!.id,
        sale_id: sale.id,
        customer_id: sale.customer_id,
        amount: amt,
        method,
        notes: notes || null,
        created_by: user!.id,
      });
      if (pErr) throw pErr;
      const newPaid = Number(sale.paid_amount) + amt;
      const newDue = Math.max(0, Number(sale.total) - newPaid);
      const newStatus = newDue <= 0.001 ? "paid" : "partial";
      const { error: uErr } = await supabase.from("salesman_sales")
        .update({ paid_amount: newPaid, due_amount: newDue, status: newStatus })
        .eq("id", sale.id);
      if (uErr) throw uErr;
      toast.success("Collection saved");
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save collection");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!sale} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Receive Collection</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Invoice</span><b>{sale.invoice_number || sale.id.slice(0, 8)}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Customer</span><b>{sale.customer_name || "—"}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Due</span><b className="text-rose-600">{SAR_WHOLE(sale.due_amount)}</b></div>
          </div>

          <div>
            <Label className="text-xs">Amount</Label>
            <Input type="number" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
              min={0} max={sale.due_amount} step="0.01" className="mt-1" autoFocus />
          </div>

          <div>
            <Label className="text-xs">Method</Label>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {(Object.keys(methodMeta) as Method[]).map((k) => {
                const Icon = methodMeta[k].icon;
                const active = method === k;
                return (
                  <button key={k} type="button" onClick={() => setMethod(k)}
                    className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[10px] transition ${active ? "border-primary bg-primary/5 text-primary" : "border-border/60 text-muted-foreground"}`}>
                    <Icon className="h-4 w-4" />
                    {methodMeta[k].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label className="text-xs">Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1" />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={submit} disabled={saving} className="gap-1.5">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Collection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CustomerCollectDialog({ group, onOpenChange, onSaved }: {
  group: CustomerGroup | null;
  onOpenChange: (v: boolean) => void;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState<Method>("cash");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (group) {
      setAmount(String(group.totalOutstanding));
      setMethod("cash");
      setNotes("");
    }
  }, [group]);

  if (!group) return null;

  const amt = Number(amount) || 0;
  // FIFO preview — oldest first
  const fifoOrder = group.sales
    .slice()
    .sort((a, b) => (a.txn_date || a.created_at).localeCompare(b.txn_date || b.created_at));
  const preview: Array<{ sale: SaleRow; apply: number }> = [];
  let remain = amt;
  for (const s of fifoOrder) {
    if (remain <= 0) break;
    const due = Number(s.due_amount) || 0;
    if (due <= 0) continue;
    const apply = Math.min(remain, due);
    preview.push({ sale: s, apply });
    remain -= apply;
  }
  const onAccount = Math.max(0, remain);
  const remainingOutstanding = Math.max(0, group.totalOutstanding - Math.min(amt, group.totalOutstanding));

  const submit = async () => {
    if (!amt || amt <= 0) { toast.error("Enter a valid amount"); return; }
    if (amt > group.totalOutstanding + 0.001 && onAccount > 0.001) {
      // allowed, will remain as on-account credit
    }
    setSaving(true);
    try {
      // 1) Insert one customer-level payment row (sale_id=null) for the full amount
      const { error: pErr } = await supabase.from("salesman_payments").insert({
        salesman_id: user!.id,
        sale_id: null,
        customer_id: group.customer_id.startsWith("_walkin_") ? null : group.customer_id,
        amount: amt,
        method,
        notes: notes || null,
        created_by: user!.id,
      });
      if (pErr) throw pErr;

      // 2) Update each affected invoice via FIFO
      for (const { sale, apply } of preview) {
        const newPaid = Number(sale.paid_amount) + apply;
        const newDue = Math.max(0, Number(sale.total) - newPaid);
        const newStatus = newDue <= 0.001 ? "paid" : "partial";
        const { error: uErr } = await supabase
          .from("salesman_sales")
          .update({ paid_amount: newPaid, due_amount: newDue, status: newStatus })
          .eq("id", sale.id);
        if (uErr) throw uErr;
      }
      toast.success(
        onAccount > 0.001
          ? `Collected ${SAR_WHOLE(amt)} · ${SAR_WHOLE(onAccount)} kept as advance`
          : `Collected ${SAR_WHOLE(amt)} across ${preview.length} invoice${preview.length === 1 ? "" : "s"}`,
      );
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save collection");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={!!group} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Receive Amount</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="rounded-lg border border-border/60 bg-muted/40 p-2.5 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Customer</span><b>{group.name}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Outstanding</span><b className="text-rose-600">{SAR_WHOLE(group.totalOutstanding)}</b></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Unpaid invoices</span><b>{group.invoiceCount}</b></div>
          </div>

          <div>
            <Label className="text-xs">Receive amount</Label>
            <Input
              type="number"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              min={0}
              step="0.01"
              className="mt-1 h-11 text-lg font-semibold"
              autoFocus
            />
            <p className="mt-1 text-[10px] text-muted-foreground">
              Automatically adjusted against oldest unpaid invoices (FIFO).
            </p>
          </div>

          <div>
            <Label className="text-xs">Method</Label>
            <div className="mt-1 grid grid-cols-4 gap-1.5">
              {(Object.keys(methodMeta) as Method[]).map((k) => {
                const Icon = methodMeta[k].icon;
                const active = method === k;
                return (
                  <button key={k} type="button" onClick={() => setMethod(k)}
                    className={`flex flex-col items-center gap-1 rounded-lg border p-2 text-[10px] transition ${active ? "border-primary bg-primary/5 text-primary" : "border-border/60 text-muted-foreground"}`}>
                    <Icon className="h-4 w-4" />
                    {methodMeta[k].label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <Label className="text-xs">Notes (optional)</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1" />
          </div>

          {amt > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-500/5 p-2.5 text-[11px]">
              <p className="mb-1 font-semibold text-emerald-700">Allocation preview</p>
              {preview.length === 0 ? (
                <p className="text-muted-foreground">No allocation.</p>
              ) : (
                <div className="space-y-0.5">
                  {preview.map(({ sale, apply }) => (
                    <div key={sale.id} className="flex justify-between">
                      <span className="truncate">{sale.invoice_number || sale.id.slice(0, 8)}</span>
                      <b>{SAR_WHOLE(apply)}</b>
                    </div>
                  ))}
                </div>
              )}
              {onAccount > 0.001 && (
                <p className="mt-1 text-amber-700">Extra {SAR_WHOLE(onAccount)} kept as advance.</p>
              )}
              <div className="mt-1.5 flex justify-between border-t border-emerald-200 pt-1">
                <span className="text-muted-foreground">Remaining outstanding</span>
                <b className="text-rose-600">{SAR_WHOLE(remainingOutstanding)}</b>
              </div>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancel</Button>
          <Button onClick={submit} disabled={saving || amt <= 0} className="gap-1.5">
            {saving && <Loader2 className="h-4 w-4 animate-spin" />}
            Save Collection
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
