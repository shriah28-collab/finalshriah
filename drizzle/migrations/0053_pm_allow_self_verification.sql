CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
        AND (_uid = _p
             OR NOT public.rba_has(_uid,'purchaser_mgmt.verification.assigned_only')
             OR NOT EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid)
             OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
    OR (public.pm_shop_verifier(_uid,_shop)
        AND (public.pm_has(_uid,'verification.verify') OR public.pm_has(_uid,'verification.verify_purchase') OR public.pm_has(_uid,'verification.verify_cash')))
$function$;

CREATE OR REPLACE FUNCTION public.pm_verify_one(_id uuid, _action text, _reason text, _override boolean)
 RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _new text;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  -- Self-verification is allowed: Verify permission + shop scope decide, never the creator's identity.
  IF NOT public.pm_can_verify(_uid, r.purchaser_user_id, r.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be verified.'; END IF;
  IF r.verification_status <> 'pending' THEN RAISE EXCEPTION 'Entry is already %.', replace(r.verification_status,'_',' '); END IF;
  IF _action IN ('reject','correction') AND coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  _new := CASE _action WHEN 'verify' THEN 'verified' WHEN 'reject' THEN 'rejected' WHEN 'correction' THEN 'correction_requested' ELSE NULL END;
  IF _new IS NULL THEN RAISE EXCEPTION 'Invalid action.'; END IF;
  UPDATE public.purchaser_purchase_entries SET verification_status=_new, verified_by=_uid, verified_at=now(),
    verification_note=nullif(trim(_reason),''), admin_override=false WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,_action,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('verification_status',r.verification_status),jsonb_build_object('verification_status',_new,'self_verified',(r.created_by=_uid OR r.purchaser_user_id=_uid)),_reason);
  RETURN _new;
END $function$;

CREATE OR REPLACE FUNCTION public.pm_verify_cash(_id uuid, _approve boolean, _note text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); t public.purchaser_cash_transfers; _st text;
BEGIN
  SELECT * INTO t FROM public.purchaser_cash_transfers WHERE id=_id FOR UPDATE;
  IF t.id IS NULL OR t.entry_method<>'self_recorded' THEN RAISE EXCEPTION 'Only self-recorded Money Received needs verification.'; END IF;
  IF t.status<>'confirmed' THEN RAISE EXCEPTION 'This entry is no longer active.'; END IF;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=t.ledger_id;
  IF _st='locked' THEN RAISE EXCEPTION 'This business date has already been closed.'; END IF;
  IF NOT public.pm_is_admin(_uid) AND NOT public.pm_can_verify(_uid,t.purchaser_user_id,t.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify Money Received'; END IF;
  IF coalesce(t.verification_status,'pending') <> 'pending' THEN RAISE EXCEPTION 'Entry is already %.', t.verification_status; END IF;
  IF NOT _approve AND coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'Enter a reason for rejecting.'; END IF;
  UPDATE public.purchaser_cash_transfers SET verification_status=CASE WHEN _approve THEN 'verified' ELSE 'rejected' END,
    verified_by=_uid, verified_at=now(), verification_note=nullif(trim(_note),'') WHERE id=_id;
  PERFORM public.pm_audit('transfer',_id,CASE WHEN _approve THEN 'verify' ELSE 'reject' END,
    t.purchaser_user_id,t.shop_id,jsonb_build_object('verification_status',t.verification_status),
    jsonb_build_object('verification_status',CASE WHEN _approve THEN 'verified' ELSE 'rejected' END,'self_verified',_uid IN (t.created_by,t.purchaser_user_id)),nullif(trim(_note),''));
END $function$;