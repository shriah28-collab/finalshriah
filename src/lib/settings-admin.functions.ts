import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BUCKET = "db-backups";

async function assertAdmin(userId: string, superOnly = false) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId);
  const roles = (data ?? []).map((r: any) => r.role);
  const ok = superOnly ? roles.includes("super_admin") : roles.includes("admin") || roles.includes("super_admin");
  if (!ok) throw new Error(superOnly ? "Only a Super Admin can do this" : "Administrator access required");
  return supabaseAdmin as any;
}

/** Storage Usage: database size, biggest tables and file storage per bucket. */
export const getStorageUsage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);
    const { data, error } = await admin.rpc("settings_storage_report");
    if (error) throw new Error(error.message);
    return data as {
      db_bytes: number;
      tables: { name: string; bytes: number; rows: number }[];
      buckets: { name: string; files: number; bytes: number }[];
    };
  });

/** Backup: history of runs + where the files are (Google Drive when connected, otherwise Supabase). */
export const getBackupStatus = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);
    const runs = await admin.from("backup_runs").select("id,run_at,status,file_name,bytes,tables_count,rows_count,error").order("run_at", { ascending: false }).limit(15);
    const files = await admin.storage.from(BUCKET).list("", { limit: 100, sortBy: { column: "created_at", order: "desc" } });
    const { driveConfigured, ensureFolder, listFiles } = await import("./gdrive.server");
    const env = { GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN: process.env.GDRIVE_REFRESH_TOKEN };
    const drive: { configured: boolean; folderUrl: string | null; error: string | null; files: { id: string; name: string; bytes: number; created_at: string; url: string | null }[] } = { configured: driveConfigured(env), folderUrl: null, error: null, files: [] };
    if (drive.configured) {
      try {
        const folder = await ensureFolder(env);
        drive.folderUrl = `https://drive.google.com/drive/folders/${folder}`;
        drive.files = (await listFiles(env, folder)).slice(0, 60).map((f) => ({ id: f.id, name: f.name, bytes: f.size, created_at: f.createdTime, url: f.webViewLink ?? null }));
      } catch (e: any) { drive.error = String(e?.message ?? e); }
    }
    return {
      runs: (runs.data ?? []) as any[],
      files: ((files.data ?? []) as any[]).filter((f) => f.name?.endsWith(".json.gz")).map((f) => ({ name: f.name as string, bytes: Number(f.metadata?.size ?? 0), created_at: String(f.created_at ?? "") })),
      drive,
    };
  });

/** Make a backup right now (Super Admin). */
export const createBackupNow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await assertAdmin(context.userId, true);
    const { runBackup } = await import("./backup.server");
    const stamp = new Date().toISOString().replace(/[:.]/g, "-");
    const res = await runBackup({ SUPABASE_URL: process.env.SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY!, GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN: process.env.GDRIVE_REFRESH_TOKEN }, { fileName: `manual-${stamp}.json.gz` });
    return res;
  });

/** Short-lived download link for a stored backup (Super Admin). */
export const getBackupDownloadUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ name: z.string().regex(/^[\w.\-]+\.json\.gz$/) }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId, true);
    const { data: signed, error } = await admin.storage.from(BUCKET).createSignedUrl(data.name, 300, { download: data.name });
    if (error || !signed?.signedUrl) throw new Error(error?.message ?? "Could not create download link");
    return { url: signed.signedUrl as string };
  });

/** Login Security: who signed in, on which device, failed attempts. */
export const getLoginSecurity = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertAdmin(context.userId);
    const { data, error } = await admin.rpc("settings_security_users");
    if (error) throw new Error(error.message);
    return { me: context.userId, users: (data ?? []) as any[] };
  });

/** Sign a user out of every device (Super Admin). */
export const forceLogoutUser = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ userId: z.string().uuid() }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await assertAdmin(context.userId, true);
    const { data: n, error } = await admin.rpc("settings_force_logout", { _user: data.userId });
    if (error) throw new Error(error.message);
    try {
      await admin.from("app_operation_audit").insert({ module: "login-security", action: "force_logout", status: "success", user_id: context.userId, details: { target: data.userId, sessions: n } });
    } catch { /* audit is best effort */ }
    return { sessions: Number(n ?? 0) };
  });
