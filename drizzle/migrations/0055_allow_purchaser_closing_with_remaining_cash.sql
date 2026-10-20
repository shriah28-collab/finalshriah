CREATE OR REPLACE FUNCTION public.pm_close_day(_ledger uuid, _note text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); l public.purchaser_daily_ledgers; c jsonb; t jsonb; _v int;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT (public.pm_is_admin(_uid) OR (public.pm_has(_uid,'closing.close') AND (public.pm_can_verify(_uid,l.purchaser_user_id,l.shop_id)
     OR (l.ledger_mode='shared' AND public.pm_shared_member(_uid,l.shop_id))))) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  IF l.business_date >= public.pm_today() AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Only past days can be closed.'; END IF;
  c := public.pm_ledger_close_check(_ledger);
  t := public.pm_ledger_totals(_ledger);
  IF (c->>'open_transfers')::int > 0 OR (c->>'open_returns')::int > 0 THEN RAISE EXCEPTION 'Cannot close: pending or disputed cash transfers/returns remain.'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected / correction-required entries must be corrected first.', c->>'rejected'; END IF;
  IF (c->>'unverified')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', c->>'unverified'; END IF;
  _v := coalesce(l.lock_count,0) + 1;
  INSERT INTO public.purchaser_ledger_closings(ledger_id,version,purchaser_user_id,owner_type,shop_id,business_date,final_balance_halalas,totals,verification_snapshot,note,closed_by)
  VALUES (_ledger,_v,l.purchaser_user_id,l.owner_type,l.shop_id,l.business_date,(t->>'official')::bigint,t,c,nullif(trim(_note),''),_uid);
  UPDATE public.purchaser_daily_ledgers SET status='locked', locked_by=_uid, locked_at=now(), lock_count=_v WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,CASE WHEN _v>1 THEN 'reclose_lock' ELSE 'close_lock' END,l.purchaser_user_id,l.shop_id,jsonb_build_object('status','open'),jsonb_build_object('status','locked','version',_v) || t || c,_note);
END $function$;
COMMENT ON FUNCTION public.pm_close_day(uuid,text) IS 'Closing preserves actual remaining cash as historical information, never carries it forward or creates settlement entries. All existing non-cash-balance validations remain enforced.';