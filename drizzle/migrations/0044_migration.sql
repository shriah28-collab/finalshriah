CREATE OR REPLACE FUNCTION public.pm_all_keys() RETURNS text[] LANGUAGE sql IMMUTABLE SET search_path TO 'public' AS $f$
  SELECT string_to_array('view,view_all,overview.view,overview.view_financial,overview.view_cash_received,overview.view_purchase,overview.view_remaining,overview.view_company,overview.view_closing,daily.view,daily.view_details,daily.view_payment_type,daily.view_edit_history,daily.share_entry,daily.export_entry,daily.view_invoice,daily.upload_invoice,daily_export.export_pdf,daily_export.export_images,daily_export.share_statement,purchases.create_cash,purchases.create_bank,purchases.create_due,purchases.create,purchases.edit,purchases.edit_others,purchases.change_payment,purchases.edit_amount,purchases.edit_date,purchases.void,purchases.void_others,cash.view,cash.create_own,cash.request,cash.give,cash.confirm,cash.dispute,returns.view,returns.create,returns.confirm,returns.dispute,verification.view,verification.view_queue,verification.view_reconciliation,verification.verify_purchase,verification.verify_cash,verification.verify_return,verification.verify,verification.bulk,verification.reject,verification.request_correction,verification.override,closing.view_status,closing.review,closing.close,closing.view_locked,closing.reopen,history.view,history.view_transactions,history.view_own,history.view_others,history.view_edit,history.view_verification,history.view_closing,history.export_pdf,history.export_images,history.share_transaction,history.share_statement,history.print,audit.view,management.view,companies.view,companies.create,companies.edit,companies.status,assignments.view,assignments.assign_purchaser,assignments.assign_manager,assignments.assign_verifier,assignments.create,assignments.edit,assignments.deactivate,shop_scope.view,shop_scope.manage,settings.view,settings.manage,profile.view_own,purchasers.view_assigned_purchasers,purchasers.view_all_purchasers,ledger.view_all', ',')
$f$;

INSERT INTO public.rba_permissions (permission_key, module, section, feature, action, description)
SELECT k, 'purchaser_mgmt', 'daily', 'daily_export', split_part(k, '.', 3), d
FROM (VALUES ('purchaser_mgmt.daily_export.export_pdf','Export filtered Daily Entries as PDF'),
             ('purchaser_mgmt.daily_export.export_images','Export filtered Daily Entries as images'),
             ('purchaser_mgmt.daily_export.share_statement','Share a generated filtered Daily Entries statement')) v(k, d)
WHERE NOT EXISTS (SELECT 1 FROM public.rba_permissions p WHERE p.permission_key = v.k);

-- Backward compatibility: roles that could already export filtered Daily Entries via History keys keep that ability.
INSERT INTO public.rba_role_permissions (role_id, permission_key)
SELECT DISTINCT rp.role_id, m.newk FROM public.rba_role_permissions rp
JOIN (VALUES ('purchaser_mgmt.history.export_pdf','purchaser_mgmt.daily_export.export_pdf'),
             ('purchaser_mgmt.history.export_images','purchaser_mgmt.daily_export.export_images'),
             ('purchaser_mgmt.history.share_statement','purchaser_mgmt.daily_export.share_statement')) m(oldk, newk) ON rp.permission_key = m.oldk
WHERE EXISTS (SELECT 1 FROM public.rba_role_permissions d WHERE d.role_id = rp.role_id AND d.permission_key = 'purchaser_mgmt.daily.view')
  AND NOT EXISTS (SELECT 1 FROM public.rba_role_permissions x WHERE x.role_id = rp.role_id AND x.permission_key = m.newk);