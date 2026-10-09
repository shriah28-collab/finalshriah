ALTER TABLE public.purchaser_cash_transfers
  ADD COLUMN IF NOT EXISTS entry_method text NOT NULL DEFAULT 'manager_transfer',
  ADD COLUMN IF NOT EXISTS received_source text,
  ADD COLUMN IF NOT EXISTS received_from_user uuid,
  ADD COLUMN IF NOT EXISTS verification_status text,
  ADD COLUMN IF NOT EXISTS verified_by uuid,
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_note text;
ALTER TABLE public.purchaser_cash_transfers ADD CONSTRAINT pct_entry_method_chk CHECK (entry_method IN ('manager_transfer','self_recorded'));
ALTER TABLE public.purchaser_cash_transfers ADD CONSTRAINT pct_verif_chk CHECK (verification_status IS NULL OR verification_status IN ('pending','verified','rejected'));

-- Shops where the user may self-record Money Received (Admin: all active shops).
CREATE OR REPLACE FUNCTION public.pm_cash_own_shops()
RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(s.id), '{}') FROM public.shops s
  WHERE NOT coalesce(s.is_deleted,false)
    AND (public.pm_is_admin(auth.uid())
      OR (public.rba_has(auth.uid(),'purchaser_mgmt.cash.create_own') AND public.pm_role_shop_ok(auth.uid(),'cash.create_own',s.id,'entry')))
$$;
GRANT EXECUTE ON FUNCTION public.pm_cash_own_shops() TO authenticated;

