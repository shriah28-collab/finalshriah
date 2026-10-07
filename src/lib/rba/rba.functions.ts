// Rules By Ahsan — privileged user operations (server only). Callers must be Admin / Super Admin.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertManager(context: any) {
  const { data, error } = await context.supabase.rpc("rba_can_manage");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("Permission denied: only Admins can manage Rules By Ahsan users");
}

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}

async function isProtected(sb: any, userId: string) {
  const { data } = await sb.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: any) => r.role === "admin" || r.role === "super_admin");
}

const CreateInput = z.object({
  full_name: z.string().trim().min(1).max(120),
  mobile: z.string().trim().max(32).optional().or(z.literal("")),
  email: z.string().trim().email().max(255).optional().or(z.literal("")),
  username: z.string().trim().max(60).regex(/^[a-zA-Z0-9._-]*$/).optional().or(z.literal("")),
  password: z.string().min(6).max(128),
  avatar_url: z.string().url().max(1000).optional().or(z.literal("")),
  active: z.boolean().default(true),
  employee_id: z.string().trim().max(60).optional().or(z.literal("")),
  designation: z.string().trim().max(120).optional().or(z.literal("")),
  notes: z.string().trim().max(1000).optional().or(z.literal("")),
  all_shops: z.boolean().default(false),
  shop_ids: z.array(z.string().uuid()).max(100).default([]),
  role_ids: z.array(z.string().uuid()).max(100).default([]),
  /** Optional per-role shop scope: role_id -> shop ids. */
  role_scopes: z.record(z.string().uuid(), z.array(z.string().uuid()).max(100)).default({}),
}).refine((d) => !!(d.email || d.username || d.mobile), { message: "Provide email, username or mobile" });

export const rbaCreateUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => CreateInput.parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    if (!data.all_shops && data.shop_ids.length === 0 && Object.values(data.role_scopes).every((s) => !s.length))
      throw new Error("Assign at least one shop");
    const sb = await admin();
    const username = data.username || null;
    const mobile = data.mobile || null;
    const realEmail = (data.email || "").toLowerCase() || null;
    const handle = (username || (mobile ? mobile.replace(/\D/g, "") : null))?.toLowerCase() ?? null;
    const authEmail = realEmail || (handle ? `${handle}@users.local` : null);
    if (!authEmail) throw new Error("Could not derive a login for this user");

    const { data: created, error } = await sb.auth.admin.createUser({
      email: authEmail,
      password: `Erp-${crypto.randomUUID()}-Session!9`,
      email_confirm: true,
      user_metadata: { full_name: data.full_name, username, mobile },
    });
    if (error) throw new Error(error.message);
    const id = created.user!.id as string;

    // Existing profile row is created by the signup trigger — update it, never duplicate.
    await sb.from("profiles").upsert({
      id, email: authEmail, full_name: data.full_name, username, mobile,
      avatar_url: data.avatar_url || null, employee_id: data.employee_id || null, is_disabled: !data.active,
    });
    await sb.rpc("set_erp_user_password", { _user_id: id, _password: data.password });
    if (!data.active) await sb.auth.admin.updateUserById(id, { ban_duration: "876000h" });

    await sb.from("rba_user_settings").upsert({
      user_id: id, enabled: true, access_disabled: false, all_shops: data.all_shops,
      designation: data.designation || null, notes: data.notes || null, updated_by: context.userId,
    });
    if (data.shop_ids.length)
      await sb.from("rba_user_shops").insert(data.shop_ids.map((shop_id) => ({ user_id: id, shop_id, assigned_by: context.userId })));
    if (data.role_ids.length)
      await sb.from("rba_user_roles").insert(data.role_ids.map((role_id) => ({ user_id: id, role_id, assigned_by: context.userId })));
    const scopeRows = Object.entries(data.role_scopes).flatMap(([role_id, shops]) =>
      data.role_ids.includes(role_id) ? shops.map((shop_id) => ({ user_id: id, role_id, shop_id, assigned_by: context.userId })) : []);
    if (scopeRows.length) await sb.from("rba_user_role_shops").insert(scopeRows);

    await sb.from("rba_audit_logs").insert({
      actor_user_id: context.userId, target_user_id: id, action_type: "user_created",
      new_value: { name: data.full_name, shops: data.all_shops ? "All shops" : data.shop_ids.length, roles: data.role_ids.length },
    });
    return { id };
  });

export const rbaResetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ user_id: z.string().uuid(), password: z.string().min(6).max(128) }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    const sb = await admin();
    if (await isProtected(sb, data.user_id)) throw new Error("Admin accounts are managed in the old Roles & Permissions page");
    await sb.auth.admin.updateUserById(data.user_id, { password: `Erp-${crypto.randomUUID()}-Session!9` });
    await sb.rpc("set_erp_user_password", { _user_id: data.user_id, _password: data.password });
    await sb.from("rba_audit_logs").insert({ actor_user_id: context.userId, target_user_id: data.user_id, action_type: "password_reset" });
    return { ok: true };
  });

export const rbaSetUserDisabled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ user_id: z.string().uuid(), disabled: z.boolean() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    if (data.user_id === context.userId) throw new Error("You cannot disable your own account");
    const sb = await admin();
    if (await isProtected(sb, data.user_id)) throw new Error("Admin accounts cannot be disabled here");
    const { error } = await sb.auth.admin.updateUserById(data.user_id, { ban_duration: data.disabled ? "876000h" : "none" });
    if (error) throw new Error(error.message);
    await sb.from("profiles").update({ is_disabled: data.disabled }).eq("id", data.user_id);
    await sb.from("rba_audit_logs").insert({ actor_user_id: context.userId, target_user_id: data.user_id, action_type: data.disabled ? "user_disabled" : "user_enabled" });
    return { ok: true };
  });

export const rbaUpdateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    user_id: z.string().uuid(),
    full_name: z.string().trim().min(1).max(120),
    mobile: z.string().trim().max(32).optional().or(z.literal("")),
    avatar_url: z.string().url().max(1000).optional().or(z.literal("")),
    employee_id: z.string().trim().max(60).optional().or(z.literal("")),
    designation: z.string().trim().max(120).optional().or(z.literal("")),
    notes: z.string().trim().max(1000).optional().or(z.literal("")),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    const sb = await admin();
    await sb.from("profiles").update({
      full_name: data.full_name, mobile: data.mobile || null, avatar_url: data.avatar_url || null, employee_id: data.employee_id || null,
    }).eq("id", data.user_id);
    await sb.from("rba_user_settings").upsert({ user_id: data.user_id, designation: data.designation || null, notes: data.notes || null, updated_by: context.userId }, { onConflict: "user_id" });
    await sb.from("rba_audit_logs").insert({ actor_user_id: context.userId, target_user_id: data.user_id, action_type: "user_edited", new_value: { name: data.full_name } });
    return { ok: true };
  });
