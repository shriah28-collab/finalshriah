import { describe, expect, it } from "vitest";
import { computeFromSale, computeNote, type ZatcaInvoiceRecord } from "./engine";

const sale = (price: number, qty: number) => ({ items: [{ name: "x", price, qty }], total: price * qty, paid_amount: price * qty });

describe("invoice total equals the sale total", () => {
  it("10.00 stays 10.00, not 10.01", () => {
    const t = computeFromSale(sale(10, 1)).totals;
    expect(t).toMatchObject({ taxable: 870, vat: 131, rounding: -1, total: 1000, due: 0 });
  });
  it("matches for every amount from 0.01 to 500.00", () => {
    for (let h = 1; h <= 50000; h++) {
      const t = computeFromSale(sale(h / 100, 1)).totals;
      expect(t.total).toBe(h);
      expect(Math.abs(t.rounding ?? 0)).toBeLessThanOrEqual(1);
    }
  });
  it("a full credit note equals the invoice", () => {
    const inv = computeFromSale(sale(10, 1));
    const orig = { ...inv } as unknown as ZatcaInvoiceRecord;
    expect(computeNote(orig, [{ lineNo: 1, qty: 1, amountIncl: 0 }]).totals.total).toBe(1000);
  });
});
