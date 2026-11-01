import { describe, expect, it } from "vitest";
import { defaultReportConfig, defaultShopInformation, initialReportTemplate, normalizeReportConfig, SHOP_FIELDS } from "./report-config";
import { missingShopInformation, shopInformationValues, visibleShopInformation, type ReportShop } from "./shop-report-information";

const shop = (overrides: Partial<ReportShop> = {}): ReportShop => ({ id: "aklas", name: "Aklas", display_name: "Aklas Display", name_en: null, name_ar: null, legal_name: "Aklas LLC", legal_name_ar: "شركة أخلاص", vat_number: "300000000000003", cr_number: "1010123456", mobile: "+966500000001", address: "123 Main Street, Riyadh", address_ar: "شارع الملك، الرياض", country: null, city: null, region: null, district: null, street_en: null, street_ar: null, building_number: null, additional_number: null, postal_code: null, short_address: null, ...overrides });
describe("shop PDF presentation rules", () => {
  it("uses the seven requested new-configuration defaults", () => { expect(defaultReportConfig().shopInformation).toEqual({ name: true, legalName: false, arabicLegalName: false, vat: true, cr: false, address: true, mobile: false }); });
  for (const [key] of SHOP_FIELDS) it(`independently hides ${key} without changing other fields or master data`, () => {
    const record = shop(), before = JSON.stringify(record);
    const all = Object.fromEntries(SHOP_FIELDS.map(([field]) => [field, true])) as ReturnType<typeof defaultShopInformation>;
    const shown = visibleShopInformation(record, all, "en");
    expect(visibleShopInformation(record, { ...all, [key]: false }, "en")).toEqual(shown.filter(field => field.key !== key));
    expect(JSON.stringify(record)).toBe(before);
  });
  it("selects only the current shop VAT CR and address by central ID", () => {
    const shops = [shop(), shop({ id: "other", vat_number: "300000000000011", cr_number: "2020222222", address: "Jeddah" })];
    const settings = { ...defaultShopInformation(), cr: true };
    for (const id of ["aklas", "other", "aklas"]) {
      const selected = shops.find(s => s.id === id);
      const fields = visibleShopInformation(selected, settings, "en");
      expect(fields.find(f => f.key === "vat")?.value).toBe(id === "aklas" ? "300000000000003" : "300000000000011");
      expect(fields.find(f => f.key === "cr")?.value).toBe(id === "aklas" ? "1010123456" : "2020222222");
      expect(fields.find(f => f.key === "address")?.value).toBe(id === "aklas" ? "123 Main Street, Riyadh" : "Jeddah");
    }
  });
  it("omits missing values and warns only for enabled missing fields", () => {
    const record = shop({ vat_number: null, cr_number: null, address: null, address_ar: null });
    expect(visibleShopInformation(record, defaultShopInformation(), "en").map(f => f.key)).toEqual(["name"]);
    expect(missingShopInformation(record, defaultShopInformation(), "en")).toEqual(["Shop VAT Number", "Shop Address"]);
    expect(visibleShopInformation(undefined, defaultShopInformation(), "en")).toEqual([]);
  });
  it("preserves saved visibility, legacy preferences and template source", () => {
    const configuration = { ...defaultReportConfig(), language: "ar", shopInformation: { ...defaultShopInformation(), vat: false, cr: true } };
    const before = JSON.stringify(configuration);
    expect(initialReportTemplate([{ id: "saved", name: "Custom", configuration, is_default: true }]).config.shopInformation).toEqual(configuration.shopInformation);
    expect(JSON.stringify(configuration)).toBe(before);
    expect(normalizeReportConfig({ language: "ar", columns: ["invoice"], shopInformation: { vat: false } })).toMatchObject({ language: "ar", columns: ["invoice"], shopInformation: { vat: false, name: true } });
  });
  it("keeps saved Arabic identities and VAT digits logical in all languages", () => {
    for (const language of ["en", "ar", "bi"] as const) {
      const values = shopInformationValues(shop(), language);
      expect(values.arabicLegalName).toBe("شركة أخلاص");
      expect(values.vat).toBe("300000000000003");
      expect(values.address).toBe(language === "en" ? "123 Main Street, Riyadh" : language === "ar" ? "شارع الملك، الرياض" : "123 Main Street, Riyadh\nشارع الملك، الرياض");
    }
  });
  it("shows the saved Arabic Name from Shop Management when no legal Arabic name exists", () => {
    const record = shop({ legal_name_ar: null, name_ar: "متجر أكلاس" });
    for (const language of ["en", "ar", "bi"] as const) expect(shopInformationValues(record, language).arabicLegalName).toBe("متجر أكلاس");
    expect(visibleShopInformation(record, { ...defaultShopInformation(), arabicLegalName: true }, "ar").map(f => f.value)).toContain("متجر أكلاس");
    expect(missingShopInformation(record, { ...defaultShopInformation(), arabicLegalName: true }, "ar")).toEqual([]);
  });
  it("uses the saved Arabic Name for the shop name in Arabic and pairs both names in bilingual", () => {
    const record = shop({ name_ar: "متجر أكلاس" });
    expect(shopInformationValues(record, "ar").name).toBe("متجر أكلاس");
    expect(shopInformationValues(record, "bi").name).toBe("Aklas Display | متجر أكلاس");
    expect(shopInformationValues(record, "en").name).toBe("Aklas Display");
  });
  it("never substitutes the English name when the Arabic name is missing", () => {
    const record = shop({ legal_name_ar: null, name_ar: null });
    expect(shopInformationValues(record, "ar").arabicLegalName).toBe("");
    expect(missingShopInformation(record, { ...defaultShopInformation(), arabicLegalName: true }, "ar")).toEqual(["الاسم القانوني العربي للمحل"]);
  });
});