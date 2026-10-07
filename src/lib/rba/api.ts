import { supabase } from "@/integrations/supabase/client";
import { ALL_PERMISSION_KEYS, RBA_TREE, permKey } from "./registry";

const db = supabase as any;

export type RbaRole = {
  id: string; name: string; description: string | null; icon: string; color: string;
  status: "active" | "disabled"; created_at: string; updated_at: string;
};
export type RbaUser = {
  id: string; name: string; email: string | null; phone: string | null; avatar: string | null;
  isAdmin: boolean; enabled: boolean; disabled: boolean; roleIds: string[];
  accountDisabled: boolean; employeeId: string | null; designation: string | null; notes: string | null;
  allShops: boolean; shopIds: string[];
  /** role_id -> shop ids (absent = role applies to all the user's shops). */
  roleScopes: Record<string, string[]>;
};
export type RbaShop = { id: string; name: string };
export type RbaData = {
  roles: RbaRole[];
  rolePerms: Record<string, Set<string>>;
  users: RbaUser[];
  shops: RbaShop[];
};

function chk<T>(r: { data: T; error: any }): T { if (r.error) throw r.error; return r.data; }

export async function loadRbaData(): Promise<RbaData> {
  const [roles, rp, ur, st, profiles, oldRoles, shops, us, urs] = await Promise.all([
    db.from("rba_roles").select("*").order("name"),
    db.from("rba_role_permissions").select("role_id,permission_key"),
    db.from("rba_user_roles").select("user_id,role_id"),
    db.from("rba_user_settings").select("*"),
    db.from("profiles").select("*"),
    db.from("user_roles").select("user_id,role"),
    db.from("shops").select("id,name").order("name"),
    db.from("rba_user_shops").select("user_id,shop_id"),
    db.from("rba_user_role_shops").select("user_id,role_id,shop_id").eq("status", "active"),
  ]);
  const shopsBy: Record<string, string[]> = {};
  for (const r of chk<any[]>(us) ?? []) (shopsBy[r.user_id] ??= []).push(r.shop_id);
  const scopes: Record<string, Record<string, string[]>> = {};
  for (const r of chk<any[]>(urs) ?? []) ((scopes[r.user_id] ??= {})[r.role_id] ??= []).push(r.shop_id);
  const rolePerms: Record<string, Set<string>> = {};
  for (const r of chk<any[]>(rp) ?? []) (rolePerms[r.role_id] ??= new Set()).add(r.permission_key);
  const byUser: Record<string, string[]> = {};
  for (const r of chk<any[]>(ur) ?? []) (byUser[r.user_id] ??= []).push(r.role_id);
  const settings: Record<string, any> = {};
  for (const s of chk<any[]>(st) ?? []) settings[s.user_id] = s;
  const admins = new Set((oldRoles.data ?? []).filter((r: any) => r.role === "admin" || r.role === "super_admin").map((r: any) => r.user_id));
  const users: RbaUser[] = (chk<any[]>(profiles) ?? []).map((p) => ({
    id: p.id,
    name: p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : p.id.slice(0, 6)),
    email: p.email ?? null, phone: p.mobile ?? null, avatar: p.avatar_url ?? null,
    isAdmin: admins.has(p.id),
    enabled: !!settings[p.id]?.enabled, disabled: !!settings[p.id]?.access_disabled,
    roleIds: byUser[p.id] ?? [],
    accountDisabled: !!p.is_disabled, employeeId: p.employee_id ?? null,
    designation: settings[p.id]?.designation ?? null, notes: settings[p.id]?.notes ?? null,
    allShops: !!settings[p.id]?.all_shops, shopIds: shopsBy[p.id] ?? [], roleScopes: scopes[p.id] ?? {},
  })).sort((a, b) => a.name.localeCompare(b.name));
  return { roles: chk<RbaRole[]>(roles) ?? [], rolePerms, users, shops: chk<RbaShop[]>(shops) ?? [] };
}

export async function log(entry: { action_type: string; target_user_id?: string | null; role_id?: string | null; role_name?: string | null; old_value?: any; new_value?: any }) {
  await db.from("rba_audit_logs").insert(entry);
}

/** Keep the permissions table in sync with the code registry (new features appear automatically). */
export async function syncRegistry() {
  const rows = RBA_TREE.flatMap((m) => m.sections.flatMap((s) => s.actions.map((a) => ({
    permission_key: permKey(m.key, s.key, a), module: m.label, section: s.label, feature: s.label, action: a,
  }))));
  await db.from("rba_permissions").upsert(rows, { onConflict: "permission_key" });
}

