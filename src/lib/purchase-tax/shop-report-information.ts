import type { ShopRecord } from "@/lib/shops";
import { label, SHOP_FIELDS, type Language, type ShopField, type ShopInformationSettings } from "./report-config";

export type ReportShop = Pick<ShopRecord, "id" | "name" | "display_name" | "name_en" | "name_ar" | "legal_name" | "legal_name_ar" | "vat_number" | "cr_number" | "mobile" | "address" | "address_ar" | "country" | "city" | "region" | "district" | "street_en" | "street_ar" | "building_number" | "additional_number" | "postal_code" | "short_address">;

export function shopInformationValues(shop: ReportShop | undefined, language: Language): Record<ShopField, string> {
  const clean = (value?: string | null) => value?.trim() || "";
  const enAddress = clean(shop?.address);
  const arAddress = clean(shop?.address_ar);
  const national = [shop?.building_number, language === "ar" ? shop?.street_ar || shop?.street_en : shop?.street_en || shop?.street_ar, shop?.district, shop?.city, shop?.region, shop?.postal_code, shop?.additional_number, shop?.country].map(clean).filter(Boolean).join(", ") || clean(shop?.short_address);
  const address = language === "bi" ? [...new Set([enAddress, arAddress].filter(Boolean))].join("\n") || national : language === "ar" ? arAddress || enAddress || national : enAddress || arAddress || national;
  // Shop Management saves the Arabic Name in name_ar; the legal Arabic name is legal_name_ar.
  // Use the real saved values only — never translate or invent a name.
  const enName = clean(shop?.display_name) || clean(shop?.name_en) || clean(shop?.name);
  const arName = clean(shop?.name_ar);
  const name = language === "ar" ? arName || enName : language === "bi" ? [...new Set([enName, arName].filter(Boolean))].join(" | ") : enName;
  return { name, legalName: clean(shop?.legal_name), arabicLegalName: clean(shop?.legal_name_ar) || arName, vat: clean(shop?.vat_number), cr: clean(shop?.cr_number), address, mobile: clean(shop?.mobile) };
}

export function visibleShopInformation(shop: ReportShop | undefined, settings: ShopInformationSettings, language: Language) {
  const values = shopInformationValues(shop, language);
  return SHOP_FIELDS.filter(([key]) => settings[key] && values[key]).map(([key, en, ar]) => ({ key, value: values[key], text: key === "name" || key === "legalName" || key === "arabicLegalName" ? values[key] : `${label(language, en, ar)}: ${values[key]}` }));
}

export function missingShopInformation(shop: ReportShop | undefined, settings: ShopInformationSettings, language: Language) {
  const values = shopInformationValues(shop, language);
  return SHOP_FIELDS.filter(([key]) => settings[key] && !values[key]).map(([, en, ar]) => label(language, en, ar));
}
