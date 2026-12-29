// Database backup: dumps every public table (+ login accounts list) into one gzip JSON file.
// Goes to Google Drive when connected (see gdrive.server.ts), otherwise to the private Supabase bucket "db-backups".
import { driveConfigured, ensureFolder, uploadFile, listFiles, deleteFile, backupsToDelete, type DriveEnv } from "./gdrive.server";

type BackupEnv = { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string } & DriveEnv;

const BUCKET = "db-backups";
const KEEP_DAYS = 30;
const PAGE = 1000;

/** A new-style "sb_secret_" key is not a JWT, so it must not be sent as a Bearer token. */
export function serviceHeaders(key: string): Record<string, string> {
  return key.startsWith("sb_secret_") ? { apikey: key } : { apikey: key, Authorization: `Bearer ${key}` };
}

/**
 * Compresses { ...head, tables } a few hundred rows at a time, so the whole database is never also held as one
 * big JSON string (the Worker has little memory). Each table is released once written.
 */
export async function gzipBackup(head: Record<string, unknown>, tables: Record<string, unknown>): Promise<ArrayBuffer> {
  function* parts() {
    yield `${JSON.stringify(head).slice(0, -1)},"tables":{`;
    let first = true;
    for (const name of Object.keys(tables)) {
      const value = tables[name];
      delete tables[name];
      yield `${first ? "" : ","}${JSON.stringify(name)}:`;
      first = false;
      if (!Array.isArray(value)) { yield JSON.stringify(value ?? null); continue; }
      yield "[";
      for (let i = 0; i < value.length; i += 500) yield (i ? "," : "") + JSON.stringify(value.slice(i, i + 500)).slice(1, -1);
      yield "]";
    }
    yield "}}";
  }
  const it = parts();
  const enc = new TextEncoder();
  const source = new ReadableStream<Uint8Array>({
    pull(c) { const n = it.next(); if (n.done) c.close(); else c.enqueue(enc.encode(n.value)); },
  });
  return new Response(source.pipeThrough(new CompressionStream("gzip") as any)).arrayBuffer();
}