export async function saveRole(input: { id?: string; name: string; description: string; icon: string; color: string; status: string; perms: Set<string> }, prev?: { role?: RbaRole; perms?: Set<string> }) {
  const payload = { name: input.name.trim(), description: input.description.trim() || null, icon: input.icon, color: input.color, status: input.status, updated_at: new Date().toISOString() };
  let id = input.id;
  if (id) chk(await db.from("rba_roles").update(payload).eq("id", id).select().single());
  else {
    const { data: u } = await supabase.auth.getUser();
    const r = chk<any>(await db.from("rba_roles").insert({ ...payload, created_by: u.user?.id }).select().single());
    id = r.id;
  }
  const before = prev?.perms ?? new Set<string>();
  const valid = new Set(ALL_PERMISSION_KEYS);
  const added = [...input.perms].filter((k) => !before.has(k) && valid.has(k));
  const removed = [...before].filter((k) => !input.perms.has(k));
  if (removed.length) chk(await db.from("rba_role_permissions").delete().eq("role_id", id).in("permission_key", removed));
  if (added.length) chk(await db.from("rba_role_permissions").insert(added.map((k) => ({ role_id: id, permission_key: k }))));
  if (!input.id) await log({ action_type: "role_created", role_id: id, role_name: payload.name, new_value: { ...payload, permissions: added.length } });
  else {
    const p = prev?.role;
    if (p && (p.name !== payload.name || p.description !== payload.description || p.icon !== payload.icon || p.color !== payload.color))
      await log({ action_type: "role_edited", role_id: id, role_name: payload.name, old_value: { name: p.name, description: p.description }, new_value: { name: payload.name, description: payload.description } });
    if (p && p.status !== payload.status)
      await log({ action_type: payload.status === "active" ? "role_enabled" : "role_disabled", role_id: id, role_name: payload.name, old_value: p.status, new_value: payload.status });
  }
  if (input.id && added.length) await log({ action_type: "permission_added", role_id: id, role_name: payload.name, old_value: "Denied", new_value: { allowed: added } });
  if (removed.length) await log({ action_type: "permission_removed", role_id: id, role_name: payload.name, old_value: { allowed: removed }, new_value: "Denied" });
  return id!;
}

export async function setRoleStatus(role: RbaRole, status: "active" | "disabled") {
  chk(await db.from("rba_roles").update({ status, updated_at: new Date().toISOString() }).eq("id", role.id).select().single());
  await log({ action_type: status === "active" ? "role_enabled" : "role_disabled", role_id: role.id, role_name: role.name, old_value: role.status, new_value: status });
}

export async function deleteRole(role: RbaRole, userCount: number) {
  await log({ action_type: "role_deleted", role_id: role.id, role_name: role.name, old_value: { name: role.name, users: userCount }, new_value: null });
  chk(await db.from("rba_roles").delete().eq("id", role.id));
}

export async function setUserRoles(userId: string, next: string[], current: string[], roles: RbaRole[]) {
  const { data: u } = await supabase.auth.getUser();
  const add = next.filter((r) => !current.includes(r));
  const rem = current.filter((r) => !next.includes(r));
  if (rem.length) chk(await db.from("rba_user_roles").delete().eq("user_id", userId).in("role_id", rem));
  if (add.length) chk(await db.from("rba_user_roles").insert(add.map((role_id) => ({ user_id: userId, role_id, assigned_by: u.user?.id }))));
  const name = (id: string) => roles.find((r) => r.id === id)?.name ?? id;
  if (add.length > 1) await log({ action_type: "multiple_roles_assigned", target_user_id: userId, new_value: add.map(name) });
  else for (const r of add) await log({ action_type: "user_assigned", target_user_id: userId, role_id: r, role_name: name(r) });
  for (const r of rem) await log({ action_type: "user_removed", target_user_id: userId, role_id: r, role_name: name(r) });
}

export async function assignUsersToRole(role: RbaRole, add: string[], remove: string[]) {
  const { data: u } = await supabase.auth.getUser();
  if (remove.length) chk(await db.from("rba_user_roles").delete().eq("role_id", role.id).in("user_id", remove));
  if (add.length) chk(await db.from("rba_user_roles").upsert(add.map((user_id) => ({ user_id, role_id: role.id, assigned_by: u.user?.id })), { onConflict: "user_id,role_id" }));
  for (const id of add) await log({ action_type: "user_assigned", target_user_id: id, role_id: role.id, role_name: role.name });
  for (const id of remove) await log({ action_type: "user_removed", target_user_id: id, role_id: role.id, role_name: role.name });
}

