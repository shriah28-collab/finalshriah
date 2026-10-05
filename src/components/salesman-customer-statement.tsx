import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  FileText,
  MessageCircle,
  Printer,
  Loader2,
  Calendar as CalendarIcon,
} from "lucide-react";
import { SAR_WHOLE } from "@/lib/format";
import { shareStatement, type StatementRow } from "@/lib/invoice-image";
import { toast } from "sonner";

export type StatementCustomer = {
  party_id: string;
  name: string;
  phone: string | null;
  opening_due: number;
  opening_advance: number;
};

type Range = "today" | "week" | "month" | "all" | "custom";

function isoDaysAgo(n: number) {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return d.toISOString().slice(0, 10);
}
const todayISO = () => new Date().toISOString().slice(0, 10);
const monthStartISO = () => {
  const d = new Date();
  d.setDate(1);
  return d.toISOString().slice(0, 10);
};

export function SalesmanCustomerStatementDialog({
  open,
  onOpenChange,
  customer,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  customer: StatementCustomer | null;
}) {
  const { user } = useAuth();
  const [range, setRange] = useState<Range>("all");
  const [fromDate, setFromDate] = useState<string>(isoDaysAgo(30));
  const [toDate, setToDate] = useState<string>(todayISO());

  useEffect(() => {
    if (open) setRange("all");
  }, [open, customer?.party_id]);

  const salesQ = useQuery({
    queryKey: ["sm-stmt-sales", user?.id, customer?.party_id],
    enabled: open && !!user && !!customer,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salesman_sales")
        .select("id,invoice_number,total,paid_amount,due_amount,txn_date,created_at,status,payment_method")
        .eq("salesman_id", user!.id)
        .eq("customer_id", customer!.party_id)
        .eq("is_deleted", false)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const paymentsQ = useQuery({
    queryKey: ["sm-stmt-payments", user?.id, customer?.party_id],
    enabled: open && !!user && !!customer,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salesman_payments")
        .select("id,amount,method,notes,sale_id,created_at")
        .eq("salesman_id", user!.id)
        .eq("customer_id", customer!.party_id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data ?? [];
    },
  });

  const opening = useMemo(() => {
    if (!customer) return 0;
    return Number(customer.opening_due || 0) - Number(customer.opening_advance || 0);
  }, [customer]);

  const allRows: StatementRow[] = useMemo(() => {
    if (!customer) return [];
    type Item = { ts: string; date: string; label: string; sub?: string; debit?: number; credit?: number };
    const items: Item[] = [];
    for (const s of salesQ.data ?? []) {
      if (s.status === "cancelled") continue;
      const ts = s.created_at;
      const date = new Date(ts).toLocaleDateString();
      items.push({
        ts,
        date,
        label: `Sale ${s.invoice_number ?? `#${s.id.slice(0, 6)}`}`,
        sub: `Total ${SAR_WHOLE(Number(s.total))}`,
        debit: Number(s.total),
      });
      if (Number(s.paid_amount) > 0) {
        items.push({
          ts,
          date,
          label: "Sale payment",
          sub: `via ${s.payment_method ?? "cash"}`,
          credit: Number(s.paid_amount),
        });
      }
    }
    for (const p of paymentsQ.data ?? []) {
      items.push({
        ts: p.created_at,
        date: new Date(p.created_at).toLocaleDateString(),
        label: p.sale_id ? "Collection" : "Collection (on account)",
        sub: p.notes ?? `via ${p.method}`,
        credit: Number(p.amount),
      });
    }
    items.sort((a, b) => a.ts.localeCompare(b.ts));

    let bal = opening;
    const out: StatementRow[] = [];
    for (const it of items) {
      bal += (it.debit ?? 0) - (it.credit ?? 0);
      out.push({
        date: it.date,
        label: it.label,
        sub: it.sub,
        debit: it.debit,
        credit: it.credit,
        balance: bal,
      });
    }
    return out;
  }, [customer, salesQ.data, paymentsQ.data, opening]);

  const dateBounds = useMemo(() => {
    if (range === "today") return { from: todayISO(), to: todayISO() };
    if (range === "week") return { from: isoDaysAgo(6), to: todayISO() };
    if (range === "month") return { from: monthStartISO(), to: todayISO() };
    if (range === "custom") return { from: fromDate, to: toDate };
    return null;
  }, [range, fromDate, toDate]);

  const rows = useMemo(() => {
    if (!dateBounds) return allRows;
    return allRows.filter((r) => {
      // r.date is locale-formatted; use unformatted ts via allRows? use includes fallback
      // Since we already sorted by ts, filter using Date parsing of r.date fails for locales.
      // Use debit/credit strategy: compare against ISO of original ts by re-parsing r.date.
      const d = new Date(r.date);
      if (Number.isNaN(d.getTime())) return true;
      const iso = d.toISOString().slice(0, 10);
      return iso >= dateBounds.from && iso <= dateBounds.to;
    });
  }, [allRows, dateBounds]);

  const summary = useMemo(() => {
    const totalSales = (salesQ.data ?? [])
      .filter((s) => s.status !== "cancelled")
      .reduce((a, s) => a + Number(s.total), 0);
    const salesPaid = (salesQ.data ?? [])
      .filter((s) => s.status !== "cancelled")
      .reduce((a, s) => a + Number(s.paid_amount), 0);
    const collections = (paymentsQ.data ?? []).reduce((a, p) => a + Number(p.amount), 0);
    const totalPaid = salesPaid + collections;
    const currentDue = opening + totalSales - totalPaid;
    return { totalSales, totalPaid, currentDue };
  }, [salesQ.data, paymentsQ.data, opening]);

  async function handleShare() {
    if (!customer) return;
    try {
      await shareStatement({
        customerName: customer.name,
        customerMobile: customer.phone ?? undefined,
        opening,
        rows,
        currentDue: summary.currentDue,
        totalPaid: summary.totalPaid,
        totalSales: summary.totalSales,
      });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not share statement");
    }
  }

  function handlePrint() {
    window.print();
  }

  const loading = salesQ.isLoading || paymentsQ.isLoading;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border px-5 py-3">
          <DialogTitle className="flex items-center gap-2 text-base">
            <FileText className="h-4 w-4 text-primary" />
            {customer?.name ?? "Customer"} — Statement
          </DialogTitle>
        </DialogHeader>

        {!customer ? null : loading ? (
          <div className="flex items-center justify-center py-10">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="max-h-[75vh] overflow-y-auto px-4 py-3">
            <div className="grid grid-cols-3 gap-2">
              <Stat label="Opening" value={opening} />
              <Stat label="Total paid" value={summary.totalPaid} tone="success" />
              <Stat
                label="Outstanding"
                value={summary.currentDue}
                tone={summary.currentDue > 0 ? "danger" : "success"}
                highlight
              />
            </div>

            {/* Filters */}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {(["today", "week", "month", "all", "custom"] as Range[]).map((r) => (
                <Button
                  key={r}
                  size="sm"
                  variant={range === r ? "default" : "outline"}
                  className="h-7 rounded-full px-3 text-[11px] capitalize"
                  onClick={() => setRange(r)}
                >
                  {r === "week" ? "This Week" : r === "month" ? "This Month" : r === "today" ? "Today" : r === "all" ? "All" : "Custom"}
                </Button>
              ))}
            </div>
            {range === "custom" && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <div>
                  <Label className="text-[10px] text-muted-foreground">From</Label>
                  <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} className="h-8" />
                </div>
                <div>
                  <Label className="text-[10px] text-muted-foreground">To</Label>
                  <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} className="h-8" />
                </div>
              </div>
            )}

            <div className="mt-3 divide-y divide-border rounded-xl border border-border bg-card">
              <div className="flex items-center justify-between px-3 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                <span>Activity</span>
                <span>Balance</span>
              </div>
              <div className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">Opening balance</p>
                  <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                    <CalendarIcon className="h-3 w-3" /> Ledger start
                  </p>
                </div>
                <span className="font-bold">{SAR_WHOLE(opening)}</span>
              </div>
              {rows.length === 0 ? (
                <p className="px-3 py-6 text-center text-sm text-muted-foreground">No activity in this range</p>
              ) : (
                rows
                  .slice()
                  .reverse()
                  .map((r, i) => (
                    <div key={i} className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.label}</p>
                        <p className="truncate text-[11px] text-muted-foreground">
                          {r.date}
                          {r.sub ? ` · ${r.sub}` : ""}
                        </p>
                      </div>
                      <div className="text-right">
                        {r.debit ? <p className="text-sm font-semibold text-rose-600">+{SAR_WHOLE(r.debit)}</p> : null}
                        {r.credit ? <p className="text-sm font-semibold text-emerald-600">-{SAR_WHOLE(r.credit)}</p> : null}
                        <p className="text-[10px] text-muted-foreground">Bal {SAR_WHOLE(r.balance)}</p>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 border-t border-border bg-muted/20 px-4 py-3">
          <Button variant="outline" onClick={handlePrint}>
            <Printer className="mr-1 h-4 w-4" /> Print
          </Button>
          <Button onClick={handleShare} className="bg-emerald-600 text-white hover:bg-emerald-700">
            <MessageCircle className="mr-1 h-4 w-4" /> Share
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Stat({
  label,
  value,
  tone,
  highlight,
}: {
  label: string;
  value: number;
  tone?: "success" | "danger";
  highlight?: boolean;
}) {
  const color = tone === "success" ? "text-emerald-600" : tone === "danger" ? "text-rose-600" : "text-foreground";
  return (
    <div className={`rounded-xl border border-border ${highlight ? "bg-primary/5" : "bg-card"} px-2 py-2 text-center`}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`mt-0.5 text-sm font-bold ${color}`}>{SAR_WHOLE(value)}</p>
    </div>
  );
}
