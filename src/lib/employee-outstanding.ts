/**
 * SINGLE SOURCE OF TRUTH — Employee Outstanding.
 *
 * Mirrors the Employee Page ("/employees") calculation exactly:
 *   • only non-deleted employees
 *   • only non-deleted employee_entries
 *   • per-employee balance = Σ given − Σ received
 *   • Outstanding = Σ max(0, balance)   (negative balances never net off)
 *
 * The query key is identical to the Employee Page query, so both pages share
 * one cache entry: any invalidation/refetch after a transaction, payment,
 * advance or salary adjustment updates Home and Employees together.
 */
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchAllRows } from "@/lib/fetch-all-rows";

export type EmployeeBalanceRow = {
  id: string;
  name: string;
  status?: string | null;
  user_id?: string | null;
  shop_id: string | null;
  shop_name: string | null;
  mobile: string | null;
  iqama: string | null;
  total_given: number;
  total_received: number;
  balance: number;
  last_activity: string | null;
};

export async function fetchEmployeeBalances(): Promise<EmployeeBalanceRow[]> {
  const { data: emps, error } = await (supabase as any)
    .from("employees")
    .select("id, name, shop_id, shop_name, mobile, iqama, status, user_id")
    .eq("is_deleted", false)
    .order("name");
  if (error) throw error;
  if (!emps || emps.length === 0) return [];

  const ids = emps.map((e: any) => e.id);
  const { data: entries, error: entriesError } = await fetchAllRows(() => (supabase as any)
    .from("employee_entries")
    .select("employee_id, entry_type, amount, txn_date")
    .in("employee_id", ids)
    .eq("is_deleted", false));

  if (entriesError) throw entriesError;
  const map = new Map<string, { g: number; r: number; last: string | null }>();
  for (const e of (entries ?? []) as any[]) {
    const m = map.get(e.employee_id) ?? { g: 0, r: 0, last: null };
    if (e.entry_type === "given") m.g += Number(e.amount);
    else m.r += Number(e.amount);
    if (!m.last || e.txn_date > m.last) m.last = e.txn_date;
    map.set(e.employee_id, m);
  }

  return emps.map((e: any): EmployeeBalanceRow => {
    const m = map.get(e.id) ?? { g: 0, r: 0, last: null };
    return {
      ...e,
      total_given: m.g,
      total_received: m.r,
      balance: m.g - m.r,
      last_activity: m.last,
    };
  });
}

export function sumEmployeeOutstanding(rows: EmployeeBalanceRow[]): number {
  return rows.reduce((sum, e) => sum + Math.max(0, e.balance), 0);
}

/** Same query key as the Employee Page → shared cache, always in sync. */
export function useEmployeeBalances() {
  return useQuery({
    queryKey: ["employees", "with-balances"],
    queryFn: fetchEmployeeBalances,
  });
}

/** Employee Outstanding, identical to the Employee Page "Outstanding" tile. */
export function useEmployeeOutstanding(): number {
  const { data = [] } = useEmployeeBalances();
  return sumEmployeeOutstanding(data);
}
