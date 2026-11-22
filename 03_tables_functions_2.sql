SET check_function_bodies = false;
SET client_min_messages = warning;
SELECT pg_catalog.set_config('search_path', '', false);

CREATE FUNCTION public.pm_add_purchase(_shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_add_purchase_for(_purchaser uuid, _shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint; _own boolean := (_purchaser = auth.uid());
BEGIN
  SELECT id INTO _id FROM public.purchaser_purchase_entries WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: only Admin can add purchases for another Purchaser'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF NOT _own AND NOT public.pm_purchaser_shop_ok(_purchaser,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the selected Purchaser.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF _own THEN _l := public.pm_admin_own_ledger(_shop,public.pm_today(),true);
  ELSE _l := public.pm_lock_ledger(_purchaser,_shop,public.pm_today(),true); END IF;
  PERFORM public.pm_check_overdue(_purchaser,_shop,_l,'purchase');
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Not enough cash. Available to spend: % halalas.', _avail; END IF;
  INSERT INTO public.purchaser_purchase_entries(ledger_id,purchaser_user_id,shop_id,business_date,company_id,amount_halalas,invoice_number,invoice_path,notes,idempotency_key,created_by,owner_type)
  VALUES (_l,_purchaser,_shop,public.pm_today(),_company,_amount,nullif(trim(_invoice_number),''),_invoice_path,nullif(trim(_notes),''),_idem,_uid,CASE WHEN _own THEN 'admin' ELSE 'purchaser' END) RETURNING id INTO _id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN _own THEN 'admin_own_create' ELSE 'admin_create' END,_purchaser,_shop,NULL,
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'created_by_admin',_uid,'owner_type',CASE WHEN _own THEN 'admin' ELSE 'purchaser' END),NULL);
  RETURN _id;
END $$;

