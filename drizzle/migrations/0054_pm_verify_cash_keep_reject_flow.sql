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
  IF t.verification_status = 'verified' THEN RAISE EXCEPTION 'Entry is already verified.'; END IF;
  IF NOT _approve AND coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'Enter a reason for rejecting.'; END IF;
  UPDATE public.purchaser_cash_transfers SET verification_status=CASE WHEN _approve THEN 'verified' ELSE 'rejected' END,
    verified_by=_uid, verified_at=now(), verification_note=nullif(trim(_note),'') WHERE id=_id;
  PERFORM public.pm_audit('transfer',_id,CASE WHEN _approve THEN 'verify' ELSE 'reject' END,
    t.purchaser_user_id,t.shop_id,jsonb_build_object('verification_status',t.verification_status),
    jsonb_build_object('verification_status',CASE WHEN _approve THEN 'verified' ELSE 'rejected' END,'self_verified',_uid IN (t.created_by,t.purchaser_user_id)),nullif(trim(_note),''));
END $function$;