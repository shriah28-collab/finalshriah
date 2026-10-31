import { describe, expect, it } from "vitest";
import { hasArabic, shapeLine, shapeText } from "./arabic-text";

describe("hasArabic", () => {
  it("detects Arabic and passes Latin/digits through", () => {
    expect(hasArabic("خاضع للنسبة الأساسية")).toBe(true);
    expect(hasArabic("Standard-rated")).toBe(false);
    expect(hasArabic("310122393500003")).toBe(false);
    expect(hasArabic("INV-2026-041")).toBe(false);
  });
});

describe("shapeLine", () => {
  it("leaves non-Arabic text untouched", () => {
    expect(shapeLine("Standard-rated")).toBe("Standard-rated");
    expect(shapeLine("3,478.26")).toBe("3,478.26");
  });

  it("converts Arabic to connected presentation forms", () => {
    const shaped = shapeLine("خاضع للنسبة الأساسية");
    // Presentation forms live outside the base Arabic block — proof of contextual shaping.
    expect(shaped).toMatch(/[ﭐ-﷿ﹰ-﻿]/);
    expect(shaped).not.toMatch(/[ء-غف-ي]/);
    // Same word count: words are never split into letters.
    expect(shaped.trim().split(/\s+/)).toHaveLength(3);
  });

  it("reorders to visual RTL order (last logical word renders first)", () => {
    const shaped = shapeLine("رقم الفاتورة");
    const words = shaped.trim().split(/\s+/);
    expect(words).toHaveLength(2);
    // Visual order: الفاتورة (logically last) comes first.
    expect(words[0]).toContain(shapeLine("الفاتورة").trim());
  });

  it("keeps digit sequences in their original order inside Arabic text", () => {
    const shaped = shapeLine("الرقم الضريبي 310122393500003");
    expect(shaped).toContain("310122393500003");
  });

  it("keeps Latin runs readable inside Arabic text", () => {
    const shaped = shapeLine("شركة ABC للتجارة");
    expect(shaped).toContain("ABC");
    expect(shaped.trim().split(/\s+/)).toHaveLength(3);
  });
});

describe("shapeText", () => {
  it("shapes each line of a bilingual label independently", () => {
    const shaped = shapeText("Invoice No.\nرقم الفاتورة");
    const [en, ar] = shaped.split("\n");
    expect(en).toBe("Invoice No.");
    expect(ar).toMatch(/[ﭐ-﷿ﹰ-﻿]/);
  });
});
