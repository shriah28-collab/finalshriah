import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";

export type RbaSelf = {
  enabled: boolean; disabled: boolean;
  /** Union of all active-role permissions (any shop). */
  keys: Set<string>;
  allShops: boolean;
  /** Every shop the user may open. */
  shopIds: string[];
  /** Permission check for one shop (mirrors rba_allows_shop in the database). */
  canShop: (key: string, shopId: string | null | undefined) => boolean;
};
const EMPTY: RbaSelf = { enabled: false, disabled: false, keys: new Set(), allShops: false, shopIds: [], canShop: () => true };

// One shared, ref-counted realtime channel per user. useUserAccess (and so this hook) is
// mounted by many components at once; each creating "rba-self-<id>" made Supabase return the
// already-subscribed channel and .on() then threw. Lifecycle: create → all .on() → subscribe → remove.
const RBA_TABLES = ["rba_user_settings", "rba_user_roles", "rba_role_permissions", "rba_roles", "rba_user_shops", "rba_user_role_shops"];
let shared: { userId: string; channel: ReturnType<typeof supabase.channel>; listeners: Set<() => void> } | null = null;

function acquireRbaChannel(userId: string, onChange: () => void) {
  if (shared && shared.userId !== userId) { supabase.removeChannel(shared.channel); shared = null; }
  if (!shared) {
    const listeners = new Set<() => void>();
    const fire = () => listeners.forEach((l) => l());
    let ch = supabase.channel(`rba-self-${userId}-${Math.random().toString(36).slice(2, 8)}`);
    for (const t of RBA_TABLES) ch = ch.on("postgres_changes" as any, { event: "*", schema: "public", table: t }, fire);
    ch.subscribe();
    shared = { userId, channel: ch, listeners };
  }
  const s = shared;
  s.listeners.add(onChange);
  return () => {
    s.listeners.delete(onChange);
    if (s.listeners.size === 0 && shared === s) { supabase.removeChannel(s.channel); shared = null; }
  };
}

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
      const uid = user!.id;
      const { data: st } = await db.from("rba_user_settings").select("enabled,access_disabled,all_shops").eq("user_id", uid).maybeSingle();
      if (!st?.enabled) return EMPTY;
      const [{ data: urs }, { data: us }, { data: rs }] = await Promise.all([
        db.from("rba_user_roles").select("role_id, rba_roles!inner(status)").eq("user_id", uid),
        db.from("rba_user_shops").select("shop_id").eq("user_id", uid),
        db.from("rba_user_role_shops").select("role_id,shop_id").eq("user_id", uid).eq("status", "active"),
      ]);
      const ids: string[] = (urs ?? []).filter((r: any) => r.rba_roles?.status === "active").map((r: any) => r.role_id);
      const perRole: Record<string, Set<string>> = {};
      if (ids.length) {
        const { data: rp } = await db.from("rba_role_permissions").select("role_id,permission_key").in("role_id", ids);
        for (const r of rp ?? []) (perRole[r.role_id] ??= new Set()).add(r.permission_key);
      }
      const disabled = !!st.access_disabled;
      const allShops = !!st.all_shops;
      const userShops = new Set<string>((us ?? []).map((r: any) => r.shop_id));
      const scope: Record<string, Set<string>> = {};
      for (const r of rs ?? []) (scope[r.role_id] ??= new Set()).add(r.shop_id);
      const keys = new Set<string>();
      if (!disabled) for (const id of ids) perRole[id]?.forEach((k) => keys.add(k));
      const shopIds = disabled ? [] : [...new Set([...userShops, ...Object.values(scope).flatMap((s) => [...s])])];
      const canShop = (key: string, shopId: string | null | undefined) => {
        if (disabled) return false;
        return ids.some((id) => {
          if (!perRole[id]?.has(key)) return false;
          if (!shopId) return true;
          const sc = scope[id];
          return sc && sc.size ? sc.has(shopId) : allShops || userShops.has(shopId);
        });
      };
      return { enabled: true, disabled, keys, allShops, shopIds, canShop };
    },
  });

  // Live updates: role/permission changes apply immediately.
  useEffect(() => {
    if (!user) return;
    return acquireRbaChannel(user.id, () => qc.invalidateQueries({ queryKey: ["rba-self", user.id] }));
  }, [user?.id, qc]);

  return { data: q.data, isLoading: q.isLoading && !!user };
}
