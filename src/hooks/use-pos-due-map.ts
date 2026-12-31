import { countsInCustomerBalance, unallocatedPaymentAmount } from "@/lib/customer-advances";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all-rows";

/**
 * Returns a map: customer_id -> current due (opening + sales due - payments in).
 * Computed client-side to avoid an RPC per row.
 */
export async function fetchPosDueMap(): Promise<Map<string, number>> {
  const [custRes, salesRes, payRes] = await Promise.all([
    fetchAllRows(() => supabase.from("pos_customers").select("id,opening_due").eq("is_deleted", false)),
    fetchAllRows(() => supabase.from("shop_sales").select("customer_id,due_amount,status").not("customer_id", "is", null).eq("is_deleted", false)),
    fetchAllRows(() => supabase.from("pos_payments").select("customer_id,amount,allocated_amount,kind,shop_sales!pos_payments_sale_id_fkey(is_deleted)")),
  ]);
  if (custRes.error) throw custRes.error;
  if (salesRes.error) throw salesRes.error;
  if (payRes.error) throw payRes.error;

  const map = new Map<string, number>();
  for (const c of custRes.data ?? []) map.set(c.id, Number(c.opening_due ?? 0));
  for (const s of salesRes.data ?? []) {
    if (!s.customer_id) continue;
    if (s.status === "cancelled") continue;
    map.set(s.customer_id, (map.get(s.customer_id) ?? 0) + Number(s.due_amount ?? 0));
  }
  for (const p of payRes.data ?? []) {
    if (!p.customer_id || !countsInCustomerBalance(p)) continue;
    map.set(p.customer_id, (map.get(p.customer_id) ?? 0) - unallocatedPaymentAmount(p));
  }
  return map;
}

export function usePosDueMap(enabled = true) {
  return useQuery({
    queryKey: ["pos-customer-due-map"],
    enabled,
    staleTime: 30_000,
    queryFn: fetchPosDueMap,
  });
}