export async function setUserFlags(user: RbaUser, flags: { enabled?: boolean; access_disabled?: boolean }) {
  const { data: u } = await supabase.auth.getUser();
  const next = { enabled: flags.enabled ?? user.enabled, access_disabled: flags.access_disabled ?? user.disabled };
  chk(await db.from("rba_user_settings").upsert({ user_id: user.id, ...next, updated_by: u.user?.id, updated_at: new Date().toISOString() }).select().single());
  await log({ action_type: "access_changed", target_user_id: user.id, old_value: { controlled: user.enabled, disabled: user.disabled }, new_value: { controlled: next.enabled, disabled: next.access_disabled } });
}

export async function loadLogs(filter?: { userId?: string; roleId?: string }) {
  let q = db.from("rba_audit_logs").select("*").order("created_at", { ascending: false }).limit(300);
  if (filter?.userId) q = q.eq("target_user_id", filter.userId);
  if (filter?.roleId) q = q.eq("role_id", filter.roleId);
  return chk<any[]>(await q) ?? [];
}

/** Effective permissions with the granting roles (union of active roles). */
export function effective(user: RbaUser, data: RbaData): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (user.disabled) return out;
  for (const rid of user.roleIds) {
    const r = data.roles.find((x) => x.id === rid);
    if (!r || r.status !== "active") continue;
    for (const k of data.rolePerms[rid] ?? []) out.set(k, [...(out.get(k) ?? []), r.name]);
  }
  return out;
}

export async function setUserShops(user: RbaUser, next: string[], allShops: boolean, shops: RbaShop[]) {
  const { data: u } = await supabase.auth.getUser();
  const add = next.filter((x) => !user.shopIds.includes(x));
  const rem = user.shopIds.filter((x) => !next.includes(x));
  if (rem.length) chk(await db.from("rba_user_shops").delete().eq("user_id", user.id).in("shop_id", rem));
  if (add.length) chk(await db.from("rba_user_shops").insert(add.map((shop_id) => ({ user_id: user.id, shop_id, assigned_by: u.user?.id }))));
  if (allShops !== user.allShops)
    chk(await db.from("rba_user_settings").upsert({ user_id: user.id, enabled: user.enabled, access_disabled: user.disabled, all_shops: allShops, updated_by: u.user?.id }).select().single());
  const nm = (id: string) => shops.find((s) => s.id === id)?.name ?? id;
  for (const id of add) await log({ action_type: "shop_assigned", target_user_id: user.id, new_value: nm(id) });
  for (const id of rem) await log({ action_type: "shop_removed", target_user_id: user.id, old_value: nm(id) });
  if (allShops !== user.allShops) await log({ action_type: "access_changed", target_user_id: user.id, old_value: { all_shops: user.allShops }, new_value: { all_shops: allShops } });
}

/** Set which shops one role applies to for a user. Empty = all of the user's shops. */
export async function setRoleScope(user: RbaUser, role: RbaRole, shopIds: string[], shops: RbaShop[]) {
  const { data: u } = await supabase.auth.getUser();
  chk(await db.from("rba_user_role_shops").delete().eq("user_id", user.id).eq("role_id", role.id));
  if (shopIds.length) chk(await db.from("rba_user_role_shops").insert(shopIds.map((shop_id) => ({ user_id: user.id, role_id: role.id, shop_id, assigned_by: u.user?.id }))));
  const nm = (id: string) => shops.find((s) => s.id === id)?.name ?? id;
  await log({ action_type: "role_scope_changed", target_user_id: user.id, role_id: role.id, role_name: role.name,
    old_value: (user.roleScopes[role.id] ?? []).map(nm).join(", ") || "All assigned shops", new_value: shopIds.map(nm).join(", ") || "All assigned shops" });
}

/** Shops a user may open (mirrors rba_shop_ok). */
export function userShops(user: RbaUser, data: RbaData): RbaShop[] {
  if (user.allShops) return data.shops;
  const ids = new Set([...user.shopIds, ...Object.values(user.roleScopes).flat()]);
  return data.shops.filter((s) => ids.has(s.id));
}

/** Effective permissions in one shop (mirrors rba_allows_shop). */
export function effectiveForShop(user: RbaUser, data: RbaData, shopId: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  if (user.disabled) return out;
  const inUserShops = user.allShops || user.shopIds.includes(shopId);
  for (const rid of user.roleIds) {
    const r = data.roles.find((x) => x.id === rid);
    if (!r || r.status !== "active") continue;
    const sc = user.roleScopes[rid];
    if (sc && sc.length ? !sc.includes(shopId) : !inUserShops) continue;
    for (const k of data.rolePerms[rid] ?? []) out.set(k, [...(out.get(k) ?? []), r.name]);
  }
  return out;
}
