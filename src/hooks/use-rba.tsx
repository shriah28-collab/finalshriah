import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

/** Current user's Rules By Ahsan state. `enabled` = Rules By Ahsan controls this user. */
export type RbaSelf = { enabled: boolean; keys: Set<string>; shopIds: string[] };
const EMPTY: RbaSelf = { enabled: false, keys: new Set(), shopIds: [] };

export function useRbaSelf() {
  const { user } = useAuth();
  const q = useQuery<RbaSelf>({
    queryKey: ["rba-self", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const db = supabase as any;
      const uid = user!.id;
      const { data: st } = await db.from("rba_user_settings").select("enabled,access_disabled").eq("user_id", uid).maybeSingle();
      if (!st?.enabled || st.access_disabled) return EMPTY;
      const [{ data: p }, { data: s }] = await Promise.all([
        db.from("rba_user_permissions").select("permission_key").eq("user_id", uid).eq("allowed", true),
        db.from("rba_user_shops").select("shop_id").eq("user_id", uid),
      ]);
      return { enabled: true, keys: new Set((p ?? []).map((r: any) => r.permission_key)), shopIds: (s ?? []).map((r: any) => r.shop_id) };
    },
  });
  return { data: q.data, isLoading: q.isLoading && !!user };
}
