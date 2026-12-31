import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const PASSWORD = z.string().min(6, "Password must be at least 6 characters").max(128);

async function db() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as any;
}
async function isSuper(userId: string) {
  const d = await db();
  const { data } = await d.from("user_roles").select("role").eq("user_id", userId);
  return (data ?? []).some((r: any) => r.role === "super_admin");
}
async function setPassword(userId: string, password: string, by?: string) {
  const d = await db();
  const { error } = await d.rpc("set_erp_user_password", { _user_id: userId, _password: password });
  if (error) throw new Error("Could not save the new password");
  // Encrypted copy so a Super Admin can see the current password later (best effort).
  try { await d.rpc("pwcopy_store", { _user: userId, _password: password, _by: by ?? userId }); } catch { /* ignore */ }
}

/** Signed-in person changes their own password (current one required). */
export const changeMyPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ current: z.string().min(1).max(128), password: PASSWORD }).parse(i))
  .handler(async ({ context, data }) => {
    const d = await db();
    const { data: prof } = await d.from("profiles").select("email").eq("id", context.userId).maybeSingle();
    if (!prof?.email) throw new Error("Account not found");
    const { data: match } = await d.rpc("verify_erp_login", { _identifier: prof.email, _password: data.current });
    if (!Array.isArray(match) || !match[0]?.email) throw new Error("Current password is wrong");
    await setPassword(context.userId, data.password);
    // Sign out every other device; the one in use stays signed in.
    const token = (getRequest()?.headers.get("authorization") ?? "").replace(/^Bearer /, "");
    const { error } = await d.auth.admin.signOut(token, "others");
    if (error) throw new Error("Saved, but old devices could not be signed out");
    return { ok: true as const };
  });

/** Super Admin sets a new password for any account (including their own). */
export const adminSetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid(), password: PASSWORD }).parse(i))
  .handler(async ({ context, data }) => {
    if (!(await isSuper(context.userId))) throw new Error("Only a Super Admin can do this");
    await setPassword(data.userId, data.password, context.userId);
    if (data.userId !== context.userId) {
      const { error } = await (await db()).rpc("erp_revoke_sessions", { _user_id: data.userId });
      if (error) throw new Error("Saved, but old devices could not be signed out");
    }
    return { ok: true as const };
  });

/** Super Admin: shows the password last set in the app for an account (encrypted copy). */
export const revealUserPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid() }).parse(i))
  .handler(async ({ context, data }) => {
    if (!(await isSuper(context.userId))) throw new Error("Only a Super Admin can do this");
    const d = await db();
    const { data: pw, error } = await d.rpc("pwcopy_reveal", { _user: data.userId });
    if (error) throw new Error("Could not read the password");
    try { await d.from("app_operation_audit").insert({ module: "login-security", action: "reveal_password", status: "success", user_id: context.userId, details: { target: data.userId } }); } catch { /* best effort */ }
    return { password: (pw as string | null) ?? null };
  });
