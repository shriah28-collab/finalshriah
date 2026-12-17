import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { readBoot, writeBoot } from "@/lib/boot-cache";

export type RbaAssignment = { id: string; roleId: string; roleName: string; allShops: boolean; keys: Set<string>; shopIds: string[]; cashierIds: string[]; scope: "specific" | "all_view" | "hide" };
/** Current user's Rules By Ahsan state. `enabled` = Rules By Ahsan controls this user. */
export type RbaSelf = { enabled: boolean; keys: Set<string>; shopIds: string[]; allShops: boolean; assignments: RbaAssignment[] };
const EMPTY: RbaSelf = { enabled: false, keys: new Set(), shopIds: [], allShops: false, assignments: [] };

export function parseAccess(raw: any): RbaSelf {
  if (!raw?.controlled) return EMPTY;
  const assignments: RbaAssignment[] = (raw.assignments ?? []).map((a: any) => ({
    id: a.id, roleId: a.role_id, roleName: a.role_name, allShops: !!a.all_shops,
    // All Shop Hide: the assignment gives no shop visibility at all.
    keys: new Set<string>((a.keys ?? []).filter((k: string) => a.shop_scope !== "hide" || !k.startsWith("shop."))), shopIds: a.shop_ids ?? [], cashierIds: a.cashier_ids ?? [],
    scope: a.shop_scope ?? (a.all_shops ? "all_view" : "specific"),
  }));
  const keys = new Set<string>(assignments.flatMap((a) => [...a.keys]));
  const shopAssign = assignments.filter((a) => [...a.keys].some((k) => k.startsWith("shop.")));
  return {
    enabled: true, keys, assignments,
    allShops: shopAssign.some((a) => a.allShops),
    shopIds: [...new Set(shopAssign.flatMap((a) => a.shopIds))],
  };
}

export function useRbaSelf() {
  const { user } = useAuth();
  const q = useQuery<RbaSelf>({
    queryKey: ["rba-self", user?.id],
    enabled: !!user,
    // Fresh for 60 s: every component that reads access used to trigger its own refetch
    // (3+ identical calls per page). Admin changes still show up within a minute or on
    // the explicit invalidate in the Rules By Ahsan screens.
    staleTime: 60_000,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    retry: 3,
    initialData: () => { const raw = readBoot<unknown>("rba", user?.id); return raw === undefined ? undefined : parseAccess(raw); },
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const ask = async () => {
        const { data, error } = await (supabase as any).rpc("rba_access_of", { _uid: user!.id });
        if (error) throw error;
        return data;
      };
      let data = await ask();
      // Empty access right after waking the app is usually a stale login token — renew once and ask again.
      const raw = readBoot<unknown>("rba", user?.id);
      const knew = raw !== undefined && parseAccess(raw).keys.size > 0;
      if (knew && parseAccess(data).keys.size === 0) {
        await supabase.auth.refreshSession().catch(() => null);
        data = await ask();
      }
      writeBoot("rba", user?.id, data);
      return parseAccess(data);
    },
  });
  return { data: q.data, isLoading: (q.isLoading || (q.isError && !q.data)) && !!user };
}

/** Scoped check: does any assignment grant `key` inside this shop (and cashier, if given)? */
export function scopedCan(a: RbaAssignment[], key: string, shopId?: string | null, cashierId?: string | null) {
  return a.some((x) => x.keys.has(key)
    && (shopId === undefined || (!!shopId && (x.allShops || x.shopIds.includes(shopId))))
    && (cashierId === undefined || !x.cashierIds.length || (!!cashierId && x.cashierIds.includes(cashierId))));
}

/** Own / assigned-cashier / all-shop check for an existing shop entry. */
export function entryCan(a: RbaAssignment[], uid: string | undefined, section: string, verb: "view" | "edit" | "delete", e: { shop_id: string; cashier_id?: string | null; created_by?: string | null }) {
  return a.some((x) => (x.allShops || x.shopIds.includes(e.shop_id)) && (
    x.keys.has(`shop.${section}.${verb}_all`)
    || (x.keys.has(`shop.${section}.${verb}_own`) && !!uid && e.created_by === uid)
    || (x.keys.has(`shop.${section}.${verb}_assigned`) && !!e.cashier_id && (!x.cashierIds.length || x.cashierIds.includes(e.cashier_id)))
  ));
}
