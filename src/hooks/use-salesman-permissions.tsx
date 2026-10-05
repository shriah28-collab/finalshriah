import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  mergeSalesPermissions, SALES_PERMISSION_DEFAULTS, type SalesPermissionKey,
} from "@/lib/sales-permissions";

/**
 * Live per-salesman permission flags read from profiles.salesman_settings.
 * Auto-refreshes when the row changes (admin toggles apply without re-login).
 */
export function useSalesmanPermissions() {
  const { user } = useAuth();
  const qc = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["salesman-permissions", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("profiles").select("salesman_settings").eq("id", user!.id).maybeSingle();
      return mergeSalesPermissions(data?.salesman_settings);
    },
  });

  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`sm-perms-${user.id}`)
      .on("postgres_changes",
        { event: "UPDATE", schema: "public", table: "profiles", filter: `id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-permissions", user.id] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, qc]);

  const perms = (data ?? SALES_PERMISSION_DEFAULTS) as Record<string, any>;

  const can = (key: SalesPermissionKey | string): boolean => !!perms[key as string];
  const num = (key: SalesPermissionKey | string): number => Number(perms[key as string] ?? 0);
  const enforce = (key: SalesPermissionKey | string, message?: string): boolean => {
    if (can(key)) return true;
    toast.error(message ?? "You do not have permission to perform this action.");
    return false;
  };

  return { perms, can, num, enforce, loading: isLoading };
}
