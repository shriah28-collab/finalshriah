// Daily database backup: dumps every public table (+ login accounts list) into one gzip JSON file
// stored in the private Supabase Storage bucket "db-backups". Keeps the last 30 days.
type BackupEnv = { SUPABASE_URL: string; SUPABASE_SERVICE_ROLE_KEY: string };

const BUCKET = "db-backups";
const KEEP_DAYS = 30;
const PAGE = 2000;

export async function runBackup(env: BackupEnv, opts: { fileName?: string } = {}) {
  const base = String(env.SUPABASE_URL ?? "").replace(/\/$/, "");
  const key = String(env.SUPABASE_SERVICE_ROLE_KEY ?? "");
  if (!base) throw new Error("Missing SUPABASE_URL");
  const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
  const rpc = async (fn: string, body: unknown) => {
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(body ?? {}) });
    if (!r.ok) throw new Error(`${fn} failed: ${r.status} ${await r.text()}`);
    return r.json();
  };
  const logRun = (row: Record<string, unknown>) =>
    fetch(`${base}/rest/v1/backup_runs`, { method: "POST", headers: { ...h, Prefer: "return=minimal" }, body: JSON.stringify(row) }).catch(() => {});

  const stamp = new Date().toISOString().slice(0, 10);
  const fileName = opts.fileName ?? `backup-${stamp}.json.gz`;
  try {
    if (!key) throw new Error("Missing SUPABASE_SERVICE_ROLE_KEY in scheduled environment");
    const list = (await rpc("backup_table_list", {})) as { table_name: string; row_count: number }[];
    const data: Record<string, unknown> = {};
    let rows = 0;
    for (const t of list) {
      if (!t.row_count) continue;
      const all: unknown[] = [];
      for (let off = 0; off < t.row_count; off += PAGE) {
        const page = (await rpc("backup_page", { _table: t.table_name, _offset: off, _limit: PAGE })) as unknown[];
        all.push(...page);
      }
      data[t.table_name] = all;
      rows += all.length;
    }
    data["__auth_users"] = await rpc("backup_auth_users", {});
    const json = JSON.stringify({ created_at: new Date().toISOString(), tables: data });
    const gz = await new Response(new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();

    const up = await fetch(`${base}/storage/v1/object/${BUCKET}/${fileName}`, {
      method: "POST",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/gzip", "x-upsert": "true" },
      body: gz,
    });
    if (!up.ok) throw new Error(`upload failed: ${up.status} ${await up.text()}`);

    // retention
    const lr = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
      method: "POST", headers: h, body: JSON.stringify({ prefix: "", limit: 1000, sortBy: { column: "name", order: "asc" } }),
    });
    if (lr.ok) {
      const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toISOString().slice(0, 10);
      const old = ((await lr.json()) as { name: string }[])
        .map((o) => o.name)
        .filter((n) => /^backup-\d{4}-\d{2}-\d{2}\.json\.gz$/.test(n) && n.slice(7, 17) < cutoff);
      if (old.length) {
        await fetch(`${base}/storage/v1/object/${BUCKET}`, { method: "DELETE", headers: h, body: JSON.stringify({ prefixes: old }) });
      }
    }
    await logRun({ status: "ok", file_name: fileName, bytes: gz.byteLength, tables_count: Object.keys(data).length, rows_count: rows });
    return { ok: true, fileName, bytes: gz.byteLength, tables: Object.keys(data).length, rows };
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
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ _bin_days: 90, _history_days: 365 }),
  });
  if (!r.ok) throw new Error(`auto_cleanup failed: ${r.status} ${await r.text()}`);
  return r.json();
}
