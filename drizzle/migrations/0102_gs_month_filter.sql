-- 0102: optional monthly filter ('YYYY-MM') for the Google Sheets file; extra report worksheets only receive that month's rows.
ALTER TABLE public.gs_sync_targets ADD COLUMN IF NOT EXISTS month_filter text NULL;
ALTER TABLE public.gs_sync_targets DROP CONSTRAINT IF EXISTS gs_sync_targets_month_filter_chk;
ALTER TABLE public.gs_sync_targets ADD CONSTRAINT gs_sync_targets_month_filter_chk CHECK (month_filter IS NULL OR month_filter ~ '^\d{4}-(0[1-9]|1[0-2])$');
