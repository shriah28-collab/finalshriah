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

import { computeVat as cv } from "./summary";
describe("computeVat", () => {
  it("exclusive 1,000 at 15% → VAT 150, after tax 1,150", () => expect(cv(100000, "exclusive", 1500)).toEqual({ net: 100000, vat: 15000, gross: 115000 }));
  it("inclusive 1,150 at 15% → before tax 1,000, VAT 150", () => expect(cv(115000, "inclusive", 1500)).toEqual({ net: 100000, vat: 15000, gross: 115000 }));
  it("zero rate adds no VAT", () => expect(cv(5000, "exclusive", 0)).toEqual({ net: 5000, vat: 0, gross: 5000 }));
});

describe("partial payment", () => {
  it("only the paid part reduces cash remaining", () => {
    const s = summarizeTax([e({ entry_type: "cash_in", gross_halalas: 200000 }), e({ payment_type: "partial", gross_halalas: 115000, paid_halalas: 50000 })]);
    expect(s.cashOut).toBe(50000);
    expect(s.cashRemaining).toBe(150000);
    expect(s.totalGross).toBe(115000);
  });
});
