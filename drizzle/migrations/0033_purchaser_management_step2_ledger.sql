ALTER TABLE public.purchaser_module_settings ALTER COLUMN business_timezone SET DEFAULT 'Asia/Riyadh';

CREATE OR REPLACE FUNCTION public.pm_has(_uid uuid, _key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid)
    OR public.rba_has(_uid, 'purchaser_mgmt.' || _key)
    OR (_key IN ('view','overview.view','history.view','companies.view')
        AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('daily.view') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('profile.view_own') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager')))
    OR (_key = 'verification.view' AND public.pm_has_resp(_uid,'verifier'))
    OR (_key = 'purchasers.view_assigned_purchasers' AND (public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('cash.confirm','cash.request','purchases.create','purchases.edit','purchases.void','returns.create') AND public.pm_has_resp(_uid,'purchaser'))
    OR (_key IN ('cash.give','returns.confirm') AND public.pm_has_resp(_uid,'manager'))
  )
$$;

CREATE OR REPLACE FUNCTION public.pm_my_access() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'is_admin', public.pm_is_admin(auth.uid()),
    'responsibilities', coalesce((SELECT jsonb_agg(DISTINCT responsibility) FROM public.purchaser_assignments WHERE user_id=auth.uid() AND is_active), '[]'::jsonb),
    'keys', coalesce((SELECT jsonb_agg(k) FROM unnest(ARRAY[
      'view','overview.view','daily.view','verification.view','history.view','management.view','profile.view_own',
      'purchasers.view_assigned_purchasers','purchasers.view_all_purchasers','companies.view','companies.create','companies.edit','companies.status',
      'assignments.view','assignments.create','assignments.edit','assignments.deactivate','shop_scope.manage','settings.view','settings.manage',
      'cash.give','cash.confirm','cash.request','purchases.create','purchases.edit','purchases.void','returns.create','returns.confirm',
      'ledger.view_all','audit.view']) k
      WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb)
  )
$$;

CREATE OR REPLACE FUNCTION public.pm_today() RETURNS date LANGUAGE sql STABLE AS $$ SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date $$;

CREATE OR REPLACE FUNCTION public.pm_purchaser_shop_ok(_p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_assignments a JOIN public.purchaser_assignment_shops s ON s.assignment_id=a.id
                 WHERE a.user_id=_p AND a.responsibility='purchaser' AND a.is_active AND s.shop_id=_shop)
$$;

CREATE OR REPLACE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid) OR public.pm_has(_uid,'ledger.view_all') OR _uid = _p
    OR (public.user_can_access_shop(_uid,_shop) AND (
         EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND m.manager_user_id=_uid AND m.purchaser_user_id=_p)
      OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
  )
$$;

CREATE TABLE public.purchaser_daily_ledgers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  opening_halalas bigint NOT NULL DEFAULT 0 CHECK (opening_halalas = 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open')),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid,
  UNIQUE (purchaser_user_id, shop_id, business_date)
);

CREATE TABLE public.purchaser_cash_transfers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES public.purchaser_daily_ledgers(id),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id),
  manager_user_id uuid NOT NULL REFERENCES public.profiles(id),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  amount_halalas bigint NOT NULL CHECK (amount_halalas > 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','disputed','cancelled')),
  note text, reference text, dispute_reason text, cancel_reason text,
  idempotency_key uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  responded_at timestamptz, responded_by uuid
);
CREATE INDEX pct_ledger_idx ON public.purchaser_cash_transfers(ledger_id);

CREATE TABLE public.purchaser_purchase_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES public.purchaser_daily_ledgers(id),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  company_id uuid NOT NULL REFERENCES public.purchaser_companies(id),
  amount_halalas bigint NOT NULL CHECK (amount_halalas > 0),
  invoice_number text, invoice_path text, notes text,
  status text NOT NULL DEFAULT 'valid' CHECK (status IN ('valid','voided')),
  verification_status text NOT NULL DEFAULT 'pending' CHECK (verification_status IN ('pending')),
  void_reason text, voided_by uuid, voided_at timestamptz,
  idempotency_key uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  updated_by uuid, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ppe_ledger_idx ON public.purchaser_purchase_entries(ledger_id);

