-- Keep existing roles working: a role that could already open one of these pages keeps every action it could do before.
INSERT INTO public.rba_role_permissions (role_id, permission_key)
SELECT DISTINCT rp.role_id, k
FROM (VALUES
('my_wallet.view',ARRAY['my_wallet.entry.create','my_wallet.entry.edit','my_wallet.entry.delete','my_wallet.entry.export']),
('reports.view',ARRAY['reports.export','reports.print','reports.share']),
('summary.view',ARRAY['summary.cash_snapshot.create','summary.cash_snapshot.delete']),
('finance_workflow.view',ARRAY['finance_workflow.cash_in.create','finance_workflow.cash_in.edit','finance_workflow.cash_in.delete','finance_workflow.purchases.create','finance_workflow.purchases.edit','finance_workflow.purchases.delete','finance_workflow.attachments.create','finance_workflow.attachments.delete','finance_workflow.day_lock.create','finance_workflow.day_lock.edit','finance_workflow.custody.create','finance_workflow.custody.edit','finance_workflow.cash_returns.create','finance_workflow.closing_proof.create','finance_workflow.closing_proof.delete']),
('daily_closing.view',ARRAY['daily_closing.create','daily_closing.edit','daily_closing.export','daily_closing.share']),
('employees.view',ARRAY['employees.records.create','employees.records.edit','employees.records.export','employees.entries.create','employees.entries.edit','employees.expenses.create','employees.expenses.edit','employees.expenses.delete','employees.expense_categories.create','employees.expense_categories.edit','employees.expense_categories.delete']),
('company_transactions.view',ARRAY['company_transactions.export']),
('sales_return.view',ARRAY['sales_return.create','sales_return.edit','sales_return.delete','sales_return.share','sales_return.export']),
('salesman.view',ARRAY['salesman.expenses.create','salesman.expenses.edit','salesman.expenses.delete','salesman.cash_deposit.create','salesman.collections.create','salesman.stock_request.create','salesman.stock_return.create']),
('salesman_management.view',ARRAY['salesman_management.expenses.create','salesman_management.expenses.edit','salesman_management.expenses.delete','salesman_management.cash_deposits.create','salesman_management.cash_deposits.edit','salesman_management.cash_deposits.delete','salesman_management.customer_assign.create','salesman_management.customer_assign.delete','salesman_management.stock.create','salesman_management.stock.edit','salesman_management.stock_requests.edit','salesman_management.templates.create','salesman_management.templates.edit','salesman_management.templates.delete'])
) AS m(view_key, keys)
JOIN public.rba_role_permissions rp ON rp.permission_key = m.view_key
CROSS JOIN LATERAL unnest(m.keys) k
ON CONFLICT DO NOTHING;