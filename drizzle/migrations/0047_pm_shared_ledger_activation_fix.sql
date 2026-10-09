CREATE OR REPLACE FUNCTION public.pm_ledger_has_movements(_ledger uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status <> 'cancelled')
      OR EXISTS (SELECT 1 FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status = 'valid')
      OR EXISTS (SELECT 1 FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status <> 'cancelled')
$$;

-- Activation date + reason for a pending change, so the UI never shows "Shared" before it is effective.
CREATE OR REPLACE FUNCTION public.pm_set_shop_ledger_mode(_shop uuid, _shared boolean)
RETURNS date LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _t date := public.pm_today(); _eff date; _cur boolean;
BEGIN
  IF NOT public.pm_is_admin(auth.uid()) THEN RAISE EXCEPTION 'permission denied: only Admin can change the shop ledger mode'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id=_shop AND NOT coalesce(is_deleted,false)) THEN RAISE EXCEPTION 'Shop not found or deactivated.'; END IF;
  -- Activate today only when no purchaser ledger of today (individual or shared) holds real financial movements.
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers l WHERE l.shop_id=_shop AND l.business_date=_t AND l.owner_type='purchaser'
             AND (l.status='locked' OR public.pm_ledger_has_movements(l.id))) THEN _eff := _t + 1; ELSE _eff := _t; END IF;
  _cur := public.pm_shop_shared(_shop,_eff);
  IF _cur = _shared AND NOT EXISTS (SELECT 1 FROM public.purchaser_shop_ledger_modes WHERE shop_id=_shop AND effective_from>_eff) THEN RETURN _eff; END IF;
  DELETE FROM public.purchaser_shop_ledger_modes WHERE shop_id=_shop AND effective_from>=_eff AND effective_from>_t;
  INSERT INTO public.purchaser_shop_ledger_modes(shop_id,mode,effective_from,changed_by) VALUES (_shop, CASE WHEN _shared THEN 'shared' ELSE 'separate' END, _eff, auth.uid());
  PERFORM public.pm_audit('ledger_mode',_shop,CASE WHEN _shared THEN 'shared_on' ELSE 'shared_off' END,NULL,_shop,NULL,jsonb_build_object('effective_from',_eff),NULL);
  RETURN _eff;
END $$;

-- Shared shops: one ledger per shop+date. An empty open individual/shared ledger of the day is converted instead of duplicated.
CREATE OR REPLACE FUNCTION public.pm_lock_ledger(_p uuid, _shop uuid, _date date, _create boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid; _sh boolean := public.pm_shop_shared(_shop,_date);
BEGIN
  IF _sh THEN
    SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE shop_id=_shop AND business_date=_date AND ledger_mode='shared' FOR UPDATE;
    IF _id IS NOT NULL OR NOT _create THEN RETURN _id; END IF;
    INSERT INTO public.purchaser_daily_ledgers(purchaser_user_id, shop_id, business_date, created_by, ledger_mode)
    VALUES (_p, _shop, _date, auth.uid(), 'shared') ON CONFLICT DO NOTHING;
    SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE shop_id=_shop AND business_date=_date AND ledger_mode='shared' FOR UPDATE;
    IF _id IS NULL THEN
      UPDATE public.purchaser_daily_ledgers l SET ledger_mode='shared'
       WHERE l.purchaser_user_id=_p AND l.shop_id=_shop AND l.business_date=_date AND l.ledger_mode='individual' AND l.owner_type='purchaser'
         AND l.status='open' AND NOT public.pm_ledger_has_movements(l.id)
      RETURNING l.id INTO _id;
    END IF;
    IF _id IS NULL THEN RAISE EXCEPTION 'This shop uses the Shared Ledger, but your separate ledger for % already has entries. Close it first.', _date; END IF;
    RETURN _id;
  END IF;
  IF _create THEN
    INSERT INTO public.purchaser_daily_ledgers(purchaser_user_id, shop_id, business_date, created_by)
    VALUES (_p, _shop, _date, auth.uid()) ON CONFLICT (purchaser_user_id, shop_id, business_date) DO NOTHING;
  END IF;
  SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_p AND shop_id=_shop AND business_date=_date AND ledger_mode='individual' FOR UPDATE;
  RETURN _id;
END $$;