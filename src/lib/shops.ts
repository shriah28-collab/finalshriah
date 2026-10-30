// Central Shop Management — single source of truth for shop records.
// Every module reads shops from the public.shops table via these helpers.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { sortShops } from "@/lib/shop-order";

export type ShopStatus = "active" | "inactive" | "archived";

export interface ShopRecord {
  id: string;
  name: string;
  shop_code: string | null;
  display_name: string | null;
  logo_url: string | null;
  status: ShopStatus;
  shop_type: "full_erp" | "simple_cash";
  vat_number: string | null;
  cr_number: string | null;
  license_number: string | null;
  legal_name: string | null;
  mobile: string | null;
  alt_mobile: string | null;
  whatsapp: string | null;
  email: string | null;
  country: string | null;
  city: string | null;
  region: string | null;
  district: string | null;
  postal_code: string | null;
  address: string | null;
  description: string | null;
  opening_cash: number;
  is_deleted: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export const SHOP_STATUS_LABEL: Record<ShopStatus, string> = {
  active: "Active",
  inactive: "Inactive",
  archived: "Archived",
};

/** A shop may be picked for NEW entries only when it is not archived. */
export function isShopSelectable(shop: Pick<ShopRecord, "status" | "is_deleted">): boolean {
  return !shop.is_deleted && shop.status !== "archived";
}

/** Display label: prefer the optional display name, fall back to the legal name field. */
export function shopDisplayName(shop: Pick<ShopRecord, "name" | "display_name">): string {
  return shop.display_name?.trim() || shop.name;
}

const SHOP_SELECT =
  "id, name, shop_code, display_name, logo_url, status, shop_type, vat_number, cr_number, license_number, legal_name, mobile, alt_mobile, whatsapp, email, country, city, region, district, postal_code, address, description, opening_cash, is_deleted, created_by, created_at, updated_at";

export async function fetchShops(opts?: { includeArchived?: boolean }): Promise<ShopRecord[]> {
  let q = supabase.from("shops").select(SHOP_SELECT).eq("is_deleted", false);
  if (!opts?.includeArchived) q = q.neq("status", "archived");
  const { data, error } = await q;
  if (error) throw error;
  return sortShops((data ?? []) as unknown as ShopRecord[]);
}

/** Shops eligible for new entries (excludes archived). Historical views should use fetchShops({ includeArchived: true }). */
export function useShops(opts?: { includeArchived?: boolean }) {
  return useQuery({
    queryKey: ["shops", "v2", { archived: !!opts?.includeArchived }],
    queryFn: () => fetchShops(opts),
  });
}

const norm = (v?: string | null) => (v ?? "").trim().toLowerCase();
const normDigits = (v?: string | null) => (v ?? "").replace(/[^0-9]/g, "");
// Phone numbers may be stored with or without a country code — compare the local trailing digits.
const localPhone = (v?: string | null) => {
  const d = normDigits(v);
  return d.length >= 9 ? d.slice(-9) : d;
};

export interface DuplicateMatch {
  shop: ShopRecord;
  reasons: string[];
}

/**
 * Detect potential duplicate shops by name, VAT number, CR number or mobile.
 * Never merges automatically — only warns. `excludeId` skips the shop being edited.
 */
export function findDuplicateShops(
  shops: ShopRecord[],
  candidate: { name?: string; vat_number?: string; cr_number?: string; mobile?: string },
  excludeId?: string,
): DuplicateMatch[] {
  const name = norm(candidate.name);
  const vat = normDigits(candidate.vat_number);
  const cr = norm(candidate.cr_number);
  const mobile = localPhone(candidate.mobile);
  const out: DuplicateMatch[] = [];
  for (const shop of shops) {
    if (shop.id === excludeId || shop.is_deleted) continue;
    const reasons: string[] = [];
    if (name && (norm(shop.name) === name || norm(shop.display_name) === name || norm(shop.legal_name) === name))
      reasons.push("same name");
    if (vat && vat.length >= 5 && normDigits(shop.vat_number) === vat) reasons.push("same VAT number");
    if (cr && norm(shop.cr_number) === cr) reasons.push("same CR number");
    if (mobile && mobile.length >= 7 && (normDigits(shop.mobile) === mobile || normDigits(shop.alt_mobile) === mobile))
      reasons.push("same mobile number");
    if (reasons.length) out.push({ shop, reasons });
  }
  return out;
}

/** Free-text search across the searchable shop fields. */
export function shopMatchesQuery(shop: ShopRecord, query: string): boolean {
  const q = norm(query);
  if (!q) return true;
  return [
    shop.name, shop.display_name, shop.legal_name, shop.shop_code,
    shop.vat_number, shop.cr_number, shop.mobile, shop.city, shop.email,
  ].some((v) => norm(v).includes(q));
}
