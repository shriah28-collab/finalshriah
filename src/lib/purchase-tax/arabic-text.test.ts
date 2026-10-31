import { describe, expect, it } from "vitest";
import { hasArabic } from "./arabic-text";

describe("hasArabic", () => {
  it("detects Arabic text", () => {
    expect(hasArabic("خاضع للنسبة الأساسية")).toBe(true);
    expect(hasArabic("رقم الفاتورة")).toBe(true);
    expect(hasArabic("mixed شركة text")).toBe(true);
  });

  it("passes Latin, digits and identifiers through as non-Arabic", () => {
    expect(hasArabic("Standard-rated")).toBe(false);
    expect(hasArabic("310122393500003")).toBe(false);
    expect(hasArabic("INV-2026-041")).toBe(false);
    expect(hasArabic("3,478.26")).toBe(false);
  });
});
