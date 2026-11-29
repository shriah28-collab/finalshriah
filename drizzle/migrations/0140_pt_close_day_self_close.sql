-- Users whose Purchase Tax entries need no verification (Entry Rules) may close & lock their own shop's day.
CREATE OR REPLACE FUNCTION public.pt_close_day(_ledger uuid, _note text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers; b jsonb; _v int; _pend int; _rej int; _self boolean;
BEGIN
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  _self := _uid IS NOT NULL AND NOT public.er_is_admin(_uid)
    AND COALESCE((public.er_rules(_uid)->'modules'->'purchase_tax'->>'needs_verify')::boolean, true) = false
    AND public.pt_can_shop('purchase_tax.entry.create', l.shop_id);
  IF NOT (public.pt_can_shop('purchase_tax.close.close', l.shop_id) OR _self) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  b := public.pt_balance(l.shop_id, l.business_date);
  _pend := (b->>'pending')::int; _rej := (b->>'rejected')::int;
  IF _rej > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected entries must be corrected first.', _rej; END IF;
  IF _pend > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', _pend; END IF;
  _v := l.lock_count + 1;
  INSERT INTO public.pt_ledger_closings (ledger_id, version, shop_id, business_date, final_balance_halalas, totals, verification_snapshot, note, closed_by)
    VALUES (_ledger, _v, l.shop_id, l.business_date, (b->>'cash_remaining')::bigint, b,
      jsonb_build_object('pending', _pend, 'verified', (b->>'verified')::int, 'rejected', _rej), nullif(trim(_note), ''), _uid);
  UPDATE public.pt_daily_ledgers SET status = 'locked', locked_by = _uid, locked_at = now(), lock_count = _v WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
    VALUES (NULL, CASE WHEN _v > 1 THEN 'reclose_lock' ELSE 'close_lock' END, jsonb_build_object('ledger', _ledger, 'status', 'open'),
      jsonb_build_object('ledger', _ledger, 'status', 'locked', 'version', _v) || b);
END $function$;
