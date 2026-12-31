// Employee Login Account — create/link/manage an employee's sign-in from the Employee page.
// Uses the existing auth + ERP password system; access comes only from Rules By Ahsan roles.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const USERNAME = z.string().trim().toLowerCase().min(2).max(60).regex(/^[a-z0-9._-]+$/, "Use letters, numbers, dot, dash or underscore");
const PASSWORD = z.string().min(6, "Password must be at least 6 characters").max(128);

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}

async function assertAdmin(context: any) {
  const { data, error } = await context.supabase.from("user_roles").select("role").eq("user_id", context.userId);
  if (error) throw new Error(error.message);
  const roles = (data ?? []).map((r: any) => String(r.role));
  if (!roles.includes("admin") && !roles.includes("super_admin")) throw new Error("Admins only");
}

/** Manager (`admin`) and Super Admin accounts are changed only by a Super Admin, or by the person themselves. */
async function assertCanChangeAccount(db: any, context: any, userId: string) {
  if (userId === context.userId) return;
  const { data, error } = await db.from("user_roles").select("user_id,role").in("user_id", [userId, context.userId]).in("role", ["admin", "super_admin"]);
  if (error) throw new Error(error.message);
  const rows = (data ?? []) as { user_id: string; role: string }[];
  if (!rows.some((r) => r.user_id === userId)) return;
  if (!rows.some((r) => r.user_id === context.userId && r.role === "super_admin")) throw new Error("Only a Super Admin can change a Manager or Super Admin account");
}

/** Ends every signed-in device of the account. */
async function signOutEverywhere(db: any, userId: string) {
  const { error } = await db.rpc("erp_revoke_sessions", { _user_id: userId });
  if (error) throw new Error("Saved, but old devices could not be signed out");
}

async function getEmployee(db: any, id: string) {
  const { data, error } = await db.from("employees").select("id,name,mobile,user_id").eq("id", id).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Employee not found");
  return data as { id: string; name: string; mobile: string | null; user_id: string | null };
}

const LABELS: Record<string, string> = {
  login_created: "Login Account Created", login_username_changed: "Username Changed",
  login_password_reset: "Password Reset", login_enabled: "Login Enabled", login_disabled: "Login Disabled",
  login_linked: "Existing Login Linked", employee_activated: "Employee Activated", employee_inactivated: "Employee Inactivated", login_unlinked: "Login Unlinked",
};

async function log(db: any, actor: string, target: string | null, action: string, emp: { id: string; name: string }, extra: Record<string, unknown> = {}) {
  await db.from("rba_audit_logs").insert({
    actor_user_id: actor, target_user_id: target, action_type: action,
    new_value: { employee_id: emp.id, employee_name: emp.name, ...extra },
  });
  // Also surface in the app Activity Log (never includes passwords).
  await db.from("entity_history").insert({
    entity_type: "employee_login", entity_id: emp.id, action: "update", changed_by: actor,
    changes: { event: LABELS[action] ?? action, employee: emp.name, ...extra },
  });
}

async function usernameTaken(db: any, username: string, exceptUserId?: string | null) {
  const { data } = await db.from("profiles").select("id").ilike("username", username).limit(5);
  if ((data ?? []).some((r: any) => r.id !== exceptUserId)) return true;
  const { data: em } = await db.from("profiles").select("id").ilike("email", `${username}@users.local`).limit(5);
  return (em ?? []).some((r: any) => r.id !== exceptUserId);
}

export const checkLoginUsername = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ username: USERNAME, except_user_id: z.string().uuid().nullable().optional() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    return { available: !(await usernameTaken(await admin(), data.username, data.except_user_id)) };
  });

export const getEmployeeLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ user_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const { data: p } = await db.from("profiles").select("id,full_name,email,username,is_disabled").eq("id", data.user_id).maybeSingle();
    const { data: au } = await db.auth.admin.getUserById(data.user_id);
    const u = au?.user;
    if (!p && !u) return { exists: false as const };
    return {
      exists: true as const,
      username: (p?.username as string | null) ?? null,
      email: (p?.email as string | null) ?? u?.email ?? null,
      full_name: (p?.full_name as string | null) ?? null,
      disabled: !!p?.is_disabled || !!(u as any)?.banned_until && new Date((u as any).banned_until) > new Date(),
      last_sign_in_at: u?.last_sign_in_at ?? null,
    };
  });