CREATE FUNCTION public.pm_add_purchase_v2(_purchaser uuid, _shop uuid, _date date, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint; _st text;
  _p uuid := coalesce(_purchaser, auth.uid()); _admin boolean := public.pm_is_admin(auth.uid());
  _own boolean; _d date := coalesce(_date, public.pm_today());
BEGIN
  SELECT id INTO _id FROM public.purchaser_purchase_entries WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  _own := (_p = _uid);
  IF _payment NOT IN ('cash','bank','due') THEN RAISE EXCEPTION 'Choose a payment type: Cash, Bank or Due.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF EXISTS (SELECT 1 FROM public.shops WHERE id=_shop AND coalesce(is_deleted,false)) THEN RAISE EXCEPTION 'This shop is deactivated. New entries are not allowed.'; END IF;
  IF _d > public.pm_today() THEN RAISE EXCEPTION 'Purchase date cannot be in the future.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF _admin THEN
    IF NOT _own AND NOT public.pm_purchaser_shop_ok(_p,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the selected Purchaser.'; END IF;
    IF _own THEN _l := public.pm_admin_own_ledger(_shop,_d,true); ELSE _l := public.pm_lock_ledger(_p,_shop,_d,true); END IF;
  ELSE
    IF NOT _own THEN RAISE EXCEPTION 'permission denied: only Admin can add purchases for another Purchaser'; END IF;
    IF public.pm_typed_create(_uid) THEN
      IF NOT public.pm_has(_uid,'purchases.create_'||_payment) THEN RAISE EXCEPTION 'permission denied: Create % Purchase', initcap(_payment); END IF;
      IF NOT public.pm_role_shop_ok(_uid,'purchases.create_'||_payment,_shop,'entry') THEN RAISE EXCEPTION 'This shop is not in your Shop-wise Entry Access for % purchases.', initcap(_payment); END IF;
    ELSE
      IF NOT public.pm_has(_uid,'purchases.create') THEN RAISE EXCEPTION 'permission denied: Add Purchase'; END IF;
      IF NOT public.pm_purchaser_shop_ok(_uid,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to you.'; END IF;
    END IF;
    _l := public.pm_lock_ledger(_uid,_shop,_d,true);
  END IF;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=_l;
  IF _st = 'locked' THEN RAISE EXCEPTION 'This business date has already been closed. New entries are not allowed.'; END IF;
  IF _d = public.pm_today() THEN PERFORM public.pm_check_overdue(_p,_shop,_l,'purchase'); END IF;
  IF _payment = 'cash' THEN
    _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
    IF _amount > _avail THEN RAISE EXCEPTION 'Not enough cash on %. Available to spend: % halalas.', _d, _avail; END IF;
  END IF;
  INSERT INTO public.purchaser_purchase_entries(ledger_id,purchaser_user_id,shop_id,business_date,company_id,amount_halalas,payment_type,bank_reference,invoice_number,invoice_path,notes,idempotency_key,created_by,owner_type)
  VALUES (_l,_p,_shop,_d,_company,_amount,_payment,CASE WHEN _payment='bank' THEN nullif(trim(_bank_ref),'') END,nullif(trim(_invoice_number),''),_invoice_path,nullif(trim(_notes),''),_idem,_uid,
    CASE WHEN _admin AND _own THEN 'admin' ELSE 'purchaser' END) RETURNING id INTO _id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN _admin AND _own THEN 'admin_own_create' WHEN _admin AND NOT _own THEN 'admin_create' ELSE 'create' END,_p,_shop,NULL,
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'payment_type',_payment,'business_date',_d,'created_by',_uid),NULL);
  RETURN _id;
END $$;

CREATE FUNCTION public.pm_admin_confirm_transfer(_id uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_admin_own_fund(_shop uuid, _amount bigint, _source text, _reference text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_transfers WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF coalesce(trim(_source),'') = '' THEN RAISE EXCEPTION 'Enter the source of the funds.'; END IF;
  _l := public.pm_admin_own_ledger(_shop,public.pm_today(),true);
  PERFORM public.pm_check_overdue(_uid,_shop,_l,'transfer');
  INSERT INTO public.purchaser_cash_transfers(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,status,note,reference,idempotency_key,created_by,responded_at,responded_by,owner_type)
  VALUES (_l,_uid,_uid,_shop,public.pm_today(),_amount,'confirmed','Admin Direct Cash Funding — source: '||trim(_source),nullif(trim(_reference),''),_idem,_uid,now(),_uid,'admin') RETURNING id INTO _id;
  PERFORM public.pm_audit('transfer',_id,'admin_own_funding',_uid,_shop,NULL,jsonb_build_object('amount_halalas',_amount,'source',trim(_source),'owner_type','admin'),NULL);
  RETURN _id;
END $$;

CREATE FUNCTION public.pm_admin_own_ledger(_shop uuid, _date date, _create boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); _l uuid;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id=_shop) THEN RAISE EXCEPTION 'Choose a shop.'; END IF;
  _l := public.pm_lock_ledger(_uid,_shop,_date,_create);
  IF _l IS NOT NULL THEN UPDATE public.purchaser_daily_ledgers SET owner_type='admin' WHERE id=_l AND owner_type<>'admin'; END IF;
  RETURN _l;
END $$;

CREATE FUNCTION public.pm_admin_own_return(_shop uuid, _date date, _amount bigint, _destination text, _reference text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint;
BEGIN
  SELECT id INTO _id FROM public.purchaser_cash_returns WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF coalesce(trim(_destination),'') = '' THEN RAISE EXCEPTION 'Enter where the cash was returned.'; END IF;
  _l := public.pm_admin_own_ledger(_shop,_date,false);
  IF _l IS NULL THEN RAISE EXCEPTION 'You have no ledger for this shop and date.'; END IF;
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers WHERE id=_l AND status='locked') THEN RAISE EXCEPTION 'This day is locked.'; END IF;
  _avail := (public.pm_ledger_totals(_l)->>'available')::bigint;
  IF _amount > _avail THEN RAISE EXCEPTION 'Return is more than the returnable balance (% halalas).', _avail; END IF;
  INSERT INTO public.purchaser_cash_returns(ledger_id,purchaser_user_id,manager_user_id,shop_id,business_date,amount_halalas,counted_halalas,status,note,reference,idempotency_key,created_by,reviewed_by,reviewed_at,owner_type)
  VALUES (_l,_uid,_uid,_shop,_date,_amount,_amount,'confirmed','Admin own return — destination: '||trim(_destination),nullif(trim(_reference),''),_idem,_uid,_uid,now(),'admin') RETURNING id INTO _id;
  PERFORM public.pm_audit('return',_id,'admin_own_return',_uid,_shop,NULL,jsonb_build_object('amount_halalas',_amount,'destination',trim(_destination),'owner_type','admin'),NULL);
  RETURN _id;
END $$;

CREATE FUNCTION public.pm_admin_record_return(_purchaser uuid, _shop uuid, _date date, _amount bigint, _reason text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_admin_resolve_return(_id uuid, _action text, _reason text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_all_keys() RETURNS text[]
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'public'
    AS $$
  SELECT string_to_array('view,view_all,overview.view,overview.view_financial,overview.view_cash_received,overview.view_purchase,overview.view_remaining,overview.view_company,overview.view_closing,daily.view,daily.view_details,daily.view_payment_type,daily.view_edit_history,daily.share_entry,daily.export_entry,daily.view_invoice,daily.upload_invoice,daily.view_same_shop_entries,daily.view_same_shop_balance,daily_export.export_pdf,daily_export.export_images,daily_export.share_statement,purchases.create_cash,purchases.create_bank,purchases.create_due,purchases.create,purchases.edit,purchases.edit_others,purchases.change_payment,purchases.edit_amount,purchases.edit_date,purchases.void,purchases.void_others,cash.view,cash.create_own,cash.request,cash.give,cash.confirm,cash.dispute,returns.view,returns.create,returns.confirm,returns.dispute,verification.view,verification.view_queue,verification.view_reconciliation,verification.verify_purchase,verification.verify_cash,verification.verify_return,verification.verify,verification.bulk,verification.reject,verification.request_correction,verification.override,verification.assigned_only,verification.view_assigned_shops,verification.upload_evidence,verification.final_verify,verification.view_image,verification.reopen_final,verification.manage_verifiers,closing.view_status,closing.review,closing.close,closing.view_locked,closing.reopen,history.view,history.view_transactions,history.view_own,history.view_others,history.view_edit,history.view_verification,history.view_closing,history.export_pdf,history.export_images,history.share_transaction,history.share_statement,history.print,audit.view,management.view,companies.view,companies.create,companies.edit,companies.status,assignments.view,assignments.assign_purchaser,assignments.assign_manager,assignments.assign_verifier,assignments.create,assignments.edit,assignments.deactivate,shop_scope.view,shop_scope.manage,settings.view,settings.manage,profile.view_own,purchasers.view_assigned_purchasers,purchasers.view_all_purchasers,ledger.view_all', ',')
$$;

CREATE FUNCTION public.pm_assign_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND (NEW.user_id <> OLD.user_id OR NEW.responsibility <> OLD.responsibility) THEN
    RAISE EXCEPTION 'Assignment user and responsibility cannot be changed; deactivate and create a new one';
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.is_active AND NOT NEW.is_active AND NOT public.pm_has(auth.uid(),'assignments.deactivate') THEN
    RAISE EXCEPTION 'You are not allowed to deactivate assignments';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pm_audit(_entity text, _id uuid, _action text, _p uuid, _shop uuid, _old jsonb, _new jsonb, _reason text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  INSERT INTO public.purchaser_transaction_audit_logs(entity, entity_id, action, purchaser_user_id, shop_id, old_data, new_data, reason, actor)
  VALUES (_entity, _id, _action, _p, _shop, _old, _new, _reason, auth.uid())
$$;

CREATE FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_bulk_verify(_ids uuid[], _override_reason text) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_can_see_user(_viewer uuid, _subject uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _viewer IS NOT NULL AND (
    _viewer = _subject
    OR public.pm_has(_viewer,'assignments.view')
    OR public.pm_has(_viewer,'purchasers.view_all_purchasers')
    OR public.pm_has(_viewer,'view_all')
    OR EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND
               ((m.manager_user_id=_viewer AND m.purchaser_user_id=_subject) OR (m.purchaser_user_id=_viewer AND m.manager_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND
               ((v.verifier_user_id=_viewer AND v.purchaser_user_id=_subject) OR (v.purchaser_user_id=_viewer AND v.verifier_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.shops s WHERE NOT coalesce(s.is_deleted,false) AND public.pm_verify_scope(_viewer,s.id) AND (
         EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers l WHERE l.shop_id=s.id AND l.purchaser_user_id=_subject)
      OR EXISTS (SELECT 1 FROM public.purchaser_purchase_entries e WHERE e.shop_id=s.id AND e.created_by=_subject)
      OR EXISTS (SELECT 1 FROM public.purchaser_cash_transfers t WHERE t.shop_id=s.id AND (t.created_by=_subject OR t.manager_user_id=_subject))
      OR EXISTS (SELECT 1 FROM public.purchaser_assignment_shops pas JOIN public.purchaser_assignments a ON a.id=pas.assignment_id
                 WHERE pas.shop_id=s.id AND a.user_id=_subject AND a.is_active)))
  )
$$;

CREATE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
        AND (_uid = _p
             OR NOT public.rba_has(_uid,'purchaser_mgmt.verification.assigned_only')
             OR NOT EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid)
             OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
    OR (public.pm_shop_verifier(_uid,_shop)
        AND (public.pm_has(_uid,'verification.verify') OR public.pm_has(_uid,'verification.verify_purchase') OR public.pm_has(_uid,'verification.verify_cash')))
$$;

CREATE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.pm_can_view_ledger_base(_uid,_p,_shop)
    OR (_uid IS NOT NULL AND _uid <> _p AND public.pm_role_shop_ok(_uid,'daily.view_same_shop_entries',_shop,'entry'))
    OR public.pm_verify_scope(_uid,_shop)
$$;

CREATE FUNCTION public.pm_can_view_ledger_base(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid) OR public.pm_has(_uid,'ledger.view_all') OR public.pm_has(_uid,'view_all') OR _uid = _p
    OR (public.user_can_access_shop(_uid,_shop) AND (
         EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND m.manager_user_id=_uid AND m.purchaser_user_id=_p)
      OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
  )
$$;

CREATE FUNCTION public.pm_cancel_return(_id uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_cancel_transfer(_id uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_cash_own_shops() RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT coalesce(array_agg(s.id), '{}') FROM public.shops s
  WHERE NOT coalesce(s.is_deleted,false)
    AND (public.pm_is_admin(auth.uid())
      OR (public.rba_has(auth.uid(),'purchaser_mgmt.cash.create_own') AND public.pm_role_shop_ok(auth.uid(),'cash.create_own',s.id,'entry')))
$$;

CREATE FUNCTION public.pm_check_overdue(_p uuid, _shop uuid, _ledger uuid, _entity text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  RETURN;
END $$;

CREATE FUNCTION public.pm_close_day(_ledger uuid, _note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
END $$;

CREATE FUNCTION public.pm_close_request(_id uuid, _status text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_company_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF (NEW.name IS DISTINCT FROM OLD.name OR NEW.code IS DISTINCT FROM OLD.code OR NEW.phone IS DISTINCT FROM OLD.phone OR NEW.description IS DISTINCT FROM OLD.description)
     AND NOT public.pm_has(auth.uid(),'companies.edit') THEN RAISE EXCEPTION 'You are not allowed to edit companies'; END IF;
  IF NEW.is_active IS DISTINCT FROM OLD.is_active AND NOT public.pm_has(auth.uid(),'companies.status') THEN
    RAISE EXCEPTION 'You are not allowed to activate or deactivate companies'; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pm_day_counts(_shop uuid, _date date) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH e AS (
    SELECT verification_status vs, greatest(created_at, coalesce(updated_at, created_at)) ts FROM public.purchaser_purchase_entries WHERE shop_id=_shop AND business_date=_date AND status='valid'
    UNION ALL
    SELECT coalesce(verification_status,'pending'), created_at FROM public.purchaser_cash_transfers WHERE shop_id=_shop AND business_date=_date AND status='confirmed' AND entry_method='self_recorded'
  )
  SELECT jsonb_build_object('total',count(*),'verified',count(*) FILTER (WHERE vs='verified'),'pending',count(*) FILTER (WHERE vs='pending'),
    'rejected',count(*) FILTER (WHERE vs NOT IN ('verified','pending')),'last_change',max(ts)) FROM e
$$;

CREATE FUNCTION public.pm_day_ok(_uid uuid, _shop uuid, _key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.pm_is_admin(_uid) OR (public.pm_has(_uid,_key) AND public.pm_verify_scope(_uid,_shop))
$$;

CREATE FUNCTION public.pm_day_verification(_shop uuid, _date date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE c jsonb; f public.purchaser_day_verifications; _st text;
BEGIN
  IF NOT (public.pm_day_ok(auth.uid(),_shop,'verification.view') OR public.pm_shared_member(auth.uid(),_shop)) THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pm_day_counts(_shop,_date);
  SELECT * INTO f FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified';
  _st := CASE WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
              WHEN f.id IS NOT NULL THEN 'final_verified'
              WHEN (c->>'verified')::int > 0 THEN 'in_progress' ELSE 'pending' END;
  RETURN c || jsonb_build_object('status',_st,'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pm_day_ok(auth.uid(),_shop,'verification.final_verify'),
    'can_reopen', public.pm_is_admin(auth.uid()) OR public.pm_day_ok(auth.uid(),_shop,'verification.reopen_final'),
    'can_view_image', public.pm_day_ok(auth.uid(),_shop,'verification.view_image') OR public.pm_day_ok(auth.uid(),_shop,'verification.final_verify'));
END $$;

CREATE FUNCTION public.pm_edit_purchase(_id uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
  IF r.payment_type = 'cash' THEN
    _avail := (public.pm_ledger_totals(r.ledger_id)->>'available')::bigint;
    IF _amount - r.amount_halalas > _avail THEN RAISE EXCEPTION 'Not enough cash for this increase. Available to spend: % halalas.', _avail; END IF;
  END IF;
  UPDATE public.purchaser_purchase_entries SET company_id=_company, amount_halalas=_amount, invoice_number=nullif(trim(_invoice_number),''),
    invoice_path=_invoice_path, notes=nullif(trim(_notes),''), updated_by=_uid, updated_at=now(),
    verification_status='pending', verified_by=NULL, verified_at=NULL, admin_override=false WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN r.purchaser_user_id<>_uid THEN 'admin_edit' ELSE 'edit' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('company_id',r.company_id,'amount_halalas',r.amount_halalas,'invoice_number',r.invoice_number,'invoice_path',r.invoice_path,'notes',r.notes,'verification_status',r.verification_status,'payment_type',r.payment_type),
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'invoice_number',_invoice_number,'invoice_path',_invoice_path,'notes',_notes,'verification_status','pending','payment_type',r.payment_type),_reason);
END $$;

CREATE FUNCTION public.pm_edit_purchase_v2(_id uuid, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _avail bigint; _st text; _need bigint;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Purchase not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=r.ledger_id;
  IF _st = 'locked' THEN RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.'; END IF;
  IF NOT ((r.purchaser_user_id=_uid AND public.pm_has(_uid,'purchases.edit'))
          OR (r.purchaser_user_id<>_uid AND public.pm_has(_uid,'purchases.edit_others') AND public.pm_can_view_ledger(_uid,r.purchaser_user_id,r.shop_id))
          OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'permission denied: Edit Purchase'; END IF;
  IF NOT public.pm_is_admin(_uid) AND public.rba_controlled(_uid) THEN
    IF _payment IS DISTINCT FROM r.payment_type AND NOT public.pm_has(_uid,'purchases.change_payment') THEN RAISE EXCEPTION 'permission denied: Change Payment Type'; END IF;
    IF _amount IS DISTINCT FROM r.amount_halalas AND NOT public.pm_has(_uid,'purchases.edit_amount') THEN RAISE EXCEPTION 'permission denied: Edit Entry Amount'; END IF;
  END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be corrected.'; END IF;
  IF r.verification_status = 'verified' AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Verified entries can only be corrected by an Admin.'; END IF;
  IF _payment NOT IN ('cash','bank','due') THEN RAISE EXCEPTION 'Choose a payment type: Cash, Bank or Due.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _company <> r.company_id AND NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path IS DISTINCT FROM r.invoice_path AND _invoice_path NOT LIKE r.purchaser_user_id::text || '/%' AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason for the correction.'; END IF;
  _need := (CASE WHEN _payment='cash' THEN _amount ELSE 0 END) - (CASE WHEN r.payment_type='cash' THEN r.amount_halalas ELSE 0 END);
  IF _need > 0 THEN
    _avail := (public.pm_ledger_totals(r.ledger_id)->>'available')::bigint;
    IF _need > _avail THEN RAISE EXCEPTION 'Not enough cash for this change. Available to spend: % halalas.', _avail; END IF;
  END IF;
  UPDATE public.purchaser_purchase_entries SET company_id=_company, amount_halalas=_amount, payment_type=_payment,
    bank_reference=CASE WHEN _payment='bank' THEN nullif(trim(_bank_ref),'') END,
    invoice_number=nullif(trim(_invoice_number),''), invoice_path=_invoice_path, notes=nullif(trim(_notes),''), updated_by=_uid, updated_at=now(),
    verification_status='pending', verified_by=NULL, verified_at=NULL, admin_override=false WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,CASE WHEN r.purchaser_user_id<>_uid THEN 'admin_edit' ELSE 'edit' END,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('company_id',r.company_id,'amount_halalas',r.amount_halalas,'payment_type',r.payment_type,'bank_reference',r.bank_reference,'invoice_number',r.invoice_number,'invoice_path',r.invoice_path,'notes',r.notes,'verification_status',r.verification_status),
    jsonb_build_object('company_id',_company,'amount_halalas',_amount,'payment_type',_payment,'bank_reference',CASE WHEN _payment='bank' THEN nullif(trim(_bank_ref),'') END,'invoice_number',nullif(trim(_invoice_number),''),'invoice_path',_invoice_path,'notes',nullif(trim(_notes),''),'verification_status','pending'),_reason);
END $$;

CREATE FUNCTION public.pm_final_verify_day(_shop uuid, _date date, _image text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public', 'storage'
    AS $$
DECLARE _uid uuid := auth.uid(); c jsonb; _id uuid; _rev int; _up timestamptz;
BEGIN
  IF NOT public.pm_day_ok(_uid,_shop,'verification.final_verify') THEN RAISE EXCEPTION 'permission denied: Complete Final Verification'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('pm_day_verify:'||_shop||':'||_date));
  IF EXISTS (SELECT 1 FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified') THEN
    RAISE EXCEPTION 'This shop and date are already Final Verified.'; END IF;
  IF coalesce(_image,'') = '' OR _image NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Attach a verification image first.'; END IF;
  SELECT o.created_at INTO _up FROM storage.objects o WHERE o.bucket_id='purchaser-verification' AND o.name=_image;
  IF _up IS NULL THEN RAISE EXCEPTION 'The verification image was not uploaded. Please upload it again.'; END IF;
  c := public.pm_day_counts(_shop,_date);
  IF (c->>'total')::int = 0 THEN RAISE EXCEPTION 'There are no entries to verify for this shop and date.'; END IF;
  IF (c->>'pending')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are still pending verification.', c->>'pending'; END IF;
  IF (c->>'rejected')::int > 0 THEN RAISE EXCEPTION 'Cannot finalize: % entries are rejected or need correction.', c->>'rejected'; END IF;
  SELECT coalesce(max(revision),0)+1 INTO _rev FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date;
  INSERT INTO public.purchaser_day_verifications(shop_id,business_date,revision,image_path,image_uploaded_at,final_by,total_entries,snapshot)
  VALUES (_shop,_date,_rev,_image,_up,_uid,(c->>'total')::int,c) RETURNING id INTO _id;
  PERFORM public.pm_audit('day_verification',_id,'evidence_upload',NULL,_shop,NULL,jsonb_build_object('image_path',_image,'uploaded_at',_up),NULL);
  PERFORM public.pm_audit('day_verification',_id,'final_verify',NULL,_shop,NULL,c || jsonb_build_object('business_date',_date,'revision',_rev),NULL);
  RETURN _id;
END $$;

CREATE FUNCTION public.pm_give_cash(_purchaser uuid, _shop uuid, _amount bigint, _note text, _reference text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_has(_uid uuid, _key text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid)
    OR public.rba_has(_uid, 'purchaser_mgmt.' || _key)
    OR (_key IN ('view','overview.view','history.view','companies.view','daily.view',
                 'overview.view_financial','overview.view_cash_received','overview.view_purchase','overview.view_remaining','overview.view_company','overview.view_closing',
                 'daily.view_details','daily.view_payment_type','daily.view_edit_history','daily.share_entry','daily.export_entry','daily.view_invoice',
                 'cash.view','returns.view','history.view_transactions','history.view_own','history.view_others','history.view_edit','history.view_verification','history.view_closing',
                 'history.export_pdf','history.export_images','history.share_transaction','history.share_statement','history.print','closing.view_status')
        AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('profile.view_own') AND (public.pm_has_resp(_uid,'purchaser') OR public.pm_has_resp(_uid,'manager')))
    OR (_key IN ('verification.view','verification.verify','verification.bulk','closing.close','verification.view_queue','verification.view_reconciliation',
                 'verification.reject','verification.request_correction','closing.review','closing.view_locked') AND public.pm_has_resp(_uid,'verifier'))
    OR (_key = 'purchasers.view_assigned_purchasers' AND (public.pm_has_resp(_uid,'manager') OR public.pm_has_resp(_uid,'verifier')))
    OR (_key IN ('cash.confirm','cash.dispute','cash.request','purchases.create','purchases.edit','purchases.void','returns.create','daily.upload_invoice') AND public.pm_has_resp(_uid,'purchaser'))
    OR (_key IN ('cash.give','returns.confirm','returns.dispute') AND public.pm_has_resp(_uid,'manager'))
  )
$$;

CREATE FUNCTION public.pm_has_resp(_uid uuid, _resp text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_assignments WHERE user_id=_uid AND responsibility=_resp AND is_active)
$$;

CREATE FUNCTION public.pm_is_admin(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND (public.has_role(_uid,'admin') OR public.has_role(_uid,'super_admin'))
$$;

CREATE FUNCTION public.pm_ledger_close_check(_ledger uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
$$;

CREATE FUNCTION public.pm_ledger_has_movements(_ledger uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status <> 'cancelled')
      OR EXISTS (SELECT 1 FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status = 'valid')
      OR EXISTS (SELECT 1 FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status <> 'cancelled')
$$;

CREATE FUNCTION public.pm_ledger_lock_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _l uuid := CASE WHEN TG_OP='DELETE' THEN OLD.ledger_id ELSE NEW.ledger_id END;
BEGIN
  IF EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers WHERE id=_l AND status='locked') THEN
    RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.';
  END IF;
  RETURN CASE WHEN TG_OP='DELETE' THEN OLD ELSE NEW END;
END $$;

CREATE FUNCTION public.pm_ledger_status(_ledger uuid) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE l public.purchaser_daily_ledgers;
BEGIN
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger;
  IF l.id IS NULL OR NOT (public.pm_can_view_ledger(auth.uid(), l.purchaser_user_id, l.shop_id)
     OR (l.ledger_mode='shared' AND public.pm_shared_member(auth.uid(), l.shop_id))) THEN RAISE EXCEPTION 'permission denied'; END IF;
  RETURN public.pm_ledger_totals(_ledger) || public.pm_ledger_close_check(_ledger);
END $$;

CREATE FUNCTION public.pm_ledger_totals(_ledger uuid) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  WITH t AS (
    SELECT
      (SELECT opening_halalas FROM public.purchaser_daily_ledgers WHERE id=_ledger) AS opening,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='confirmed'),0) AS received,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_transfers WHERE ledger_id=_ledger AND status='pending'),0) AS pending_received,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid'),0) AS purchases,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND payment_type='cash'),0) AS cash_purchases,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND payment_type='bank'),0) AS bank_purchases,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid' AND payment_type='due'),0) AS due_purchases,
      coalesce((SELECT count(*) FROM public.purchaser_purchase_entries WHERE ledger_id=_ledger AND status='valid'),0) AS purchase_count,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='confirmed'),0) AS returned,
      coalesce((SELECT sum(amount_halalas) FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status IN ('pending','disputed')),0) AS pending_return,
      EXISTS (SELECT 1 FROM public.purchaser_cash_returns WHERE ledger_id=_ledger AND status='disputed') AS has_dispute
  )
  SELECT jsonb_build_object('opening', opening, 'received', received, 'pending_received', pending_received, 'purchases', purchases,
    'cash_purchases', cash_purchases, 'bank_purchases', bank_purchases, 'due_purchases', due_purchases,
    'purchase_count', purchase_count, 'returned', returned, 'pending_return', pending_return, 'has_dispute', has_dispute,
    'official', opening + received - cash_purchases - returned,
    'available', opening + received - cash_purchases - returned - pending_return) FROM t
$$;

CREATE FUNCTION public.pm_list_shops() RETURNS TABLE(id uuid, name text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT s.id, s.name FROM public.shops s
  WHERE coalesce(s.is_deleted,false) = false AND public.pm_has(auth.uid(),'view')
    AND (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), s.id)
      OR EXISTS (SELECT 1 FROM public.rba_user_roles ur JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
                 JOIN public.rba_role_pm_shops ps ON ps.role_id=r.id AND ps.shop_id=s.id
                 WHERE ur.user_id=auth.uid() AND ur.status='active'))
  ORDER BY s.name
$$;

CREATE FUNCTION public.pm_list_users() RETURNS TABLE(id uuid, full_name text, username text, email text, is_disabled boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT p.id, p.full_name, p.username, p.email, coalesce(p.is_disabled,false)
  FROM public.profiles p
  WHERE public.pm_has(auth.uid(),'assignments.view') OR public.pm_can_see_user(auth.uid(), p.id)
  ORDER BY lower(coalesce(nullif(p.full_name,''), p.username, p.email))
$$;

CREATE FUNCTION public.pm_lock_ledger(_p uuid, _shop uuid, _date date, _create boolean) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_mapping_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _other uuid; _resp text;
BEGIN
  IF TG_TABLE_NAME = 'purchaser_manager_mappings' THEN _other := NEW.manager_user_id; _resp := 'manager';
  ELSE _other := NEW.verifier_user_id; _resp := 'verifier'; END IF;
  IF TG_OP = 'UPDATE' AND (NEW.purchaser_user_id <> OLD.purchaser_user_id OR
     (TG_TABLE_NAME = 'purchaser_manager_mappings' AND NEW.manager_user_id <> OLD.manager_user_id) OR
     (TG_TABLE_NAME = 'purchaser_verifier_mappings' AND NEW.verifier_user_id <> OLD.verifier_user_id)) THEN
    RAISE EXCEPTION 'Mapping users cannot be changed; deactivate and create a new mapping';
  END IF;
  IF NEW.is_active THEN
    IF NOT public.pm_has_resp(NEW.purchaser_user_id,'purchaser') THEN RAISE EXCEPTION 'Selected user has no active Purchaser assignment'; END IF;
    IF NOT public.pm_has_resp(_other,_resp) THEN RAISE EXCEPTION 'Selected user has no active % assignment', initcap(_resp); END IF;
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pm_my_access() RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'is_admin', public.pm_is_admin(auth.uid()),
    'responsibilities', coalesce((SELECT jsonb_agg(DISTINCT responsibility) FROM public.purchaser_assignments WHERE user_id=auth.uid() AND is_active), '[]'::jsonb),
    'keys', coalesce((SELECT jsonb_agg(k) FROM unnest(public.pm_all_keys()) k WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb),
    'typed_create', public.pm_typed_create(auth.uid()),
    'entry_shops', jsonb_build_object(
      'cash', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_cash','entry')),
      'bank', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_bank','entry')),
      'due',  to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_due','entry'))),
    'verify_shops', to_jsonb(public.pm_role_shops(auth.uid(),'verification.verify_purchase','verify')),
    'review_shops', coalesce((SELECT jsonb_agg(s.id ORDER BY s.name) FROM public.shops s WHERE NOT coalesce(s.is_deleted,false) AND public.pm_verify_scope(auth.uid(), s.id)), '[]'::jsonb)
  )
$$;

CREATE FUNCTION public.pm_overdue_date(_p uuid, _shop uuid, _date date) RETURNS date
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT min(l.business_date) FROM public.purchaser_daily_ledgers l
  WHERE l.shop_id=_shop AND l.business_date < _date
    AND ((l.ledger_mode='individual' AND l.purchaser_user_id=_p) OR (l.ledger_mode='shared' AND public.pm_shop_shared(_shop,_date)))
    AND ((public.pm_ledger_totals(l.id)->>'official')::bigint <> 0
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_transfers t WHERE t.ledger_id=l.id AND t.status IN ('pending','disputed'))
    OR EXISTS (SELECT 1 FROM public.purchaser_cash_returns r WHERE r.ledger_id=l.id AND r.status IN ('pending','disputed')))
$$;

CREATE FUNCTION public.pm_purchaser_shop_ok(_p uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_assignments a JOIN public.purchaser_assignment_shops s ON s.assignment_id=a.id
                 WHERE a.user_id=_p AND a.responsibility='purchaser' AND a.is_active AND s.shop_id=_shop)
$$;

CREATE FUNCTION public.pm_reopen_day(_ledger uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); l public.purchaser_daily_ledgers;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: only Admin can reopen a locked day'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'A reason is required to reopen.'; END IF;
  SELECT * INTO l FROM public.purchaser_daily_ledgers WHERE id=_ledger FOR UPDATE;
  IF l.id IS NULL OR l.status <> 'locked' THEN RAISE EXCEPTION 'This day is not locked.'; END IF;
  UPDATE public.purchaser_daily_ledgers SET status='open', reopened_by=_uid, reopened_at=now(), reopen_reason=trim(_reason) WHERE id=_ledger;
  PERFORM public.pm_audit('ledger',_ledger,'reopen',l.purchaser_user_id,l.shop_id,jsonb_build_object('status','locked','locked_by',l.locked_by,'locked_at',l.locked_at),jsonb_build_object('status','open'),_reason);
END $$;

CREATE FUNCTION public.pm_reopen_day_verification(_shop uuid, _date date, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE f public.purchaser_day_verifications;
BEGIN
  IF NOT (public.pm_is_admin(auth.uid()) OR public.pm_day_ok(auth.uid(),_shop,'verification.reopen_final')) THEN RAISE EXCEPTION 'permission denied: Reopen Final Verification'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  SELECT * INTO f FROM public.purchaser_day_verifications WHERE shop_id=_shop AND business_date=_date AND status='final_verified' FOR UPDATE;
  IF f.id IS NULL THEN RAISE EXCEPTION 'This day is not Final Verified.'; END IF;
  UPDATE public.purchaser_day_verifications SET status='reopened', reopened_by=auth.uid(), reopened_at=now(), reopen_reason=trim(_reason) WHERE id=f.id;
  PERFORM public.pm_audit('day_verification',f.id,'reopen',NULL,_shop,jsonb_build_object('status','final_verified'),jsonb_build_object('status','reopened'),_reason);
END $$;

CREATE FUNCTION public.pm_request_cash(_shop uuid, _manager uuid, _amount bigint, _note text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_respond_transfer(_id uuid, _action text, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_review_return(_id uuid, _counted bigint, _note text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_role_shop_ok(_uid uuid, _key text, _shop uuid, _kind text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND _shop IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.shops s WHERE s.id=_shop AND NOT coalesce(s.is_deleted,false))
    AND public.rba_has(_uid, 'purchaser_mgmt.' || CASE WHEN _kind='verify' THEN 'verification.view' ELSE 'daily.view' END)
    AND EXISTS (
      SELECT 1 FROM public.rba_user_roles ur
      JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
      JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key='purchaser_mgmt.'||_key
      JOIN public.rba_role_pm_shops ps ON ps.role_id=r.id AND ps.kind=_kind AND ps.shop_id=_shop
      WHERE ur.user_id=_uid AND ur.status='active')
$$;

CREATE FUNCTION public.pm_role_shops(_uid uuid, _key text, _kind text) RETURNS uuid[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT coalesce(array_agg(DISTINCT ps.shop_id), ARRAY[]::uuid[])
  FROM public.rba_user_roles ur
  JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
  JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key='purchaser_mgmt.'||_key
  JOIN public.rba_role_pm_shops ps ON ps.role_id=r.id AND ps.kind=_kind
  JOIN public.shops s ON s.id=ps.shop_id AND NOT coalesce(s.is_deleted,false)
  WHERE ur.user_id=_uid AND ur.status='active'
$$;

CREATE FUNCTION public.pm_self_receive(_purchaser uuid, _shop uuid, _date date, _source text, _from_user uuid, _source_note text, _amount bigint, _reference text, _notes text, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_set_shop_ledger_mode(_shop uuid, _shared boolean) RETURNS date
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_set_shop_verifier(_shop uuid, _user uuid, _on boolean) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NOT (public.pm_is_admin(auth.uid()) OR public.pm_has(auth.uid(),'verification.manage_verifiers')) THEN RAISE EXCEPTION 'permission denied: Manage Shop Verifiers'; END IF;
  INSERT INTO public.purchaser_shop_verifiers(shop_id,user_id,is_active,created_by) VALUES (_shop,_user,_on,auth.uid())
  ON CONFLICT (shop_id,user_id) DO UPDATE SET is_active=_on, updated_at=now();
  PERFORM public.pm_audit('shop_verifier',_shop,CASE WHEN _on THEN 'assign' ELSE 'remove' END,_user,_shop,NULL,jsonb_build_object('user_id',_user),NULL);
END $$;

CREATE FUNCTION public.pm_shared_ledger_visible(_uid uuid, _ledger uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT EXISTS (SELECT 1 FROM public.purchaser_daily_ledgers l WHERE l.id=_ledger AND l.ledger_mode='shared' AND public.pm_shared_member(_uid, l.shop_id))
$$;

CREATE FUNCTION public.pm_shared_member(_uid uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND (public.pm_is_admin(_uid) OR public.pm_purchaser_shop_ok(_uid,_shop)
    OR public.pm_role_shop_ok(_uid,'purchases.create_cash',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'purchases.create_bank',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'purchases.create_due',_shop,'entry')
    OR public.pm_role_shop_ok(_uid,'cash.create_own',_shop,'entry'))
$$;

CREATE FUNCTION public.pm_shop_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid;
BEGIN
  SELECT user_id INTO _uid FROM public.purchaser_assignments WHERE id = NEW.assignment_id;
  IF NOT public.user_can_access_shop(_uid, NEW.shop_id) THEN
    RAISE EXCEPTION 'This user is not authorized for the selected shop in Team & Access';
  END IF;
  IF NOT (public.pm_is_admin(auth.uid()) OR public.user_can_access_shop(auth.uid(), NEW.shop_id)) THEN
    RAISE EXCEPTION 'You are not authorized for the selected shop';
  END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pm_shop_shared(_shop uuid, _date date) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT coalesce((SELECT mode='shared' FROM public.purchaser_shop_ledger_modes
    WHERE shop_id=_shop AND effective_from<=_date ORDER BY effective_from DESC, created_at DESC LIMIT 1), false)
$$;

CREATE FUNCTION public.pm_shop_verifier(_uid uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND EXISTS (SELECT 1 FROM public.purchaser_shop_verifiers WHERE user_id=_uid AND shop_id=_shop AND is_active)
$$;

CREATE FUNCTION public.pm_submit_return(_shop uuid, _date date, _manager uuid, _amount bigint, _note text, _reference text, _replaces uuid, _idem uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pm_today() RETURNS date
    LANGUAGE sql STABLE
    AS $$ SELECT (now() AT TIME ZONE 'Asia/Riyadh')::date $$;

CREATE FUNCTION public.pm_touch() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'public'
    AS $$
BEGIN
  NEW.updated_at := now();
  NEW.updated_by := coalesce(auth.uid(), NEW.updated_by);
  IF TG_OP = 'UPDATE' THEN NEW.created_by := OLD.created_by; NEW.created_at := OLD.created_at; END IF;
  RETURN NEW;
END $$;

CREATE FUNCTION public.pm_typed_create(_uid uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.rba_has(_uid,'purchaser_mgmt.purchases.create_cash') OR public.rba_has(_uid,'purchaser_mgmt.purchases.create_bank') OR public.rba_has(_uid,'purchaser_mgmt.purchases.create_due')
$$;

CREATE FUNCTION public.pm_user_shop_ok(_user uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT public.pm_has(auth.uid(),'assignments.view') AND public.user_can_access_shop(_user, _shop)
$$;

CREATE FUNCTION public.pm_verify_cash(_id uuid, _approve boolean, _note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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
END $$;

CREATE FUNCTION public.pm_verify_one(_id uuid, _action text, _reason text, _override boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _new text;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Entry not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  -- Self-verification is allowed: Verify permission + shop scope decide, never the creator's identity.
  IF NOT public.pm_can_verify(_uid, r.purchaser_user_id, r.shop_id) THEN RAISE EXCEPTION 'permission denied: Verify'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be verified.'; END IF;
  IF r.verification_status <> 'pending' THEN RAISE EXCEPTION 'Entry is already %.', replace(r.verification_status,'_',' '); END IF;
  IF _action IN ('reject','correction') AND coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason.'; END IF;
  _new := CASE _action WHEN 'verify' THEN 'verified' WHEN 'reject' THEN 'rejected' WHEN 'correction' THEN 'correction_requested' ELSE NULL END;
  IF _new IS NULL THEN RAISE EXCEPTION 'Invalid action.'; END IF;
  UPDATE public.purchaser_purchase_entries SET verification_status=_new, verified_by=_uid, verified_at=now(),
    verification_note=nullif(trim(_reason),''), admin_override=false WHERE id=_id;
  PERFORM public.pm_audit('purchase',_id,_action,r.purchaser_user_id,r.shop_id,
    jsonb_build_object('verification_status',r.verification_status),jsonb_build_object('verification_status',_new,'self_verified',(r.created_by=_uid OR r.purchaser_user_id=_uid)),_reason);
  RETURN _new;
END $$;

CREATE FUNCTION public.pm_verify_scope(_uid uuid, _shop uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT _uid IS NOT NULL AND _shop IS NOT NULL AND (
       (public.pm_shop_verifier(_uid,_shop) AND public.pm_has(_uid,'verification.view'))
    OR public.pm_role_shop_ok(_uid,'verification.view',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_cash',_shop,'verify')
    OR public.pm_role_shop_ok(_uid,'verification.verify_return',_shop,'verify'))
$$;

CREATE FUNCTION public.pm_void_purchase(_id uuid, _reason text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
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

CREATE FUNCTION public.pos_allocate_advance(_payment uuid, _sale uuid, _amount numeric, _request uuid, _note text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE p pos_payments; s shop_sales; old pos_payment_allocations; available numeric;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to allocate a customer advance.' USING ERRCODE='42501'; END IF;
 SELECT * INTO p FROM pos_payments WHERE id=_payment FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Receipt not found'; END IF;
 SELECT * INTO s FROM shop_sales WHERE id=_sale FOR UPDATE;
 IF NOT FOUND OR NOT pos_allocation_authorized(p,s) THEN RAISE EXCEPTION 'Permission denied for this invoice or receipt.' USING ERRCODE='42501'; END IF;
 SELECT * INTO old FROM pos_payment_allocations WHERE id=_request;
 IF FOUND THEN
  IF old.payment_id<>_payment OR old.sale_id<>_sale OR old.amount<>_amount OR old.created_by<>auth.uid() OR old.reversed_at IS NOT NULL THEN RAISE EXCEPTION 'Allocation request already used'; END IF;
  RETURN old.id;
 END IF;
 IF _amount IS NULL OR _amount<=0 OR _amount<>round(_amount,2) OR nullif(btrim(_note),'') IS NULL THEN RAISE EXCEPTION 'Enter a positive amount with at most two decimals and an allocation reason.'; END IF;
 IF p.kind<>'payment_in' OR p.method NOT IN ('cash','bank','pos','card','other') OR p.wh_expense_id IS NOT NULL OR p.sale_id IS NOT NULL THEN RAISE EXCEPTION 'Only an unlinked customer payment receipt can be allocated; non-cash adjustments cannot be used as advances.'; END IF;
 IF s.customer_id IS DISTINCT FROM p.customer_id OR coalesce(s.is_deleted,false) OR s.status='cancelled' OR NOT EXISTS(SELECT 1 FROM pos_customers WHERE id=p.customer_id AND NOT is_deleted) THEN RAISE EXCEPTION 'Select an active invoice for the same customer.'; END IF;
 SELECT p.amount-coalesce(sum(amount),0) INTO available FROM pos_payment_allocations WHERE payment_id=p.id AND reversed_at IS NULL;
 IF _amount>available OR _amount>coalesce(s.due_amount,0) OR _amount>greatest(0,s.total-s.paid_amount) THEN RAISE EXCEPTION 'Allocation exceeds the available advance or invoice due.' USING ERRCODE='23514'; END IF;
 INSERT INTO pos_payment_allocations(id,payment_id,sale_id,customer_id,amount,receipt_amount,receipt_date,created_by,note) VALUES(_request,p.id,s.id,p.customer_id,_amount,p.amount,p.txn_date,auth.uid(),btrim(_note));
 UPDATE shop_sales SET paid_amount=coalesce(paid_amount,0)+_amount,due_amount=greatest(0,total-coalesce(paid_amount,0)-_amount),updated_at=now() WHERE id=s.id;
 UPDATE pos_payments SET allocated_amount=coalesce(allocated_amount,0)+_amount WHERE id=p.id;
 RETURN _request;
END $$;

CREATE TABLE public.pos_payments (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    customer_id uuid NOT NULL,
    amount numeric NOT NULL,
    method text DEFAULT 'cash'::text NOT NULL,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    notes text,
    sale_id uuid,
    kind text DEFAULT 'payment_in'::text NOT NULL,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    wh_expense_id uuid,
    allocated_amount numeric(18,2) DEFAULT 0 NOT NULL,
    CONSTRAINT pos_payments_amount_check CHECK ((amount >= (0)::numeric))
);

CREATE SEQUENCE public.shop_sale_number_seq
    START WITH 1000
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;

CREATE TABLE public.shop_sales (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    invoice_number integer DEFAULT nextval('public.shop_sale_number_seq'::regclass) NOT NULL,
    customer_name text NOT NULL,
    customer_mobile text,
    txn_date date DEFAULT CURRENT_DATE NOT NULL,
    items jsonb DEFAULT '[]'::jsonb NOT NULL,
    subtotal numeric DEFAULT 0 NOT NULL,
    discount numeric DEFAULT 0 NOT NULL,
    tax numeric DEFAULT 0 NOT NULL,
    total numeric DEFAULT 0 NOT NULL,
    payment_method text DEFAULT 'cash'::text NOT NULL,
    notes text,
    status text DEFAULT 'completed'::text NOT NULL,
    order_id uuid,
    created_by uuid DEFAULT auth.uid(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    customer_id uuid,
    paid_amount numeric DEFAULT 0 NOT NULL,
    due_amount numeric DEFAULT 0 NOT NULL,
    payment_breakdown jsonb DEFAULT '{}'::jsonb NOT NULL,
    edit_count integer DEFAULT 0 NOT NULL,
    is_deleted boolean DEFAULT false NOT NULL,
    deleted_at timestamp with time zone,
    deleted_by uuid
);

CREATE FUNCTION public.pos_allocation_authorized(_payment public.pos_payments, _sale public.shop_sales) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 SELECT auth.uid() IS NOT NULL AND (CASE WHEN public.rba_controlled(auth.uid()) THEN public.rba_has(auth.uid(),'wholesale.payment.edit') AND public.rba_has(auth.uid(),'wholesale.sale.edit') AND public.rba_read_ok('wholesale.payment',_payment.created_by) AND public.rba_read_ok('wholesale.sale',_sale.created_by) ELSE public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin') OR public.has_role(auth.uid(),'manager') END);
$$;

CREATE FUNCTION public.pos_allocation_payment_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE allocated numeric;
BEGIN
 IF TG_OP='INSERT' THEN NEW.allocated_amount:=0; RETURN NEW; END IF;
 SELECT coalesce(sum(amount),0) INTO allocated FROM pos_payment_allocations WHERE payment_id=OLD.id AND reversed_at IS NULL;
 IF TG_OP='DELETE' THEN
  IF allocated>0 THEN RAISE EXCEPTION 'Reverse advance allocations before deleting this receipt.' USING ERRCODE='23514'; END IF;
  RETURN OLD;
 END IF;
 IF allocated>0 AND (NEW.customer_id IS DISTINCT FROM OLD.customer_id OR NEW.kind IS DISTINCT FROM OLD.kind OR NEW.sale_id IS DISTINCT FROM OLD.sale_id OR NEW.method IS DISTINCT FROM OLD.method OR NEW.wh_expense_id IS DISTINCT FROM OLD.wh_expense_id) THEN RAISE EXCEPTION 'Reverse advance allocations before changing the receipt customer or type.' USING ERRCODE='23514'; END IF;
 IF coalesce(NEW.amount,0)<allocated THEN RAISE EXCEPTION 'Receipt amount cannot be less than its allocated amount.' USING ERRCODE='23514'; END IF;
 NEW.allocated_amount:=allocated; RETURN NEW;
END $$;

CREATE FUNCTION public.pos_allocation_sale_guard() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE allocated numeric;
BEGIN
 SELECT coalesce(sum(amount),0) INTO allocated FROM pos_payment_allocations WHERE sale_id=OLD.id AND reversed_at IS NULL;
 IF allocated>0 THEN
  IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting this invoice.' USING ERRCODE='23514'; END IF;
  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id OR coalesce(NEW.is_deleted,false) OR NEW.status='cancelled' THEN RAISE EXCEPTION 'Reverse advance allocations before deleting, cancelling or moving this invoice.' USING ERRCODE='23514'; END IF;
  IF coalesce(NEW.paid_amount,0)<allocated OR coalesce(NEW.total,0)<coalesce(NEW.paid_amount,0) THEN RAISE EXCEPTION 'Invoice payment must cover its advance allocations and cannot exceed invoice total.' USING ERRCODE='23514'; END IF;
  NEW.due_amount:=greatest(0,NEW.total-NEW.paid_amount);
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;

CREATE FUNCTION public.pos_customer_balance(_customer_id uuid) RETURNS TABLE(opening numeric, total_sales numeric, total_paid numeric, current_due numeric)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
 WITH c AS (SELECT coalesce(opening_due,0) opening FROM pos_customers WHERE id=_customer_id),
 s AS (SELECT coalesce(sum(total),0) total_sales,coalesce(sum(paid_amount),0) sales_paid,coalesce(sum(due_amount),0) sales_due FROM shop_sales WHERE customer_id=_customer_id AND NOT coalesce(is_deleted,false) AND coalesce(status,'')<>'cancelled'),
 p AS (SELECT coalesce(sum(amount-allocated_amount),0) payments_in FROM pos_payments pp WHERE customer_id=_customer_id AND kind='payment_in' AND (sale_id IS NULL OR NOT EXISTS(SELECT 1 FROM shop_sales ss WHERE ss.id=pp.sale_id AND coalesce(ss.is_deleted,false))))
 SELECT c.opening,s.total_sales,s.sales_paid+p.payments_in,c.opening+s.sales_due-p.payments_in FROM c,s,p;
$$;

CREATE FUNCTION public.pos_log_sale_payment() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF NEW.customer_id IS NOT NULL
     AND COALESCE(NEW.paid_amount,0) > 0
     AND COALESCE(NEW.status,'completed') <> 'cancelled'
     AND COALESCE(NEW.is_deleted,false) = false THEN
    INSERT INTO public.pos_payments
      (customer_id, amount, method, txn_date, sale_id, kind, notes, created_by)
    VALUES
      (NEW.customer_id, NEW.paid_amount,
       COALESCE(NEW.payment_method,'cash'),
       NEW.txn_date, NEW.id, 'sale_partial',
       'Auto: payment received with sale #' || NEW.invoice_number,
       NEW.created_by);
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.pos_reverse_advance(_allocation uuid, _note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE a pos_payment_allocations; p pos_payments; s shop_sales;
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in to reverse an allocation.' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM pos_payment_allocations WHERE id=_allocation;
 IF NOT FOUND THEN RAISE EXCEPTION 'Allocation not found'; END IF;
 SELECT * INTO p FROM pos_payments WHERE id=a.payment_id FOR UPDATE;
 SELECT * INTO s FROM shop_sales WHERE id=a.sale_id FOR UPDATE;
 IF p.id IS NULL OR s.id IS NULL OR NOT pos_allocation_authorized(p,s) THEN RAISE EXCEPTION 'Permission denied for this invoice or receipt.' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM pos_payment_allocations WHERE id=_allocation FOR UPDATE;
 IF a.reversed_at IS NOT NULL THEN RETURN; END IF;
 IF nullif(btrim(_note),'') IS NULL THEN RAISE EXCEPTION 'Enter a reversal reason'; END IF;
 IF s.paid_amount<a.amount THEN RAISE EXCEPTION 'Invoice paid amount is inconsistent with allocation history'; END IF;
 UPDATE pos_payment_allocations SET reversed_at=now(),reversed_by=auth.uid(),reversal_note=btrim(_note) WHERE id=a.id;
 UPDATE shop_sales SET paid_amount=paid_amount-a.amount,due_amount=greatest(0,total-paid_amount+a.amount),updated_at=now() WHERE id=s.id;
 UPDATE pos_payments SET allocated_amount=allocated_amount-a.amount WHERE id=p.id;
END $$;

CREATE FUNCTION public.prevent_customer_history_soft_delete() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  IF COALESCE(OLD.is_deleted, false) = false
     AND COALESCE(NEW.is_deleted, false) = true THEN
    IF EXISTS (SELECT 1 FROM public.shop_sales s WHERE s.customer_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.pos_payments p WHERE p.customer_id = OLD.id)
       OR EXISTS (SELECT 1 FROM public.sales_returns r WHERE r.customer_id = OLD.id) THEN
      RAISE EXCEPTION 'Cannot delete customer with existing ledger history';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

CREATE FUNCTION public.process_sales_return(_sale_id uuid, _items jsonb, _refund_type text DEFAULT 'due_reduction'::text, _notes text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sale record;
  v_return_id uuid;
  v_line jsonb;
  v_key text;
  v_sold_map jsonb := '{}'::jsonb;
  v_returned_map jsonb := '{}'::jsonb;
  v_orig_item jsonb;
  v_prev record;
  v_sold numeric;
  v_already numeric;
  v_reqqty numeric;
  v_line_value numeric;
  v_total_qty numeric := 0;
  v_return_value numeric := 0;
  v_refund_amt numeric := 0;
  v_due_reduce numeric := 0;
  v_total_sold_qty numeric := 0;
  v_total_returned_qty numeric := 0;
  v_new_status text;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_page_access
      WHERE user_id = auth.uid() AND page_key = 'sales-return'
    ) THEN
      RAISE EXCEPTION 'Not authorised to process returns';
    END IF;
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = _sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.is_deleted THEN RAISE EXCEPTION 'Sale is deleted'; END IF;

  FOR v_orig_item IN SELECT * FROM jsonb_array_elements(v_sale.items) LOOP
    v_key := COALESCE(v_orig_item->>'product_id', v_orig_item->>'name');
    v_sold_map := jsonb_set(
      v_sold_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_sold_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'qty')::numeric, 0))
    );
    v_total_sold_qty := v_total_sold_qty + COALESCE((v_orig_item->>'qty')::numeric, 0);
  END LOOP;

  FOR v_prev IN
    SELECT COALESCE(sri.product_id::text, sri.name) AS k, SUM(sri.qty) AS q
    FROM public.sales_return_items sri
    JOIN public.sales_returns sr ON sr.id = sri.return_id
    WHERE sr.sale_id = _sale_id
    GROUP BY 1
  LOOP
    v_returned_map := jsonb_set(v_returned_map, ARRAY[v_prev.k], to_jsonb(v_prev.q));
    v_total_returned_qty := v_total_returned_qty + v_prev.q;
  END LOOP;

  INSERT INTO public.sales_returns
    (sale_id, invoice_number, customer_id, customer_name, customer_mobile,
     total_qty, return_value, refund_type, refund_amount, notes, created_by)
  VALUES
    (_sale_id, v_sale.invoice_number, v_sale.customer_id, v_sale.customer_name,
     v_sale.customer_mobile, 0, 0, _refund_type, 0, _notes, auth.uid())
  RETURNING id INTO v_return_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(_items) LOOP
    v_reqqty := COALESCE((v_line->>'qty')::numeric, 0);
    IF v_reqqty <= 0 THEN CONTINUE; END IF;
    v_key := COALESCE(v_line->>'product_id', v_line->>'name');
    v_sold := COALESCE((v_sold_map->>v_key)::numeric, 0);
    v_already := COALESCE((v_returned_map->>v_key)::numeric, 0);
    IF v_reqqty > (v_sold - v_already) THEN
      RAISE EXCEPTION 'Return qty for % exceeds remaining (max %)',
        COALESCE(v_line->>'name', v_key), (v_sold - v_already);
    END IF;

    v_line_value := v_reqqty * COALESCE((v_line->>'price')::numeric, 0);

    INSERT INTO public.sales_return_items
      (return_id, product_id, name, qty, price, line_value, reason)
    VALUES
      (v_return_id,
       NULLIF(v_line->>'product_id','')::uuid,
       v_line->>'name',
       v_reqqty,
       COALESCE((v_line->>'price')::numeric, 0),
       v_line_value,
       v_line->>'reason');

    IF (v_line->>'product_id') IS NOT NULL AND (v_line->>'product_id') <> '' THEN
      UPDATE public.shop_products
      SET stock = COALESCE(stock, 0) + v_reqqty,
          updated_at = now()
      WHERE id = (v_line->>'product_id')::uuid;
    END IF;

    v_total_qty := v_total_qty + v_reqqty;
    v_return_value := v_return_value + v_line_value;
    v_total_returned_qty := v_total_returned_qty + v_reqqty;
  END LOOP;

  v_due_reduce := LEAST(COALESCE(v_sale.due_amount, 0), v_return_value);
  v_refund_amt := v_return_value - v_due_reduce;

  UPDATE public.shop_sales
  SET due_amount = COALESCE(due_amount, 0) - v_due_reduce
  WHERE id = _sale_id;

  IF v_sale.customer_id IS NOT NULL AND v_return_value > 0 THEN
    INSERT INTO public.pos_payments (customer_id, amount, kind, method, notes, created_by)
    VALUES (
      v_sale.customer_id, v_return_value, 'payment_in',
      'return_credit',
      'Sales Return credit for INV#' || v_sale.invoice_number,
      auth.uid()
    );
  END IF;

  IF _refund_type = 'cash' AND v_refund_amt > 0 THEN
    INSERT INTO public.transactions (type, amount, payment_method, notes, created_by, txn_date)
    VALUES ('cash_out', v_refund_amt, 'cash',
            'Cash refund — Sales Return INV#' || v_sale.invoice_number,
            auth.uid(), now());
  END IF;

  IF v_total_returned_qty <= 0 THEN
    v_new_status := v_sale.status;
  ELSIF v_total_returned_qty >= v_total_sold_qty THEN
    v_new_status := 'fully_returned';
  ELSE
    v_new_status := 'partially_returned';
  END IF;

  UPDATE public.shop_sales SET status = v_new_status WHERE id = _sale_id;

  ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;
  UPDATE public.sales_returns
  SET total_qty = v_total_qty,
      return_value = v_return_value,
      refund_amount = v_refund_amt
  WHERE id = v_return_id;
  ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;

  RETURN v_return_id;
END;
$$;

CREATE FUNCTION public.process_sales_return(_sale_id uuid, _items jsonb, _refund_type text DEFAULT 'due_reduction'::text, _notes text DEFAULT NULL::text, _reason text DEFAULT NULL::text) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE
  v_sale record;
  v_return_id uuid;
  v_line jsonb;
  v_key text;
  v_sold_map jsonb := '{}'::jsonb;
  v_returned_map jsonb := '{}'::jsonb;
  v_orig_item jsonb;
  v_prev record;
  v_sold numeric;
  v_already numeric;
  v_reqqty numeric;
  v_line_value numeric;
  v_total_qty numeric := 0;
  v_return_value numeric := 0;
  v_refund_amt numeric := 0;
  v_due_reduce numeric := 0;
  v_total_sold_qty numeric := 0;
  v_total_returned_qty numeric := 0;
  v_new_status text;
  v_today text := to_char(now(), 'YYYYMMDD');
  v_seq integer;
  v_return_number text;
  v_processed_name text;
  v_dominant_reason text;
  v_free_map jsonb := '{}'::jsonb;
  v_price_map jsonb := '{}'::jsonb;
  v_paid_units numeric;
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'manager')) THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.user_page_access
      WHERE user_id = auth.uid() AND page_key = 'sales-return'
    ) THEN
      RAISE EXCEPTION 'Not authorised to process returns';
    END IF;
  END IF;

  SELECT * INTO v_sale FROM public.shop_sales WHERE id = _sale_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Sale not found'; END IF;
  IF v_sale.is_deleted THEN RAISE EXCEPTION 'Sale is deleted'; END IF;

  FOR v_orig_item IN SELECT * FROM jsonb_array_elements(v_sale.items) LOOP
    v_key := COALESCE(v_orig_item->>'product_id', v_orig_item->>'name');
    v_sold_map := jsonb_set(
      v_sold_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_sold_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'qty')::numeric, 0))
    );
    v_total_sold_qty := v_total_sold_qty + COALESCE((v_orig_item->>'qty')::numeric, 0);
    v_free_map := jsonb_set(v_free_map, ARRAY[v_key],
      to_jsonb(COALESCE((v_free_map->>v_key)::numeric, 0) + COALESCE((v_orig_item->>'free_qty')::numeric, 0)));
    IF v_price_map->>v_key IS NULL THEN
      v_price_map := jsonb_set(v_price_map, ARRAY[v_key], to_jsonb(COALESCE((v_orig_item->>'price')::numeric, 0)));
    END IF;
  END LOOP;

  FOR v_prev IN
    SELECT COALESCE(sri.product_id::text, sri.name) AS k, SUM(sri.qty) AS q
    FROM public.sales_return_items sri
    JOIN public.sales_returns sr ON sr.id = sri.return_id
    WHERE sr.sale_id = _sale_id
    GROUP BY 1
  LOOP
    v_returned_map := jsonb_set(v_returned_map, ARRAY[v_prev.k], to_jsonb(v_prev.q));
    v_total_returned_qty := v_total_returned_qty + v_prev.q;
  END LOOP;

  PERFORM pg_advisory_xact_lock(hashtext('sales_returns_seq:' || v_today));
  SELECT COALESCE(MAX((regexp_replace(return_number, '^SR-\d{8}-', ''))::int), 0) + 1
    INTO v_seq
    FROM public.sales_returns
   WHERE return_number LIKE 'SR-' || v_today || '-%';
  v_return_number := 'SR-' || v_today || '-' || lpad(v_seq::text, 4, '0');

  SELECT COALESCE(full_name, email) INTO v_processed_name
    FROM public.profiles WHERE id = auth.uid();

  INSERT INTO public.sales_returns
    (sale_id, invoice_number, customer_id, customer_name, customer_mobile,
     total_qty, return_value, refund_type, refund_amount, notes, created_by,
     return_number, reason, processed_by_name)
  VALUES
    (_sale_id, v_sale.invoice_number, v_sale.customer_id, v_sale.customer_name,
     v_sale.customer_mobile, 0, 0, _refund_type, 0, _notes, auth.uid(),
     v_return_number, _reason, v_processed_name)
  RETURNING id INTO v_return_id;

  FOR v_line IN SELECT * FROM jsonb_array_elements(_items) LOOP
    v_reqqty := COALESCE((v_line->>'qty')::numeric, 0);
    IF v_reqqty <= 0 THEN CONTINUE; END IF;
    v_key := COALESCE(v_line->>'product_id', v_line->>'name');
    v_sold := COALESCE((v_sold_map->>v_key)::numeric, 0);
    v_already := COALESCE((v_returned_map->>v_key)::numeric, 0);
    IF v_reqqty > (v_sold - v_already) THEN
      RAISE EXCEPTION 'Return qty for % exceeds remaining (max %)',
        COALESCE(v_line->>'name', v_key), (v_sold - v_already);
    END IF;

    -- Returned units count against paid units first; free units carry no refund value.
    v_paid_units := LEAST(v_reqqty, GREATEST(0, (v_sold - COALESCE((v_free_map->>v_key)::numeric, 0)) - v_already));
    v_line_value := v_paid_units * COALESCE((v_price_map->>v_key)::numeric, (v_line->>'price')::numeric, 0);

    INSERT INTO public.sales_return_items
      (return_id, product_id, name, qty, price, line_value, reason)
    VALUES
      (v_return_id,
       NULLIF(v_line->>'product_id','')::uuid,
       v_line->>'name',
       v_reqqty,
       COALESCE((v_line->>'price')::numeric, 0),
       v_line_value,
       v_line->>'reason');

    IF (v_line->>'product_id') IS NOT NULL AND (v_line->>'product_id') <> '' THEN
      UPDATE public.shop_products
      SET stock = COALESCE(stock, 0) + v_reqqty,
          updated_at = now()
      WHERE id = (v_line->>'product_id')::uuid;
    END IF;

    v_total_qty := v_total_qty + v_reqqty;
    v_return_value := v_return_value + v_line_value;
    v_total_returned_qty := v_total_returned_qty + v_reqqty;
  END LOOP;

  IF _reason IS NULL OR length(trim(_reason)) = 0 THEN
    SELECT reason INTO v_dominant_reason
      FROM public.sales_return_items
     WHERE return_id = v_return_id AND reason IS NOT NULL AND length(trim(reason)) > 0
     GROUP BY reason
     ORDER BY SUM(qty) DESC
     LIMIT 1;
  ELSE
    v_dominant_reason := _reason;
  END IF;

  v_due_reduce := LEAST(COALESCE(v_sale.due_amount, 0), v_return_value);
  v_refund_amt := v_return_value - v_due_reduce;

  UPDATE public.shop_sales
  SET due_amount = COALESCE(due_amount, 0) - v_due_reduce
  WHERE id = _sale_id;

  IF v_sale.customer_id IS NOT NULL AND v_return_value > 0 THEN
    INSERT INTO public.pos_payments (customer_id, amount, kind, method, notes, created_by)
    VALUES (
      v_sale.customer_id, v_return_value, 'payment_in',
      'return_credit',
      'Sales Return credit for INV#' || v_sale.invoice_number,
      auth.uid()
    );
  END IF;

  IF _refund_type = 'cash' AND v_refund_amt > 0 THEN
    INSERT INTO public.transactions (type, amount, payment_method, notes, created_by, txn_date)
    VALUES ('cash_out', v_refund_amt, 'cash',
            'Cash refund — Sales Return INV#' || v_sale.invoice_number,
            auth.uid(), now());
  END IF;

  IF v_total_returned_qty <= 0 THEN
    v_new_status := v_sale.status;
  ELSIF v_total_returned_qty >= v_total_sold_qty THEN
    v_new_status := 'fully_returned';
  ELSE
    v_new_status := 'partially_returned';
  END IF;

  UPDATE public.shop_sales SET status = v_new_status WHERE id = _sale_id;

  ALTER TABLE public.sales_returns DISABLE TRIGGER sr_no_update;
  UPDATE public.sales_returns
  SET total_qty = v_total_qty,
      return_value = v_return_value,
      refund_amount = v_refund_amt,
      reason = COALESCE(reason, v_dominant_reason)
  WHERE id = v_return_id;
  ALTER TABLE public.sales_returns ENABLE TRIGGER sr_no_update;

  RETURN v_return_id;
END;
$$;

CREATE FUNCTION public.pt_balance(_shop uuid, _date date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE r record; l record;
BEGIN
 SELECT
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='cash_in' AND status<>'rejected'),0) received,
 COALESCE(sum(public.pt_payment_cash(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) cash_purchases,
 COALESCE(sum(public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) bank_purchases,
 COALESCE(sum(COALESCE(outstanding_due_halalas,gross_halalas-public.pt_payment_cash(e)-public.pt_payment_bank(e))) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) due_purchases,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_purchases,
 COALESCE(sum(public.pt_payment_cash(e)+public.pt_payment_bank(e)) FILTER(WHERE entry_type='purchase' AND status<>'rejected' AND payment_type='partial'),0) partial_paid,
 COALESCE(sum(gross_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) purchases,
 COALESCE(sum(vat_halalas) FILTER(WHERE entry_type='purchase' AND status<>'rejected'),0) vat,
 count(*) FILTER(WHERE entry_type='purchase' AND status='pending') pending,
 count(*) FILTER(WHERE entry_type='purchase' AND status='verified') verified,
 count(*) FILTER(WHERE entry_type='purchase' AND status='rejected') rejected
 INTO r FROM public.pt_entries e WHERE shop_id=_shop AND entry_date=_date AND NOT is_deleted;
 SELECT id,status,lock_count INTO l FROM public.pt_daily_ledgers WHERE shop_id=_shop AND business_date=_date;
 RETURN to_jsonb(r)||jsonb_build_object('partial_due',r.partial_purchases-r.partial_paid,'cash_remaining',r.received-r.cash_purchases,'ledger_id',l.id,'ledger_status',l.status,'lock_count',COALESCE(l.lock_count,0),'closings',CASE WHEN l.id IS NULL THEN 0 ELSE (SELECT count(*) FROM public.pt_ledger_closings c WHERE c.ledger_id=l.id) END);
END $$;

CREATE FUNCTION public.pt_bulk_verify(_ids uuid[]) RETURNS jsonb
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE e public.pt_entries; _verified int := 0; _skipped jsonb := '[]'::jsonb; _id uuid;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied'; END IF;
  FOREACH _id IN ARRAY _ids LOOP
    SELECT * INTO e FROM public.pt_entries WHERE id = _id AND NOT is_deleted;
    IF e.id IS NULL THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Entry not found');
    ELSIF e.entry_type <> 'purchase' THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Cash Received is verified individually');
    ELSIF e.status <> 'pending' THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Already ' || e.status);
    ELSIF EXISTS (SELECT 1 FROM public.pt_daily_ledgers l WHERE l.id = e.ledger_id AND l.status = 'locked') THEN
      _skipped := _skipped || jsonb_build_object('id', _id, 'reason', 'Day is locked');
    ELSE
      UPDATE public.pt_entries SET status = 'verified', updated_at = now() WHERE id = e.id;
      INSERT INTO public.pt_audit(entry_id, action, old_data, new_data)
        VALUES (e.id, 'verify', jsonb_build_object('status', e.status), jsonb_build_object('status', 'verified', 'bulk', true));
      _verified := _verified + 1;
    END IF;
  END LOOP;
  RETURN jsonb_build_object('verified', _verified, 'skipped', _skipped);
END
$$;

CREATE FUNCTION public.pt_close_day(_ledger uuid, _note text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE _uid uuid := auth.uid(); l public.pt_daily_ledgers; b jsonb; _v int; _pend int; _rej int;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied: Close & Lock'; END IF;
  SELECT * INTO l FROM public.pt_daily_ledgers WHERE id = _ledger FOR UPDATE;
  IF l.id IS NULL THEN RAISE EXCEPTION 'Ledger not found.'; END IF;
  IF l.status = 'locked' THEN RAISE EXCEPTION 'This day is already locked.'; END IF;
  b := public.pt_balance(l.shop_id, l.business_date);
  _pend := (b->>'pending')::int; _rej := (b->>'rejected')::int;
  IF _rej > 0 THEN RAISE EXCEPTION 'Cannot close: % rejected entries must be corrected first.', _rej; END IF;
  IF _pend > 0 THEN RAISE EXCEPTION 'Cannot close: % purchase entries are not verified.', _pend; END IF;
  _v := l.lock_count + 1;
  INSERT INTO public.pt_ledger_closings (ledger_id, version, shop_id, business_date, final_balance_halalas, totals, verification_snapshot, note, closed_by)
  VALUES (_ledger, _v, l.shop_id, l.business_date, (b->>'cash_remaining')::bigint, b,
          jsonb_build_object('pending', _pend, 'verified', (b->>'verified')::int, 'rejected', _rej),
          nullif(trim(_note), ''), _uid);
  UPDATE public.pt_daily_ledgers SET status = 'locked', locked_by = _uid, locked_at = now(), lock_count = _v WHERE id = _ledger;
  INSERT INTO public.pt_audit (entry_id, action, old_data, new_data)
  VALUES (NULL, CASE WHEN _v > 1 THEN 'reclose_lock' ELSE 'close_lock' END,
          jsonb_build_object('ledger', _ledger, 'status', 'open'),
          jsonb_build_object('ledger', _ledger, 'status', 'locked', 'version', _v) || b);
END $$;

CREATE FUNCTION public.pt_day_counts(_shop uuid, _date date) RETURNS jsonb
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
  SELECT jsonb_build_object(
    'total', count(*),
    'verified', count(*) FILTER (WHERE status = 'verified'),
    'pending', count(*) FILTER (WHERE status = 'pending'),
    'rejected', count(*) FILTER (WHERE status = 'rejected'),
    'last_change', coalesce(max(updated_at), now())
  ) FROM public.pt_entries
  WHERE shop_id = _shop AND entry_date = _date AND NOT is_deleted
$$;

CREATE FUNCTION public.pt_day_verification(_shop uuid, _date date) RETURNS jsonb
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
DECLARE c jsonb; f public.pt_day_verifications; _st text;
BEGIN
  IF NOT public.pt_is_admin() THEN RAISE EXCEPTION 'permission denied'; END IF;
  c := public.pt_day_counts(_shop, _date);
  SELECT * INTO f FROM public.pt_day_verifications WHERE shop_id = _shop AND business_date = _date AND status = 'final_verified';
  _st := CASE WHEN f.id IS NOT NULL AND ((c->>'pending')::int > 0 OR (c->>'rejected')::int > 0 OR (c->>'total')::int <> f.total_entries OR (c->>'last_change')::timestamptz > f.final_at) THEN 'review_required'
              WHEN f.id IS NOT NULL THEN 'final_verified'
              WHEN (c->>'verified')::int > 0 THEN 'in_progress' ELSE 'pending' END;
  RETURN c || jsonb_build_object('status', _st, 'final', CASE WHEN f.id IS NULL THEN NULL ELSE to_jsonb(f) END,
    'can_final', public.pt_is_admin(), 'can_reopen', public.pt_is_admin(), 'can_view_image', public.pt_is_admin());
END
$$;

CREATE FUNCTION public.pt_entries_audit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'public'
    AS $$
BEGIN
  INSERT INTO pt_audit (entry_id, action, old_data, new_data)
  VALUES (NEW.id, CASE WHEN TG_OP = 'INSERT' THEN 'create' WHEN NEW.is_deleted AND NOT OLD.is_deleted THEN 'delete' ELSE 'update' END,
          CASE WHEN TG_OP = 'UPDATE' THEN to_jsonb(OLD) END, to_jsonb(NEW));
  RETURN NULL;
END $$;
