import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { riyadhDateOf } from "@/lib/riyadh-time";

/**
 * One rule for Wholesale profit (Dashboard and Reports):
 *   revenue = price × paid units (free units earn nothing), after the invoice discount
 *   cost    = FIFO cost of all units that left the stock, free ones included
 *   returns = counted on the day they were made
 */
export type ProfitLine = { date: string; key: string; name: string; qty: number; revenue: number; cost: number };

type SaleRow = { id: string; txn_date: string; items: unknown; discount?: unknown };
type ReturnItem = { product_id: string | null; name: string | null; qty: unknown; line_value: unknown };
type ReturnRow = { created_at: string; shop_sales: { id: string; items: unknown }; sales_return_items: ReturnItem[] | null };
type CostRow = { sale_id: string; product_id: string | null; fifo_cost: unknown };
type SoldItem = { key: string; name: string; qty: number; gross: number; knownCost: number };

const num = (v: unknown) => Number(v ?? 0) || 0;

/** Items of one invoice, the same product added together. */
function soldItems(items: unknown, productCost: Map<string, number>): Map<string, SoldItem> {
  const out = new Map<string, SoldItem>();
  for (const it of (Array.isArray(items) ? items : []) as any[]) {
    const key = String(it?.product_id || it?.id || it?.name || "");
    const qty = num(it?.qty);
    if (!key || qty <= 0) continue;
    const row = out.get(key) ?? { key, name: it.name ?? "—", qty: 0, gross: 0, knownCost: 0 };
    row.qty += qty;
    row.gross += num(it.price) * Math.max(0, qty - num(it.free_qty));
    row.knownCost += (num(it.cost) || num(it.purchase_price) || productCost.get(key) || 0) * qty;
    out.set(key, row);
  }
  return out;
}

export function wholesaleProfitLines(
  { sales, returns, costs, productCost }: { sales: SaleRow[]; returns: ReturnRow[]; costs: CostRow[]; productCost: Map<string, number> },
): ProfitLine[] {
  const fifo = new Map<string, number>();
  for (const c of costs) {
    if (!c.product_id) continue;
    const k = `${c.sale_id}|${c.product_id}`;
    fifo.set(k, (fifo.get(k) ?? 0) + num(c.fifo_cost));
  }

  const itemKey = (r: ReturnItem, sold: Map<string, SoldItem>) =>
    r.product_id || [...sold.values()].find((s) => s.name === r.name)?.key || String(r.name ?? "");
  const returnsWithItems = returns.map((r) => ({ ...r, sold: soldItems(r.shop_sales.items, productCost) }));
  const returned = new Map<string, number>();
  for (const r of returnsWithItems) for (const it of r.sales_return_items ?? []) {
    const k = `${r.shop_sales.id}|${itemKey(it, r.sold)}`;
    returned.set(k, (returned.get(k) ?? 0) + num(it.qty));
  }

  // The stored FIFO cost is what is left after returns, so it belongs to the units still sold.
  const unitCost = (saleId: string, s: SoldItem) => {
    const net = fifo.get(`${saleId}|${s.key}`);
    const left = s.qty - (returned.get(`${saleId}|${s.key}`) ?? 0);
    return net !== undefined && left > 0 ? net / left : s.knownCost / s.qty;
  };

  const lines: ProfitLine[] = [];
  for (const sale of sales) {
    const sold = [...soldItems(sale.items, productCost).values()];
    const gross = sold.reduce((n, s) => n + s.gross, 0);
    const afterDiscount = gross > 0 ? Math.max(0, gross - num(sale.discount)) / gross : 0;
    for (const s of sold) {
      lines.push({ date: sale.txn_date, key: s.key, name: s.name, qty: s.qty, revenue: s.gross * afterDiscount, cost: unitCost(sale.id, s) * s.qty });
    }
  }
  for (const r of returnsWithItems) for (const it of r.sales_return_items ?? []) {
    const key = itemKey(it, r.sold);
    const s = r.sold.get(key);
    const qty = num(it.qty);
    // line_value is already after the discount
    lines.push({ date: riyadhDateOf(r.created_at), key, name: s?.name ?? it.name ?? "—", qty: -qty, revenue: -num(it.line_value), cost: s ? -unitCost(r.shop_sales.id, s) * qty : 0 });
  }
  return lines;
}

function rowsOf<T>(res: { data: T[] | null; error: any }): T[] {
  if (res.error) throw new Error(res.error.message ?? "Could not load complete wholesale data");
  return res.data ?? [];
}

/** Profit lines of a date range (or all time). Throws if anything did not load, so a gap never looks like profit. */
export async function fetchWholesaleProfit(range?: { from: string; to: string }): Promise<{ costVisible: boolean; lines: ProfitLine[] }> {
  const [visible, productRes, saleRes, returnRes] = await Promise.all([
    (supabase as any).rpc("can_view_cost"),
    fetchAllRows(() => supabase.from("shop_products_safe").select("id,purchase_price")),
    fetchAllRows<SaleRow>(() => {
      const q = (supabase as any).from("shop_sales").select("id,txn_date,items,discount").eq("is_deleted", false).neq("status", "cancelled");
      return range ? q.gte("txn_date", range.from).lte("txn_date", range.to) : q;
    }),
    // All returns: a sale inside the range may have been returned later, and an old sale inside it.
    fetchAllRows<ReturnRow>(() => (supabase as any).from("sales_returns")
      .select("id,created_at,sales_return_items(product_id,name,qty,line_value),shop_sales!inner(id,items,is_deleted,status)")
      .eq("shop_sales.is_deleted", false).neq("shop_sales.status", "cancelled")),
  ]);
  if (visible.error) throw new Error(visible.error.message);
  const products = rowsOf<any>(productRes);
  const sales = rowsOf(saleRes);
  const returns = rowsOf(returnRes);
  const inRange = (d: string) => !range || (d >= range.from && d <= range.to);
  const costVisible = visible.data === true;

  const costRows = (ids?: string[]) => fetchAllRows<CostRow>(() => {
    const q = (supabase as any).from("sale_line_costs").select("id,sale_id,product_id,fifo_cost").eq("sale_table", "shop_sales");
    return ids ? q.in("sale_id", ids) : q;
  });
  const costs: CostRow[] = [];
  if (costVisible && !range) {
    costs.push(...rowsOf(await costRows()));
  } else if (costVisible) {
    const ids = [...new Set([...sales.map((s) => s.id), ...returns.filter((r) => inRange(riyadhDateOf(r.created_at))).map((r) => r.shop_sales.id)])];
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    for (const part of await Promise.all(chunks.map((c) => costRows(c)))) costs.push(...rowsOf(part));
  }

  const productCost = new Map<string, number>(products.map((p) => [String(p.id), num(p.purchase_price)]));
  return { costVisible, lines: wholesaleProfitLines({ sales, returns, costs, productCost }).filter((l) => inRange(l.date)) };
}
