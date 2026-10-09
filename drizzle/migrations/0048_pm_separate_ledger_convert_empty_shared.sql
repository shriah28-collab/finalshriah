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
    VALUES (_p, _shop, _date, auth.uid()) ON CONFLICT DO NOTHING;
  END IF;
  SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_p AND shop_id=_shop AND business_date=_date AND ledger_mode='individual' FOR UPDATE;
  IF _id IS NULL AND _create THEN
    UPDATE public.purchaser_daily_ledgers l SET ledger_mode='individual'
     WHERE l.purchaser_user_id=_p AND l.shop_id=_shop AND l.business_date=_date AND l.ledger_mode='shared'
       AND l.status='open' AND NOT public.pm_ledger_has_movements(l.id)
    RETURNING l.id INTO _id;
    IF _id IS NULL THEN RAISE EXCEPTION 'This shop has a Shared Ledger with entries on %. Close it before using separate ledgers.', _date; END IF;
  END IF;
  RETURN _id;
END $$;