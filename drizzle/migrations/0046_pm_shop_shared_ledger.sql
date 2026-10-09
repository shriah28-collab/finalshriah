CREATE TABLE public.purchaser_shop_ledger_modes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  mode text NOT NULL CHECK (mode IN ('shared','separate')),
  effective_from date NOT NULL,
  changed_by uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ON public.purchaser_shop_ledger_modes(shop_id, effective_from DESC, created_at DESC);
GRANT SELECT ON public.purchaser_shop_ledger_modes TO authenticated;
GRANT ALL ON public.purchaser_shop_ledger_modes TO service_role;
ALTER TABLE public.purchaser_shop_ledger_modes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "pm ledger modes read" ON public.purchaser_shop_ledger_modes FOR SELECT TO authenticated USING (true);

ALTER TABLE public.purchaser_daily_ledgers ADD COLUMN ledger_mode text NOT NULL DEFAULT 'individual' CHECK (ledger_mode IN ('individual','shared'));
CREATE UNIQUE INDEX purchaser_daily_ledgers_shared_uniq ON public.purchaser_daily_ledgers(shop_id, business_date) WHERE ledger_mode='shared';

CREATE OR REPLACE FUNCTION public.pm_shop_shared(_shop uuid, _date date)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT coalesce((SELECT mode='shared' FROM public.purchaser_shop_ledger_modes
    WHERE shop_id=_shop AND effective_from<=_date ORDER BY effective_from DESC, created_at DESC LIMIT 1), false)
$$;

CREATE OR REPLACE FUNCTION public.pm_shared_member(_uid uuid, _shop uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT _uid IS NOT NULL AND (public.pm_is_admin(_uid) OR public.pm_purchaser_shop_ok(_uid,_shop)
    OR public.pm_role_shop_ok(_uid,'purchases.create_cash',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'purchases.create_bank',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'purchases.create_due',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'cash.create_own',_shop,'entry'))
$$;

CREATE OR REPLACE FUNCTION public.pm_set_shop_ledger_mode(_shop uuid, _shared boolean)
RETURNS date LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _t date := public.pm_today(); _eff date; _cur boolean;
BEGIN
  IF NOT public.pm_is_admin(auth.uid()) THEN RAISE EXCEPTION 'permission denied: only Admin can change the shop ledger mode'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id=_shop AND NOT coalesce(is_deleted,false)) THEN RAISE EXCEPTION 'Shop not found or deactivated.'; END IF;
  -- Never mix ledgers on a day that already has purchaser ledgers: switch from the next business day.
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers WHERE shop_id=_shop AND business_date=_t AND owner_type='purchaser') THEN _eff := _t + 1; ELSE _eff := _t; END IF;
  _cur := public.pm_shop_shared(_shop,_eff);
  IF _cur = _shared AND NOT EXISTS (SELECT 1 FROM public.purchaser_shop_ledger_modes WHERE shop_id=_shop AND effective_from>_eff) THEN RETURN _eff; END IF;
  DELETE FROM public.purchaser_shop_ledger_modes WHERE shop_id=_shop AND effective_from>_eff;
  INSERT INTO public.purchaser_shop_ledger_modes(shop_id,mode,effective_from,changed_by) VALUES (_shop, CASE WHEN _shared THEN 'shared' ELSE 'separate' END, _eff, auth.uid());
  PERFORM public.pm_audit('ledger_mode',_shop,CASE WHEN _shared THEN 'shared_on' ELSE 'shared_off' END,NULL,_shop,NULL,jsonb_build_object('effective_from',_eff),NULL);
  RETURN _eff;
END $$;
GRANT EXECUTE ON FUNCTION public.pm_set_shop_ledger_mode(uuid,boolean) TO authenticated;

CREATE OR REPLACE FUNCTION public.pm_lock_ledger(_p uuid, _shop uuid, _date date, _create boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid;
BEGIN
  IF public.pm_shop_shared(_shop,_date) THEN
    IF _create THEN
      INSERT INTO public.purchaser_daily_ledgers(purchaser_user_id, shop_id, business_date, created_by, ledger_mode)
      VALUES (_p, _shop, _date, auth.uid(), 'shared') ON CONFLICT DO NOTHING;
    END IF;
    SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE shop_id=_shop AND business_date=_date AND ledger_mode='shared' FOR UPDATE;
    IF _id IS NULL AND _create THEN RAISE EXCEPTION 'This shop uses the Shared Ledger, but a separate ledger already exists for this date. Close it first.'; END IF;
    RETURN _id;
  END IF;
  IF _create THEN
    INSERT INTO public.purchaser_daily_ledgers(purchaser_user_id, shop_id, business_date, created_by)
    VALUES (_p, _shop, _date, auth.uid()) ON CONFLICT (purchaser_user_id, shop_id, business_date) DO NOTHING;
  END IF;
  SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_p AND shop_id=_shop AND business_date=_date AND ledger_mode='individual' FOR UPDATE;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_overdue_date(_p uuid, _shop uuid, _date date)
RETURNS date LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT min(l.business_date) FROM public.purchaser_daily_ledgers l
  WHERE l.shop_id=_shop AND l.business_date < _date
    AND ((l.ledger_mode='individual' AND l.purchaser_user_id=_p) OR (l.ledger_mode='shared' AND public.pm_shop_shared(_shop,_date)))
    AND ((public.pm_ledger_totals(l.id)->>'official')::bigint <> 0
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_transfers t WHERE t.ledger_id=l.id AND t.status IN ('pending','disputed'))
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_returns r WHERE r.ledger_id=l.id AND r.status IN ('pending','disputed')))
$$;