CREATE OR REPLACE FUNCTION public.pm_self_receive(_purchaser uuid, _shop uuid, _date date, _source text, _from_user uuid, _source_note text, _amount bigint, _reference text, _notes text, _idem uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _st text; _admin boolean := public.pm_is_admin(auth.uid());
  _p uuid := coalesce(_purchaser, auth.uid()); _own boolean; _d date := coalesce(_date, public.pm_today()); _src text;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_transfers WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  _own := (_p = _uid);
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _source NOT IN ('manager','admin','shop_cash','other') THEN RAISE EXCEPTION 'Choose who the money was received from.'; END IF;
  IF _source='other' AND coalesce(trim(_source_note),'')='' THEN RAISE EXCEPTION 'Describe the source of the money.'; END IF;
  IF _source='manager' AND _from_user IS NULL THEN RAISE EXCEPTION 'Choose the Manager who gave the money.'; END IF;
  IF _d > public.pm_today() THEN RAISE EXCEPTION 'Received date cannot be in the future.'; END IF;
  IF EXISTS (SELECT 1 FROM public.shops WHERE id=_shop AND coalesce(is_deleted,false)) THEN RAISE EXCEPTION 'This shop is deactivated. New entries are not allowed.'; END IF;
  IF _admin THEN
    IF NOT _own AND NOT public.pm_purchaser_shop_ok(_p,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the selected Purchaser.'; END IF;
    IF _own THEN _l := public.pm_admin_own_ledger(_shop,_d,true); ELSE _l := public.pm_lock_ledger(_p,_shop,_d,true); END IF;
  ELSE
    IF NOT _own THEN RAISE EXCEPTION 'permission denied: you can only record Money Received for yourself'; END IF;
    IF NOT public.rba_has(_uid,'purchaser_mgmt.cash.create_own') THEN RAISE EXCEPTION 'permission denied: Create Own Money Received'; END IF;
    IF NOT public.pm_role_shop_ok(_uid,'cash.create_own',_shop,'entry') THEN RAISE EXCEPTION 'This shop is not in your Shop-wise Entry Access for Money Received.'; END IF;
    _l := public.pm_lock_ledger(_uid,_shop,_d,true);
  END IF;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=_l;
  IF _st = 'locked' THEN RAISE EXCEPTION 'This business date has already been closed. New entries are not allowed.'; END IF;
  IF EXISTS (SELECT 1 FROM public.purchaser_cash_transfers WHERE ledger_id=_l AND status='pending' AND amount_halalas=_amount) THEN
    RAISE EXCEPTION 'A pending Manager transfer of this amount is waiting for you on this day. Confirm that transfer instead of recording it again.';
  END IF;
  IF EXISTS (SELECT 1 FROM public.purchaser_cash_transfers WHERE ledger_id=_l AND entry_method='self_recorded' AND status='confirmed'
             AND amount_halalas=_amount AND received_source=_source AND created_at > now() - interval '2 minutes') THEN
    RAISE EXCEPTION 'The same Money Received was just recorded. Check Recent Entries before saving again.';
  END IF;
  _src := CASE _source WHEN 'manager' THEN 'Manager' WHEN 'admin' THEN 'Admin' WHEN 'shop_cash' THEN 'Shop Cash' ELSE 'Other: '||trim(_source_note) END;
  INSERT INTO public.purchaser_cash_transfers(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,status,note,reference,idempotency_key,created_by,owner_type,
    entry_method,received_source,received_from_user,verification_status)
  VALUES (_l,_p,coalesce(_from_user,_uid),_shop,_d,_amount,'confirmed',
    'Self Recorded — from '||_src||coalesce(' · '||nullif(trim(_notes),''),''),nullif(trim(_reference),''),_idem,_uid,
    CASE WHEN _admin AND _own THEN 'admin' ELSE 'purchaser' END,'self_recorded',_source,_from_user,'pending') RETURNING id INTO _id;
  PERFORM public.pm_audit('transfer',_id,'self_recorded_receipt',_p,_shop,NULL,
    jsonb_build_object('amount_halalas',_amount,'source',_src,'received_from_user',_from_user,'business_date',_d,'created_by',_uid),NULL);
  RETURN _id;
END $$;
GRANT EXECUTE ON FUNCTION public.pm_self_receive(uuid,uuid,date,text,uuid,text,bigint,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pm_verify_cash(_id uuid, _approve boolean, _note text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid := auth.uid(); t public.purchaser_cash_transfers; _st text; _override boolean := false;
BEGIN
  SELECT * INTO t FROM public.purchaser_cash_transfers WHERE id=_id FOR UPDATE;
  IF t.id IS NULL OR t.entry_method<>'self_recorded' THEN RAISE EXCEPTION 'Only self-recorded Money Received needs verification.'; END IF;
  IF t.status<>'confirmed' THEN RAISE EXCEPTION 'This entry is no longer active.'; END IF;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=t.ledger_id;
  IF _st='locked' THEN RAISE EXCEPTION 'This business date has already been closed.'; END IF;
  IF NOT public.pm_is_admin(_uid) AND NOT public.pm_can_verify(_uid,t.purchaser_user_id,t.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify Money Received'; END IF;
  IF _uid IN (t.created_by, t.purchaser_user_id) THEN
    IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'You cannot verify your own entry.'; END IF;
    IF coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'Admin override needs a reason.'; END IF;
    _override := true;
  END IF;
  IF NOT _approve AND coalesce(trim(_note),'')='' THEN RAISE EXCEPTION 'Enter a reason for rejecting.'; END IF;
  UPDATE public.purchaser_cash_transfers SET verification_status=CASE WHEN _approve THEN 'verified' ELSE 'rejected' END,
    verified_by=_uid, verified_at=now(), verification_note=nullif(trim(_note),'') WHERE id=_id;
  PERFORM public.pm_audit('transfer',_id,CASE WHEN _approve THEN (CASE WHEN _override THEN 'admin_override_verify' ELSE 'verify' END) ELSE 'reject' END,
    t.purchaser_user_id,t.shop_id,jsonb_build_object('verification_status',t.verification_status),
    jsonb_build_object('verification_status',CASE WHEN _approve THEN 'verified' ELSE 'rejected' END),nullif(trim(_note),''));
END $$;
GRANT EXECUTE ON FUNCTION public.pm_verify_cash(uuid,boolean,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.pm_ledger_close_check(_ledger uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
  SELECT jsonb_build_object(
    'official', (public.pm_ledger_totals(_ledger)->>'official')::bigint,
    'open_transfers', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'open_returns', (SELECT count(*) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'disputed_returns', (SELECT count(*) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='disputed'),
    'disputed_transfers', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='disputed'),
    'unverified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status<>'verified')
       + (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='confirmed' AND entry_method='self_recorded' AND verification_status<>'verified'),
    'unverified_cash', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='confirmed' AND entry_method='self_recorded' AND verification_status<>'verified'),
    'pending', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='pending'),
    'rejected', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status IN ('rejected','correction_requested'))
       + (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='confirmed' AND entry_method='self_recorded' AND verification_status='rejected'),
    'verified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='verified'),
    'override_verified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='verified' AND admin_override),
    'closings', (SELECT count(*) FROM public.purchaser_ledger_closings WHERE ledger_id=_ledger))
$function$;

-- Shared Company Master: anyone allowed to create purchases can read active companies.
CREATE POLICY pm_companies_select_creators ON public.purchaser_companies FOR SELECT TO authenticated
USING (is_active AND (public.pm_typed_create(auth.uid()) OR public.pm_has(auth.uid(),'purchases.create') OR public.pm_is_admin(auth.uid())));