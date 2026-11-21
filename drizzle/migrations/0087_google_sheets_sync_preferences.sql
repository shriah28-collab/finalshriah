ALTER TABLE public.gs_sync_targets
  ADD COLUMN IF NOT EXISTS sync_create boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sync_update boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sync_delete boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS sync_immediate boolean NOT NULL DEFAULT true;

CREATE OR REPLACE FUNCTION public.gs_capture_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE v jsonb; k text; r text; op text;
BEGIN
 v := CASE WHEN TG_OP='DELETE' THEN to_jsonb(OLD) ELSE to_jsonb(NEW) END;
 op := CASE TG_OP WHEN 'INSERT' THEN 'Create' WHEN 'DELETE' THEN 'Delete' ELSE 'Update' END;
 SELECT key_column INTO k FROM public.gs_sync_sources WHERE table_name=TG_TABLE_NAME;
 r := v->>k;
 IF r IS NULL THEN RAISE EXCEPTION 'Missing registered sync identity for %',TG_TABLE_NAME; END IF;
 INSERT INTO public.gs_sync_jobs(user_id,source_table,record_id,transaction_number,operation,next_attempt_at)
 SELECT user_id,TG_TABLE_NAME,r,coalesce(v->>'invoice_number',v->>'invoice_no',v->>'transfer_no',v->>'return_number',v->>'order_number',v->>'reference_number'),op,
   CASE WHEN sync_immediate THEN now() ELSE date_trunc('hour',now())+interval '1 hour' END
 FROM public.gs_sync_targets WHERE enabled AND spreadsheet_id IS NOT NULL
   AND ((op='Create' AND sync_create) OR (op='Update' AND sync_update) OR (op='Delete' AND sync_delete))
   AND (public.has_role(user_id,'admin') OR public.has_role(user_id,'super_admin'));
 RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.gs_capture_change() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.gs_capture_change() TO service_role;