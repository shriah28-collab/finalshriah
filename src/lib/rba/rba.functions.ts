import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertManager(context: any) {
  const { data, error } = await context.supabase.rpc("rba_can_manage");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You don't have permission to perform this action.");
}

/** Creates a login account controlled by Rules By Ahsan (custom login scheme). */
export const createRbaUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    full_name: z.string().trim().min(1).max(120),
    mobile: z.string().trim().max(32).optional().or(z.literal("")),
    email: z.string().trim().email().max(255).optional().or(z.literal("")),
    username: z.string().trim().min(2).max(60).regex(/^[a-zA-Z0-9._-]+$/).optional().or(z.literal("")),
    password: z.string().min(6).max(128),
    avatar_url: z.string().url().max(1000).regex(/^https?:\/\//i, "Use a web address").optional().or(z.literal("")),
    active: z.boolean(),
  }).refine((d) => !!(d.email || d.username || d.mobile), { message: "Enter a mobile number, email or username" }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const username = data.username || null;
    const mobile = data.mobile || null;
    const realEmail = data.email ? data.email.toLowerCase() : null;
    const handle = (username || (mobile ? mobile.replace(/\D/g, "") : ""))?.toLowerCase();
    const authEmail = realEmail || (handle ? `${handle}@users.local` : null);
    if (!authEmail) throw new Error("Enter a mobile number, email or username");

    const { data: created, error } = await supabaseAdmin.auth.admin.createUser({
      email: authEmail,
      password: `Erp-${crypto.randomUUID()}-Session!9`,
      email_confirm: true,
      user_metadata: { full_name: data.full_name, username, mobile },
    });
    if (error) throw new Error(error.message.includes("already") ? "A user with this email, mobile or username already exists" : error.message);
    const id = created.user!.id;
    const fail = async (msg: string) => { await supabaseAdmin.auth.admin.deleteUser(id); throw new Error(msg); };

    // Profile row is created by the signup trigger; update it (no duplicate).
    const { error: pErr } = await (supabaseAdmin as any).from("profiles").upsert({
      id, email: authEmail, full_name: data.full_name, username, mobile,
      avatar_url: data.avatar_url || null, is_disabled: !data.active,
    });
    if (pErr) await fail(pErr.message);
    const { error: pwErr } = await (supabaseAdmin as any).rpc("set_erp_user_password", { _user_id: id, _password: data.password });
    if (pwErr) await fail(pwErr.message);
    if (!data.active) await supabaseAdmin.auth.admin.updateUserById(id, { ban_duration: "876000h" } as any);
    return { id };
  });

/** Edit a non-admin user's basic info and account status. */
export const updateRbaUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    user_id: z.string().uuid(),
    full_name: z.string().trim().min(1).max(120),
    mobile: z.string().trim().max(32).optional().or(z.literal("")),
    active: z.boolean(),
    new_password: z.string().min(6).max(128).optional().or(z.literal("")),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: adm } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user_id).in("role", ["admin", "super_admin"]);
    if (adm?.length) throw new Error("Manager and Super Admin accounts are changed from the account level menu");
    const { error } = await (supabaseAdmin as any).from("profiles")
      .update({ full_name: data.full_name, mobile: data.mobile || null, is_disabled: !data.active }).eq("id", data.user_id);
    if (error) throw new Error(error.message);
    const { error: bErr } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, { ban_duration: data.active ? "none" : "876000h" } as any);
    if (bErr) throw new Error(bErr.message);
    if (data.new_password) {
      const { error: pErr } = await (supabaseAdmin as any).rpc("set_erp_user_password", { _user_id: data.user_id, _password: data.new_password });
      if (pErr) throw new Error(pErr.message);
    }
    if ((data.new_password || !data.active) && data.user_id !== context.userId) {
      const { error: sErr } = await (supabaseAdmin as any).rpc("erp_revoke_sessions", { _user_id: data.user_id });
      if (sErr) throw new Error("Saved, but old devices could not be signed out");
    }
    return { ok: true };
  });

/**
 * Account level: Super Admin (everything), Manager (everything except Super Admin accounts) or Staff (roles from Rules By Ahsan).
 * Only a Super Admin can change levels. Manager = the existing `admin` login role; Super Admin = `super_admin` + `admin`.
 */
export const setAccountLevel = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ user_id: z.string().uuid(), level: z.enum(["staff", "manager", "super_admin"]) }).parse(i))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: mine } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId).eq("role", "super_admin");
    if (!mine?.length) throw new Error("Only a Super Admin can change account levels");
    if (data.user_id === context.userId && data.level !== "super_admin") throw new Error("You cannot lower your own level");
    const { error: dErr } = await supabaseAdmin.from("user_roles").delete().eq("user_id", data.user_id).in("role", ["super_admin", "admin", "manager"] as any);
    if (dErr) throw new Error(dErr.message);
    const roles = data.level === "super_admin" ? ["super_admin", "admin"] : data.level === "manager" ? ["admin"] : [];
    if (roles.length) {
      const { error } = await supabaseAdmin.from("user_roles").insert(roles.map((role) => ({ user_id: data.user_id, role })) as any);
      if (error) throw new Error(error.message);
    } else {
      await (supabaseAdmin as any).rpc("rba_assign_basic", { _uid: data.user_id });
    }
    await (supabaseAdmin as any).from("rba_audit_logs").insert({ actor_user_id: context.userId, target_user_id: data.user_id, action_type: "account_level_changed", new_value: { level: data.level } });
    return { ok: true };
  });

/** Permanently deletes a login account. Managers can delete staff only; a Super Admin can delete anyone except themselves. */
export const deleteRbaUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ user_id: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    await assertManager(context);
    if (data.user_id === context.userId) throw new Error("You cannot delete your own account");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: mine } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", context.userId).eq("role", "super_admin");
    const { data: target } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", data.user_id).in("role", ["admin", "super_admin"]);
    if (target?.length && !mine?.length) throw new Error("Only a Super Admin can delete a Manager or Super Admin");
    const { data: gone } = await supabaseAdmin.from("profiles").select("username,full_name,email").eq("id", data.user_id).maybeSingle();
    const { error } = await supabaseAdmin.auth.admin.deleteUser(data.user_id);
    if (error) throw new Error(error.message);
    await (supabaseAdmin as any).from("rba_audit_logs").insert({ actor_user_id: context.userId, target_user_id: null, action_type: "account_deleted", new_value: { user_id: data.user_id, ...(gone ?? {}) } });
    return { ok: true };
  });
