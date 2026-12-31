import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { computeAllowedPages, isReadOnlyRole, type PageKey } from "@/lib/page-access";
import { useRbaSelf, scopedCan, entryCan } from "@/hooks/use-rba";
import { ALL_PAGES } from "@/lib/page-access";
import { PAGE_VIEW_KEY } from "@/lib/rba/registry";
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { permittedLanding } from '@/lib/global-preferences';
import { readBoot, writeBoot } from '@/lib/boot-cache';

export type UserAccess = {
  roles: string[];
  isSuperAdmin: boolean;
  isAdmin: boolean;
  isManager: boolean;
  isAccountant: boolean;
  isCashier: boolean;
  isPurchaser: boolean;
  isVerifier: boolean;
  isDeliveryman: boolean;
  isSalesDelivery: boolean;
  isSalesman: boolean;
  isViewer: boolean;
  isReadOnly: boolean;
  canVerify: boolean;
  canAddPurchase: boolean;
  canAddCashIn: boolean;
  canHandover: boolean;
  allowed: PageKey[];
  shopIds: string[];          // assigned shops (empty = no scoping list)
  hasAllShops: boolean;       // super_admin/admin/manager bypass shop filter
  canAccessShop: (shopId: string | null | undefined) => boolean;
  loading: boolean;
  hasPage: (key: PageKey) => boolean;
  /** The signed-in user's own landing page; null follows the global default. */
  myLandingPage: string | null;
  primaryRoute: string;
  /** True when Rules By Ahsan controls this user. */
  rbaActive: boolean;
  /** Rules By Ahsan action check (always true when the old system applies). */
  can: (key: string) => boolean;
  /** Strict check: admins, or a Rules By Ahsan user who was granted `key`. Never true by default. */
  has: (key: string) => boolean;
  /** Rules By Ahsan check for a specific shop / cashier (true when the old system applies). */
  canShop: (key: string, shopId?: string | null, cashierId?: string | null) => boolean;
  /** Own / assigned / all check on an existing shop entry (true when the old system applies). */
  canShopEntry: (verb: "view" | "edit" | "delete", e: any) => boolean;
};

