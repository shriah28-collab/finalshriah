import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type RbaSelf = { enabled: boolean; disabled: boolean; keys: Set<string> };

/** Current user's Rules By Ahsan state. When `enabled` is false the old role system applies. */
export function useRbaSelf() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const q = useQuery<RbaSelf>({
    queryKey: ["rba-self", user?.id],
    enabled: !!user,
    staleTime: 30_000,
    queryFn: async () => {
      const db = supabase as any;
      const { data: st } = await db.from("rba_user_settings").select("enabled,access_disabled").eq("user_id", user!.id).maybeSingle();
      if (!st?.enabled) return { enabled: false, disabled: false, keys: new Set() };
      const { data: urs } = await db.from("rba_user_roles").select("role_id, rba_roles!inner(status)").eq("user_id", user!.id);
      const ids = (urs ?? []).filter((r: any) => r.rba_roles?.status === "active").map((r: any) => r.role_id);
      let keys: string[] = [];
      if (ids.length) {
        const { data: rp } = await db.from("rba_role_permissions").select("permission_key").in("role_id", ids);
        keys = (rp ?? []).map((r: any) => r.permission_key);
      }
      return { enabled: true, disabled: !!st.access_disabled, keys: new Set(st.access_disabled ? [] : keys) };
    },
  });

  // Live updates: role/permission changes apply immediately.
  useEffect(() => {
    if (!user) return;
    const ch = supabase.channel(`rba-self-${user.id}`);
    for (const t of ["rba_user_settings", "rba_user_roles", "rba_role_permissions", "rba_roles"]) {
      ch.on("postgres_changes" as any, { event: "*", schema: "public", table: t }, () =>
        qc.invalidateQueries({ queryKey: ["rba-self", user.id] }));
    }
    ch.subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, qc]);

  return { data: q.data, isLoading: q.isLoading && !!user };
}
