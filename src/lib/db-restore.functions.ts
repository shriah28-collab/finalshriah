import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BUCKET = "db-backups";
const source = z.object({ source: z.enum(["drive", "storage"]), ref: z.string().min(1).max(200) });

async function assertSuper(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin");
  if (!data?.length) throw new Error("Only a Super Admin can restore data");
  return supabaseAdmin as any;
}

const driveEnv = () => ({ GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN: process.env.GDRIVE_REFRESH_TOKEN });

/** Reads a backup file (Google Drive file id, or a name in the private bucket) into { created_at, tables }. */
async function readBackup(admin: any, src: { source: "drive" | "storage"; ref: string }) {
  let gz: ArrayBuffer;
  if (src.source === "drive") {
    const { downloadFile } = await import("./gdrive.server");
    gz = await downloadFile(driveEnv(), src.ref);
  } else {
    if (!/^[\w.\-]+\.json\.gz$/.test(src.ref)) throw new Error("Bad file name");
    const { data, error } = await admin.storage.from(BUCKET).download(src.ref);
    if (error || !data) throw new Error(error?.message ?? "Could not read the backup file");
    gz = await data.arrayBuffer();
  }
  const text = await new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream("gzip"))).text();
  const j = JSON.parse(text) as { created_at?: string; tables?: Record<string, unknown> };
  if (!j || typeof j.tables !== "object") throw new Error("This is not a valid backup file");
  return j as { created_at?: string; tables: Record<string, unknown> };
}

/** What a backup file holds, next to what the database holds now (Super Admin). */
export const previewRestore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => source.parse(i))
  .handler(async ({ data, context }) => {
    const admin = await assertSuper(context.userId);
    const b = await readBackup(admin, data);
    const names = Object.keys(b.tables).filter((t) => !t.startsWith("__") && Array.isArray(b.tables[t]));
    const { data: cur, error } = await admin.rpc("restore_candidates", { _tables: names });
    if (error) throw new Error(error.message);
    const current = (cur ?? {}) as Record<string, number>;
    return {
      created_at: b.created_at ?? null,
      tables: Object.keys(current).map((t) => ({ name: t, rows: (b.tables[t] as unknown[]).length, current: Number(current[t] ?? 0) })).filter((t) => t.rows > 0 || t.current > 0),
    };
  });

/** Puts the chosen tables back from a backup file (Super Admin). A safety copy of today's data is saved first. */
export const runRestore = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => source.extend({
    tables: z.array(z.string().regex(/^[a-z0-9_]+$/)).min(1).max(300),
    replace: z.boolean(),
    confirm: z.string(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await assertSuper(context.userId);
    if (data.confirm.trim() !== "RESTORE") throw new Error("Type RESTORE to confirm");
    const b = await readBackup(admin, data);

    // Safety copy of what is in the database right now, so this restore can itself be undone.
    let safetyCopy: string | null = null;
    try {
      const { runBackup } = await import("./backup.server");
      const fileName = `before-restore-${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;
      await runBackup({ SUPABASE_URL: process.env.SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY!, ...driveEnv() }, { fileName });
      safetyCopy = fileName;
    } catch (e: any) {
      throw new Error(`Safety copy failed, nothing was restored: ${e?.message ?? e}`);
    }

    const payload: Record<string, unknown> = {};
    for (const t of data.tables) if (Array.isArray(b.tables[t])) payload[t] = b.tables[t];
    const tables = Object.keys(payload);
    if (!tables.length) throw new Error("None of the chosen tables are in this backup file");
    const { data: counts, error } = await admin.rpc("restore_tables", { _data: payload, _tables: tables, _replace: data.replace });
    if (error) throw new Error(error.message);

    try {
      await admin.from("app_operation_audit").insert({
        module: "data-restore", action: "restore_tables", status: "success", user_id: context.userId,
        details: { file: data.ref, replace: data.replace, tables, counts, safetyCopy },
      });
    } catch { /* audit is best effort */ }
    return { counts: counts as Record<string, number>, safetyCopy };
  });
