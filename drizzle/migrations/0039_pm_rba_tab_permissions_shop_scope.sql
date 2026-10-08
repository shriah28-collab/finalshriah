CREATE TABLE IF NOT EXISTS public.rba_role_pm_shops (
  role_id uuid NOT NULL REFERENCES public.rba_roles(id) ON DELETE CASCADE,
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('entry','verify')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (role_id, shop_id, kind)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.rba_role_pm_shops TO authenticated;
GRANT ALL ON public.rba_role_pm_shops TO service_role;
ALTER TABLE public.rba_role_pm_shops ENABLE ROW LEVEL SECURITY;
CREATE POLICY "rba pm shops read" ON public.rba_role_pm_shops FOR SELECT TO authenticated USING (true);
CREATE POLICY "rba pm shops manage" ON public.rba_role_pm_shops FOR ALL TO authenticated USING (public.rba_can_manage()) WITH CHECK (public.rba_can_manage());

CREATE OR REPLACE FUNCTION public.pm_all_keys() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $$
  SELECT string_to_array('view,view_all,overview.view,overview.view_financial,overview.view_cash_received,overview.view_purchase,overview.view_remaining,overview.view_company,overview.view_closing,daily.view,daily.view_details,daily.view_payment_type,daily.view_edit_history,daily.share_entry,daily.export_entry,daily.view_invoice,daily.upload_invoice,purchases.create_cash,purchases.create_bank,purchases.create_due,purchases.create,purchases.edit,purchases.edit_others,purchases.change_payment,purchases.edit_amount,purchases.edit_date,purchases.void,purchases.void_others,cash.view,cash.request,cash.give,cash.confirm,cash.dispute,returns.view,returns.create,returns.confirm,returns.dispute,verification.view,verification.view_queue,verification.view_reconciliation,verification.verify_purchase,verification.verify_cash,verification.verify_return,verification.verify,verification.bulk,verification.reject,verification.request_correction,verification.override,closing.view_status,closing.review,closing.close,closing.view_locked,closing.reopen,history.view,history.view_transactions,history.view_own,history.view_others,history.view_edit,history.view_verification,history.view_closing,history.export_pdf,history.export_images,history.share_transaction,history.share_statement,history.print,audit.view,management.view,companies.view,companies.create,companies.edit,companies.status,assignments.view,assignments.assign_purchaser,assignments.assign_manager,assignments.assign_verifier,assignments.create,assignments.edit,assignments.deactivate,shop_scope.view,shop_scope.manage,settings.view,settings.manage,profile.view_own,purchasers.view_assigned_purchasers,purchasers.view_all_purchasers,ledger.view_all', ',')
$$;

INSERT INTO public.rba_permissions(permission_key,module,section,feature,action,description)
SELECT 'purchaser_mgmt.'||k, 'purchaser_mgmt', CASE WHEN position('.' in k)>0 THEN split_part(k,'.',1) ELSE 'global' END,
       CASE WHEN position('.' in k)>0 THEN split_part(k,'.',1) ELSE 'global' END,
       CASE WHEN position('.' in k)>0 THEN split_part(k,'.',2) ELSE k END, 'Purchaser Management · '||k
FROM unnest(public.pm_all_keys()) k
WHERE NOT EXISTS (SELECT 1 FROM public.rba_permissions p WHERE p.permission_key='purchaser_mgmt.'||k);

-- Older roles that could edit purchases keep their amount/payment editing.
INSERT INTO public.rba_role_permissions(role_id,permission_key)
SELECT rp.role_id, x FROM public.rba_role_permissions rp CROSS JOIN unnest(ARRAY['purchaser_mgmt.purchases.change_payment','purchaser_mgmt.purchases.edit_amount']) x
WHERE rp.permission_key='purchaser_mgmt.purchases.edit'
  AND NOT EXISTS (SELECT 1 FROM public.rba_role_permissions o WHERE o.role_id=rp.role_id AND o.permission_key=x);

CREATE OR REPLACE FUNCTION public.pm_typed_create(_uid uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.rba_has(_uid,'purchaser_mgmt.purchases.create_cash') OR public.rba_has(_uid,'purchaser_mgmt.purchases.create_bank') OR public.rba_has(_uid,'purchaser_mgmt.purchases.create_due')
$$;

CREATE OR REPLACE FUNCTION public.pm_role_shop_ok(_uid uuid, _key text, _shop uuid, _kind text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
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

CREATE OR REPLACE FUNCTION public.pm_role_shops(_uid uuid, _key text, _kind text) RETURNS uuid[] LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT coalesce(array_agg(DISTINCT ps.shop_id), ARRAY[]::uuid[])
  FROM public.rba_user_roles ur
  JOIN public.rba_roles r ON r.id=ur.role_id AND r.status='active'
  JOIN public.rba_role_permissions rp ON rp.role_id=r.id AND rp.permission_key='purchaser_mgmt.'||_key
  JOIN public.rba_role_pm_shops ps ON ps.role_id=r.id AND ps.kind=_kind
  JOIN public.shops s ON s.id=ps.shop_id AND NOT coalesce(s.is_deleted,false)
  WHERE ur.user_id=_uid AND ur.status='active'
$$;

CREATE OR REPLACE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid) OR public.pm_has(_uid,'ledger.view_all') OR public.pm_has(_uid,'view_all') OR _uid = _p
    OR (public.user_can_access_shop(_uid,_shop) AND (
         EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND m.manager_user_id=_uid AND m.purchaser_user_id=_p)
      OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
  )
$function$;

CREATE OR REPLACE FUNCTION public.pm_can_see_user(_viewer uuid, _subject uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT _viewer IS NOT NULL AND (
    _viewer = _subject
    OR public.pm_has(_viewer,'assignments.view')
    OR public.pm_has(_viewer,'purchasers.view_all_purchasers')
    OR public.pm_has(_viewer,'view_all')
    OR EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND
               ((m.manager_user_id=_viewer AND m.purchaser_user_id=_subject) OR (m.purchaser_user_id=_viewer AND m.manager_user_id=_subject)))
    OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND
               ((v.verifier_user_id=_viewer AND v.purchaser_user_id=_subject) OR (v.purchaser_user_id=_viewer AND v.verifier_user_id=_subject)))
  )
$function$;

CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND _uid <> _p AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (_uid <> _p AND public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify'))
$function$;

CREATE OR REPLACE FUNCTION public.pm_my_access()
 RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  SELECT jsonb_build_object(
    'is_admin', public.pm_is_admin(auth.uid()),
    'responsibilities', coalesce((SELECT jsonb_agg(DISTINCT responsibility) FROM public.purchaser_assignments WHERE user_id=auth.uid() AND is_active), '[]'::jsonb),
    'keys', coalesce((SELECT jsonb_agg(k) FROM unnest(public.pm_all_keys()) k WHERE public.pm_has(auth.uid(), k)), '[]'::jsonb),
    'typed_create', public.pm_typed_create(auth.uid()),
    'entry_shops', jsonb_build_object(
      'cash', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_cash','entry')),
      'bank', to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_bank','entry')),
      'due',  to_jsonb(public.pm_role_shops(auth.uid(),'purchases.create_due','entry'))),
    'verify_shops', to_jsonb(public.pm_role_shops(auth.uid(),'verification.verify_purchase','verify'))
  )
$function$;

CREATE OR REPLACE FUNCTION public.pm_add_purchase_v2(_purchaser uuid, _shop uuid, _date date, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _idem uuid)
 RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;

CREATE OR REPLACE FUNCTION public.pm_edit_purchase_v2(_id uuid, _company uuid, _amount bigint, _payment text, _bank_ref text, _invoice_number text, _invoice_path text, _notes text, _reason text)
 RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $function$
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
END $function$;