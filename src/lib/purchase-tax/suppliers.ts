import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
const sb = supabase as any;
export type Supplier = { id: string; name: string; code: string | null; phone: string | null; description: string | null; is_active: boolean; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null; review_status?: "approved" | "pending" | "rejected" };
export function useCompanies(enabled = true) {
  return useQuery<Supplier[]>({
    queryKey: ["pt", "companies"], enabled, staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await sb.from("purchaser_companies").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function friendlySupplierError(e: any): string {
  const m = String(e?.message ?? e ?? "");
  if (e?.code === "23505" || /duplicate key/i.test(m)) {
    if (/name/.test(m)) return "A company with this name already exists.";
    if (/code/.test(m)) return "A company with this code already exists.";
    return "An active record like this already exists.";
  }
  if (/row-level security|permission denied/i.test(m)) return "You are not allowed to do this.";
  return m || "Something went wrong";
}

export const supplierDb = sb;
