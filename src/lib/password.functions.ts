import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const APP_URL = "https://shriah.shop";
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

/** Login page: sends a reset link to the account's email. Always answers the same, so nobody can probe which accounts exist. */
export const requestPasswordReset = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ identifier: z.string().trim().min(1).max(255) }).parse(i))
  .handler(async ({ data }) => {
    const d = await db();
    const id = data.identifier;
    const digits = id.replace(/\D/g, "");
    const { data: rows } = await d.from("profiles").select("email,mobile,username,is_disabled").or(`email.ilike.${id.replace(/[,()]/g, "")},username.ilike.${id.replace(/[,()]/g, "")}`).limit(1);
    let row = rows?.[0];
    if (!row && digits.length >= 7) {
      const { data: byMobile } = await d.from("profiles").select("email,mobile,is_disabled").limit(500);
      row = (byMobile ?? []).find((p: any) => String(p.mobile ?? "").replace(/\D/g, "") === digits);
    }
    if (row?.email && !row.is_disabled) {
      await d.auth.resetPasswordForEmail(row.email, { redirectTo: `${APP_URL}/reset-password` }).catch(() => {});
    }
    return { ok: true as const };
  });

/** The reset link signs the person in for a moment; this saves the new password, only within an hour of a reset request. */
export const setPasswordAfterReset = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ password: PASSWORD }).parse(i))
  .handler(async ({ context, data }) => {
    const d = await db();
    const { data: u } = await d.auth.admin.getUserById(context.userId);
    const sent = u?.user?.recovery_sent_at ? new Date(u.user.recovery_sent_at).getTime() : 0;
    if (!sent || Date.now() - sent > 60 * 60 * 1000) throw new Error("This reset link has expired. Request a new one.");
    await setPassword(context.userId, data.password);
    return { ok: true as const };
  });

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
    return { ok: true as const };
  });

/** Super Admin sets a new password for any account (including their own). */
export const adminSetPassword = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i: unknown) => z.object({ userId: z.string().uuid(), password: PASSWORD }).parse(i))
  .handler(async ({ context, data }) => {
    if (!(await isSuper(context.userId))) throw new Error("Only a Super Admin can do this");
    await setPassword(data.userId, data.password, context.userId);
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
