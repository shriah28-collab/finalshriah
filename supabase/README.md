# Database: schema, backups and restore

## What is here

- `schema/01_schema.sql` — the whole live database structure (143 tables, functions, views, triggers, policies, indexes, realtime list), exported from the live project on 2026-12-12.
- `schema/02_grants.sql` — which API role may use which table/function.
- `schema/03_storage_and_jobs.sql` — storage buckets and the scheduled database jobs.
- `migrations/` — every database change from now on, one file per change, applied in name order after the schema.
- `restore/restore_backup.py` — puts a backup file back into an empty database.

## Backups

The app saves the full database twice a day (00:05 and 12:05 UTC) as `backup-YYYY-MM-DDTHH-MM.json.gz`
in Google Drive (falls back to the private `db-backups` bucket). Each run is logged in `backup_runs`.

Not inside the backup file (keep these safe separately):
- login passwords (users must use "Forgot password" after a restore),
- the Vault secret used for encrypted password copies (`erp_password_copies`),
- uploaded files in Storage (product images, invoices, attachments).

## Restore (tested 2026-12-12)

1. Create a new Supabase project.
2. In its SQL editor run `schema/01_schema.sql`, `schema/02_grants.sql`, `schema/03_storage_and_jobs.sql`, then every file in `migrations/` newer than 2026-12-12.
3. Download the newest backup file from Google Drive.
4. Run:
   ```
   pip install psycopg2-binary
   python3 restore/restore_backup.py --db "postgresql://postgres:DB_PASSWORD@db.NEWPROJECT.supabase.co:5432/postgres" --file backup-....json.gz --with-auth-users
   ```
   It refuses to run on a database that already has data, checks every table's row count and reports broken links.
5. Point `SUPABASE_URL` / keys in Cloudflare to the new project.

Drill result (2026-12-12): schema rebuilt from these files on an empty PostgreSQL, a full snapshot of live data
(76 tables with data, 6,194 rows, 11 logins) restored in under a second; all 143 table row counts matched live,
stock value, receivables, transactions and FIFO totals matched live to the halala, and staff row-level security worked.

To test locally without Supabase, load `restore/local_test_stubs.sql` first (stand-ins for Supabase's auth, storage, vault and cron).
