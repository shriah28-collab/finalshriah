CREATE OR REPLACE FUNCTION public.pm_edit_purchase_v2(_id uuid, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _uid uuid := auth.uid(); r public.purchaser_purchase_entries; _avail bigint; _st text; _need bigint;
BEGIN
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Purchase not found.'; END IF;
  PERFORM public.pm_lock_ledger(r.purchaser_user_id, r.shop_id, r.business_date, false);
  SELECT * INTO r FROM public.purchaser_purchase_entries WHERE id=_id;
  SELECT status INTO _st FROM public.purchaser_daily_ledgers WHERE id=r.ledger_id;
  IF _st = 'locked' THEN RAISE EXCEPTION 'This day is closed and locked. An Admin must reopen it first.'; END IF;
  IF NOT ((r.purchaser_user_id=_uid AND public.pm_has(_uid,'purchases.edit')) OR public.pm_is_admin(_uid)) THEN RAISE EXCEPTION 'permission denied: Edit Purchase'; END IF;
  IF r.status <> 'valid' THEN RAISE EXCEPTION 'Voided entries cannot be corrected.'; END IF;
  IF r.verification_status = 'verified' AND NOT public.pm_is_admin(_uid) THEN RAISE EXCEPTION 'Verified entries can only be corrected by an Admin.'; END IF;
  IF _payment NOT IN ('cash','bank','due') THEN RAISE EXCEPTION 'Choose a payment type: Cash, Bank or Due.'; END IF;
  IF coalesce(_amount,0) <= 0 THEN RAISE EXCEPTION 'Amount must be greater than zero.'; END IF;
  IF _company <> r.company_id AND NOT EXISTS (SELECT 1 FROM public.purchaser_companies WHERE id=_company AND is_active) THEN RAISE EXCEPTION 'Choose an active company.'; END IF;
  IF _invoice_path IS NOT NULL AND _invoice_path IS DISTINCT FROM r.invoice_path AND _invoice_path NOT LIKE r.purchaser_user_id::text || '/%' AND _invoice_path NOT LIKE _uid::text || '/%' THEN RAISE EXCEPTION 'Invalid invoice file.'; END IF;
  IF coalesce(trim(_reason),'') = '' THEN RAISE EXCEPTION 'Please give a reason for the correction.'; END IF;
  -- Extra cash needed = new cash part minus the cash part already deducted.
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
END $function$;
REVOKE ALL ON FUNCTION public.pm_edit_purchase_v2(uuid,uuid,bigint,text,text,text,text,text,text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.pm_edit_purchase_v2(uuid,uuid,bigint,text,text,text,text,text,text) TO authenticated;