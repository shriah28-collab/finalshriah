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
type ReturnRow = { id: string; created_at: string; shop_sales: { id: string; items: unknown }; sales_return_items: ReturnItem[] | null };
type CostRow = { sale_id: string; product_id: string | null; fifo_cost: unknown };
/** Stock put back by a return, at the cost of the layer it came from. */
type ReturnCostRow = { ref_id: string; product_id: string | null; qty: unknown; unit_cost: unknown };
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
  { sales, returns, costs, returnCosts, productCost }: { sales: SaleRow[]; returns: ReturnRow[]; costs: CostRow[]; returnCosts: ReturnCostRow[]; productCost: Map<string, number> },
): ProfitLine[] {
  const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  const fifo = new Map<string, number>(); // sale|product → cost left after returns
  for (const c of costs) if (c.product_id) add(fifo, `${c.sale_id}|${c.product_id}`, num(c.fifo_cost));

  const saleOfReturn = new Map(returns.map((r) => [r.id, r.shop_sales.id]));
  const backByReturn = new Map<string, number>(); // return|product → real cost of what came back
  const backBySale = new Map<string, number>();
  for (const c of returnCosts) {
    if (!c.product_id) continue;
    const cost = num(c.qty) * num(c.unit_cost);
    add(backByReturn, `${c.ref_id}|${c.product_id}`, cost);
    add(backBySale, `${saleOfReturn.get(c.ref_id)}|${c.product_id}`, cost);
  }

  const itemKey = (r: ReturnItem, sold: Map<string, SoldItem>) =>
    r.product_id || [...sold.values()].find((s) => s.name === r.name)?.key || String(r.name ?? "");
  const returnsWithItems = returns.map((r) => ({ ...r, sold: soldItems(r.shop_sales.items, productCost) }));
  const returnedQty = new Map<string, number>(); // return|product → units
  for (const r of returnsWithItems) for (const it of r.sales_return_items ?? []) add(returnedQty, `${r.id}|${itemKey(it, r.sold)}`, num(it.qty));

  // Cost on the day of the sale = what is left now + what returns took back. A later return never changes it.
  const saleCost = (saleId: string, s: SoldItem) => {
    const k = `${saleId}|${s.key}`;
    const left = fifo.get(k);
    return left === undefined ? s.knownCost : left + (backBySale.get(k) ?? 0);
  };
  const returnCost = (r: { id: string; shop_sales: { id: string } }, s: SoldItem, qty: number) => {
    if (!fifo.has(`${r.shop_sales.id}|${s.key}`)) return (s.knownCost / s.qty) * qty;
    const units = returnedQty.get(`${r.id}|${s.key}`) ?? 0;
    return units > 0 ? ((backByReturn.get(`${r.id}|${s.key}`) ?? 0) * qty) / units : 0;
  };

  const lines: ProfitLine[] = [];
  for (const sale of sales) {
    const sold = [...soldItems(sale.items, productCost).values()];
    const gross = sold.reduce((n, s) => n + s.gross, 0);
    const afterDiscount = gross > 0 ? Math.max(0, gross - num(sale.discount)) / gross : 0;
    for (const s of sold) {
      lines.push({ date: sale.txn_date, key: s.key, name: s.name, qty: s.qty, revenue: s.gross * afterDiscount, cost: saleCost(sale.id, s) });
    }
  }
  for (const r of returnsWithItems) for (const it of r.sales_return_items ?? []) {
    const key = itemKey(it, r.sold);
    const s = r.sold.get(key);
    const qty = num(it.qty);
    // line_value is already after the discount
    lines.push({ date: riyadhDateOf(r.created_at), key, name: s?.name ?? it.name ?? "—", qty: -qty, revenue: -num(it.line_value), cost: s ? -returnCost(r, s, qty) : 0 });
  }
  return lines;
}

function rowsOf<T>(res: { data: T[] | null; error: any }): T[] {
  if (res.error) throw new Error(res.error.message ?? "Could not load complete wholesale data");
  return res.data ?? [];
}

export const RETURNS_HIDDEN = "You cannot see sales returns, so profit cannot be calculated. Ask an admin for the Sales Return view permission.";

/** Profit lines of a date range (or all time). Throws if anything did not load, so a gap never looks like profit. */
export async function fetchWholesaleProfit(range?: { from: string; to: string }): Promise<{ costVisible: boolean; lines: ProfitLine[] }> {
  const [visible, returnsVisible, productRes, saleRes, returnRes] = await Promise.all([
    (supabase as any).rpc("can_view_cost"),
    // Same check as the sales_returns read policy: without it the list is empty, not an error.
    (supabase as any).rpc("selected_module_read", { _page: "store-admin", _keys: ["wholesale.sale_return.view"] }),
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
  if (returnsVisible.error) throw new Error(returnsVisible.error.message);
  if (returnsVisible.data !== true) throw new Error(RETURNS_HIDDEN);
  const products = rowsOf<any>(productRes);
  const sales = rowsOf(saleRes);
  const returns = rowsOf(returnRes);
  const inRange = (d: string) => !range || (d >= range.from && d <= range.to);
  const costVisible = visible.data === true;

  const costRows = (ids?: string[]) => fetchAllRows<CostRow>(() => {
    const q = (supabase as any).from("sale_line_costs").select("id,sale_id,product_id,fifo_cost").eq("sale_table", "shop_sales");
    return ids ? q.in("sale_id", ids) : q;
  });
  const returnCostRows = (ids?: string[]) => fetchAllRows<ReturnCostRow>(() => {
    const q = (supabase as any).from("inventory_movements").select("id,ref_id,product_id,qty,unit_cost").eq("ref_type", "sale_return");
    return ids ? q.in("ref_id", ids) : q;
  });
  const inChunks = async <T,>(ids: string[], load: (part: string[]) => Promise<{ data: T[] | null; error: any }>): Promise<T[]> => {
    const chunks: string[][] = [];
    for (let i = 0; i < ids.length; i += 100) chunks.push(ids.slice(i, i + 100));
    return (await Promise.all(chunks.map(load))).flatMap((part) => rowsOf(part));
  };
  let costs: CostRow[] = [];
  let returnCosts: ReturnCostRow[] = [];
  if (costVisible && !range) {
    const [c, r] = await Promise.all([costRows(), returnCostRows()]);
    costs = rowsOf(c);
    returnCosts = rowsOf(r);
  } else if (costVisible) {
    const saleIds = new Set(sales.map((s) => s.id));
    const returnedNow = returns.filter((r) => inRange(riyadhDateOf(r.created_at)));
    // A sale in the range also needs the cost of its later returns.
    const returnIds = returns.filter((r) => saleIds.has(r.shop_sales.id) || inRange(riyadhDateOf(r.created_at))).map((r) => r.id);
    [costs, returnCosts] = await Promise.all([
      inChunks([...new Set([...saleIds, ...returnedNow.map((r) => r.shop_sales.id)])], costRows),
      inChunks(returnIds, returnCostRows),
    ]);
  }

  const productCost = new Map<string, number>(products.map((p) => [String(p.id), num(p.purchase_price)]));
  return { costVisible, lines: wholesaleProfitLines({ sales, returns, costs, returnCosts, productCost }).filter((l) => inRange(l.date)) };
}
