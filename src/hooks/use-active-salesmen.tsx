import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type ActiveSalesman = {
  id: string;
  full_name: string | null;
  email: string | null;
  username: string | null;
};

export function salesmanLabel(s?: ActiveSalesman | null): string {
  if (!s) return "Unknown";
  return (
    s.full_name ||
    s.username ||
    (s.email ? s.email.split("@")[0] : null) ||
    s.id.slice(0, 8)
  );
}

/**
 * Returns all ACTIVE salesmen (role=salesman, profile not disabled).
 * Auto-refreshes when user_roles or profiles change.
 */
export function useActiveSalesmen() {
  const qc = useQueryClient();
  const query = useQuery({
    queryKey: ["active-salesmen"],
    staleTime: 30_000,
    queryFn: async (): Promise<ActiveSalesman[]> => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("user_id, profiles:profiles!inner(id,full_name,email,username,is_disabled)")
        .eq("role", "salesman");
      if (error) throw error;
      const rows = ((data ?? []) as any[])
        .map((r) => r.profiles)
        .filter((p) => p && !p.is_disabled) as ActiveSalesman[];
      // de-dup + sort by label
      const seen = new Set<string>();
      const uniq = rows.filter((p) => (seen.has(p.id) ? false : (seen.add(p.id), true)));
      uniq.sort((a, b) => salesmanLabel(a).localeCompare(salesmanLabel(b)));
      return uniq;
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel("active-salesmen-watch")
      .on("postgres_changes", { event: "*", schema: "public", table: "user_roles" }, () =>
        qc.invalidateQueries({ queryKey: ["active-salesmen"] }),
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, () =>
        qc.invalidateQueries({ queryKey: ["active-salesmen"] }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [qc]);

  return query;
}
