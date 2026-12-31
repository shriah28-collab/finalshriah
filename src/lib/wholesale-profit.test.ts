import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));
import { wholesaleProfitLines } from "./wholesale-profit";

const items = [{ product_id: "p1", name: "Tea", qty: 12, free_qty: 2, price: 10, cost: 6 }];
const sale = { id: "s1", txn_date: "2026-12-01", items, discount: 10 };
const total = (lines: ReturnType<typeof wholesaleProfitLines>, k: "qty" | "revenue" | "cost") => lines.reduce((n, l) => n + l[k], 0);

describe("wholesale profit", () => {
  it("free units earn nothing but cost money, and the discount comes off", () => {
    const [line] = wholesaleProfitLines({ sales: [sale], returns: [], costs: [{ sale_id: "s1", product_id: "p1", fifo_cost: 60 }], returnCosts: [], productCost: new Map() });
    expect(line).toMatchObject({ date: "2026-12-01", qty: 12, revenue: 90, cost: 60 });
  });
  it("uses the item cost when there is no FIFO row", () => {
    expect(wholesaleProfitLines({ sales: [sale], returns: [], costs: [], returnCosts: [], productCost: new Map() })[0]?.cost).toBe(72);
  });
  it("a return is dated on its own day and the total cost stays the stored FIFO cost", () => {
    const lines = wholesaleProfitLines({
      sales: [sale],
      returns: [{ id: "r1", created_at: "2026-12-04T22:00:00Z", shop_sales: { id: "s1", items }, sales_return_items: [{ product_id: "p1", name: "Tea", qty: 6, line_value: 54 }] }],
      costs: [{ sale_id: "s1", product_id: "p1", fifo_cost: 30 }], returnCosts: [{ ref_id: "r1", product_id: "p1", qty: 6, unit_cost: 5 }], productCost: new Map(),
    });
    expect(lines.map((l) => l.date)).toEqual(["2026-12-01", "2026-12-05"]);
    expect([total(lines, "qty"), total(lines, "revenue"), total(lines, "cost")]).toEqual([6, 36, 30]);
  });
  it("a later return does not change the cost of the sale day when the units had different costs", () => {
    const two = [{ product_id: "p1", name: "Tea", qty: 2, price: 20 }];
    const lines = wholesaleProfitLines({
      sales: [{ id: "s1", txn_date: "2026-11-10", items: two }],
      returns: [{ id: "r1", created_at: "2026-12-04T10:00:00Z", shop_sales: { id: "s1", items: two }, sales_return_items: [{ product_id: "p1", name: "Tea", qty: 1, line_value: 20 }] }],
      costs: [{ sale_id: "s1", product_id: "p1", fifo_cost: 15 }], returnCosts: [{ ref_id: "r1", product_id: "p1", qty: 1, unit_cost: 5 }], productCost: new Map(),
    });
    expect(lines.map((l) => l.cost)).toEqual([20, -5]);
  });
});