CREATE TABLE public.purchaser_cash_returns (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ledger_id uuid NOT NULL REFERENCES public.purchaser_daily_ledgers(id),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id),
  manager_user_id uuid NOT NULL REFERENCES public.profiles(id),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  amount_halalas bigint NOT NULL CHECK (amount_halalas > 0),
  counted_halalas bigint CHECK (counted_halalas IS NULL OR counted_halalas >= 0),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','confirmed','disputed','cancelled')),
  note text, reference text, dispute_note text, cancel_reason text,
  replaces_return_id uuid REFERENCES public.purchaser_cash_returns(id),
  idempotency_key uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid, reviewed_at timestamptz, cancelled_by uuid, cancelled_at timestamptz
);
CREATE INDEX pcr_ledger_idx ON public.purchaser_cash_returns(ledger_id);

CREATE TABLE public.purchaser_cash_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchaser_user_id uuid NOT NULL REFERENCES public.profiles(id),
  manager_user_id uuid NOT NULL REFERENCES public.profiles(id),
  shop_id uuid NOT NULL REFERENCES public.shops(id),
  business_date date NOT NULL,
  amount_halalas bigint NOT NULL CHECK (amount_halalas > 0),
  note text,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','fulfilled','declined','cancelled')),
  idempotency_key uuid NOT NULL UNIQUE,
  created_by uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  closed_by uuid, closed_at timestamptz
);

CREATE TABLE public.purchaser_transaction_audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity text NOT NULL, entity_id uuid NOT NULL, action text NOT NULL,
  purchaser_user_id uuid, shop_id uuid,
  old_data jsonb, new_data jsonb, reason text,
  actor uuid, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ptal_entity_idx ON public.purchaser_transaction_audit_logs(entity_id);

GRANT SELECT ON public.purchaser_daily_ledgers, public.purchaser_cash_transfers, public.purchaser_purchase_entries,
  public.purchaser_cash_returns, public.purchaser_cash_requests, public.purchaser_transaction_audit_logs TO authenticated;
GRANT ALL ON public.purchaser_daily_ledgers, public.purchaser_cash_transfers, public.purchaser_purchase_entries,
  public.purchaser_cash_returns, public.purchaser_cash_requests, public.purchaser_transaction_audit_logs TO service_role;

ALTER TABLE public.purchaser_daily_ledgers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_cash_transfers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_purchase_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_cash_returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_cash_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchaser_transaction_audit_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pm ledgers read" ON public.purchaser_daily_ledgers FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));
CREATE POLICY "pm transfers read" ON public.purchaser_cash_transfers FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));
CREATE POLICY "pm purchases read" ON public.purchaser_purchase_entries FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));
CREATE POLICY "pm returns read" ON public.purchaser_cash_returns FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));
CREATE POLICY "pm requests read" ON public.purchaser_cash_requests FOR SELECT TO authenticated USING (public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id));
CREATE POLICY "pm audit read" ON public.purchaser_transaction_audit_logs FOR SELECT TO authenticated USING (
  public.pm_has(auth.uid(),'audit.view') OR (purchaser_user_id IS NOT NULL AND public.pm_can_view_ledger(auth.uid(), purchaser_user_id, shop_id)));

CREATE OR REPLACE FUNCTION public.pm_audit(_entity text, _id uuid, _action text, _p uuid, _shop uuid, _old jsonb, _new jsonb, _reason text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  INSERT INTO public.purchaser_transaction_audit_logs(entity, entity_id, action, purchaser_user_id, shop_id, old_data, new_data, reason, actor)
  VALUES (_entity, _id, _action, _p, _shop, _old, _new, _reason, auth.uid())
$$;

CREATE OR REPLACE FUNCTION public.pm_ledger_totals(_ledger uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  WITH t AS (
    SELECT
      (SELECT opening_halalas FROM public.purchaser_daily_ledgers WHERE id=_ledger) AS opening,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='confirmed'),0) AS received,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='pending'),0) AS pending_received,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid'),0) AS purchases,
      coalesce((SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid'),0) AS purchase_count,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='confirmed'),0) AS returned,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status IN ('pending','disputed')),0) AS pending_return,
      EXISTS (SELECT 1 FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='disputed') AS has_dispute
  )
  SELECT jsonb_build_object('opening', opening, 'received', received, 'pending_received', pending_received, 'purchases', purchases,
    'purchase_count', purchase_count, 'returned', returned, 'pending_return', pending_return, 'has_dispute', has_dispute,
    'official', opening + received - purchases - returned,
    'available', opening + received - purchases - returned - pending_return) FROM t
$$;

CREATE OR REPLACE FUNCTION public.pm_overdue_date(_p uuid, _shop uuid, _date date) RETURNS date
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT min(l.business_date) FROM public.purchaser_daily_ledgers l
  WHERE l.purchaser_user_id=_p AND l.shop_id=_shop AND l.business_date < _date AND (
    (public.pm_ledger_totals(l.id)->>'official')::bigint <> 0
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_transfers t WHERE t.ledger_id=l.id AND t.status IN ('pending','disputed'))
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_returns r WHERE r.ledger_id=l.id AND r.status IN ('pending','disputed')))
$$;

