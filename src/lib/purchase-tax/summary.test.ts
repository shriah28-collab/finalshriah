import { describe, it, expect } from "vitest";
import { summarizeTax, type TaxEntry } from "./summary";

const e = (p: Partial<TaxEntry>): TaxEntry => ({ id: Math.random() + "", entry_type: "purchase", status: "pending", payment_type: "cash", recoverable: true, gross_halalas: 0, vat_halalas: 0, net_halalas: 0, vat_treatment: "standard", classification: "domestic", invoice_no: null, notes: null, created_at: "", ...p });

describe("summarizeTax", () => {
  it("only verified recoverable VAT is eligible", () => {
    const s = summarizeTax([e({ status: "verified", gross_halalas: 11500, vat_halalas: 1500 }), e({ gross_halalas: 2300, vat_halalas: 300 })]);
    expect(s.eligibleVat).toBe(1500);
    expect(s.pendingVat).toBe(300);
    expect(s.totalVat).toBe(1800);
  });
  it("rejected entries are excluded from all totals", () => {
    const s = summarizeTax([e({ status: "rejected", gross_halalas: 11500, vat_halalas: 1500 })]);
    expect(s.totalGross).toBe(0);
  });
  it("non-recoverable VAT is never eligible", () => {
    const s = summarizeTax([e({ status: "verified", recoverable: false, gross_halalas: 11500, vat_halalas: 1500 })]);
    expect(s.eligibleVat).toBe(0);
    expect(s.nonRecoverableVat).toBe(1500);
  });
  it("only cash purchases reduce cash remaining", () => {
    const s = summarizeTax([e({ entry_type: "cash_in", gross_halalas: 50000 }), e({ gross_halalas: 11500 }), e({ payment_type: "bank", gross_halalas: 9999 })]);
    expect(s.cashRemaining).toBe(38500);
  });
});
