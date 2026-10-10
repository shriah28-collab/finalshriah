CREATE OR REPLACE FUNCTION public.pm_verify_one(_id uuid, _action text, _reason text, _override boolean)
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _self boolean; _new text;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  _self := (r.created_by = _uid OR r.purchaser_user_id = _uid);
  -- Self-verification is checked first so the caller gets the real reason instead of a generic permission error.
  IF _self AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'You cannot verify your own entry. Another verifier must review it.'; END IF;
  IF NOT public.pm_can_verify(_uid, r.purchaser_user_id, r.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be verified.'; END IF;
  IF r.verification_status <> 'pending' THEN RAISE EXCEPTION 'Entry is already %.', replace(r.verification_status,'_',' '); END IF;
  IF _action = 'verify' AND _self AND NOT (coalesce(_override,false) AND coalesce(trim(_reason),'') <> '') THEN
    RAISE EXCEPTION 'This is your own entry. Use Admin Override with a reason.'; END IF;
  IF _action IN ('reject','correction') AND coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  _new := CASE _action WHEN 'verify' THEN 'verified' WHEN 'reject' THEN 'rejected' WHEN 'correction' THEN 'correction_requested' ELSE NULL END;
  IF _new IS NULL THEN RAISE EXCEPTION 'Invalid action.'; END IF;
  UPDATE public.purchaser_purchase_entries SET verification_status=_new, verified_by=_uid, verified_at=now(),
    verification_note=nullif(trim(_reason),''), admin_override=(_action='verify' AND _self) WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN _action='verify' AND _self THEN 'admin_override_verify' ELSE _action END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('verification_status',r.verification_status),jsonb_build_object('verification_status',_new,'admin_override',_action='verify' AND _self),_reason);
  RETURN _new;
END $function$;