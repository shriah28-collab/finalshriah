-- Activity log retention: admin chooses how many days to keep (0 = forever); a daily job removes older entries.
-- (Applied live as activity_log_retention.)
CREATE TABLE IF NOT EXISTS public.activity_retention (id int PRIMARY KEY DEFAULT 1 CHECK (id = 1), days int NOT NULL DEFAULT 0 CHECK (days >= 0 AND days <= 3650), updated_at timestamptz NOT NULL DEFAULT now(), updated_by uuid);
INSERT INTO public.activity_retention (id, days) VALUES (1, 0) ON CONFLICT DO NOTHING;
ALTER TABLE public.activity_retention ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.activity_retention FROM anon, authenticated;
-- functions: get_activity_retention(), activity_purge_preview(int), purge_activity_log(), set_activity_retention(int); cron job 'activity-log-retention' daily 00:30 UTC.
-- Manual delete (admin only): delete_activity_entries(uuid[]) and delete_all_activity() (applied live as activity_log_manual_delete).