export async function runBackup(env: BackupEnv, opts: { fileName?: string } = {}) {
  const base = String(env.SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY ?? "");
  if (!base) throw new Error("Missing SUPABASE_URL");
  const h = { ...serviceHeaders(key), "Content-Type": "application/json" };
  const rpc = async (fn: string, body: unknown) => {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(body ?? {}) });
    if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const logRun = (row: Record<string, unknown>) =>
    fetch(`${base}/rest/v1/backup_runs`, { method: "POST", headers: { ...h, Prefer: "return=minimal" }, body: JSON.stringify(row) }).catch(() => {});

  const now = new Date();
  const stamp = now.toISOString().slice(0, 16).replace(":", "-"); // 2026-11-23T06-00
  const fileName = opts.fileName ?? `backup-${stamp}.json.gz`;
  const useDrive = driveConfigured(env);
  try {
    if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY in scheduled environment");

    // One request for every table; falls back to table-by-table paging if the data ever gets too big for one call.
    let data: Record<string, unknown>;
    try {
      data = (await rpc("backup_snapshot", {})) as Record<string, unknown>;
      if (!data || typeof data !== "object" || Array.isArray(data) || Object.values(data).some(v => !Array.isArray(v))) throw new Error("Invalid backup snapshot");
    } catch {
      data = {};
      const list = (await rpc("backup_table_list", {})) as { table_name: string; row_count: number }[];
      for (const t of list) {
        if (t.table_name.startsWith("_")) continue;
        // Read until a short page. Rows added or deleted meanwhile must not abort the whole backup; repeats are
        // dropped here and the row-count check below still rejects a file that is really missing data.
        const seen = new Set<string>();
        const all: unknown[] = [];
        for (let off = 0; ; off += PAGE) {
          const page = await rpc("backup_page", { _table: t.table_name, _offset: off, _limit: PAGE });
          if (!Array.isArray(page)) throw new Error(`Incomplete backup page for ${t.table_name}`);
          for (const row of page) {
            const id = (row as { id?: unknown })?.id;
            if (id != null) { if (seen.has(String(id))) continue; seen.add(String(id)); }
            all.push(row);
          }
          if (page.length < PAGE) break;
        }
        data[t.table_name] = all;
      }
    }
    let rows = 0;
    for (const v of Object.values(data)) rows += Array.isArray(v) ? v.length : 0;

    // Integrity check: every table the database lists must be in the file with (almost) the same row count.
    // A small shortfall is allowed because people keep working while the backup runs.
    const counts: Record<string, number> = {};
    for (const [t, v] of Object.entries(data)) counts[t] = (v as unknown[]).length;
    const live = (await rpc("backup_table_list", {})) as { table_name: string; row_count: number }[];
    const missing: string[] = [];
    for (const t of live) {
      if (t.table_name.startsWith("_")) continue;
      const expected = Number(t.row_count);
      const got = counts[t.table_name] ?? 0;
      if (expected > 0 && got < expected - Math.max(5, Math.ceil(expected * 0.01))) missing.push(`${t.table_name} (${got}/${expected})`);
    }
    if (missing.length) throw new Error(`Backup is incomplete, not saved: ${missing.slice(0, 5).join(", ")}`);

    data["__auth_users"] = await rpc("backup_auth_users", {});
    const tablesCount = Object.keys(data).length;
    const head = { created_at: now.toISOString(), manifest: { row_counts: counts, auth_users: (data["__auth_users"] as unknown[] | null)?.length ?? 0 } };
    const gz = await gzipBackup(head, data);

    if (useDrive) {
      // Google Drive (preferred). Old files are removed by the retention rule.
      const folder = await ensureFolder(env);
      await uploadFile(env, folder, fileName, gz);
      try {
        const doomed = backupsToDelete(await listFiles(env, folder));
        for (const f of doomed.slice(0, 20)) await deleteFile(env, f.id);
      } catch (err) { console.warn("[backup] retention failed", err); }
    } else {
      // Fallback until Google Drive is connected: private Supabase Storage bucket, last 30 days.
      const up = await fetch(`${base}/storage/v1/object/${BUCKET}/${fileName}`, {
        method: "POST",
        headers: { ...serviceHeaders(key), "Content-Type": "application/gzip", "x-upsert": "true" },
        body: gz,
      });
      if (!up.ok) throw new Error(`upload failed: ${up.status} ${await up.text()}`);
      const lr = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
        method: "POST", headers: h, body: JSON.stringify({ prefix: "", limit: 1000, sortBy: { column: "name", order: "asc" } }),
      });
      if (lr.ok) {
        const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
        const old = ((await lr.json()) as { name: string }[])
          .map((o) => o.name)
          .filter((n) => /^backup-\d{4}-\d{2}-\d{2}/.test(n) && n.slice(7, 17) < cutoff);
        if (old.length) await fetch(`${base}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: h, body: JSON.stringify({ prefixes: old }) });
      }
    }
    await logRun({ status: "ok", file_name: `${useDrive ? "[Drive] " : ""}${fileName}`, bytes: gz.byteLength, tables_count: tablesCount, rows_count: rows });
    return { ok: true, fileName, bytes: gz.byteLength, tables: tablesCount, rows, destination: useDrive ? "drive" : "supabase" };
  } catch (e: any) {
    await logRun({ status: "failed", file_name: fileName, error: String(e?.message ?? e).slice(0, 500) });
    throw e;
  }
}

/** Daily housekeeping: purge Recycle Bin items older than 90 days and edit history older than 365 days. */
export async function runCleanup(env: BackupEnv) {
  const base = env.SUPABASE_URL.replace(/\/$/, "");
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  const r = await fetch(`${base}/rest/v1/rpc/auto_cleanup`, {
    method: "POST",
    headers: { ...serviceHeaders(key), "Content-Type": "application/json" },
    body: JSON.stringify({ _bin_days: 90, _history_days: 365 }),
  });
  if (!r.ok) throw new Error(`auto_cleanup failed: ${r.status} ${await r.text()}`);
  return r.json();
}
