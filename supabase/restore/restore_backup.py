#!/usr/bin/env python3
"""Restore a ShRiAh ERP backup file (backup-*.json.gz from Google Drive / db-backups bucket)
into an EMPTY database that already has the schema from supabase/schema/.

Usage:
  pip install psycopg2-binary
  python3 restore_backup.py --db "postgresql://postgres:PASSWORD@HOST:5432/postgres" --file backup-2026-12-12T12-05.json.gz [--with-auth-users]

Never run this against the live database: it refuses if any public table already has rows.
"""
import argparse, gzip, json, sys
import psycopg2
from psycopg2.extras import Json

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--db", required=True)
    ap.add_argument("--file", required=True)
    ap.add_argument("--with-auth-users", action="store_true", help="also create login accounts (no passwords; users must reset)")
    a = ap.parse_args()

    opener = gzip.open if a.file.endswith(".gz") else open
    with opener(a.file, "rt", encoding="utf-8") as f:
        payload = json.load(f)
    tables = payload.get("tables", payload)
    users = tables.pop("__auth_users", [])
    print(f"Backup taken at {payload.get('created_at')}: {len(tables)} tables, {sum(len(v) for v in tables.values())} rows, {len(users)} login accounts")

    conn = psycopg2.connect(a.db)
    cur = conn.cursor()
    cur.execute("select c.relname from pg_class c where c.relnamespace='public'::regnamespace and c.relkind='r'")
    existing = {r[0] for r in cur.fetchall()}
    unknown = sorted(set(tables) - existing)
    if unknown:
        sys.exit(f"Schema is missing tables from the backup: {unknown}. Apply supabase/schema first.")
    for t in tables:
        cur.execute(f'select exists(select 1 from public."{t}")')
        if cur.fetchone()[0]:
            sys.exit(f"Table {t} already has rows. Restore only into an empty database.")

    # Load without firing triggers or checking foreign keys until everything is in.
    cur.execute("SET session_replication_role = replica")
    for t, rows in sorted(tables.items()):
        if not rows:
            continue
        cur.execute("""select a.attname, a.attidentity, a.attgenerated from pg_attribute a
                       where a.attrelid = %s::regclass and a.attnum > 0 and not a.attisdropped order by a.attnum""", (f'public."{t}"',))
        cols = [(n, ident, gen) for n, ident, gen in cur.fetchall() if gen == ""]
        keys = set().union(*(r.keys() for r in rows))
        use = [n for n, _, _ in cols if n in keys]
        override = " OVERRIDING SYSTEM VALUE" if any(ident == "a" and n in keys for n, ident, _ in cols) else ""
        collist = ", ".join(f'"{c}"' for c in use)
        cur.execute(f'INSERT INTO public."{t}" ({collist}){override} SELECT {collist} FROM jsonb_populate_recordset(NULL::public."{t}", %s)', (Json(rows),))
        print(f"  {t}: {cur.rowcount}")

    # Move every sequence past the highest restored value.
    cur.execute("""select s.relname, t.relname, a.attname from pg_depend d
                   join pg_class s on s.oid=d.objid and s.relkind='S'
                   join pg_class t on t.oid=d.refobjid
                   join pg_attribute a on a.attrelid=t.oid and a.attnum=d.refobjsubid
                   where s.relnamespace='public'::regnamespace and d.deptype in ('a','i')""")
    for seq, t, col in cur.fetchall():
        cur.execute(f'select setval(\'public."{seq}"\', greatest(coalesce((select max("{col}") from public."{t}"), 0), 1))')

    if a.with_auth_users and users:
        for u in users:
            cur.execute("""insert into auth.users (instance_id, id, aud, role, email, email_confirmed_at, created_at, updated_at, raw_user_meta_data, raw_app_meta_data, banned_until)
                           values ('00000000-0000-0000-0000-000000000000', %s, 'authenticated', 'authenticated', %s, now(), %s, now(), %s, '{"provider":"email","providers":["email"]}', %s)
                           on conflict (id) do nothing""",
                        (u["id"], u.get("email"), u.get("created_at"), Json(u.get("raw_user_meta_data") or {}), u.get("banned_until")))
        print(f"  auth.users: {len(users)} (no passwords — each user must use 'Forgot password')")

    cur.execute("SET session_replication_role = origin")

    # Check: every table has exactly the backed-up number of rows, and no broken foreign keys.
    bad = []
    for t, rows in tables.items():
        cur.execute(f'select count(*) from public."{t}"')
        n = cur.fetchone()[0]
        if n != len(rows):
            bad.append((t, len(rows), n))
    cur.execute("""select c.conname, c.conrelid::regclass::text, c.confrelid::regclass::text,
                          array(select attname from unnest(c.conkey) with ordinality k(n,i) join pg_attribute on attrelid=c.conrelid and attnum=k.n order by i),
                          array(select attname from unnest(c.confkey) with ordinality k(n,i) join pg_attribute on attrelid=c.confrelid and attnum=k.n order by i)
                   from pg_constraint c where c.contype='f' and c.connamespace='public'::regnamespace""")
    fk_broken = []
    for con, rel, ref, cols, rcols in cur.fetchall():
        notnull = " and ".join(f'x."{c}" is not null' for c in cols)
        match = " and ".join(f'y."{r}" = x."{c}"' for c, r in zip(cols, rcols))
        cur.execute(f"select count(*) from {rel} x where {notnull} and not exists (select 1 from {ref} y where {match})")
        n = cur.fetchone()[0]
        if n:
            fk_broken.append((con, n))
    # The backup file records how many rows each table had when it was taken.
    manifest = (payload.get("manifest") or {}).get("row_counts") or {}
    short = [(t, c, len(tables.get(t, []))) for t, c in manifest.items() if t != "__auth_users" and len(tables.get(t, [])) != c]
    if bad or fk_broken or short:
        conn.rollback()
        sys.exit(f"Nothing was restored (rolled back). Row count mismatch: {bad}; rows pointing to missing parents: {fk_broken}; file differs from its own manifest: {short}")
    conn.commit()
    print("Restore finished: all row counts match the backup.")

if __name__ == "__main__":
    main()
