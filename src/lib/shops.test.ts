import { describe, expect, it } from "vitest";
import { findDuplicateShops, isShopSelectable, shopMatchesQuery, type ShopRecord } from "./shops";

const shop = (over: Partial<ShopRecord>): ShopRecord => ({
  id: over.id ?? "id-1",
  name: over.name ?? "Azzouz",
  shop_code: over.shop_code ?? "SH-0001",
  display_name: over.display_name ?? null,
  logo_url: null,
  status: over.status ?? "active",
  shop_type: "full_erp",
  name_en: over.name_en ?? null,
  name_ar: over.name_ar ?? null,
  legal_name: over.legal_name ?? null,
  legal_name_ar: over.legal_name_ar ?? null,
  vat_number: over.vat_number ?? null,
  cr_number: over.cr_number ?? null,
  license_number: null,
  unified_number: null,
  reg_identifier: null,
  reg_expiry: null,
  mobile: over.mobile ?? null,
  alt_mobile: over.alt_mobile ?? null,
  landline: null,
  whatsapp: null,
  email: over.email ?? null,
  website: null,
  country: null,
  city: over.city ?? null,
  region: null,
  district: null,
  street_en: null,
  street_ar: null,
  building_number: null,
  additional_number: null,
  postal_code: null,
  short_address: null,
  address: null,
  address_ar: null,
  invoice_name_en: null,
  invoice_name_ar: null,
  invoice_contact: null,
  invoice_address_en: null,
  invoice_address_ar: null,
  invoice_notes: null,
  description: null,
  internal_notes: null,
  opening_cash: 0,
  is_deleted: over.is_deleted ?? false,
  created_by: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
});

describe("isShopSelectable", () => {
  it("excludes archived shops from new entries", () => {
    expect(isShopSelectable(shop({ status: "archived" }))).toBe(false);
  });
  it("excludes deleted shops", () => {
    expect(isShopSelectable(shop({ is_deleted: true }))).toBe(false);
  });
  it("allows active and inactive shops", () => {
    expect(isShopSelectable(shop({ status: "active" }))).toBe(true);
    expect(isShopSelectable(shop({ status: "inactive" }))).toBe(true);
  });
});

describe("findDuplicateShops", () => {
  const existing = [
    shop({ id: "a", name: "Azzouz", vat_number: "300000000000003", cr_number: "1010123456", mobile: "+966 50 123 4567" }),
    shop({ id: "b", name: "Nujum" }),
  ];

  it("flags same name, VAT, CR and mobile", () => {
    const matches = findDuplicateShops(existing, {
      name: "azzouz",
      vat_number: "300000000000003",
      cr_number: "1010123456",
      mobile: "0501234567",
    });
    expect(matches).toHaveLength(1);
    expect(matches[0].shop.id).toBe("a");
    expect(matches[0].reasons).toEqual(
      expect.arrayContaining(["same name", "same VAT number", "same CR number", "same mobile number"]),
    );
  });

  it("ignores the shop being edited", () => {
    expect(findDuplicateShops(existing, { name: "Azzouz" }, "a")).toHaveLength(0);
  });

  it("ignores short or empty identifiers", () => {
    expect(findDuplicateShops(existing, { vat_number: "300" })).toHaveLength(0);
    expect(findDuplicateShops(existing, {})).toHaveLength(0);
  });

  it("does not match unrelated shops", () => {
    expect(findDuplicateShops(existing, { name: "Khaled", mobile: "0559998888" })).toHaveLength(0);
  });

  it("flags matching English and Arabic names", () => {
    const withBilingual = [shop({ id: "c", name: "Rawnaq", name_en: "Rawnaq Store", name_ar: "متجر رونق" })];
    expect(findDuplicateShops(withBilingual, { name_en: "rawnaq store" })).toHaveLength(1);
    expect(findDuplicateShops(withBilingual, { name_ar: "متجر رونق" })).toHaveLength(1);
    expect(findDuplicateShops(withBilingual, { name_en: "Other Store" })).toHaveLength(0);
  });
});

describe("shopMatchesQuery", () => {
  it("matches name, code, VAT and city case-insensitively", () => {
    const s = shop({ name: "Azzouz", shop_code: "SH-0007", vat_number: "300000000000003", city: "Riyadh" });
    expect(shopMatchesQuery(s, "azz")).toBe(true);
    expect(shopMatchesQuery(s, "sh-0007")).toBe(true);
    expect(shopMatchesQuery(s, "00000003")).toBe(true);
    expect(shopMatchesQuery(s, "riyadh")).toBe(true);
    expect(shopMatchesQuery(s, "jeddah")).toBe(false);
    expect(shopMatchesQuery(s, "")).toBe(true);
  });
});
