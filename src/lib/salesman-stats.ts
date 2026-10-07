/**
 * Single source of truth for Salesman statistics.
 *
 * Used by BOTH:
 *   - Salesman → Home dashboard (src/routes/_app/salesman.index.tsx)
 *   - Branch → Salesman Management → Overview (src/routes/_app/salesman-management.$salesmanId.tsx)
 *
 * Every card on either page must resolve from THIS hook. No duplicate queries,
 * no per-page calculations. Real-time updates are wired here so any transaction
 * (sale, collection, expense, deposit, stock transfer, settlement, customer,
 * target) invalidates the shared cache and both pages refresh instantly.
 */

import { useEffect, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type SalesmanStatsRange = { from: string; to: string };

export type SalesmanStats = {
  /* range-scoped totals */
  rangeSales: number;
  rangeCollection: number;
  rangeExpense: number;
  rangeDeposit: number;
  rangeSalesCount: number;
  rangeCollectionCount: number;
  rangeSoldQty: number;
  rangeNewCustomers: number;
  rangeVisits: number;

  /* today (always, regardless of range) */
  todaySales: number;
  todayCollection: number;
  todayExpense: number;
  todayVisits: number;
  todayNewCustomers: number;
  todayInvoices: number;
  todaySoldQty: number;
  todayCollectionCount: number;

  /* month (always) */
  monthlySales: number;

  /* overall totals (state) */
  pendingDue: number;
  pendingExpense: number;
  pendingDeposit: number;
  stockValue: number;
  cashInHand: number;
  grossProfit: number;
  netProfit: number;

  /* warehouse settlement (all-time, matches Warehouse Settlement page) */
  warehouseTransferTotal: number;
  warehouseDepositTotal: number;
  warehouseReturnTotal: number;
  warehouseDue: number;

  /* counts */
  customerCount: number;
  productCount: number;

  /* target */
  targetAmount: number;
  targetPct: number;

  isLoading: boolean;
};

function startOfTodayISO() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.toISOString(); }
function startOfMonthISO() { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString(); }
function monthKey() { return new Date().toISOString().slice(0, 7); }

const EMPTY: SalesmanStats = {
  rangeSales: 0, rangeCollection: 0, rangeExpense: 0, rangeDeposit: 0,
  rangeSalesCount: 0, rangeCollectionCount: 0, rangeSoldQty: 0,
  rangeNewCustomers: 0, rangeVisits: 0,
  todaySales: 0, todayCollection: 0, todayExpense: 0, todayVisits: 0,
  todayNewCustomers: 0, todayInvoices: 0, todaySoldQty: 0, todayCollectionCount: 0,
  monthlySales: 0,
  pendingDue: 0, pendingExpense: 0, pendingDeposit: 0,
  stockValue: 0, cashInHand: 0, grossProfit: 0, netProfit: 0,
  warehouseTransferTotal: 0, warehouseDepositTotal: 0, warehouseReturnTotal: 0, warehouseDue: 0,
  customerCount: 0, productCount: 0,
  targetAmount: 0, targetPct: 0,
  isLoading: false,
};

const sumQtyFromItems = (items: any): number => {
  if (!Array.isArray(items)) return 0;
  return items.reduce((a, r) => a + Number(r?.qty ?? r?.quantity ?? 0), 0);
};

/**
 * Load all salesman statistics from a single shared query and subscribe to
 * every mutation that could affect them.
 *
 * `range` is optional; when omitted, range-scoped fields equal today's values.
 */
