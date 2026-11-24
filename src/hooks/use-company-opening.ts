import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const DEFAULT_COMPANY_OPENING = 175000;

export async function fetchCompanyOpening(): Promise<number> {
  const { data, error } = await (supabase as any).rpc("get_company_opening");
  if (error || data == null) return DEFAULT_COMPANY_OPENING;
  return Number(data);
}

export function useCompanyOpening() {
  const q = useQuery({ queryKey: ["company_opening"], queryFn: fetchCompanyOpening, staleTime: 60_000 });
  return q.data ?? DEFAULT_COMPANY_OPENING;
}