export const listUnlinkedLogins = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context);
    const db = await admin();
    const { data: profiles } = await db.from("profiles").select("id,full_name,email,username").order("full_name");
    const { data: emps } = await db.from("employees").select("user_id").not("user_id", "is", null);
    const linked = new Set((emps ?? []).map((e: any) => e.user_id));
    return { users: (profiles ?? []).filter((p: any) => !linked.has(p.id)) as { id: string; full_name: string | null; email: string | null; username: string | null }[] };
  });

export const createEmployeeLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    employee_id: z.string().uuid(), username: USERNAME, password: PASSWORD,
    roles: z.array(z.object({
      role_id: z.string().uuid(),
      scope: z.enum(["specific", "all_view", "hide"]),
      shop_ids: z.array(z.string().uuid()).max(100).default([]),
    })).max(30).default([]),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (emp.user_id) throw new Error("This employee already has a login account");
    if (await usernameTaken(db, data.username)) throw new Error("This username is already taken");

    const email = `${data.username}@users.local`;
    const { data: created, error } = await db.auth.admin.createUser({
      email, password: `Erp-${crypto.randomUUID()}-Session!9`, email_confirm: true,
      user_metadata: { full_name: emp.name, username: data.username },
    });
    if (error) throw new Error(/registered|exists/i.test(error.message) ? "This username is already taken" : error.message);
    const uid = created.user!.id;
    try {
      const { error: pe } = await db.from("profiles").upsert({ id: uid, email, full_name: emp.name, username: data.username, is_disabled: false });
      if (pe) throw new Error(pe.message);
      const { error: pwe } = await db.rpc("set_erp_user_password", { _user_id: uid, _password: data.password });
      if (pwe) throw new Error(pwe.message);
      // Baseline legacy role only; real access comes from Rules By Ahsan role assignments.
      const { data: hasRole } = await db.from("user_roles").select("role").eq("user_id", uid).limit(1);
      if (!hasRole?.length) await db.from("user_roles").insert({ user_id: uid, role: "staff" });
      const { error: le } = await db.from("employees").update({ user_id: uid }).eq("id", emp.id);
      if (le) throw new Error(le.message);
      // Same role picked more than once → one assignment (unique user+role); merge shops.
      const merged = new Map<string, (typeof data.roles)[number]>();
      for (const r of data.roles) {
        const prev = merged.get(r.role_id);
        if (!prev) { merged.set(r.role_id, { ...r, shop_ids: [...r.shop_ids] }); continue; }
        const rank = { hide: 0, specific: 1, all_view: 2 } as const;
        if (rank[r.scope] > rank[prev.scope]) prev.scope = r.scope;
        prev.shop_ids = [...new Set([...prev.shop_ids, ...r.shop_ids])];
      }
      for (const r of merged.values()) {
        // A DB trigger already gives every new profile the "Basic" role, so upsert instead of insert.
        const { data: ur, error: re } = await db.from("rba_user_roles").upsert({
          user_id: uid, role_id: r.role_id, status: "active", all_shops: r.scope === "all_view", shop_scope: r.scope, assigned_by: context.userId,
        }, { onConflict: "user_id,role_id" }).select("id").single();
        if (re) throw new Error(`Role assignment failed: ${re.message}`);
        const ids = r.scope === "specific" ? [...new Set(r.shop_ids)] : [];
        await db.from("rba_role_shop_scope").delete().eq("user_role_id", ur.id);
        if (ids.length) {
          const { error: se } = await db.from("rba_role_shop_scope").insert(ids.map((shop_id) => ({ user_role_id: ur.id, shop_id })));
          if (se) throw new Error(`Shop scope failed: ${se.message}`);
        }
      }
    } catch (e) {
      await db.from("employees").update({ user_id: null }).eq("id", emp.id);
      await db.from("rba_user_roles").delete().eq("user_id", uid);
      await db.auth.admin.deleteUser(uid);
      throw e;
    }
    await log(db, context.userId, uid, "login_created", emp, { username: data.username, roles: data.roles.length });
    return { user_id: uid };
  });

export const linkEmployeeLogin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ employee_id: z.string().uuid(), user_id: z.string().uuid().nullable() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (emp.user_id) await assertCanChangeAccount(db, context, emp.user_id);
    if (data.user_id) {
      await assertCanChangeAccount(db, context, data.user_id);
      const { data: other } = await db.from("employees").select("id").eq("user_id", data.user_id).neq("id", emp.id).limit(1);
      if (other?.length) throw new Error("That login is already linked to another employee");
    }
    const { error } = await db.from("employees").update({ user_id: data.user_id }).eq("id", emp.id);
    if (error) throw new Error(error.message);
    if (data.user_id) await log(db, context.userId, data.user_id, "login_linked", emp);
    else if (emp.user_id) await log(db, context.userId, emp.user_id, "login_unlinked", emp);
    return { ok: true };
  });

