ALTER TABLE public.purchaser_purchase_entries DROP CONSTRAINT IF EXISTS purchaser_purchase_entries_verification_status_check;
ALTER TABLE public.purchaser_purchase_entries ADD CONSTRAINT purchaser_purchase_entries_verification_status_check
  CHECK (verification_status IN ('pending','verified','rejected','correction_requested'));
ALTER TABLE public.purchaser_purchase_entries
  ADD COLUMN IF NOT EXISTS verified_by uuid, ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_note text, ADD COLUMN IF NOT EXISTS admin_override boolean NOT NULL DEFAULT false;

ALTER TABLE public.purchaser_daily_ledgers DROP CONSTRAINT IF EXISTS purchaser_daily_ledgers_status_check;
ALTER TABLE public.purchaser_daily_ledgers ADD CONSTRAINT purchaser_daily_ledgers_status_check CHECK (status IN ('open','locked'));
ALTER TABLE public.purchaser_daily_ledgers
  ADD COLUMN IF NOT EXISTS locked_by uuid, ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS reopened_by uuid, ADD COLUMN IF NOT EXISTS reopened_at timestamptz,
  ADD COLUMN IF NOT EXISTS reopen_reason text, ADD COLUMN IF NOT EXISTS lock_count integer NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.pm_has(_uid uuid, _key text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid)
    OR public.rba_has(_uid, 'purchaser_mgmt.' || _key)
    OR (_key IN ('view','overview.view','history.view','companies.view')
        AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('daily.view') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('profile.view_own') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager')))
    OR (_key IN ('verification.view','verification.verify','verification.bulk','closing.close') AND public.pm_has_resp(_uid,'verifier'))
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
      'ledger.view_all','audit.view','verification.verify','verification.bulk','closing.close','closing.reopen']) k
      WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb)
  )
$$;

-- Locked ledgers refuse any change to their transactions
CREATE OR REPLACE FUNCTION public.pm_ledger_lock_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers WHERE id = NEW.ledger_id AND status = 'locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pm_lock_guard_transfers BEFORE INSERT OR UPDATE ON public.purchaser_cash_transfers FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();
CREATE TRIGGER pm_lock_guard_purchases BEFORE INSERT OR UPDATE ON public.purchaser_purchase_entries FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();
CREATE TRIGGER pm_lock_guard_returns BEFORE INSERT OR UPDATE ON public.purchaser_cash_returns FOR EACH ROW EXECUTE FUNCTION public.pm_ledger_lock_guard();

