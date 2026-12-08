import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { CONFIRM_PHRASE, SHOPS_KEY, WIPE_GROUPS, tablesForGroups } from "./data-wipe";

async function assertSuperAdmin(userId: string) {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", userId).eq("role", "super_admin");
  if (!data?.length) throw new Error("Only a Super Admin can delete data");
  return supabaseAdmin;
}

/** Record counts per data group (Super Admin only). */
export const getWipeCounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const admin = await assertSuperAdmin(context.userId);
    const all = [...new Set([...WIPE_GROUPS.flatMap((g) => g.tables), "shops", "cashiers"])];
    const { data, error } = await (admin as any).rpc("wipe_counts", { _tables: all });
    if (error) throw new Error(error.message);
    const counts = data as Record<string, number>;
    const groups: Record<string, number> = {};
    for (const g of WIPE_GROUPS) groups[g.key] = g.tables.reduce((n, t) => n + (counts[t] ?? 0), 0);
    groups[SHOPS_KEY] = (counts.shops ?? 0) + (counts.cashiers ?? 0);
    return { groups };
  });

const SKIP_BUCKETS = new Set(["db-backups"]);

async function emptyBucket(admin: any, bucket: string): Promise<number> {
  let removed = 0;
  const walk = async (prefix: string, depth: number) => {
    if (depth > 6) return;
    for (let page = 0; page < 200; page++) {
      const { data, error } = await admin.storage.from(bucket).list(prefix, { limit: 100, offset: 0 });
      if (error || !data?.length) return;
      const files = data.filter((o: any) => o.id).map((o: any) => (prefix ? `${prefix}/${o.name}` : o.name));
      const folders = data.filter((o: any) => !o.id).map((o: any) => (prefix ? `${prefix}/${o.name}` : o.name));
      for (const f of folders) await walk(f, depth + 1);
      if (files.length) {
        const { error: rmErr } = await admin.storage.from(bucket).remove(files);
        if (rmErr) return;
        removed += files.length;
      } else if (!folders.length) return;
      // listing restarts from the top because removed files disappear
      if (!files.length) return;
    }
  };
  await walk("", 0);
  return removed;
}

export const wipeBusinessData = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    groups: z.array(z.string()).min(1).max(20),
    confirm: z.string(),
    deleteFiles: z.boolean(),
    skipSafetyCopy: z.boolean(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    const admin = await assertSuperAdmin(context.userId);
    if (data.confirm.trim() !== CONFIRM_PHRASE) throw new Error(`Type ${CONFIRM_PHRASE} to confirm`);
    const { tables, deleteShops } = tablesForGroups(data.groups);
    if (data.deleteFiles) throw new Error('File deletion is unavailable until module-scoped attachment deletion is verified. No data was deleted.');
    if (data.skipSafetyCopy) throw new Error('A safety backup is required before deleting business data.');

    let safetyCopy: string | null = null;
    if (!data.skipSafetyCopy) {
      try {
        const { runBackup } = await import("./backup.server");
        const fileName = `before-delete-${new Date().toISOString().replace(/[:.]/g, "-")}.json.gz`;
        await runBackup({ SUPABASE_URL: process.env.SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY!, GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN: process.env.GDRIVE_REFRESH_TOKEN }, { fileName });
        safetyCopy = fileName;
      } catch (e: any) {
        throw new Error(`Safety copy failed, nothing was deleted: ${e?.message ?? e}. You can tick "Skip safety copy" if you do not need one.`);
      }
    }

    const { data: counts, error } = await (admin as any).rpc("wipe_business_data", { _tables: tables, _delete_shops: deleteShops });
    if (error) {
      const m = String(error.message);
      if (/foreign key|violates|truncate/i.test(m)) throw new Error(`Could not delete because other data still depends on it. Select more groups (or all) and try again. Details: ${m}`);
      throw new Error(m);
    }

    let files = 0;
    if (data.deleteFiles) {
      const { data: buckets } = await admin.storage.listBuckets();
      for (const b of buckets ?? []) if (!SKIP_BUCKETS.has(b.name)) files += await emptyBucket(admin, b.name);
    }

    try {
      await (admin as any).from("app_operation_audit").insert({
        module: "data-wipe", action: "wipe_business_data", status: "success", user_id: context.userId,
        details: { groups: data.groups, deleteFiles: data.deleteFiles, safetyCopy, counts },
      });
    } catch { /* audit is best effort */ }

    return { counts: counts as Record<string, number>, files, safetyCopy };
  });
