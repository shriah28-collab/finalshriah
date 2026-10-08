ALTER TABLE public.purchaser_purchase_entries
  ADD COLUMN IF NOT EXISTS payment_type text NOT NULL DEFAULT 'cash',
  ADD COLUMN IF NOT EXISTS bank_reference text;
DO $$ BEGIN
  ALTER TABLE public.purchaser_purchase_entries ADD CONSTRAINT purchaser_purchase_payment_type_chk CHECK (payment_type IN ('cash','bank','due'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Cash balance uses CASH purchases only; "purchases" stays the total of all valid purchases.
CREATE OR REPLACE FUNCTION public.pm_ledger_totals(_ledger uuid)
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _t jsonb; _st text;
BEGIN
  IF NOT public.pm_can_view_ledger(auth.uid(), _purchaser, _shop) THEN RAISE EXCEPTION 'permission denied'; END IF;
  SELECT id, status INTO _id, _st FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_purchaser AND shop_id=_shop AND business_date=_date;
  IF _id IS NULL THEN
    _t := jsonb_build_object('opening',0,'received',0,'pending_received',0,'purchases',0,'cash_purchases',0,'bank_purchases',0,'due_purchases',0,'purchase_count',0,'returned',0,'pending_return',0,'has_dispute',false,'official',0,'available',0);
  ELSE _t := public.pm_ledger_totals(_id); END IF;
  RETURN _t || jsonb_build_object('ledger_id', _id, 'ledger_status', _st, 'overdue_date', public.pm_overdue_date(_purchaser, _shop, _date), 'today', public.pm_today());
END $function$;

-- New purchase entry with business date + payment type. Old signatures remain (cash, today).
CREATE OR REPLACE FUNCTION public.pm_add_purchase_v2(_purchaser uuid, _shop uuid, _date date, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _idem uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); _id uuid; _l uuid; _avail bigint; _st text;
  _p uuid := coalesce(_purchaser, auth.uid()); _admin boolean := public.pm_is_admin(auth.uid());
  _own boolean; _d date := coalesce(_date, public.pm_today());
BEGIN
  SELECT id INTO _id FROM public.purchaser_purchase_entries WHERE idempotency_key=_idem;
  IF _id IS NOT NULL THEN RETURN _id; END IF;
  _own := (_p = _uid);
  IF _payment NOT IN ('cash','bank','due') THEN RAISE EXCEPTION 'Choose a payment type: Cash, Bank or Due.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _d > public.pm_today() THEN RAISE EXCEPTION 'Purchase date cannot be in the future.'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF _admin THEN
    IF NOT _own AND NOT public.pm_purchaser_shop_ok(_p,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to the selected Purchaser.'; END IF;
    IF _own THEN _l := public.pm_admin_own_ledger(_shop,_d,true); ELSE _l := public.pm_lock_ledger(_p,_shop,_d,true); END IF;
  ELSE
    IF NOT _own THEN RAISE EXCEPTION 'permission denied: only Admin can add purchases for another Purchaser'; END IF;
    IF NOT public.pm_has(_uid,'purchases.create') THEN RAISE EXCEPTION 'permission denied: Add Purchase'; END IF;
    IF NOT public.pm_purchaser_shop_ok(_uid,_shop) THEN RAISE EXCEPTION 'This shop is not assigned to you.'; END IF;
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
END $function$;
REVOKE ALL ON FUNCTION public.pm_add_purchase_v2(uuid,uuid,date,uuid,bigint,text,text,text,text,text,uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pm_add_purchase_v2(uuid,uuid,date,uuid,bigint,text,text,text,text,text,uuid) TO authenticated;

-- Corrections: the cash availability check applies only to cash purchases.
CREATE OR REPLACE FUNCTION public.pm_edit_purchase(_id uuid, _company uuid, _amount bigint, _invoice_number text, _invoice_path text, _notes text, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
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
END $function$;