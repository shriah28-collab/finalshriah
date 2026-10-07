import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function assertManager(context: any) {
  const { data, error } = await context.supabase.rpc("rba_can_manage");
  if (error) throw new Error(error.message);
  if (!data) throw new Error("You don't have permission to perform this action.");
}

/** Creates a login account controlled by Rules By Ahsan (uses the same login scheme as Team & Access). */
export const createRbaUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    full_name: z.string().trim().min(1).max(120),
    mobile: z.string().trim().max(32).optional().or(z.literal("")),
    email: z.string().trim().email().max(255).optional().or(z.literal("")),
    username: z.string().trim().min(2).max(60).regex(/^[a-zA-Z0-9._-]+$/).optional().or(z.literal("")),
    password: z.string().min(6).max(128),
    avatar_url: z.string().url().max(1000).optional().or(z.literal("")),
    active: z.boolean(),
    shop_ids: z.array(z.string().uuid()).max(50),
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
    const { error: sErr } = await (supabaseAdmin as any).from("rba_user_settings")
      .upsert({ user_id: id, enabled: true, access_disabled: false, updated_by: context.userId, updated_at: new Date().toISOString() });
    if (sErr) await fail(sErr.message);
    if (data.shop_ids.length) {
      const { error: shErr } = await (supabaseAdmin as any).from("rba_user_shops")
        .insert(data.shop_ids.map((shop_id) => ({ user_id: id, shop_id, assigned_by: context.userId })));
      if (shErr) await fail(shErr.message);
    }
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
    if (adm?.length) throw new Error("Admin accounts are managed in Team & Access");
    const { error } = await (supabaseAdmin as any).from("profiles")
      .update({ full_name: data.full_name, mobile: data.mobile || null, is_disabled: !data.active }).eq("id", data.user_id);
    if (error) throw new Error(error.message);
    const { error: bErr } = await supabaseAdmin.auth.admin.updateUserById(data.user_id, { ban_duration: data.active ? "none" : "876000h" } as any);
    if (bErr) throw new Error(bErr.message);
    if (data.new_password) {
      const { error: pErr } = await (supabaseAdmin as any).rpc("set_erp_user_password", { _user_id: data.user_id, _password: data.new_password });
      if (pErr) throw new Error(pErr.message);
    }
    return { ok: true };
  });
