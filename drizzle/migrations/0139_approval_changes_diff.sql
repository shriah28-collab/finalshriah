-- Review page: show what an edit changes (old struck through -> new) for every module.
ALTER TABLE public.entry_approvals ADD COLUMN IF NOT EXISTS changes jsonb;

-- Diff of the fields an edit changes, noise columns left out.
CREATE OR REPLACE FUNCTION public.er_diff(_o jsonb, _n jsonb) RETURNS jsonb
LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT COALESCE(jsonb_object_agg(k, jsonb_build_object('old', _o->k, 'new', _n->k)), '{}'::jsonb)
  FROM jsonb_object_keys(_n) k
  WHERE k NOT IN ('id','updated_at','created_at','created_by','ledger_id','updated_by','search_text','embedding')
    AND (_o->k) IS DISTINCT FROM (_n->k)
$$;

DROP FUNCTION IF EXISTS public.er_request_approval(text, uuid, text, numeric, text);
CREATE OR REPLACE FUNCTION public.er_request_approval(_action text, _entry uuid, _type text, _amount numeric, _reason text, _changes jsonb DEFAULT NULL)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
DECLARE _id uuid; why text := _reason; dr text; ch jsonb := NULLIF(_changes, '{}'::jsonb);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Not signed in'; END IF;
  IF _entry IS NOT NULL THEN
    SELECT reason INTO dr FROM public.er_delete_reasons WHERE user_id = auth.uid() AND row_id = _entry ORDER BY created_at DESC LIMIT 1;
    IF dr IS NOT NULL AND btrim(dr) <> '' THEN why := 'Reason: ' || dr; END IF;
  END IF;
  SELECT id INTO _id FROM public.entry_approvals WHERE requested_by=auth.uid() AND action=_action AND status='pending'
    AND entry_id IS NOT DISTINCT FROM _entry AND entry_type IS NOT DISTINCT FROM _type LIMIT 1;
  IF _id IS NOT NULL THEN
    UPDATE public.entry_approvals SET amount=_amount, reason=left(why,300), changes=ch WHERE id=_id;
    RETURN _id;
  END IF;
  INSERT INTO public.entry_approvals(requested_by,action,entry_id,entry_type,amount,reason,changes)
  VALUES (auth.uid(),_action,_entry,_type,_amount,left(why,300),ch) RETURNING id INTO _id;
  RETURN _id;
END $function$;
REVOKE EXECUTE ON FUNCTION public.er_request_approval(text,uuid,text,numeric,text,jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.er_request_approval(text,uuid,text,numeric,text,jsonb) TO authenticated, service_role;

-- Edit approvals now carry the proposed changes after an @@CH@@ marker in the error message.
CREATE OR REPLACE FUNCTION public.er_module_trg()
 RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE
  _u uuid := auth.uid(); m text := TG_ARGV[0]; dcol text := NULLIF(TG_ARGV[1],''); acol text := NULLIF(TG_ARGV[2],'');
  adiv numeric := COALESCE(NULLIF(TG_ARGV[3],'')::numeric,1);
  r jsonb; o jsonb; n jsonb; act text; rid uuid; lim numeric; amt numeric; oldamt numeric; d date;
  today date := (timezone('Asia/Riyadh', now()))::date; needs boolean := false; why text := ''; ch text := '';
BEGIN
  IF _u IS NULL OR public.er_is_admin(_u) THEN RETURN COALESCE(NEW, OLD); END IF;
  r := COALESCE(public.er_rules(_u)->'modules'->m, '{}'::jsonb);
  o := CASE WHEN TG_OP='INSERT' THEN NULL ELSE to_jsonb(OLD) END;
  n := CASE WHEN TG_OP='DELETE' THEN NULL ELSE to_jsonb(NEW) END;
  IF TG_OP='DELETE' OR (TG_OP='UPDATE' AND COALESCE((n->>'is_deleted')::boolean,false) AND NOT COALESCE((o->>'is_deleted')::boolean,false)) THEN act := 'delete';
  ELSIF TG_OP='UPDATE' THEN act := 'edit'; ELSE act := 'create'; END IF;
  IF act='edit' AND COALESCE((o->>'is_deleted')::boolean,false) THEN RETURN NEW; END IF;
  rid := (COALESCE(o,n)->>'id')::uuid;
  IF act='edit' THEN ch := E'\n@@CH@@' || public.er_diff(o, n)::text; END IF;
  IF m = 'price_compare' AND COALESCE((r->>(CASE act WHEN 'create' THEN 'can_add' WHEN 'edit' THEN 'can_edit' ELSE 'can_delete' END))::boolean, true) = false THEN
    RAISE EXCEPTION 'ER_BLOCKED: You are not allowed to % in Price Compare', CASE act WHEN 'create' THEN 'add' ELSE act END USING ERRCODE='42501';
  END IF;

  IF act='delete' AND COALESCE((r->>'delete_reason')::boolean,false)
     AND NOT EXISTS (SELECT 1 FROM public.er_delete_reasons WHERE user_id=_u AND table_name=TG_TABLE_NAME AND row_id=rid AND created_at > now() - interval '10 minutes') THEN
    RAISE EXCEPTION 'ER_BLOCKED: Please write a reason for deleting' USING ERRCODE='42501';
  END IF;

  IF act IN ('edit','delete') AND dcol IS NOT NULL THEN
    lim := NULLIF(r->>(CASE WHEN act='delete' THEN 'delete_days' ELSE 'edit_days' END),'')::numeric;
    d := NULLIF(o->>dcol,'')::date;
    IF lim IS NOT NULL AND d IS NOT NULL AND (today - d) > lim THEN needs := true; why := format('This entry is older than %s day(s). Admin approval needed', lim::int); END IF;
  END IF;
  IF act='delete' AND COALESCE((r->>'delete_needs_approval')::boolean,false) THEN needs := true; why := 'Deleting needs admin approval'; END IF;
  IF act='edit' AND COALESCE((r->>'edit_needs_approval')::boolean,false) THEN needs := true; why := 'Editing needs admin approval'; END IF;
  IF needs AND NOT public.er_use_approval(_u, act, rid, m, NULL) THEN
    RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%||%', act, rid, m, why || ch USING ERRCODE='42501';
  END IF;

  IF act IN ('create','edit') AND acol IS NOT NULL AND NULLIF(r->>'max_amount','') IS NOT NULL THEN
    amt := COALESCE(NULLIF(n->>acol,'')::numeric,0) / adiv;
    oldamt := CASE WHEN act='edit' THEN COALESCE(NULLIF(o->>acol,'')::numeric,0) / adiv ELSE 0 END;
    IF amt > (r->>'max_amount')::numeric AND (act='create' OR amt > oldamt) THEN
      IF NOT public.er_use_approval(_u, act, CASE WHEN act='create' THEN NULL ELSE rid END, m, amt) THEN
        RAISE EXCEPTION 'ER_NEEDS_APPROVAL|%|%|%|%|Amount % is above your limit (%). Admin approval needed%', act, CASE WHEN act='create' THEN '' ELSE rid::text END, m, amt, amt, (r->>'max_amount'), ch USING ERRCODE='42501';
      END IF;
    END IF;
  END IF;
  RETURN COALESCE(NEW, OLD);
END $function$;
