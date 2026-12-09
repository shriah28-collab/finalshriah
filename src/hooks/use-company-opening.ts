import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export const DEFAULT_COMPANY_OPENING = 175000;

export async function fetchCompanyOpening(): Promise<number> {
  const { data, error } = await (supabase as any).rpc("get_company_opening");
  if (error) throw error;
  if (data == null || !Number.isFinite(Number(data))) throw new Error("Company opening balance unavailable");
  return Number(data);
}

export function useCompanyOpeningQuery() {
  return useQuery({ queryKey: ["company_opening"], queryFn: fetchCompanyOpening, staleTime: 60_000 });
}

export function useCompanyOpening() {
  return useCompanyOpeningQuery().data ?? DEFAULT_COMPANY_OPENING;
}
