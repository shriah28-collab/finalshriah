ALTER TABLE public.purchaser_daily_ledgers ADD COLUMN IF NOT EXISTS owner_type text NOT NULL DEFAULT 'purchaser' CHECK (owner_type IN ('purchaser','admin'));
ALTER TABLE public.purchaser_cash_transfers ADD COLUMN IF NOT EXISTS owner_type text NOT NULL DEFAULT 'purchaser' CHECK (owner_type IN ('purchaser','admin'));
ALTER TABLE public.purchaser_purchase_entries ADD COLUMN IF NOT EXISTS owner_type text NOT NULL DEFAULT 'purchaser' CHECK (owner_type IN ('purchaser','admin'));
ALTER TABLE public.purchaser_cash_returns ADD COLUMN IF NOT EXISTS owner_type text NOT NULL DEFAULT 'purchaser' CHECK (owner_type IN ('purchaser','admin'));

CREATE OR REPLACE FUNCTION public.pm_admin_own_ledger(_shop uuid, _date date, _create boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE _uid uuid := auth.uid(); _l uuid;
BEGIN
  IF NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'permission denied: Admin only'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.shops WHERE id=_shop) THEN RAISE EXCEPTION 'Choose a shop.'; END IF;
  _l := public.pm_lock_ledger(_uid,_shop,_date,_create);
  IF _l IS NOT NULL THEN UPDATE public.purchaser_daily_ledgers SET owner_type='admin' WHERE id=_l AND owner_type<>'admin'; END IF;
  RETURN _l;
END $$;
REVOKE EXECUTE ON FUNCTION public.pm_admin_own_ledger(uuid,date,boolean) FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.pm_add_purchase_for(_purchaser uuid, _shop uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _idem uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.pm_admin_own_fund(_shop uuid, _amount bigint, _source text, _reference text, _idem uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
REVOKE EXECUTE ON FUNCTION public.pm_admin_own_fund(uuid,bigint,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pm_admin_own_fund(uuid,bigint,text,text,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.pm_admin_own_return(_shop uuid, _date date, _amount bigint, _destination text, _reference text, _idem uuid)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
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
REVOKE EXECUTE ON FUNCTION public.pm_admin_own_return(uuid,date,bigint,text,text,uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pm_admin_own_return(uuid,date,bigint,text,text,uuid) TO authenticated;