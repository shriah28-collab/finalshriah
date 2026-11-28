-- Review: edits/deactivations by staff need a reason; the review shows old → new per changed field; rejecting reverts the edit.
ALTER TABLE public.purchaser_companies ADD COLUMN IF NOT EXISTS review_reason text;
ALTER TABLE public.review_requests ADD COLUMN IF NOT EXISTS action text, ADD COLUMN IF NOT EXISTS reason text, ADD COLUMN IF NOT EXISTS changes jsonb;

CREATE OR REPLACE FUNCTION public.pt_supplier_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _u uuid := auth.uid(); act text; flag text; rev boolean;
  skip text[] := ARRAY['is_active','updated_at','updated_by','review_status','reviewed_by','reviewed_at','review_note','review_reason'];
BEGIN
  IF current_setting('app.review_bypass', true) = '1' THEN RETURN NEW; END IF;
  IF public.rba_can_manage() THEN
    IF TG_OP = 'INSERT' THEN NEW.review_status := 'approved'; NEW.review_reason := NULL; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN act := 'create'; flag := 'add';
  ELSIF COALESCE(OLD.is_active, true) AND NOT COALESCE(NEW.is_active, true) AND (to_jsonb(NEW) - skip) = (to_jsonb(OLD) - skip) THEN act := 'delete'; flag := 'delete';
  ELSE act := 'edit'; flag := 'edit'; END IF;
  IF _u IS NULL OR NOT public.er_pt_sup(flag) THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to % suppliers', CASE act WHEN 'create' THEN 'add' ELSE act END USING ERRCODE='42501';
  END IF;
  rev := public.er_pt_sup('needs_approval');
  IF rev AND act IN ('edit','delete') AND (NEW.review_reason IS NULL OR btrim(NEW.review_reason) = '' OR NEW.review_reason IS NOT DISTINCT FROM OLD.review_reason) THEN
    RAISE EXCEPTION 'ER_BLOCKED: Please write the reason for this %', CASE act WHEN 'delete' THEN 'delete' ELSE 'edit' END USING ERRCODE='42501';
  END IF;
  IF TG_OP = 'UPDATE' THEN NEW.review_status := OLD.review_status; NEW.reviewed_by := OLD.reviewed_by; NEW.reviewed_at := OLD.reviewed_at; NEW.review_note := OLD.review_note;
    IF NOT rev THEN NEW.review_reason := OLD.review_reason; END IF;
  ELSE NEW.review_status := 'approved'; NEW.reviewed_by := NULL; NEW.reviewed_at := NULL; NEW.review_note := NULL; NEW.review_reason := NULL; END IF;
  IF rev THEN
    IF act <> 'delete' THEN NEW.review_status := 'pending'; END IF;
    PERFORM set_config('app.review_flag', act, true);
  END IF;
  RETURN NEW;
END $function$;

CREATE OR REPLACE FUNCTION public.review_supplier_pending() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE who text; d text; rid uuid; act text; ch jsonb; ex jsonb; merged jsonb;
  skip2 text[] := ARRAY['updated_at','updated_by','review_status','reviewed_by','reviewed_at','review_note','review_reason','name_norm','code_norm'];
BEGIN
  act := nullif(current_setting('app.review_flag', true), '');
  IF act IS NULL THEN RETURN NULL; END IF;
  PERFORM set_config('app.review_flag', '', true);
  IF TG_OP = 'UPDATE' THEN
    SELECT jsonb_object_agg(n.key, jsonb_build_object('old', o.value, 'new', n.value)) INTO ch
      FROM jsonb_each(to_jsonb(NEW)) n JOIN jsonb_each(to_jsonb(OLD)) o USING (key)
     WHERE n.value IS DISTINCT FROM o.value AND n.key <> ALL (skip2);
    IF ch IS NULL THEN RETURN NULL; END IF;
  END IF;
  SELECT coalesce(nullif(p.full_name,''),nullif(p.username,''),nullif(split_part(coalesce(p.email,''),'@',1),'')) INTO who FROM profiles p WHERE p.id = coalesce(NEW.updated_by, NEW.created_by, auth.uid());
  d := CASE act WHEN 'create' THEN 'New supplier' WHEN 'edit' THEN 'Supplier edited' ELSE 'Supplier deactivated' END || ' · ' || coalesce(who,'someone');
  SELECT id, changes INTO rid, ex FROM review_requests WHERE kind='supplier' AND ref_id=NEW.id AND status='pending' LIMIT 1;
  IF rid IS NULL THEN
    INSERT INTO review_requests(kind, ref_id, title, detail, requested_by, action, reason, changes)
    VALUES ('supplier', NEW.id, NEW.name, d, coalesce(NEW.updated_by, NEW.created_by, auth.uid()), act, NEW.review_reason, ch);
  ELSE
    IF ex IS NOT NULL AND ch IS NOT NULL THEN
      SELECT jsonb_object_agg(k, CASE WHEN ex ? k AND ch ? k THEN jsonb_build_object('old', ex->k->'old', 'new', ch->k->'new') WHEN ch ? k THEN ch->k ELSE ex->k END) INTO merged
        FROM jsonb_object_keys(ex || ch) k;
    ELSE merged := coalesce(ch, ex); END IF;
    UPDATE review_requests SET title = NEW.name, detail = d, reason = coalesce(NEW.review_reason, reason), changes = merged WHERE id = rid;
  END IF;
  BEGIN PERFORM public.push_enqueue_t('Review Needed','Created','Review needed', NEW.name || ' · ' || d || coalesce(' · ' || NEW.review_reason, ''), '/approvals', coalesce(NEW.updated_by, NEW.created_by));
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'review push failed: %', SQLERRM; END;
  RETURN NULL;
END $$;
DROP TRIGGER IF EXISTS trg_review_supplier_pending ON public.purchaser_companies;
CREATE TRIGGER trg_review_supplier_pending AFTER INSERT OR UPDATE ON public.purchaser_companies FOR EACH ROW EXECUTE FUNCTION public.review_supplier_pending();

CREATE OR REPLACE FUNCTION public.review_decide_supplier(_req uuid, _approve boolean, _note text DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r review_requests; oldv jsonb;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  SELECT * INTO r FROM review_requests WHERE id = _req AND kind = 'supplier' AND status = 'pending' FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  UPDATE review_requests SET status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, decided_by = auth.uid(), decided_at = now(), note = left(_note, 300) WHERE id = _req;
  PERFORM set_config('app.review_bypass', '1', true);
  PERFORM set_config('app.review_flag', '', true);
  IF NOT _approve AND r.action IN ('edit','delete') AND r.changes IS NOT NULL THEN
    SELECT jsonb_object_agg(key, value->'old') INTO oldv FROM jsonb_each(r.changes);
    EXECUTE format('UPDATE purchaser_companies p SET %s FROM (SELECT * FROM jsonb_populate_record(null::purchaser_companies, $1)) x WHERE p.id = $2',
      (SELECT string_agg(format('%I = x.%I', k, k), ', ') FROM jsonb_object_keys(oldv) k)) USING oldv, r.ref_id;
    UPDATE purchaser_companies SET review_status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(_note, 300) WHERE id = r.ref_id;
  ELSE
    UPDATE purchaser_companies SET review_status = CASE WHEN _approve THEN 'approved' ELSE 'rejected' END, reviewed_by = auth.uid(), reviewed_at = now(), review_note = left(_note, 300) WHERE id = r.ref_id;
  END IF;
  PERFORM set_config('app.review_bypass', '', true);
END $$;
-- (applied live as review_changes_reason)