export function useUserAccess(): UserAccess {
  const { user } = useAuth();
  const preferences = useGlobalPreferences();
  const { data: rba, isLoading: rbaLoading } = useRbaSelf();


  // One round trip for roles, page grants, shop access and landing page
  // (was 4 separate queries on every app load).
  type Basics = { roles: string[]; grants: string[]; shopIds: string[]; landingPage: string | null };
  const { data: basics, isLoading: basicsLoading } = useQuery<Basics>({
    queryKey: ["my-access-basics", user?.id],
    enabled: !!user,
    staleTime: 5 * 60_000,
    gcTime: 30 * 60_000,
    // Last known access opens the app at once; the live copy replaces it a moment later.
    initialData: () => readBoot<Basics>("access", user?.id),
    initialDataUpdatedAt: 0,
    queryFn: async () => {
      const load = async (): Promise<Basics> => {
      const { data, error } = await (supabase as any).rpc("my_access_basics");
      if (!error && data) {
        return {
          roles: (data.roles ?? []).map(String),
          grants: (data.grants ?? []).map(String),
          shopIds: (data.shop_ids ?? []).map(String),
          landingPage: (data.landing_page as string | null) ?? null,
        };
      }
      // Fallback: the original separate queries, in case the function is unavailable.
      const [r, g, sh, pr] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user!.id),
        (supabase as any).from("user_page_access").select("page_key").eq("user_id", user!.id),
        supabase.from("user_shop_access").select("shop_id").eq("user_id", user!.id),
        (supabase as any).from("profiles").select("landing_page").eq("id", user!.id).maybeSingle(),
      ]);
      // A failed read (e.g. the login token is being renewed after the app was asleep) must not
      // look like "no access" — throw so the last known access stays on screen and React Query retries.
      const failed = r.error || g.error || sh.error || pr.error;
      if (failed) throw failed;
      return {
        roles: (r.data ?? []).map((x: any) => String(x.role)),
        grants: (g.data ?? []).map((x: any) => String(x.page_key)),
        shopIds: (sh.data ?? []).map((x: any) => String(x.shop_id)),
        landingPage: (pr.data?.landing_page as string | null) ?? null,
      };
      };
      let out = await load();
      // Empty answer while this device knew real access before: usually a stale token right after
      // waking up. Renew the session once and ask again before believing it.
      const known = readBoot<Basics>("access", user?.id);
      if (!out.roles.length && !out.grants.length && known && (known.roles.length || known.grants.length)) {
        await supabase.auth.refreshSession().catch(() => null);
        out = await load();
        if (!out.roles.length && !out.grants.length) {
          await new Promise((ok) => setTimeout(ok, 1500));
          out = await load();
        }
      }
      writeBoot("access", user?.id, out);
      return out;
    },
  });
  const roles = basics?.roles ?? [];
  const grants = basics?.grants ?? [];
  const shopIds = basics?.shopIds ?? [];
  const landingPage = basics?.landingPage ?? null;
  const rolesLoading = basicsLoading;
  const grantsLoading = false;
  const shopsLoading = false;

  const isSuperAdmin = roles.includes("super_admin");
  // Treat super_admin as admin everywhere (existing has_role('admin') checks already apply
  // to anyone with the admin row, and super_admins also keep their admin row from the migration).
  const isAdmin = isSuperAdmin || roles.includes("admin");
  // Rules By Ahsan: when switched on for this (non-admin) user, page access comes only from it.
  const rbaActive = !!rba?.enabled && !isAdmin;
  // Rules By Ahsan users: a page opens only when its "View page" permission is granted (default deny).
  const legacyAllowed = computeAllowedPages(roles, grants);
  const allowedBase: PageKey[] = rbaActive
    ? ALL_PAGES.map((p) => p.key).filter((k) => {
        const vk = PAGE_VIEW_KEY[k];
        // Wholesale → Sale Return opens the same page, so its own view key is enough.
        return (!!vk && rba!.keys.has(vk)) || (k === "sales-return" && rba!.keys.has("wholesale.sale_return.view"));
      })
    : legacyAllowed;
  const allowed: PageKey[] = allowedBase;
  const isManager = roles.includes("manager");
  const isAccountant = roles.includes("accountant");
  const isCashier = roles.includes("cashier");
  const isPurchaser = roles.includes("purchaser");
  const isVerifier = roles.includes("verifier");
  const isDeliveryman = roles.includes("deliveryman");
  const isSalesDelivery = roles.includes("sales_delivery");
  const isSalesman = roles.includes("salesman");
  const isViewer = roles.includes("viewer");
  const isReadOnly = isReadOnlyRole(roles);
  const canVerify = isAdmin || isManager || isAccountant || isVerifier;
  const canAddPurchase = isAdmin || isManager || isPurchaser;
  const canAddCashIn = isAdmin || isManager || isAccountant;
  const canHandover = isAdmin || isManager || isAccountant || isPurchaser;
  const hasAllShops = rbaActive ? !!rba!.allShops : (isAdmin || isManager);
  const effShopIds = rbaActive ? rba!.shopIds : shopIds;

  const canAccessShop = (sid: string | null | undefined) => {
    if (rbaActive) return !!sid && (rba!.allShops || effShopIds.includes(sid));
    if (hasAllShops) return true;
    if (!sid) return true; // warehouse-level / unscoped
    return effShopIds.includes(sid);
  };

  // Per-role home landing.
  // Per-user explicit landing page (set by admin) wins over per-role default.
  const explicitLanding = permittedLanding(landingPage, preferences.general.landingPage, allowed);

  // Role-based default home. Never send a user to a page they can't access —
  // that produces the "Access Denied" flash right after login. Each branch
  // only fires if the target page is actually in `allowed`.
  const roleHome: string | null =
    isCashier && allowed.includes("shop") ? "/shop"
    : (isDeliveryman || isSalesDelivery) && allowed.includes("store-admin") ? "/store-admin"
    : (isAdmin || isManager) && allowed.includes("summary") ? "/summary"
    : null;

  const primaryRoute =
    explicitLanding
    ?? roleHome
    ?? (allowed.includes("summary") ? "/summary" : null)
    ?? (allowed[0] ? `/${allowed[0]}` : "/no-access");

  return {
    roles,
    isSuperAdmin, isAdmin, isManager, isAccountant,
    isCashier, isPurchaser, isVerifier, isDeliveryman, isSalesDelivery, isSalesman, isViewer,
    isReadOnly,
    canVerify, canAddPurchase, canAddCashIn, canHandover,
    allowed,
    shopIds: effShopIds, hasAllShops, canAccessShop,
    loading: !user || rolesLoading || grantsLoading || shopsLoading || rbaLoading || preferences.loading,
    hasPage: (k) => (isAdmin || allowed.includes(k)),
    rbaActive,
    can: (key: string) => !rbaActive || rba!.keys.has(key),
    has: (key: string) => isAdmin || (rbaActive && rba!.keys.has(key)),
    canShop: (key: string, shopId?: string | null, cashierId?: string | null) =>
      !rbaActive || scopedCan(rba!.assignments, key, shopId ?? null, cashierId),
    canShopEntry: (verb, e) => !rbaActive || (!!e && entryCan(rba!.assignments, user?.id, String(e.entry_type), verb, e)),
    primaryRoute,
    myLandingPage: landingPage,
  };
}