export const changeEmployeeUsername = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ employee_id: z.string().uuid(), username: USERNAME }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (!emp.user_id) throw new Error("No login account");
    await assertCanChangeAccount(db, context, emp.user_id);
    if (await usernameTaken(db, data.username, emp.user_id)) throw new Error("This username is already taken");
    const { data: p } = await db.from("profiles").select("username,email").eq("id", emp.user_id).maybeSingle();
    const upd: any = { username: data.username };
    if (!p?.email || /@users\.local$/i.test(p.email)) {
      const email = `${data.username}@users.local`;
      const { error } = await db.auth.admin.updateUserById(emp.user_id, { email, email_confirm: true });
      if (error) throw new Error(error.message);
      upd.email = email;
    }
    const { error } = await db.from("profiles").update(upd).eq("id", emp.user_id);
    if (error) throw new Error(error.message);
    await log(db, context.userId, emp.user_id, "login_username_changed", emp, { from: p?.username ?? null, to: data.username });
    return { ok: true };
  });

export const resetEmployeePassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ employee_id: z.string().uuid(), password: PASSWORD }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (!emp.user_id) throw new Error("No login account");
    await assertCanChangeAccount(db, context, emp.user_id);
    const { error: ae } = await db.auth.admin.updateUserById(emp.user_id, { password: `Erp-${crypto.randomUUID()}-Session!9` });
    if (ae) throw new Error(ae.message);
    const { error } = await db.rpc("set_erp_user_password", { _user_id: emp.user_id, _password: data.password });
    if (error) throw new Error(error.message);
    await log(db, context.userId, emp.user_id, "login_password_reset", emp);
    if (emp.user_id !== context.userId) await signOutEverywhere(db, emp.user_id);
    return { ok: true };
  });

export const setEmployeeLoginDisabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ employee_id: z.string().uuid(), disabled: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (!emp.user_id) throw new Error("No login account");
    if (emp.user_id === context.userId && data.disabled) throw new Error("You cannot disable your own login");
    await assertCanChangeAccount(db, context, emp.user_id);
    const { data: st } = await db.from("employees").select("status").eq("id", emp.id).single();
    if (!data.disabled && st?.status === "inactive") throw new Error("Activate the employee first — inactive employees cannot log in");
    const { error } = await db.auth.admin.updateUserById(emp.user_id, { ban_duration: data.disabled ? "876000h" : "none" });
    if (error) throw new Error(error.message);
    const { error: pe } = await db.from("profiles").update({ is_disabled: data.disabled }).eq("id", emp.user_id);
    if (pe) throw new Error(pe.message);
    await log(db, context.userId, emp.user_id, data.disabled ? "login_disabled" : "login_enabled", emp);
    if (data.disabled) await signOutEverywhere(db, emp.user_id);
    return { ok: true };
  });

/** Employee lifecycle: Inactive = archived + login blocked (auth ban). Nothing is deleted. */
export const setEmployeeStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ employee_id: z.string().uuid(), active: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertAdmin(context);
    const db = await admin();
    const emp = await getEmployee(db, data.employee_id);
    if (emp.user_id) {
      if (emp.user_id === context.userId && !data.active) throw new Error("You cannot make yourself inactive");
      await assertCanChangeAccount(db, context, emp.user_id);
    }
    const { data: prev } = await db.from("employees").select("status").eq("id", emp.id).single();
    const { error } = await db.from("employees").update({ status: data.active ? "active" : "inactive" }).eq("id", emp.id);
    if (error) throw new Error(error.message);
    if (emp.user_id) {
      const { data: p } = await db.from("profiles").select("is_disabled").eq("id", emp.user_id).maybeSingle();
      // Inactive: ban (no new sign-in). Active: lift ban unless login itself is disabled.
      const ban = !data.active ? "876000h" : p?.is_disabled ? null : "none";
      if (ban) {
        const { error: be } = await db.auth.admin.updateUserById(emp.user_id, { ban_duration: ban });
        if (be) throw new Error(be.message);
      }
    }
    await log(db, context.userId, emp.user_id, data.active ? "employee_activated" : "employee_inactivated", emp,
      { from: prev?.status ?? null, to: data.active ? "active" : "inactive" });
    if (emp.user_id && !data.active) await signOutEverywhere(db, emp.user_id);
    return { ok: true };
  });
