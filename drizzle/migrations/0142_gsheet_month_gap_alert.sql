-- Warn every admin (daily, 06:00 Riyadh) while the connected Google Sheet's month filter is not the current month,
-- i.e. this month's data is not going to any sheet.
CREATE OR REPLACE FUNCTION public.gs_month_watchdog() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur text := to_char(now() AT TIME ZONE 'Asia/Riyadh', 'YYYY-MM'); u uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM gs_sync_targets WHERE enabled AND month_filter IS NOT NULL AND month_filter <> cur) THEN RETURN; END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, 'Google Sheet ⚠️', 'এই মাসের (' || cur || ') ডাটা কোনো শীটে যাচ্ছে না। Settings → Google Sheets এ নতুন মাসের শীট লিংক করো।', '/settings', NULL);
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.gs_month_watchdog() FROM PUBLIC, anon, authenticated;
SELECT cron.schedule('gs-month-watchdog', '0 3 * * *', 'select public.gs_month_watchdog()');
