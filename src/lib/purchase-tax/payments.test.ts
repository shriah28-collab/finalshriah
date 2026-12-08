import { describe, expect, it } from "vitest";
import { parsePayment, paymentBreakdown, paymentsForEntry } from "./payments";
import { computeVat, summarizeTax, type TaxEntry } from "./summary";

describe("split payments", () => {
  it.each([
    [115000, 0, 0, "Fully Paid"], [0, 115000, 0, "Fully Paid"], [0, 0, 115000, "Fully Due"],
    [50000, 65000, 0, "Fully Paid"], [50000, 0, 65000, "Partially Paid"], [0, 50000, 65000, "Partially Paid"],
    [30000, 50000, 35000, "Partially Paid"],
  ])("reconciles cash %i and bank %i", (cash, bank, due, status) => {
    const p = paymentBreakdown(115000, Number(cash), Number(bank));
    expect(p.valid).toBe(true); expect(p.due).toBe(due); expect(p.status).toBe(status);
    expect(p.cash + p.bank + p.due).toBe(115000);
  });
  it("rejects overpayment without modifying input amounts", () => {
    expect(paymentBreakdown(115000, 60000, 60000)).toMatchObject({ valid: false, cash: 60000, bank: 60000, due: -5000 });
  });
  it.each([[-1, 0], [0, -1], [0.5, 0]])("rejects invalid halalas", (c, b) => expect(paymentBreakdown(115000, c, b).valid).toBe(false));
  it("rejects malformed grouping", () => { expect(parsePayment("1,2,3")).toBeNull(); expect(parsePayment("1,234.50")).toBe(123450); });
  it("parses zero and precise two-decimal currency", () => { expect(parsePayment("0.00")).toBe(0); expect(parsePayment("300.01")).toBe(30001); expect(parsePayment("-1")).toBeNull(); expect(parsePayment("0.001")).toBeNull(); });
  it.each([["cash", 115000, 0, 0], ["bank", 0, 115000, 0], ["due", 0, 0, 115000], ["partial", 50000, 0, 65000]])("maps historical %s without rewriting", (type, cash, bank, due) => {
    expect(paymentsForEntry({ gross_halalas: 115000, payment_type: type as TaxEntry["payment_type"], paid_halalas: 50000 })).toMatchObject({ cash, bank, due });
  });
  it("deducts only SAR 300 cash from SAR 1000 received, retains VAT", () => {
    const base = { status: "pending", recoverable: true, payment_type: "partial", gross_halalas: 115000, net_halalas: 100000, vat_halalas: 15000, cash_paid_halalas: 30000, bank_paid_halalas: 50000 } as TaxEntry;
    const s = summarizeTax([{ ...base, entry_type: "cash_in", gross_halalas: 100000 }, { ...base, entry_type: "purchase" }]);
    expect(s.cashRemaining).toBe(70000); expect(s.totalGross).toBe(115000); expect(s.totalVat).toBe(15000);
    expect(computeVat(100000, "exclusive", 1500)).toEqual({ net: 100000, vat: 15000, gross: 115000 });
  });
});