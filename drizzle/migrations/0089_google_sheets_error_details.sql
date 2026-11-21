ALTER TABLE public.gs_sync_jobs ADD COLUMN IF NOT EXISTS error_status integer, ADD COLUMN IF NOT EXISTS error_code text, ADD COLUMN IF NOT EXISTS spreadsheet_id text, ADD COLUMN IF NOT EXISTS worksheet_name text, ADD COLUMN IF NOT EXISTS first_failed_at timestamptz, ADD COLUMN IF NOT EXISTS last_attempt_at timestamptz;
UPDATE public.gs_sync_jobs SET first_failed_at=coalesce(first_failed_at,created_at), last_attempt_at=coalesce(last_attempt_at,created_at) WHERE status='failed';
DROP FUNCTION IF EXISTS public.gs_finish(uuid,uuid,boolean,text,boolean,timestamptz,boolean);
CREATE FUNCTION public.gs_finish(_user uuid,_lease uuid,_ok boolean,_error text,_retry boolean,_next timestamptz,_reconnect boolean,_status integer DEFAULT NULL,_code text DEFAULT NULL,_worksheet text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE sid text;
BEGIN
 SELECT spreadsheet_id INTO sid FROM public.gs_sync_targets WHERE user_id=_user AND lease_id=_lease AND lease_until>now() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Expired sync lease'; END IF;
 UPDATE public.gs_sync_jobs SET status=CASE WHEN _ok THEN 'successful' ELSE 'failed' END,
  error=CASE WHEN _ok THEN NULL ELSE left(_error,4000) END,
  error_status=CASE WHEN _ok THEN NULL ELSE _status END,
  error_code=CASE WHEN _ok THEN NULL ELSE left(_code,200) END,
  spreadsheet_id=sid, worksheet_name=coalesce(_worksheet,worksheet_name),
  first_failed_at=CASE WHEN _ok THEN first_failed_at ELSE coalesce(first_failed_at,now()) END,
  last_attempt_at=now(),
  auto_retry=_retry,next_attempt_at=_next,completed_at=CASE WHEN _ok THEN now() ELSE NULL END,lease_id=NULL
 WHERE user_id=_user AND lease_id=_lease;
 UPDATE public.gs_sync_targets SET lease_id=NULL,lease_until=NULL,reconnect_required=_reconnect,next_attempt_at=CASE WHEN _ok THEN now() ELSE _next END,last_success_at=CASE WHEN _ok THEN now() ELSE last_success_at END WHERE user_id=_user AND lease_id=_lease;
END $$;
REVOKE ALL ON FUNCTION public.gs_finish(uuid,uuid,boolean,text,boolean,timestamptz,boolean,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_finish(uuid,uuid,boolean,text,boolean,timestamptz,boolean,integer,text,text) TO service_role;
CREATE OR REPLACE FUNCTION public.gs_control(_user uuid,_action text,_job bigint DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE t public.gs_sync_targets;
BEGIN
 SELECT * INTO t FROM public.gs_sync_targets WHERE user_id=_user FOR UPDATE;
 IF NOT (public.has_role(_user,'admin') OR public.has_role(_user,'super_admin')) THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF t.lease_until>now() THEN RAISE EXCEPTION 'A synchronization batch is running. Try again shortly.'; END IF;
 IF _action='pause' THEN UPDATE public.gs_sync_targets SET paused=true WHERE user_id=_user;
 ELSIF _action='resume' THEN UPDATE public.gs_sync_targets SET paused=false,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='initial' THEN
 IF t.spreadsheet_id IS NULL THEN RAISE EXCEPTION 'Choose a spreadsheet first'; END IF;
 UPDATE public.gs_sync_targets SET initial_requested=true,initial_completed=false,initial_source=0,initial_cursor=NULL,next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND id=_job AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'Failed synchronization job not found'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='retry_all' THEN
 UPDATE public.gs_sync_jobs SET status='pending',auto_retry=true,next_attempt_at=now() WHERE user_id=_user AND status='failed';
 IF NOT FOUND THEN RAISE EXCEPTION 'No failed synchronization jobs to retry'; END IF;
 UPDATE public.gs_sync_targets SET next_attempt_at=now() WHERE user_id=_user;
 ELSIF _action='reconnecting' THEN
 UPDATE public.gs_sync_targets SET reconnect_required=true WHERE user_id=_user;
 ELSIF _action='stop' THEN
 UPDATE public.gs_sync_targets SET enabled=false,paused=true WHERE user_id=_user;
 ELSE RAISE EXCEPTION 'Unknown synchronization control'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.gs_control(uuid,text,bigint) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_control(uuid,text,bigint) TO service_role;