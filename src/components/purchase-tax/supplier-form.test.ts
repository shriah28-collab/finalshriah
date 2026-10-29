import { describe, expect, it } from "vitest";
import { saudiCrFormat, saudiVatFormat, supplierVatError, supplierVatStatus, type SupplierRow } from "./supplier-form";

describe("Supplier form VAT defaults and conditional validation", () => {
  it("defaults new suppliers to VAT Registered", () => {
    expect(supplierVatStatus()).toBe("registered");
  });
  it.each(["registered", "not_registered", "unknown", "pending_verification"])("preserves saved %s status on edit", (vat_status) => {
    const supplier: SupplierRow = { id: "existing", name: "Existing Supplier", code: null, phone: null, description: null, is_active: true, vat_status };
    expect(supplierVatStatus(supplier)).toBe(vat_status);
  });
  it("requires a VAT number for VAT Registered suppliers", () => {
    expect(supplierVatError("registered", " ", true)).toBe("VAT number is required for a VAT Registered supplier.");
  });
  it("rejects invalid Saudi VAT numbers using the existing format rule", () => {
    expect(supplierVatError("registered", "12345", true)).toBe("Saudi VAT numbers are 15 digits — this has 5.");
    expect(supplierVatError("registered", "300000000000003", true)).toBeUndefined();
  });
  it.each(["not_registered", "unknown", "pending_verification"])("allows empty VAT for %s", (status) => {
    expect(supplierVatError(status, "", true)).toBeUndefined();
  });
});

describe("Saudi VAT number format check (format only — never official ZATCA verification)", () => {
  it("accepts a 15-digit number starting and ending with 3", () => {
    expect(saudiVatFormat("300000000000003")).toEqual({ ok: true });
  });
  it("rejects non-digits", () => {
    expect(saudiVatFormat("30000000000000A").error).toMatch(/digits only/);
  });
  it("rejects wrong length with the actual digit count", () => {
    expect(saudiVatFormat("12345").error).toBe("Saudi VAT numbers are 15 digits — this has 5.");
  });
  it("warns (not blocks) when the leading/trailing digit rule is not met", () => {
    const r = saudiVatFormat("100000000000001");
    expect(r.ok).toBe(true);
    expect(r.warning).toMatch(/start and end with 3/);
  });
  it("ignores spaces and accepts empty as not-provided", () => {
    expect(saudiVatFormat("3000 0000 0000 003").ok).toBe(true);
    expect(saudiVatFormat("")).toEqual({ ok: true });
  });
});

describe("Saudi CR number format check", () => {
  it("accepts a 10-digit CR number", () => {
    expect(saudiCrFormat("1010123456")).toEqual({ ok: true });
  });
  it("rejects non-digits", () => {
    expect(saudiCrFormat("10A").error).toMatch(/digits only/);
  });
  it("warns (not blocks) on unusual length to allow exceptions and legacy records", () => {
    const r = saudiCrFormat("12345");
    expect(r.ok).toBe(true);
    expect(r.warning).toMatch(/10 digits/);
  });
  it("accepts empty as not-provided", () => {
    expect(saudiCrFormat("")).toEqual({ ok: true });
  });
});