CREATE OR REPLACE FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE _id uuid; _t jsonb; _st text; _sh boolean := public.pm_shop_shared(_shop,_date);
BEGIN
  IF _sh THEN
    IF NOT (public.pm_shared_member(auth.uid(),_shop) OR public.pm_can_view_ledger_base(auth.uid(), _purchaser, _shop)) THEN RAISE EXCEPTION 'permission denied'; END IF;
    SELECT id, status INTO _id, _st FROM public.purchaser_daily_ledgers WHERE shop_id=_shop AND business_date=_date AND ledger_mode='shared';
  ELSE
    IF NOT (public.pm_can_view_ledger_base(auth.uid(), _purchaser, _shop)
            OR (auth.uid() <> _purchaser AND public.pm_role_shop_ok(auth.uid(),'daily.view_same_shop_balance',_shop,'entry'))) THEN
      RAISE EXCEPTION 'permission denied'; END IF;
    SELECT id, status INTO _id, _st FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_purchaser AND shop_id=_shop AND business_date=_date AND ledger_mode='individual';
  END IF;
  IF _id IS NULL THEN
    _t := jsonb_build_object('opening',0,'received',0,'pending_received',0,'purchases',0,'cash_purchases',0,'bank_purchases',0,'due_purchases',0,'purchase_count',0,'returned',0,'pending_return',0,'has_dispute',false,'official',0,'available',0);
  ELSE _t := public.pm_ledger_totals(_id); END IF;
  RETURN _t || jsonb_build_object('ledger_id', _id, 'ledger_status', _st, 'shared', _sh, 'overdue_date', public.pm_overdue_date(_purchaser, _shop, _date), 'today', public.pm_today());
END $$;

CREATE OR REPLACE FUNCTION public.pm_ledger_status(_ledger uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=public AS $$
DECLARE l public.purchaser_daily_ledgers;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger;
  IF l.id IS NULL OR NOT (public.pm_can_view_ledger(auth.uid(), l.purchaser_user_id, l.shop_id)
     OR (l.ledger_mode='shared' AND public.pm_shared_member(auth.uid(), l.shop_id))) THEN RAISE EXCEPTION 'permission denied'; END IF;
  RETURN public.pm_ledger_totals(_ledger) || public.pm_ledger_close_check(_ledger);
END $$;

CREATE OR REPLACE FUNCTION public.pm_shared_ledger_visible(_uid uuid, _ledger uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path=public AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers l WHERE l.id=_ledger AND l.ledger_mode='shared' AND public.pm_shared_member(_uid, l.shop_id))
$$;

CREATE POLICY "pm shared ledgers read" ON public.purchaser_daily_ledgers FOR SELECT TO authenticated USING (ledger_mode='shared' AND public.pm_shared_member(auth.uid(), shop_id));
CREATE POLICY "pm shared transfers read" ON public.purchaser_cash_transfers FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));
CREATE POLICY "pm shared purchases read" ON public.purchaser_purchase_entries FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));
CREATE POLICY "pm shared returns read" ON public.purchaser_cash_returns FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));
CREATE POLICY "pm shared closings read" ON public.purchaser_ledger_closings FOR SELECT TO authenticated USING (public.pm_shared_ledger_visible(auth.uid(), ledger_id));

CREATE OR REPLACE FUNCTION public.pm_close_day(_ledger uuid, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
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
  IF (c->>'official')::bigint <> 0 THEN RAISE EXCEPTION 'Cannot close: remaining balance must be SAR 0.00 (all cash returned and confirmed).'; END IF;
  IF (c->>'open_transfers')::int > 0 OR (c->>'open_returns')::int > 0 THEN RAISE EXCEPTION 'Cannot close: pending or disputed cash transfers/returns remain.'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected / correction-required entries must be corrected first.', c->>'rejected'; END IF;
  IF (c->>'unverified')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', c->>'unverified'; END IF;
  _v := coalesce(l.lock_count,0) + 1;
  INSERT INTO public.purchaser_ledger_closings(ledger_id,version,purchaser_user_id,owner_type,shop_id,business_date,final_balance_halalas,totals,verification_snapshot,note,closed_by)
  VALUES (_ledger,_v,l.purchaser_user_id,l.owner_type,l.shop_id,l.business_date,(t->>'official')::bigint,t,c,nullif(trim(_note),''),_uid);
  UPDATE public.purchaser_daily_ledgers SET status='locked', locked_by=_uid, locked_at=now(), lock_count=_v WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,CASE WHEN _v>1 THEN 'reclose_lock' ELSE 'close_lock' END,l.purchaser_user_id,l.shop_id,jsonb_build_object('status','open'),jsonb_build_object('status','locked','version',_v) || t || c,_note);
END $$;