import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { computeAllowedPages, isReadOnlyRole, type PageKey } from "@/lib/page-access";
import { useRbaSelf, scopedCan, entryCan } from "@/hooks/use-rba";
import { ALL_PAGES } from "@/lib/page-access";
import { PAGE_VIEW_KEY } from "@/lib/rba/registry";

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
  primaryRoute: string;
  /** True when Rules By Ahsan controls this user. */
  rbaActive: boolean;
  /** Rules By Ahsan action check (always true when the old system applies). */
  can: (key: string) => boolean;
  /** Rules By Ahsan check for a specific shop / cashier (true when the old system applies). */
  canShop: (key: string, shopId?: string | null, cashierId?: string | null) => boolean;
  /** Own / assigned / all check on an existing shop entry (true when the old system applies). */
  canShopEntry: (verb: "view" | "edit" | "delete", e: any) => boolean;
};

export function useUserAccess(): UserAccess {
  const { user } = useAuth();
  const { data: rba, isLoading: rbaLoading } = useRbaSelf();


  const { data: roles = [], isLoading: rolesLoading } = useQuery({
    queryKey: ["my-roles", user?.id],
    enabled: !!user,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("user_roles").select("role").eq("user_id", user!.id);
      return (data ?? []).map((r: any) => String(r.role));
    },
  });

  const { data: grants = [], isLoading: grantsLoading } = useQuery({
    queryKey: ["my-page-grants", user?.id],
    enabled: !!user,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("user_page_access").select("page_key").eq("user_id", user!.id);
      return (data ?? []).map((r: any) => String(r.page_key));
    },
  });

  const { data: shopIds = [], isLoading: shopsLoading } = useQuery({
    queryKey: ["my-shop-access", user?.id],
    enabled: !!user,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("user_shop_access").select("shop_id").eq("user_id", user!.id);
      return (data ?? []).map((r: any) => String(r.shop_id));
    },
  });

  const { data: landingPage = null } = useQuery<string | null>({
    queryKey: ["my-landing-page", user?.id],
    enabled: !!user,
    staleTime: Infinity,
    gcTime: 30 * 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("profiles").select("landing_page").eq("id", user!.id).maybeSingle();
      return (data?.landing_page as string | null) ?? null;
    },
  });

  // Purchaser Management: page opens only when the backend says so (admin, RBA key or active assignment).
  const { data: pmView = false, isLoading: pmLoading } = useQuery({
    queryKey: ["pm-access", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("pm_my_access");
      return Array.isArray(data?.keys) && data.keys.includes("view");
    },
  });

  const isSuperAdmin = roles.includes("super_admin");
  // Treat super_admin as admin everywhere (existing has_role('admin') checks already apply
  // to anyone with the admin row, and super_admins also keep their admin row from the migration).
  const isAdmin = isSuperAdmin || roles.includes("admin");
  // Rules By Ahsan: when switched on for this (non-admin) user, page access comes only from it.
  const rbaActive = !!rba?.enabled && !isAdmin;
  // Rules By Ahsan users: a page opens only when its "View page" permission is granted (default deny).
  const legacyAllowed = computeAllowedPages(roles, grants);
  const allowedBase: PageKey[] = rbaActive
    ? ALL_PAGES.map((p) => p.key).filter((k) => { const vk = PAGE_VIEW_KEY[k]; return !!vk && rba!.keys.has(vk); })
    : legacyAllowed;
  const allowed: PageKey[] = [
    ...allowedBase.filter((k) => k !== "purchaser-management"),
    ...(pmView ? (["purchaser-management"] as PageKey[]) : []),
  ];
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
  const explicitLanding =
    landingPage && allowed.includes(landingPage as PageKey) ? `/${landingPage}` : null;

  // Role-based default home. Never send a user to a page they can't access —
  // that produces the "Access Denied" flash right after login. Each branch
  // only fires if the target page is actually in `allowed`.
  const roleHome: string | null =
    isSalesman && allowed.includes("salesman") ? "/salesman"
    : isCashier && allowed.includes("shop") ? "/shop"
    : (isDeliveryman || isSalesDelivery) && allowed.includes("store-admin") ? "/store-admin"
    : (isPurchaser || isVerifier) && allowed.includes("finance-workflow") ? "/finance-workflow"
    : isAccountant && allowed.includes("finance-workflow") ? "/finance-workflow"
    : (isAdmin || isManager) && allowed.includes("summary") ? "/summary"
    : null;

  const primaryRoute =
    explicitLanding
    ?? roleHome
    ?? (allowed.includes("summary") ? "/summary" : null)
    ?? (allowed.includes("finance-workflow") ? "/finance-workflow" : null)
    ?? (allowed[0] ? `/${allowed[0]}` : "/no-access");

  return {
    roles,
    isSuperAdmin, isAdmin, isManager, isAccountant,
    isCashier, isPurchaser, isVerifier, isDeliveryman, isSalesDelivery, isSalesman, isViewer,
    isReadOnly,
    canVerify, canAddPurchase, canAddCashIn, canHandover,
    allowed,
    shopIds: effShopIds, hasAllShops, canAccessShop,
    loading: !user || rolesLoading || grantsLoading || shopsLoading || rbaLoading || pmLoading,
    hasPage: (k) => (k === "purchaser-management" ? pmView : isAdmin || allowed.includes(k)),
    rbaActive,
    can: (key: string) => !rbaActive || rba!.keys.has(key),
    canShop: (key: string, shopId?: string | null, cashierId?: string | null) =>
      !rbaActive || scopedCan(rba!.assignments, key, shopId ?? null, cashierId),
    canShopEntry: (verb, e) => !rbaActive || (!!e && entryCan(rba!.assignments, user?.id, String(e.entry_type), verb, e)),
    primaryRoute,
  };
}
