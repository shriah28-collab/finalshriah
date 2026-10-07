import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** Current user's Rules By Ahsan state. `enabled` = the user holds at least one RBA role. */
export type RbaSelf = { enabled: boolean; keys: Set<string> };
const EMPTY: RbaSelf = { enabled: false, keys: new Set() };

export function useRbaSelf() {
  const { user } = useAuth();
  const q = useQuery<RbaSelf>({
    queryKey: ["rba-self", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const db = supabase as any;
      const { data: urs } = await db.from("rba_user_roles").select("role_id, rba_roles!inner(status)").eq("user_id", user!.id);
      if (!urs?.length) return EMPTY;
      const ids = urs.filter((r: any) => r.rba_roles?.status === "active").map((r: any) => r.role_id);
      const keys = new Set<string>();
      if (ids.length) {
        const { data: rp } = await db.from("rba_role_permissions").select("permission_key").in("role_id", ids);
        for (const r of rp ?? []) keys.add(r.permission_key);
      }
      return { enabled: true, keys };
    },
  });
  return { data: q.data, isLoading: q.isLoading && !!user };
}
