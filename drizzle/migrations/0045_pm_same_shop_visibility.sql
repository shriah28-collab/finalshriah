CREATE OR REPLACE FUNCTION public.pm_all_keys() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $f$
  SELECT string_to_array('view,view_all,overview.view,overview.view_financial,overview.view_cash_received,overview.view_purchase,overview.view_remaining,overview.view_company,overview.view_closing,daily.view,daily.view_details,daily.view_payment_type,daily.view_edit_history,daily.share_entry,daily.export_entry,daily.view_invoice,daily.upload_invoice,daily.view_same_shop_entries,daily.view_same_shop_balance,daily_export.export_pdf,daily_export.export_images,daily_export.share_statement,purchases.create_cash,purchases.create_bank,purchases.create_due,purchases.create,purchases.edit,purchases.edit_others,purchases.change_payment,purchases.edit_amount,purchases.edit_date,purchases.void,purchases.void_others,cash.view,cash.create_own,cash.request,cash.give,cash.confirm,cash.dispute,returns.view,returns.create,returns.confirm,returns.dispute,verification.view,verification.view_queue,verification.view_reconciliation,verification.verify_purchase,verification.verify_cash,verification.verify_return,verification.verify,verification.bulk,verification.reject,verification.request_correction,verification.override,verification.assigned_only,closing.view_status,closing.review,closing.close,closing.view_locked,closing.reopen,history.view,history.view_transactions,history.view_own,history.view_others,history.view_edit,history.view_verification,history.view_closing,history.export_pdf,history.export_images,history.share_transaction,history.share_statement,history.print,audit.view,management.view,companies.view,companies.create,companies.edit,companies.status,assignments.view,assignments.assign_purchaser,assignments.assign_manager,assignments.assign_verifier,assignments.create,assignments.edit,assignments.deactivate,shop_scope.view,shop_scope.manage,settings.view,settings.manage,profile.view_own,purchasers.view_assigned_purchasers,purchasers.view_all_purchasers,ledger.view_all', ',')
$f$;

INSERT INTO public.rba_permissions (permission_key, module, section, feature, action, description)
SELECT k, 'purchaser_mgmt', s, f, a, d FROM (VALUES
  ('purchaser_mgmt.daily.view_same_shop_entries','daily','daily','view_same_shop_entries','View other Purchasers'' entries in the role''s Shop-wise Entry Access shops'),
  ('purchaser_mgmt.daily.view_same_shop_balance','daily','daily','view_same_shop_balance','View other Purchasers'' cash balances in the role''s Shop-wise Entry Access shops'),
  ('purchaser_mgmt.verification.assigned_only','verification','verification','assigned_only','Verify only Purchasers explicitly mapped to this verifier')) v(k,s,f,a,d)
WHERE NOT EXISTS (SELECT 1 FROM public.rba_permissions p WHERE p.permission_key=v.k);

-- Original visibility, unchanged.
CREATE OR REPLACE FUNCTION public.pm_can_view_ledger_base(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT _uid IS NOT NULL AND (
    public.pm_is_admin(_uid) OR public.pm_has(_uid,'ledger.view_all') OR public.pm_has(_uid,'view_all') OR _uid = _p
    OR (public.user_can_access_shop(_uid,_shop) AND (
         EXISTS (SELECT 1 FROM public.purchaser_manager_mappings m WHERE m.is_active AND m.manager_user_id=_uid AND m.purchaser_user_id=_p)
      OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
  )
$$;

-- Entries visibility: base OR same-shop entries permission inside a role's Shop-wise Entry Access shop.
CREATE OR REPLACE FUNCTION public.pm_can_view_ledger(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pm_can_view_ledger_base(_uid,_p,_shop)
    OR (_uid IS NOT NULL AND _uid <> _p AND public.pm_role_shop_ok(_uid,'daily.view_same_shop_entries',_shop,'entry'))
$$;

-- Balance: same-shop access needs the separate balance permission.
CREATE OR REPLACE FUNCTION public.pm_balance(_purchaser uuid, _shop uuid, _date date)
 RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO 'public'
AS $function$
DECLARE _id uuid; _t jsonb; _st text;
BEGIN
  IF NOT (public.pm_can_view_ledger_base(auth.uid(), _purchaser, _shop)
          OR (auth.uid() <> _purchaser AND public.pm_role_shop_ok(auth.uid(),'daily.view_same_shop_balance',_shop,'entry'))) THEN
    RAISE EXCEPTION 'permission denied'; END IF;
  SELECT id, status INTO _id, _st FROM public.purchaser_daily_ledgers WHERE purchaser_user_id=_purchaser AND shop_id=_shop AND business_date=_date;
  IF _id IS NULL THEN
    _t := jsonb_build_object('opening',0,'received',0,'pending_received',0,'purchases',0,'cash_purchases',0,'bank_purchases',0,'due_purchases',0,'purchase_count',0,'returned',0,'pending_return',0,'has_dispute',false,'official',0,'available',0);
  ELSE _t := public.pm_ledger_totals(_id); END IF;
  RETURN _t || jsonb_build_object('ledger_id', _id, 'ledger_status', _st, 'overdue_date', public.pm_overdue_date(_purchaser, _shop, _date), 'today', public.pm_today());
END $function$;

-- Verifier scope: "assigned only" limits the role shop path to mapped purchasers. Self-verification stays blocked.
CREATE OR REPLACE FUNCTION public.pm_can_verify(_uid uuid, _p uuid, _shop uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT public.pm_is_admin(_uid)
    OR (public.pm_has(_uid,'verification.verify') AND _uid <> _p AND public.user_can_access_shop(_uid,_shop)
        AND EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p))
    OR (_uid <> _p AND public.pm_role_shop_ok(_uid,'verification.verify_purchase',_shop,'verify')
        AND (NOT public.rba_has(_uid,'purchaser_mgmt.verification.assigned_only')
             OR EXISTS (SELECT 1 FROM public.purchaser_verifier_mappings v WHERE v.is_active AND v.verifier_user_id=_uid AND v.purchaser_user_id=_p)))
$$;