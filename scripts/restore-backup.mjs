#!/usr/bin/env node
// Restores a ShRiAh ERP backup file (.json.gz) into the database.
//
//   node scripts/restore-backup.mjs <backup.json.gz> --url <SUPABASE_URL> --key <SERVICE_ROLE_KEY>            (dry run: only shows the plan)
//   node scripts/restore-backup.mjs <backup.json.gz> --url ... --key ... --apply                              (really loads the data)
//   Options: --schema public (default)  --clear (empty each table first)  --only table1,table2
//
// Tables are loaded parents-first so foreign keys are satisfied; triggers are paused during the load.
// Login accounts (__auth_users) are NOT recreated here: they hold no passwords, so users must be re-created / reset.
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";

const args = process.argv.slice(2);
const file = args.find((a) => !a.startsWith("--") && !args[args.indexOf(a) - 1]?.startsWith("--") ) ?? args[0];
const opt = (n) => { const i = args.indexOf(`--${n}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (n) => args.includes(`--${n}`);
const url = (opt("url") || process.env.SUPABASE_URL || "").replace(/\/$/, "");
const key = opt("key") || process.env.SUPABASE_SERVICE_ROLE_KEY || "";
const schema = opt("schema") || "public";
const only = opt("only")?.split(",");
const apply = flag("apply"), clear = flag("clear");
if (!file || !url || !key) { console.error("Usage: restore-backup.mjs <file.json.gz> --url <url> --key <service key> [--apply] [--clear] [--schema s] [--only a,b]"); process.exit(1); }

const backup = JSON.parse(gunzipSync(readFileSync(file)).toString("utf8"));
const tables = backup.tables ?? {};
const h = { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" };
const rpc = async (fn, body) => {
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: h, body: JSON.stringify(body ?? {}) });
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${await r.text()}`);
  return r.json();
};

const order = (await rpc("restore_order")).map((o) => o.table_name);
const plan = order.filter((t) => Array.isArray(tables[t]) && tables[t].length && (!only || only.includes(t)));
console.log(`Backup created: ${backup.created_at}`);
console.log(`Tables to restore: ${plan.length}, rows: ${plan.reduce((n, t) => n + tables[t].length, 0)}`);
for (const t of plan) console.log(`  ${t}: ${tables[t].length}`);
if (!apply) { console.log("\nDry run only. Add --apply to load the data."); process.exit(0); }

let total = 0;
for (const t of plan) {
  const rows = tables[t];
  for (let i = 0; i < rows.length; i += 500) {
    const n = await rpc("restore_backup_table", { _schema: schema, _table: t, _rows: rows.slice(i, i + 500), _clear: clear && i === 0 });
    total += Number(n ?? 0);
  }
  console.log(`restored ${t}`);
}
console.log(`Done. ${total} rows inserted (rows that already existed were skipped).`);
