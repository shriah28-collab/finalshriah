-- Backup safety net: the database itself triggers the backup every 12h (in case the Cloudflare cron does not fire)
-- and warns every admin if no successful backup exists in the last 14 hours.
CREATE OR REPLACE FUNCTION public.backup_dispatch() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE token text;
BEGIN
  token := gen_random_uuid()::text || gen_random_uuid()::text;
  INSERT INTO push_tickets(token_hash, expires_at) VALUES (encode(sha256(convert_to(token,'UTF8')),'hex'), now() + interval '60 seconds');
  PERFORM net.http_post(url := 'https://shriah-erp.sh-ri-ah28.workers.dev/api/public/jobs/backup-run', body := jsonb_build_object('ticket', token), headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 55000);
END $$;

CREATE OR REPLACE FUNCTION public.backup_watchdog() RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid;
BEGIN
  IF EXISTS (SELECT 1 FROM backup_runs WHERE status = 'ok' AND run_at > now() - interval '14 hours') THEN RETURN; END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, 'Backup problem ⚠️', 'No successful database backup in the last 14 hours. Open Settings → Backup and press "Backup now".', '/settings', NULL);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.backup_dispatch() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.backup_watchdog() FROM PUBLIC, anon, authenticated;

SELECT cron.schedule('backup-run', '5 0,12 * * *', 'select public.backup_dispatch()');
SELECT cron.schedule('backup-watchdog', '30 1,13 * * *', 'select public.backup_watchdog()');