-- Admin: purchase for any purchaser (ledger owner = purchaser, created_by = admin)
CREATE OR REPLACE FUNCTION public.pm_add_purchase_for(_purchaser uuid, _shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint;
BEGIN
  SELECT id INTO _id FROM public.purchaser_purchase_entries WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: only Admin can add purchases for another Purchaser'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF NOT public.pm_purchaser_shop_ok(_purchaser,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the selected Purchaser.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  _l := public.pm_lock_ledger(_purchaser,_shop,public.pm_today(),true);
  PERFORM public.pm_check_overdue(_purchaser,_shop,_l,'purchase');
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Not enough cash. Available to spend: % halalas.', _avail; END IF;
  INSERT INTO public.purchaser_purchase_entries(ledger_id,purchaser_user_id,shop_id,business_date,company_id,amount_halalas,invoice_number,invoice_path,notes,idempotency_key,created_by)
  VALUES (_l,_purchaser,_shop,public.pm_today(),_company,_amount,nullif(trim(_invoice_number),''),_invoice_path,nullif(trim(_notes),''),_idem,_uid) RETURNING id INTO _id;
  PERFORM public.pm_audit('purchase',_id,'admin_create',_purchaser,_shop,NULL,jsonb_build_object('company_id',_company,'amount_halalas',_amount,'created_by_admin',_uid),NULL);
  RETURN _id;
END $$;

-- Corrections: allowed until verified; any correction sends the entry back to Pending Verification
CREATE OR REPLACE FUNCTION public.pm_edit_purchase(_id uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _avail bigint;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Purchase not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF NOT ((r.purchaser_user_id=_uid AND public.pm_has(_uid,'purchases.edit')) OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'permission denied: Edit Purchase'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be corrected.'; END IF;
  IF r.verification_status = 'verified' AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Verified entries can only be corrected by an Admin.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _company <> r.company_id AND NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path IS DISTINCT FROM r.invoice_path AND _invoice_path NOT LIKE r.purchaser_user_id::text || '/%' AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason for the correction.'; END IF;
  _avail := (public.pm_ledger_totals(r.ledger_id)->>'available')::bigint;
  IF _amount - r.amount_halalas > _avail THEN RAISE EXCEPTION 'Not enough cash for this increase. Available to spend: % halalas.', _avail; END IF;
  UPDATE public.purchaser_purchase_entries SET company_id=_company, amount_halalas=_amount, invoice_number=nullif(trim(_invoice_number),''),
    invoice_path=_invoice_path, notes=nullif(trim(_notes),''), updated_by=_uid, updated_at=now(),
    verification_status='pending', verified_by=NULL, verified_at=NULL, admin_override=false WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN r.purchaser_user_id<>_uid THEN 'admin_edit' ELSE 'edit' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('company_id',r.company_id,'amount_halalas',r.amount_halalas,'invoice_number',r.invoice_number,'invoice_path',r.invoice_path,'notes',r.notes,'verification_status',r.verification_status),
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'invoice_number',_invoice_number,'invoice_path',_invoice_path,'notes',_notes,'verification_status','pending'),_reason);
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
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'This purchase is already voided.'; END IF;
  IF r.verification_status = 'verified' AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Verified entries can only be voided by an Admin.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  UPDATE public.purchaser_purchase_entries SET status='voided', void_reason=trim(_reason), voided_by=_uid, voided_at=now(), updated_by=_uid, updated_at=now() WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN r.purchaser_user_id<>_uid THEN 'admin_void' ELSE 'void' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('status','valid','verification_status',r.verification_status),jsonb_build_object('status','voided'),_reason);
END $$;