export function useSalesmanStats(
  salesmanId: string | undefined,
  range?: SalesmanStatsRange,
): SalesmanStats {
  const qc = useQueryClient();
  const from = range?.from ?? startOfTodayISO();
  const to = range?.to ?? new Date().toISOString();
  const mKey = monthKey();

  const key = ["salesman-stats", salesmanId, from, to, mKey] as const;

  const { data, isLoading } = useQuery({
    queryKey: key,
    enabled: !!salesmanId,
    staleTime: 15_000,
    refetchOnWindowFocus: true,
    refetchInterval: 60_000,
    queryFn: async (): Promise<SalesmanStats> => {
      const uid = salesmanId!;
      const tStart = startOfTodayISO();
      const mStart = startOfMonthISO();

      const [
        salesAll, paymentsAll, expensesAll, depositsAll,
        stockRows, assignRows, visitsToday, target,
        transfersAll, returnsAll,
      ] = await Promise.all([
        supabase.from("salesman_sales")
          .select("id,total,subtotal,discount,tax,paid_amount,due_amount,payment_method,status,created_at,txn_date,customer_id,customer_name,items,is_deleted")
          .eq("salesman_id", uid).eq("is_deleted", false)
          .order("created_at", { ascending: false }).limit(2000),
        supabase.from("salesman_payments")
          .select("id,amount,method,created_at")
          .eq("salesman_id", uid)
          .order("created_at", { ascending: false }).limit(2000),
        supabase.from("salesman_expenses")
          .select("id,amount,status,expense_date,created_at")
          .eq("salesman_id", uid)
          .order("created_at", { ascending: false }).limit(2000),
        supabase.from("salesman_cash_deposits")
          .select("id,amount,method,status,deposit_date,created_at")
          .eq("salesman_id", uid)
          .order("created_at", { ascending: false }).limit(2000),
        supabase.from("salesman_stock")
          .select("id,quantity,product_id,product:shop_products(price,purchase_price)")
          .eq("salesman_id", uid),
        supabase.from("salesman_customer_assignments")
          .select("id,party_id,created_at").eq("salesman_id", uid),
        supabase.from("shop_visits")
          .select("id,created_at").eq("salesman_id", uid).gte("created_at", tStart),
        supabase.from("salesman_targets")
          .select("target_amount,month").eq("salesman_id", uid).eq("month", mKey).maybeSingle(),
        supabase.from("stock_transfers")
          .select("id,total_value,status")
          .eq("salesman_id", uid).eq("status", "completed").limit(2000),
        supabase.from("salesman_stock_returns")
          .select("id,quantity,status,product:shop_products(purchase_price)")
          .eq("salesman_id", uid).eq("status", "received").limit(2000),
      ]);


      const sales = (salesAll.data ?? []) as any[];
      const payments = (paymentsAll.data ?? []) as any[];
      const expenses = (expensesAll.data ?? []) as any[];
      const deposits = (depositsAll.data ?? []) as any[];
      const stock = (stockRows.data ?? []) as any[];
      const customers = (assignRows.data ?? []) as any[];
      const visits = (visitsToday.data ?? []) as any[];
      const tgt = (target.data ?? null) as any;

      /* Sales returns + FIFO cost snapshots, both scoped to this salesman via sale_id */
      const saleIds = sales.map((s) => s.id);
      let returns: any[] = [];
      let fifoCosts: any[] = [];
      if (saleIds.length > 0) {
        const [retRes, costRes] = await Promise.all([
          supabase.from("sales_returns")
            .select("id,sale_id,return_value,refund_amount,created_at")
            .in("sale_id", saleIds).limit(2000),
          supabase.from("sale_line_costs" as any)
            .select("sale_id,fifo_cost")
            .eq("sale_table", "salesman_sales")
            .in("sale_id", saleIds).limit(5000),
        ]);
        returns = (retRes.data ?? []) as any[];
        fifoCosts = (costRes.data ?? []) as any[];
      }
      const fifoCostBySale = new Map<string, number>();
      for (const c of fifoCosts) {
        fifoCostBySale.set(
          c.sale_id,
          (fifoCostBySale.get(c.sale_id) ?? 0) + Number(c.fifo_cost || 0),
        );
      }


      const inRange = (iso?: string) => !!iso && iso >= from && iso <= to;
      const isToday = (iso?: string) => !!iso && iso >= tStart;
      const isMonth = (iso?: string) => !!iso && iso >= mStart;
      const notCancelled = (s: any) => s.status !== "cancelled";

      /* range-scoped */
      const salesRange = sales.filter((s) => notCancelled(s) && inRange(s.created_at));
      const paysRange = payments.filter((p) => inRange(p.created_at));
      const expRange = expenses.filter((e) => e.status !== "rejected" && inRange(e.created_at));
      const depRange = deposits.filter((d) => d.status !== "rejected" && inRange(d.created_at));
      const custRange = customers.filter((c) => inRange(c.created_at));

      const rangeSales = salesRange.reduce((a, r) => a + Number(r.total || 0), 0);
      const rangeCollection = paysRange.reduce((a, r) => a + Number(r.amount || 0), 0);
      const rangeExpense = expRange.reduce((a, r) => a + Number(r.amount || 0), 0);
      const rangeDeposit = depRange.reduce((a, r) => a + Number(r.amount || 0), 0);
      const rangeSoldQty = salesRange.reduce((a, r) => a + sumQtyFromItems(r.items), 0);

      /* today */
      const salesToday = sales.filter((s) => notCancelled(s) && isToday(s.created_at));
      const paysToday = payments.filter((p) => isToday(p.created_at));
      const expToday = expenses.filter((e) => e.status !== "rejected" && isToday(e.created_at));
      const custToday = customers.filter((c) => isToday(c.created_at));
      const todaySales = salesToday.reduce((a, r) => a + Number(r.total || 0), 0);
      const todayCollection = paysToday.reduce((a, r) => a + Number(r.amount || 0), 0);
      const todayExpense = expToday.reduce((a, r) => a + Number(r.amount || 0), 0);
      const todaySoldQty = salesToday.reduce((a, r) => a + sumQtyFromItems(r.items), 0);

      /* month */
      const salesMonth = sales.filter((s) => notCancelled(s) && isMonth(s.created_at));
      const monthlySales = salesMonth.reduce((a, r) => a + Number(r.total || 0), 0);

      /* overall / state */
      const pendingDue = sales
        .filter(notCancelled)
        .reduce((a, r) => a + Math.max(0, Number(r.due_amount || 0)), 0);
      const pendingExpense = expenses
        .filter((e) => e.status === "pending")
        .reduce((a, r) => a + Number(r.amount || 0), 0);
      const pendingDeposit = deposits
        .filter((d) => d.status === "pending")
        .reduce((a, r) => a + Number(r.amount || 0), 0);

      /* stock value uses sale price; gross profit uses (price - cost) */
      let stockValue = 0;
      let stockCostTotal = 0;
      let stockUnits = 0;
      for (const r of stock) {
        const qty = Number(r.quantity ?? 0);
        const price = Number(r.product?.price ?? 0);
        const cost = Number(r.product?.purchase_price ?? 0);
        stockValue += qty * price;
        stockCostTotal += qty * cost;
        stockUnits += qty;
      }

      /* cash in hand: cash sales + cash collections − non-rejected expenses − non-rejected deposits */
      const cashSales = sales
        .filter((s) => notCancelled(s) && (s.payment_method ?? "cash") === "cash")
        .reduce((a, r) => a + Number(r.paid_amount ?? r.total ?? 0), 0);
      const cashCol = payments
        .filter((p) => (p.method ?? "cash") === "cash")
        .reduce((a, r) => a + Number(r.amount || 0), 0);
      const expTotal = expenses
        .filter((e) => e.status !== "rejected")
        .reduce((a, r) => a + Number(r.amount || 0), 0);
      const depTotal = deposits
        .filter((d) => d.status !== "rejected")
        .reduce((a, r) => a + Number(r.amount || 0), 0);
      const cashInHand = cashSales + cashCol - expTotal - depTotal;

      /* ============================================================
         GROSS / NET PROFIT — FIFO-based, range-scoped.
         COGS comes from sale_line_costs (real FIFO layer consumption).
         Only completed (non-cancelled, non-deleted) invoices are included.
         Cash movements (deposits, collections) DO NOT affect profit.
         ============================================================ */
      let grossRevenue = 0;
      let cogs = 0;
      let lineDiscounts = 0;
      let invoiceDiscounts = 0;
      for (const s of salesRange) {
        invoiceDiscounts += Number(s.discount || 0);
        const items = Array.isArray(s.items) ? s.items : [];
        for (const it of items) {
          const qty = Number(it?.qty ?? it?.quantity ?? 0);
          const price = Number(it?.price ?? 0);
          const lineTotal = Number(it?.line_total ?? (price * qty));
          grossRevenue += price * qty;
          lineDiscounts += Math.max(0, price * qty - lineTotal);
        }
        // FIFO COGS from snapshot; fallback to inline cost only when snapshot missing
        const snap = fifoCostBySale.get(s.id);
        if (snap !== undefined) {
          cogs += snap;
        } else {
          for (const it of items) {
            const qty = Number(it?.qty ?? it?.quantity ?? 0);
            const cost = Number(it?.cost ?? it?.purchase_price ?? 0);
            cogs += cost * qty;
          }
        }
      }
      const returnsRange = returns.filter((r) => inRange(r.created_at));
      const returnsValue = returnsRange.reduce(
        (a, r) => a + Number(r.return_value ?? r.refund_amount ?? 0), 0,
      );
      const grossProfit = Math.round(
        grossRevenue - cogs - lineDiscounts - invoiceDiscounts - returnsValue,
      );

      /* Net profit uses only APPROVED expenses in range (pending / rejected excluded) */
      const approvedExpRange = expenses.filter(
        (e) => e.status === "approved" && inRange(e.created_at),
      );
      const approvedExpense = approvedExpRange.reduce((a, r) => a + Number(r.amount || 0), 0);
      const netProfit = Math.round(grossProfit - approvedExpense);


      const targetAmount = Number(tgt?.target_amount ?? 0);
      const targetPct = targetAmount > 0 ? Math.min(100, Math.round((monthlySales / targetAmount) * 100)) : 0;

      const productCount = new Set(stock.filter((s) => Number(s.quantity ?? 0) > 0).map((s) => s.product_id)).size;

      /* ============================================================
         WAREHOUSE DUE — mirrors Warehouse Settlement page (all-time)
         Formula: completed transfers − approved deposits − received returns
         ============================================================ */
      const transfersRows = (transfersAll.data ?? []) as any[];
      const returnRows = (returnsAll.data ?? []) as any[];
      const warehouseTransferTotal = transfersRows.reduce(
        (a, r) => a + Number(r.total_value || 0), 0,
      );
      const warehouseDepositTotal = deposits
        .filter((d) => d.status === "approved")
        .reduce((a, r) => a + Number(r.amount || 0), 0);
      const warehouseReturnTotal = returnRows.reduce(
        (a, r) => a + Number(r.quantity || 0) * Number(r.product?.purchase_price || 0), 0,
      );
      const warehouseDue = warehouseTransferTotal - warehouseDepositTotal - warehouseReturnTotal;


      return {
        rangeSales, rangeCollection, rangeExpense, rangeDeposit,
        rangeSalesCount: salesRange.length,
        rangeCollectionCount: paysRange.length,
        rangeSoldQty,
        rangeNewCustomers: custRange.length,
        rangeVisits: visits.length,

        todaySales, todayCollection, todayExpense,
        todayVisits: visits.length,
        todayNewCustomers: custToday.length,
        todayInvoices: salesToday.length,
        todaySoldQty,
        todayCollectionCount: paysToday.length,

        monthlySales,

        pendingDue, pendingExpense, pendingDeposit,
        stockValue, cashInHand, grossProfit, netProfit,
        warehouseTransferTotal, warehouseDepositTotal, warehouseReturnTotal, warehouseDue,

        customerCount: customers.length,
        productCount,
        targetAmount, targetPct,

        isLoading: false,
        // suppress unused var lint
        ...({ _stockUnits: stockUnits } as any),
      };
    },
  });

  /* Realtime — one channel per salesman, invalidates the SHARED cache key so
     every consumer (Home + Overview) re-renders together. */
  useEffect(() => {
    if (!salesmanId) return;
    const bump = () => qc.invalidateQueries({ queryKey: ["salesman-stats", salesmanId] });
    const tables = [
      "salesman_sales", "salesman_payments", "salesman_expenses",
      "salesman_cash_deposits", "salesman_stock", "salesman_stock_movements",
      "salesman_customer_assignments", "salesman_targets",
      "sales_returns", "shop_visits", "salesman_stock_returns",
      "stock_transfers",
    ] as const;
    const ch = supabase.channel(`salesman-stats-${salesmanId}-${Math.random().toString(36).slice(2, 8)}`);
    for (const table of tables) {
      ch.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `salesman_id=eq.${salesmanId}` },
        bump,
      );
    }
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc]);

  return useMemo(() => (data ?? { ...EMPTY, isLoading }), [data, isLoading]);
}
