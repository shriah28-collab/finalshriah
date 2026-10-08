CREATE OR REPLACE FUNCTION public.pm_has(_uid uuid, _key text)
 RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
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
$function$;