-- Verification
CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.pm_is_admin(_uid) OR (public.pm_has(_uid,'verification.verify') AND _uid <> _p AND public.user_can_access_shop(_uid,_shop)
    AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
$$;

CREATE OR REPLACE FUNCTION public.pm_verify_one(_id uuid, _action text, _reason text, _override boolean) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _self boolean; _new text;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF NOT public.pm_can_verify(_uid, r.purchaser_user_id, r.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be verified.'; END IF;
  IF r.verification_status <> 'pending' THEN RAISE EXCEPTION 'Entry is already %.', replace(r.verification_status,'_',' '); END IF;
  _self := (r.created_by = _uid OR r.purchaser_user_id = _uid);
  IF _self AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'You cannot verify your own entry.'; END IF;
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
END $$;

CREATE OR REPLACE FUNCTION public.pm_bulk_verify(_ids uuid[], _override_reason text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _i uuid; _ok int := 0; _skipped jsonb := '[]'::jsonb;
BEGIN
  IF NOT (public.pm_is_admin(auth.uid()) OR public.pm_has(auth.uid(),'verification.bulk')) THEN RAISE EXCEPTION 'permission denied: Bulk Verify'; END IF;
  FOREACH _i IN ARRAY coalesce(_ids, ARRAY[]::uuid[]) LOOP
    BEGIN
      PERFORM public.pm_verify_one(_i,'verify',_override_reason, nullif(trim(coalesce(_override_reason,'')),'') IS NOT NULL);
      _ok := _ok + 1;
    EXCEPTION WHEN others THEN _skipped := _skipped || jsonb_build_object('id',_i,'reason',SQLERRM);
    END;
  END LOOP;
  RETURN jsonb_build_object('verified',_ok,'skipped',_skipped);
END $$;

-- Admin cash overrides
CREATE OR REPLACE FUNCTION public.pm_admin_confirm_transfer(_id uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_transfers;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'An override reason is required.'; END IF;
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Transfer not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_transfers WHERE id=_id;
  IF r.status NOT IN ('pending','disputed') THEN RAISE EXCEPTION 'This transfer is already %.', r.status; END IF;
  UPDATE public.purchaser_cash_transfers SET status='confirmed', responded_at=now(), responded_by=_uid WHERE id=_id;
  PERFORM public.pm_audit('transfer',_id,'admin_override_confirm',r.purchaser_user_id,r.shop_id,jsonb_build_object('status',r.status),jsonb_build_object('status','confirmed'),_reason);
END $$;

CREATE OR REPLACE FUNCTION public.pm_review_return(_id uuid, _counted bigint, _note text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_returns; _st text; _adm boolean;
BEGIN
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Return not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  _adm := public.pm_is_admin(_uid) AND r.manager_user_id <> _uid;
  IF r.purchaser_user_id = _uid THEN RAISE EXCEPTION 'You cannot confirm your own return.'; END IF;
  IF NOT _adm AND (r.manager_user_id <> _uid OR NOT public.pm_has(_uid,'returns.confirm')) THEN RAISE EXCEPTION 'Only the receiving Manager can confirm this return.'; END IF;
  IF r.status <> 'pending' THEN RAISE EXCEPTION 'This return is already %.', r.status; END IF;
  IF _counted IS NULL OR _counted < 0 THEN RAISE EXCEPTION 'Enter the counted amount.'; END IF;
  _st := CASE WHEN _counted = r.amount_halalas THEN 'confirmed' ELSE 'disputed' END;
  IF (_st = 'disputed' OR _adm) AND coalesce(trim(_note),'') = '' THEN RAISE EXCEPTION 'A reason is required.'; END IF;
  UPDATE public.purchaser_cash_returns SET status=_st, counted_halalas=_counted, dispute_note=CASE WHEN _st='disputed' THEN nullif(trim(_note),'') END, reviewed_by=_uid, reviewed_at=now() WHERE id=_id;
  PERFORM public.pm_audit('return',_id,CASE WHEN _adm THEN 'admin_override_' ELSE '' END || CASE WHEN _st='confirmed' THEN 'confirm' ELSE 'dispute' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('status','pending','declared_halalas',r.amount_halalas),jsonb_build_object('status',_st,'counted_halalas',_counted),_note);
  RETURN _st;
END $$;

-- Admin resolves a disputed return: accept the counted amount (original kept as cancelled, new confirmed record linked) or cancel it
CREATE OR REPLACE FUNCTION public.pm_admin_resolve_return(_id uuid, _action text, _reason text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_cash_returns; _new uuid;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required.'; END IF;
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Return not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_cash_returns WHERE id=_id;
  IF r.status <> 'disputed' THEN RAISE EXCEPTION 'Only disputed returns can be resolved.'; END IF;
  UPDATE public.purchaser_cash_returns SET status='cancelled', cancel_reason='Admin resolution: '||trim(_reason), cancelled_by=_uid, cancelled_at=now() WHERE id=_id;
  IF _action = 'accept_counted' AND coalesce(r.counted_halalas,0) > 0 THEN
    INSERT INTO public.purchaser_cash_returns(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,counted_halalas,status,note,replaces_return_id,idempotency_key,created_by,reviewed_by,reviewed_at)
    VALUES (r.ledger_id,r.purchaser_user_id,r.manager_user_id,r.shop_id,r.business_date,r.counted_halalas,r.counted_halalas,'confirmed','Admin resolution: '||trim(_reason),r.id,gen_random_uuid(),_uid,_uid,now())
    RETURNING id INTO _new;
  ELSIF _action <> 'cancel' AND _action <> 'accept_counted' THEN RAISE EXCEPTION 'Invalid action.';
  END IF;
  PERFORM public.pm_audit('return',_id,'admin_resolve_'||_action,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('status','disputed','declared_halalas',r.amount_halalas,'counted_halalas',r.counted_halalas),jsonb_build_object('status','cancelled','new_return_id',_new),_reason);
  RETURN _new;
END $$;

-- Admin records a return handed directly to them (confirmed immediately; audited)
CREATE OR REPLACE FUNCTION public.pm_admin_record_return(_purchaser uuid, _shop uuid, _date date, _amount bigint, _reason text, _idem uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_returns WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF _purchaser = _uid THEN RAISE EXCEPTION 'You cannot receive your own return.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  _l := public.pm_lock_ledger(_purchaser,_shop,_date,false);
  IF _l IS NULL THEN RAISE EXCEPTION 'There is no ledger for this Purchaser, shop and date.'; END IF;
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Return is more than the returnable balance (% halalas).', _avail; END IF;
  INSERT INTO public.purchaser_cash_returns(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,counted_halalas,status,note,idempotency_key,created_by,reviewed_by,reviewed_at)
  VALUES (_l,_purchaser,_uid,_shop,_date,_amount,_amount,'confirmed','Recorded by Admin: '||trim(_reason),_idem,_uid,_uid,now()) RETURNING id INTO _id;
  PERFORM public.pm_audit('return',_id,'admin_record_confirm',_purchaser,_shop,NULL,jsonb_build_object('amount_halalas',_amount),_reason);
  RETURN _id;
END $$;

-- Daily closing
CREATE OR REPLACE FUNCTION public.pm_ledger_close_check(_ledger uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'official', (public.pm_ledger_totals(_ledger)->>'official')::bigint,
    'open_transfers', (SELECT count(*) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'open_returns', (SELECT count(*) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status IN ('pending','disputed')),
    'unverified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status<>'verified'),
    'verified', (SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND verification_status='verified'))
$$;

CREATE OR REPLACE FUNCTION public.pm_ledger_status(_ledger uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE l public.purchaser_daily_ledgers;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger;
  IF l.id IS NULL OR NOT public.pm_can_view_ledger(auth.uid(), l.purchaser_user_id, l.shop_id) THEN RAISE EXCEPTION 'permission denied'; END IF;
  RETURN public.pm_ledger_totals(_ledger) || public.pm_ledger_close_check(_ledger);
END $$;

CREATE OR REPLACE FUNCTION public.pm_close_day(_ledger uuid, _note text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); l public.purchaser_daily_ledgers; c jsonb;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF NOT (public.pm_is_admin(_uid) OR (public.pm_has(_uid,'closing.close') AND public.pm_can_verify(_uid,l.purchaser_user_id,l.shop_id))) THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  IF l.business_date >= public.pm_today() AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Only past days can be closed.'; END IF;
  c := public.pm_ledger_close_check(_ledger);
  IF (c->>'official')::bigint <> 0 THEN RAISE EXCEPTION 'Cannot close: remaining balance must be SAR 0.00 (all cash returned and confirmed).'; END IF;
  IF (c->>'open_transfers')::int > 0 OR (c->>'open_returns')::int > 0 THEN RAISE EXCEPTION 'Cannot close: pending or disputed cash transfers/returns remain.'; END IF;
  IF (c->>'unverified')::int > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', c->>'unverified'; END IF;
  UPDATE public.purchaser_daily_ledgers SET status='locked', locked_by=_uid, locked_at=now(), lock_count=lock_count+1 WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,'close_lock',l.purchaser_user_id,l.shop_id,jsonb_build_object('status','open'),jsonb_build_object('status','locked') || c,_note);
END $$;

CREATE OR REPLACE FUNCTION public.pm_reopen_day(_ledger uuid, _reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _uid uuid := auth.uid(); l public.purchaser_daily_ledgers;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: only Admin can reopen a locked day'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required to reopen.'; END IF;
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger FOR UPDATE;
  IF l.id IS NULL OR l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  UPDATE public.purchaser_daily_ledgers SET status='open', reopened_by=_uid, reopened_at=now(), reopen_reason=trim(_reason) WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,'reopen',l.purchaser_user_id,l.shop_id,jsonb_build_object('status','locked','locked_by',l.locked_by,'locked_at',l.locked_at),jsonb_build_object('status','open'),_reason);
END $$;

REVOKE EXECUTE ON FUNCTION public.pm_ledger_close_check(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pm_add_purchase_for(uuid,uuid,uuid,bigint,text,text,text,uuid), public.pm_can_verify(uuid,uuid,uuid),
  public.pm_verify_one(uuid,text,text,boolean), public.pm_bulk_verify(uuid[],text), public.pm_admin_confirm_transfer(uuid,text),
  public.pm_admin_resolve_return(uuid,text,text), public.pm_admin_record_return(uuid,uuid,date,bigint,text,uuid),
  public.pm_ledger_status(uuid), public.pm_close_day(uuid,text), public.pm_reopen_day(uuid,text) TO authenticated;