// One shared list of shop / cashier / employee / party names, read from the
// database. Used by both the search bar and the Ask AI page so they always
// agree and never rely on a hard-coded list.
import { supabase } from "@/integrations/supabase/client";

export type SearchEntities = {
  parties: string[];
  cashiers: string[];
  employees: string[];
  shops: Array<{ id: string; name: string }>;
  /** Supplier and product names. Only used so the spell-checker never "corrects" them. */
  words: string[];
};

export const SEARCH_ENTITIES_KEY = ["search-entities"] as const;
const clean = (rows: any[] | null | undefined, key = "name") => (rows ?? []).map((r) => r?.[key]).filter(Boolean) as string[];

export async function loadSearchEntities(): Promise<SearchEntities> {
  const [pts, wh, csh, emp, shp, cus, comp, prod, pcp] = await Promise.all([
    supabase.from("parties").select("name").eq("is_deleted", false).limit(1000),
    supabase.from("warehouse_ledger").select("party_name").eq("is_deleted", false).not("party_name", "is", null).order("txn_date", { ascending: false }).limit(500),
    supabase.from("cashiers").select("name").eq("is_deleted", false).limit(500),
    supabase.from("employees").select("name").eq("is_deleted", false).limit(1000),
    supabase.from("shops").select("id,name").eq("is_deleted", false).limit(100),
    supabase.from("pos_customers").select("name").eq("is_deleted", false).limit(1000),
    supabase.from("purchaser_companies").select("name,legal_name").limit(1000),
    supabase.from("shop_products").select("name").eq("is_deleted", false).limit(3000),
    supabase.from("price_compare_products").select("name,brand").limit(2000),
  ]);
  return {
    parties: Array.from(new Set([...clean(pts.data), ...clean(wh.data, "party_name"), ...clean(cus.data)])),
    cashiers: clean(csh.data),
    employees: clean(emp.data),
    words: Array.from(new Set([...clean(comp.data), ...clean(comp.data, "legal_name"), ...clean(prod.data), ...clean(pcp.data), ...clean(pcp.data, "brand")])),
    shops: (shp.data ?? []).filter((s: any) => s?.name).map((s: any) => ({ id: s.id, name: s.name })),
  };
}
