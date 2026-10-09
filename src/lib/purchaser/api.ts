import { pmEffective } from "@/lib/rba/registry";
// Purchaser Management — Step 1 data access. Every read/write is re-checked by RLS + triggers (pm_has).
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const sb = supabase as any;

export type PmResp = "purchaser" | "manager" | "verifier";
export const RESP_LABEL: Record<PmResp, string> = { purchaser: "Purchaser", manager: "Manager / Cash Provider", verifier: "Verifier" };

export type PmPay = "cash" | "bank" | "due";
/** typed_create: Rules By Ahsan Cash/Bank/Due creation governs this user; entry_shops = allowed shops per payment type (role Shop-wise Entry Access). */
export type PmAccess = { is_admin: boolean; responsibilities: PmResp[]; keys: string[]; typed_create: boolean; entry_shops: Record<PmPay, string[]>; verify_shops: string[]; review_shops: string[] };
export type PmCompany = { id: string; name: string; code: string | null; phone: string | null; description: string | null; is_active: boolean; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null };
export type PmUser = { id: string; full_name: string | null; username: string | null; email: string | null; is_disabled: boolean };
export type PmShop = { id: string; name: string };
export type PmAssignment = { id: string; user_id: string; responsibility: PmResp; is_active: boolean; notes: string | null; created_at: string; updated_at: string; created_by: string | null; updated_by: string | null; shop_ids: string[] };
export type PmMapping = { id: string; purchaser_user_id: string; other_user_id: string; is_active: boolean };
export type PmSettings = {
  accounting_mode: string; business_timezone: string; opening_balance_zero: boolean; purchaser_confirmation_required: boolean;
  manager_return_confirmation_required: boolean; entry_verification_required: boolean; daily_reconciliation_required: boolean; final_lock_required: boolean;
};

export const PM_KEYS = ["pm"] as const;

export function usePmAccess() {
  return useQuery<PmAccess>({
    queryKey: ["pm", "access"],
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("pm_my_access");
      if (error) throw error;
      const raw: string[] = data?.keys ?? [];
      // Dependency rule: a feature key only counts when its tab's View key is also granted (Admin keeps everything).
      const keys = data?.is_admin ? raw : [...pmEffective(raw, true)];
      const es = data?.entry_shops ?? {};
      return { is_admin: !!data?.is_admin, responsibilities: data?.responsibilities ?? [], keys, typed_create: !!data?.typed_create,
        entry_shops: { cash: es.cash ?? [], bank: es.bank ?? [], due: es.due ?? [] }, verify_shops: data?.verify_shops ?? [], review_shops: data?.review_shops ?? [] };
    },
  });
}

export function useCompanies(enabled = true) {
  return useQuery<PmCompany[]>({
    queryKey: ["pm", "companies"], enabled, staleTime: 0, refetchOnMount: "always", refetchOnWindowFocus: true, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("purchaser_companies").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePmUsers(enabled = true) {
  return useQuery<PmUser[]>({
    queryKey: ["pm", "users"], enabled, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("pm_list_users");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function usePmShops(enabled = true) {
  return useQuery<PmShop[]>({
    queryKey: ["pm", "shops"], enabled, staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("pm_list_shops");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useAssignments(enabled = true) {
  return useQuery<{ assignments: PmAssignment[]; managers: PmMapping[]; verifiers: PmMapping[] }>({
    queryKey: ["pm", "assignments"], enabled,
    queryFn: async () => {
      const [a, s, m, v] = await Promise.all([
        sb.from("purchaser_assignments").select("*").order("created_at", { ascending: false }),
        sb.from("purchaser_assignment_shops").select("assignment_id,shop_id"),
        sb.from("purchaser_manager_mappings").select("id,purchaser_user_id,manager_user_id,is_active"),
        sb.from("purchaser_verifier_mappings").select("id,purchaser_user_id,verifier_user_id,is_active"),
      ]);
      for (const r of [a, s, m, v]) if (r.error) throw r.error;
      const shopsBy = new Map<string, string[]>();
      for (const r of s.data ?? []) shopsBy.set(r.assignment_id, [...(shopsBy.get(r.assignment_id) ?? []), r.shop_id]);
      return {
        assignments: (a.data ?? []).map((x: any) => ({ ...x, shop_ids: shopsBy.get(x.id) ?? [] })),
        managers: (m.data ?? []).map((x: any) => ({ id: x.id, purchaser_user_id: x.purchaser_user_id, other_user_id: x.manager_user_id, is_active: x.is_active })),
        verifiers: (v.data ?? []).map((x: any) => ({ id: x.id, purchaser_user_id: x.purchaser_user_id, other_user_id: x.verifier_user_id, is_active: x.is_active })),
      };
    },
  });
}

export function usePmSettings(enabled = true) {
  return useQuery<PmSettings | null>({
    queryKey: ["pm", "settings"], enabled,
    queryFn: async () => {
      const { data, error } = await sb.from("purchaser_module_settings").select("*").eq("id", 1).maybeSingle();
      if (error) throw error;
      return data;
    },
  });
}

/** Shops the given user is authorized for under existing Team & Access shop rules. */
export async function fetchUserShopOk(userId: string, shopIds: string[]): Promise<Set<string>> {
  const res = await Promise.all(shopIds.map((s) => sb.rpc("pm_user_shop_ok", { _user: userId, _shop: s })));
  return new Set(shopIds.filter((_, i) => res[i].data === true));
}

export const userLabel = (u?: PmUser | null) => (u ? u.full_name || u.username || u.email || "Unnamed user" : "Unknown user");

/** Business date in the module timezone (Asia/Riyadh by default). */
export function businessDate(tz = "Asia/Riyadh") {
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "2-digit", month: "short", year: "numeric" }).format(new Date());
}

export function friendlyPmError(e: any): string {
  const m = String(e?.message ?? e ?? "");
  if (e?.code === "23505" || /duplicate key/i.test(m)) {
    if (/name/.test(m)) return "A company with this name already exists.";
    if (/code/.test(m)) return "A company with this code already exists.";
    return "An active record like this already exists.";
  }
  if (/row-level security|permission denied/i.test(m)) return "You are not allowed to do this.";
  return m || "Something went wrong";
}

/** Set active mappings for (purchaser, others) to exactly `want`, deactivating the rest (history kept). */
export async function syncMappings(table: "purchaser_manager_mappings" | "purchaser_verifier_mappings", col: "manager_user_id" | "verifier_user_id",
  current: PmMapping[], pairs: { purchaser: string; other: string }[], scope: (m: PmMapping) => boolean) {
  const active = current.filter((m) => m.is_active && scope(m));
  const key = (p: string, o: string) => `${p}|${o}`;
  const wantSet = new Set(pairs.map((p) => key(p.purchaser, p.other)));
  const haveSet = new Set(active.map((m) => key(m.purchaser_user_id, m.other_user_id)));
  for (const m of active) if (!wantSet.has(key(m.purchaser_user_id, m.other_user_id))) {
    const { error } = await sb.from(table).update({ is_active: false }).eq("id", m.id);
    if (error) throw error;
  }
  const add = pairs.filter((p) => !haveSet.has(key(p.purchaser, p.other)));
  if (add.length) {
    const { error } = await sb.from(table).insert(add.map((p) => ({ purchaser_user_id: p.purchaser, [col]: p.other })));
    if (error) throw error;
  }
}

export const pmSb = sb;