CREATE OR REPLACE FUNCTION public.pm_lock_ledger(_p uuid, _shop uuid, _date date, _create boolean) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid;
BEGIN
  IF _create THEN
    INSERT INTO public.purchaser_daily_ledgers(purchaser_user_id, shop_id, business_date, created_by)
    VALUES (_p, _shop, _date, auth.uid()) ON CONFLICT (purchaser_user_id, shop_id, business_date) DO NOTHING;
  END IF;
  SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_p AND shop_id=_shop AND business_date=_date FOR UPDATE;
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_check_overdue(_p uuid, _shop uuid, _ledger uuid, _entity text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _d date := public.pm_overdue_date(_p, _shop, public.pm_today());
BEGIN
  IF _d IS NULL THEN RETURN; END IF;
  IF public.pm_is_admin(auth.uid()) THEN
    PERFORM public.pm_audit(_entity, _ledger, 'overdue_override', _p, _shop, NULL, jsonb_build_object('overdue_date', _d), 'Admin exception');
    RETURN;
  END IF;
  RAISE EXCEPTION 'Overdue closing required: the ledger for % still has unreturned or unconfirmed cash. Resolve it first.', _d;
END $$;

CREATE OR REPLACE FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE _id uuid; _t jsonb;
BEGIN
  IF NOT public.pm_can_view_ledger(auth.uid(), _purchaser, _shop) THEN RAISE EXCEPTION 'permission denied'; END IF;
  SELECT id INTO _id FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_purchaser AND shop_id=_shop AND business_date=_date;
  IF _id IS NULL THEN
    _t := jsonb_build_object('opening',0,'received',0,'pending_received',0,'purchases',0,'purchase_count',0,'returned',0,'pending_return',0,'has_dispute',false,'official',0,'available',0);
  ELSE _t := public.pm_ledger_totals(_id); END IF;
  RETURN _t || jsonb_build_object('ledger_id', _id, 'overdue_date', public.pm_overdue_date(_purchaser, _shop, _date), 'today', public.pm_today());
END $$;

CREATE OR REPLACE FUNCTION public.pm_give_cash(_purchaser uuid, _shop uuid, _amount bigint, _note text, _reference text, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_transfers WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_has(_uid,'cash.give') THEN RAISE EXCEPTION 'permission denied: Give Cash'; END IF;
  IF _purchaser = _uid THEN RAISE EXCEPTION 'You cannot give cash to yourself.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF NOT public.pm_purchaser_shop_ok(_purchaser,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the Purchaser.'; END IF;
  IF NOT public.pm_is_admin(_uid) THEN
    IF NOT EXISTS (SELECT 1 FROM public.purchaser_manager_mappings WHERE is_active AND manager_user_id=_uid AND purchaser_user_id=_purchaser) THEN
      RAISE EXCEPTION 'You are not the assigned Manager for this Purchaser.'; END IF;
    IF NOT public.user_can_access_shop(_uid,_shop) THEN RAISE EXCEPTION 'You do not have access to this shop.'; END IF;
  END IF;
  _l := public.pm_lock_ledger(_purchaser,_shop,public.pm_today(),true);
  PERFORM public.pm_check_overdue(_purchaser,_shop,_l,'transfer');
  INSERT INTO public.purchaser_cash_transfers(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,note,reference,idempotency_key,created_by)
  VALUES (_l,_purchaser,_uid,_shop,public.pm_today(),_amount,nullif(trim(_note),''),nullif(trim(_reference),''),_idem,_uid) RETURNING id INTO _id;
  PERFORM public.pm_audit('transfer',_id,'create',_purchaser,_shop,NULL,jsonb_build_object('amount_halalas',_amount),NULL);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_respond_transfer(_id uuid, _action text, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_transfers;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Transfer not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF r.purchaser_user_id <> _uid OR r.manager_user_id = _uid OR NOT public.pm_has(_uid,'cash.confirm') THEN RAISE EXCEPTION 'Only the receiving Purchaser can respond to this transfer.'; END IF;
  IF _action = 'confirm' AND r.status IN ('pending','disputed') THEN
    UPDATE public.purchaser_cash_transfers SET status='confirmed', responded_at=now(), responded_by=_uid WHERE id=_id;
  ELSIF _action = 'dispute' AND r.status = 'pending' THEN
    IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason for the dispute.'; END IF;
    UPDATE public.purchaser_cash_transfers SET status='disputed', dispute_reason=trim(_reason), responded_at=now(), responded_by=_uid WHERE id=_id;
  ELSE RAISE EXCEPTION 'This transfer is already %.', r.status; END IF;
  PERFORM public.pm_audit('transfer',_id,_action,r.purchaser_user_id,r.shop_id,jsonb_build_object('status',r.status),jsonb_build_object('status',CASE WHEN _action='confirm' THEN 'confirmed' ELSE 'disputed' END),_reason);
END $$;

CREATE OR REPLACE FUNCTION public.pm_cancel_transfer(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_transfers;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Transfer not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF NOT (r.manager_user_id=_uid OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'Only the sending Manager can cancel this transfer.'; END IF;
  IF r.status NOT IN ('pending','disputed') THEN RAISE EXCEPTION 'Only pending or disputed transfers can be cancelled.'; END IF;
  UPDATE public.purchaser_cash_transfers SET status='cancelled', cancel_reason=nullif(trim(_reason),''), responded_at=now(), responded_by=_uid WHERE id=_id;
  PERFORM public.pm_audit('transfer',_id,'cancel',r.purchaser_user_id,r.shop_id,jsonb_build_object('status',r.status),jsonb_build_object('status','cancelled'),_reason);
END $$;

CREATE OR REPLACE FUNCTION public.pm_request_cash(_shop uuid, _manager uuid, _amount bigint, _note text, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_requests WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_has(_uid,'cash.request') THEN RAISE EXCEPTION 'permission denied: Request Cash'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF NOT public.pm_purchaser_shop_ok(_uid,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to you.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_manager_mappings WHERE is_active AND manager_user_id=_manager AND purchaser_user_id=_uid) THEN
    RAISE EXCEPTION 'Choose one of your assigned Managers.'; END IF;
  INSERT INTO public.purchaser_cash_requests(purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,note,idempotency_key,created_by)
  VALUES (_uid,_manager,_shop,public.pm_today(),_amount,nullif(trim(_note),''),_idem,_uid) RETURNING id INTO _id;
  PERFORM public.pm_audit('request',_id,'create',_uid,_shop,NULL,jsonb_build_object('amount_halalas',_amount),NULL);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_close_request(_id uuid, _status text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_requests;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_requests WHERE id=_id FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'open' THEN RAISE EXCEPTION 'This request is no longer open.'; END IF;
  IF _status = 'cancelled' AND r.purchaser_user_id <> _uid THEN RAISE EXCEPTION 'Only the requester can cancel.'; END IF;
  IF _status IN ('fulfilled','declined') AND r.manager_user_id <> _uid THEN RAISE EXCEPTION 'Only the requested Manager can close this request.'; END IF;
  IF _status NOT IN ('cancelled','fulfilled','declined') THEN RAISE EXCEPTION 'Invalid status.'; END IF;
  UPDATE public.purchaser_cash_requests SET status=_status, closed_by=_uid, closed_at=now() WHERE id=_id;
  PERFORM public.pm_audit('request',_id,_status,r.purchaser_user_id,r.shop_id,NULL,NULL,NULL);
END $$;

CREATE OR REPLACE FUNCTION public.pm_add_purchase(_shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint;
BEGIN
  SELECT id INTO _id FROM public.purchaser_purchase_entries WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_has(_uid,'purchases.create') THEN RAISE EXCEPTION 'permission denied: Add Purchase'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF NOT public.pm_purchaser_shop_ok(_uid,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to you.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  _l := public.pm_lock_ledger(_uid,_shop,public.pm_today(),true);
  PERFORM public.pm_check_overdue(_uid,_shop,_l,'purchase');
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Not enough cash. Available to spend: % halalas.', _avail; END IF;
  INSERT INTO public.purchaser_purchase_entries(ledger_id,purchaser_user_id,shop_id,business_date,company_id,amount_halalas,invoice_number,invoice_path,notes,idempotency_key,created_by)
  VALUES (_l,_uid,_shop,public.pm_today(),_company,_amount,nullif(trim(_invoice_number),''),_invoice_path,nullif(trim(_notes),''),_idem,_uid) RETURNING id INTO _id;
  PERFORM public.pm_audit('purchase',_id,'create',_uid,_shop,NULL,jsonb_build_object('company_id',_company,'amount_halalas',_amount),NULL);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_edit_purchase(_id uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _avail bigint;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Purchase not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF NOT ((r.purchaser_user_id=_uid AND public.pm_has(_uid,'purchases.edit')) OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'permission denied: Edit Purchase'; END IF;
  IF r.status <> 'valid' OR r.verification_status <> 'pending' THEN RAISE EXCEPTION 'Only valid entries awaiting verification can be corrected.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _company <> r.company_id AND NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path IS DISTINCT FROM r.invoice_path AND _invoice_path NOT LIKE r.purchaser_user_id::text || '/%' AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason for the correction.'; END IF;
  _avail := (public.pm_ledger_totals(r.ledger_id)->>'available')::bigint;
  IF _amount - r.amount_halalas > _avail THEN RAISE EXCEPTION 'Not enough cash for this increase. Available to spend: % halalas.', _avail; END IF;
  UPDATE public.purchaser_purchase_entries SET company_id=_company, amount_halalas=_amount, invoice_number=nullif(trim(_invoice_number),''),
    invoice_path=_invoice_path, notes=nullif(trim(_notes),''), updated_by=_uid, updated_at=now() WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,'edit',r.purchaser_user_id,r.shop_id,
    jsonb_build_object('company_id',r.company_id,'amount_halalas',r.amount_halalas,'invoice_number',r.invoice_number,'invoice_path',r.invoice_path,'notes',r.notes),
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'invoice_number',_invoice_number,'invoice_path',_invoice_path,'notes',_notes),_reason);
END $$;

CREATE OR REPLACE FUNCTION public.pm_void_purchase(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Purchase not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF NOT ((r.purchaser_user_id=_uid AND public.pm_has(_uid,'purchases.void')) OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'permission denied: Void Purchase'; END IF;
  IF r.status <> 'valid' OR r.verification_status <> 'pending' THEN RAISE EXCEPTION 'This purchase is already voided or verified.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  UPDATE public.purchaser_purchase_entries SET status='voided', void_reason=trim(_reason), voided_by=_uid, voided_at=now(), updated_by=_uid, updated_at=now() WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,'void',r.purchaser_user_id,r.shop_id,jsonb_build_object('status','valid'),jsonb_build_object('status','voided'),_reason);
END $$;

CREATE OR REPLACE FUNCTION public.pm_submit_return(_shop uuid, _date date, _manager uuid, _amount bigint, _note text, _reference text, _replaces uuid, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint; _old public.purchaser_cash_returns;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_returns WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_has(_uid,'returns.create') THEN RAISE EXCEPTION 'permission denied: Return Cash'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _date > public.pm_today() THEN RAISE EXCEPTION 'Invalid business date.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_manager_mappings WHERE is_active AND manager_user_id=_manager AND purchaser_user_id=_uid) THEN
    RAISE EXCEPTION 'Choose one of your assigned Managers.'; END IF;
  _l := public.pm_lock_ledger(_uid,_shop,_date,false);
  IF _l IS NULL THEN RAISE EXCEPTION 'There is no ledger for this shop and date.'; END IF;
  IF _replaces IS NOT NULL THEN
    SELECT * INTO _old FROM public.purchaser_cash_returns WHERE id=_replaces AND ledger_id=_l AND purchaser_user_id=_uid;
    IF _old.id IS NULL OR _old.status <> 'disputed' THEN RAISE EXCEPTION 'Only a disputed return can be corrected.'; END IF;
    UPDATE public.purchaser_cash_returns SET status='cancelled', cancel_reason='Replaced by corrected return', cancelled_by=_uid, cancelled_at=now() WHERE id=_replaces;
    PERFORM public.pm_audit('return',_replaces,'cancel',_uid,_shop,jsonb_build_object('status','disputed'),jsonb_build_object('status','cancelled'),'Replaced by corrected return');
  END IF;
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Return is more than the returnable balance (% halalas).', _avail; END IF;
  INSERT INTO public.purchaser_cash_returns(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,note,reference,replaces_return_id,idempotency_key,created_by)
  VALUES (_l,_uid,_manager,_shop,_date,_amount,nullif(trim(_note),''),nullif(trim(_reference),''),_replaces,_idem,_uid) RETURNING id INTO _id;
  PERFORM public.pm_audit('return',_id,'create',_uid,_shop,NULL,jsonb_build_object('amount_halalas',_amount,'replaces',_replaces),NULL);
  RETURN _id;
END $$;

CREATE OR REPLACE FUNCTION public.pm_review_return(_id uuid, _counted bigint, _note text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_returns; _st text;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Return not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.manager_user_id <> _uid OR r.purchaser_user_id = _uid OR NOT public.pm_has(_uid,'returns.confirm') THEN RAISE EXCEPTION 'Only the receiving Manager can confirm this return.'; END IF;
  IF r.status <> 'pending' THEN RAISE EXCEPTION 'This return is already %.', r.status; END IF;
  IF _counted IS NULL OR _counted < 0 THEN RAISE EXCEPTION 'Enter the counted amount.'; END IF;
  _st := CASE WHEN _counted = r.amount_halalas THEN 'confirmed' ELSE 'disputed' END;
  IF _st = 'disputed' AND coalesce(trim(_note),'') = '' THEN RAISE EXCEPTION 'Please explain the mismatch.'; END IF;
  UPDATE public.purchaser_cash_returns SET status=_st, counted_halalas=_counted, dispute_note=nullif(trim(_note),''), reviewed_by=_uid, reviewed_at=now() WHERE id=_id;
  PERFORM public.pm_audit('return',_id,CASE WHEN _st='confirmed' THEN 'confirm' ELSE 'dispute' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('status','pending','declared_halalas',r.amount_halalas),jsonb_build_object('status',_st,'counted_halalas',_counted),_note);
  RETURN _st;
END $$;

CREATE OR REPLACE FUNCTION public.pm_cancel_return(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_returns;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Return not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.purchaser_user_id <> _uid THEN RAISE EXCEPTION 'Only the Purchaser who submitted it can cancel.'; END IF;
  IF r.status NOT IN ('pending','disputed') THEN RAISE EXCEPTION 'This return is already %.', r.status; END IF;
  UPDATE public.purchaser_cash_returns SET status='cancelled', cancel_reason=nullif(trim(_reason),''), cancelled_by=_uid, cancelled_at=now() WHERE id=_id;
  PERFORM public.pm_audit('return',_id,'cancel',r.purchaser_user_id,r.shop_id,jsonb_build_object('status',r.status),jsonb_build_object('status','cancelled'),_reason);
END $$;

REVOKE EXECUTE ON FUNCTION public.pm_audit(text,uuid,text,uuid,uuid,jsonb,jsonb,text), public.pm_lock_ledger(uuid,uuid,date,boolean),
  public.pm_check_overdue(uuid,uuid,uuid,text), public.pm_ledger_totals(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pm_balance(uuid,uuid,date), public.pm_give_cash(uuid,uuid,bigint,text,text,uuid), public.pm_respond_transfer(uuid,text,text),
  public.pm_cancel_transfer(uuid,text), public.pm_request_cash(uuid,uuid,bigint,text,uuid), public.pm_close_request(uuid,text),
  public.pm_add_purchase(uuid,uuid,bigint,text,text,text,uuid), public.pm_edit_purchase(uuid,uuid,bigint,text,text,text,text), public.pm_void_purchase(uuid,text),
  public.pm_submit_return(uuid,date,uuid,bigint,text,text,uuid,uuid), public.pm_review_return(uuid,bigint,text), public.pm_cancel_return(uuid,text),
  public.pm_today(), public.pm_purchaser_shop_ok(uuid,uuid), public.pm_can_view_ledger(uuid,uuid,uuid) TO authenticated;

CREATE POLICY "pm invoices upload own" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id='purchaser-invoices' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "pm invoices read" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id='purchaser-invoices' AND ((storage.foldername(name))[1] = auth.uid()::text OR EXISTS (
    SELECT 1 FROM public.purchaser_purchase_entries e WHERE e.invoice_path = storage.objects.name AND public.pm_can_view_ledger(auth.uid(), e.purchaser_user_id, e.shop_id))));