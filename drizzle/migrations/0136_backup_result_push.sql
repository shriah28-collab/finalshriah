-- Push every admin when an automatic backup finishes (success or failure). Manual backups only notify on failure.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.backup_runs TO service_role;

CREATE OR REPLACE FUNCTION public.backup_run_push() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE u uuid; t text; b text; manual boolean := coalesce(NEW.file_name,'') LIKE '%manual-%';
BEGIN
  IF NEW.status = 'ok' AND manual THEN RETURN NEW; END IF;
  IF NEW.status = 'ok' THEN
    t := 'Backup done ✅';
    b := format('%s records · %s KB · %s (Riyadh)', coalesce(NEW.rows_count,0), round(coalesce(NEW.bytes,0)/1024.0), to_char(NEW.run_at AT TIME ZONE 'Asia/Riyadh','DD Mon HH24:MI'));
  ELSE
    t := 'Backup FAILED ❌';
    b := 'Automatic backup failed: ' || left(coalesce(NEW.error,'unknown error'), 200);
  END IF;
  FOR u IN SELECT DISTINCT user_id FROM user_roles WHERE role IN ('admin','super_admin') LOOP
    PERFORM push_enqueue_to(u, t, b, '/settings', NULL);
  END LOOP;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.backup_run_push() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS backup_runs_push ON public.backup_runs;
CREATE TRIGGER backup_runs_push AFTER INSERT ON public.backup_runs FOR EACH ROW EXECUTE FUNCTION public.backup_run_push();
