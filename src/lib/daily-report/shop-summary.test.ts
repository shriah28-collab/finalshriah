import { describe, it, expect } from "vitest";
import { summarizeShopDay, reportBusinessDate } from "./shop-summary";

describe("summarizeShopDay", () => {
  const rows = [
    { id: "1", shop_id: "A", entry_type: "sale", pos_sale: 7000, cash_sale: 1000, bank_sale: 2000, credit_sale: 500, difference: 0 },
    { id: "2", shop_id: "A", entry_type: "expense", expense_amount: 500 },
    { id: "3", shop_id: "A", entry_type: "withdraw", withdraw_amount: 1000 },
    { id: "4", shop_id: "A", entry_type: "purchase", purchase_amount: 1000 },
    { id: "4", shop_id: "A", entry_type: "purchase", purchase_amount: 1000 },
    { id: "5", shop_id: "B", entry_type: "sale", cash_sale: 99 },
  ];
  it("matches the spec example and ignores duplicates/other shops", () => {
    const s = summarizeShopDay("A", rows);
    expect(s.totalSale).toBe(10500);
    expect([s.expense, s.withdraw, s.purchase]).toEqual([500, 1000, 1000]);
  });
  it("splits difference into Plus and Minus", () => {
    const s = summarizeShopDay("C", [
      { id: "a", shop_id: "C", difference: 30 },
      { id: "b", shop_id: "C", difference: -12 },
    ]);
    expect([s.plus, s.minus]).toEqual([30, 12]);
  });
  it("uses Riyadh date", () => {
    expect(reportBusinessDate(new Date("2026-10-20T19:00:00Z"))).toBe("2026-10-20");
  });
  it("keeps Due Receivable separate without changing Total Sale", () => {
    const s = summarizeShopDay("A", [{ id: "due", shop_id: "A", pos_sale: 100, cash_sale: 200, bank_sale: 300, credit_sale: 400, due_receivable: 50, difference: -20 }]);
    expect(s.dueReceivable).toBe(50);
    expect(s.credit).toBe(400);
    expect(s.totalSale).toBe(1000);
    expect(s.minus).toBe(20);
  });
  it("uses the Riyadh day boundary regardless of UTC date", () => {
    expect(reportBusinessDate(new Date("2026-10-20T20:59:59Z"))).toBe("2026-10-20");
    expect(reportBusinessDate(new Date("2026-10-20T21:00:00Z"))).toBe("2026-10-21");
  });
});
