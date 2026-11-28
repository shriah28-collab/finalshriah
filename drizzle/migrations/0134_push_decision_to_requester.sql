-- Direct push to one user (the requester) when admin approves/rejects.
ALTER TABLE public.push_outbox ADD COLUMN IF NOT EXISTS target uuid;

CREATE OR REPLACE FUNCTION public.push_enqueue_to(_user uuid, _title text, _body text, _url text, _actor uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s push_settings;
BEGIN
  BEGIN
    IF _user IS NULL THEN RETURN; END IF;
    SELECT * INTO s FROM push_settings WHERE id=1;
    IF NOT FOUND OR NOT s.enabled THEN RETURN; END IF;
    INSERT INTO push_outbox(module,action,title,body,url,actor,target)
    VALUES('Review Result','Decided',left(_title,80),left(_body,300),coalesce(_url,'/'),_actor,_user);
    PERFORM push_dispatch();
  EXCEPTION WHEN OTHERS THEN RAISE WARNING 'Push to user failed; ERP write kept: %', SQLERRM;
  END;
END $$;
REVOKE ALL ON FUNCTION public.push_enqueue_to(uuid,text,text,text,uuid) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.er_decide_approval(_id uuid, _approve boolean, _hours integer DEFAULT 24)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE r entry_approvals;
BEGIN
  IF NOT public.er_is_admin(auth.uid()) THEN RAISE EXCEPTION 'Only admins can decide'; END IF;
  UPDATE public.entry_approvals SET status=CASE WHEN _approve THEN 'approved' ELSE 'rejected' END,
    decided_by=auth.uid(), decided_at=now(), expires_at=CASE WHEN _approve THEN now()+make_interval(hours=>GREATEST(1,LEAST(_hours,168))) END
  WHERE id=_id AND status='pending' RETURNING * INTO r;
  IF FOUND THEN
    PERFORM public.push_enqueue_to(r.requested_by,
      CASE WHEN _approve THEN 'Approved ✅' ELSE 'Rejected ❌' END,
      CASE WHEN _approve THEN 'Admin approved your ' ELSE 'Admin rejected your ' END || coalesce(r.action,'request') || ' request' ||
        CASE WHEN _approve THEN ' — you can do it now.' ELSE '.' END,
      '/', auth.uid());
  END IF;
END $$;
REVOKE EXECUTE ON FUNCTION public.er_decide_approval(uuid,boolean,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_decide_approval(uuid,boolean,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.review_decide_supplier(_req uuid, _approve boolean, _note text DEFAULT NULL::text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
  PERFORM public.push_enqueue_to(r.requested_by,
    CASE WHEN _approve THEN 'Approved ✅' ELSE 'Rejected ❌' END,
    coalesce(r.title,'Supplier') || CASE WHEN _approve THEN ' — approved by admin.' ELSE ' — rejected' ||
      CASE WHEN r.action IN ('edit','delete') THEN ' and changes undone.' ELSE '.' END END ||
      CASE WHEN nullif(_note,'') IS NOT NULL THEN ' Note: ' || left(_note,120) ELSE '' END,
    '/purchase-tax', auth.uid());
END $$;
REVOKE EXECUTE ON FUNCTION public.review_decide_supplier(uuid,boolean,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.review_decide_supplier(uuid,boolean,text) TO authenticated;
