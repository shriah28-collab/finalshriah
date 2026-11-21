// Explicit mappings of real active routes to reviewed data sources. These are
// preview-only: no arbitrary table names or execution contract is accepted.
export const DATA_SCOPES = [
  { key: 'shop-management', label: 'Shop Management', tables: ['shops', 'cashiers'], reason: 'Shared shop identities and dependent operational records are protected.' },
  { key: 'store-admin', label: 'Wholesale', tables: ['shop_sales', 'shop_purchases', 'shop_orders', 'wholesale_expenses', 'pos_payments'], reason: 'Sales, stock/FIFO, payment mirrors and legal invoices require a verified isolated recovery test.' },
  { key: 'purchase-tax', label: 'Purchase Tax Management', tables: ['pt_entries', 'pt_daily_ledgers', 'pt_ledger_closings', 'pt_entry_attachments'], reason: 'Closed ledgers, attachments and shared supplier relationships require verified recovery.' },
  { key: 'employees', label: 'Employee Management', tables: ['employees', 'employee_entries', 'employee_expenses', 'employee_wallets'], reason: 'Employee wallets, financial entries and linked login accounts cannot be purged independently.' },
  { key: 'company-transactions', label: 'Company Transactions', tables: ['company_transactions', 'company_opening_balances'], reason: 'Financial history and report dependencies require verified recovery.' },
  { key: 'company-vault', label: 'Company Vault / Important Papers', tables: ['vault_documents', 'vault_transactions', 'vault_document_versions'], reason: 'Document versions, private attachments and linked history must be preserved until recovery is verified.' },
  { key: 'price-compare', label: 'Price Compare', tables: ['price_compare_products', 'price_compare_records'], reason: 'Parent/product dependencies require an isolated deletion test and verified recovery.' },
] as const;
export const PROTECTED_SCOPES = ['auth', 'user_roles', 'app_settings', 'rba_roles', 'app_operation_audit', 'entity_history', 'zatca_invoices', 'purchaser_daily_ledgers', 'cash_flow_purchases'];

export function validateDataScope(keys: string[]) {
  if (!keys.length || new Set(keys).size !== keys.length || keys.some(key => !DATA_SCOPES.some(scope => scope.key === key))) throw new Error('Invalid or unauthorized module selection');
  return DATA_SCOPES.filter(scope => keys.includes(scope.key));
}

export type DeletionDependency = { constraint: string; child: string; childSchema: string; parent: string; definition: string; referencingRows: number; outsideScope: boolean };
export type DeletionInspection = { records: { source: string; count: number }[]; dependencies: DeletionDependency[]; triggers: { table: string; name: string; definition: string }[]; schemaFingerprint: string; checkedAt: string };
export type ReadinessStatus = 'Ready for Deletion' | 'Backup Required' | 'Relationship Verification Required' | 'Dependency Conflict' | 'Permission Denied';

// Only trusted backend evidence can supply these checks. Catalog inspection alone
// cannot certify a recovery or a destructive workflow.
export function evaluateDeletionReadiness(input: {
  admin: boolean; protectedIdentity: boolean; inspection: DeletionInspection;
  backupVerified: boolean; relationshipVerified: boolean; executorVerified: boolean;
}) {
  const reasons: string[] = [];
  if (!input.admin) return { status: 'Permission Denied' as ReadinessStatus, reasons: ['Administrator authorization is required.'], executable: false };
  if (input.protectedIdentity) reasons.push('Shared shop identities and cashier access relationships are protected and cannot be included in deletion.');
  const conflicts = input.inspection.dependencies.filter(dependency => dependency.outsideScope && dependency.referencingRows > 0);
  for (const dependency of conflicts) reasons.push(`${dependency.child}: ${dependency.referencingRows} related records outside this scope reference ${dependency.parent}. Deletion could remove, change or invalidate these records.`);
  if (!input.backupVerified) reasons.push('No verified isolated full-database restore is recorded. Daily Cloud backup inventory is not accessible to this checker; a JSON record preview is not recovery evidence. Storage files must be saved and verified separately.');
  if (!input.relationshipVerified) reasons.push('No isolated deletion test is recorded for this scope and current relationship fingerprint. Live relationship inspection is complete, but is not a destructive test.');
  if (!input.executorVerified) reasons.push('A password-verified, rate-limited, atomic deletion operation has not been implemented and certified for this scope.');
  const status: ReadinessStatus = input.protectedIdentity || conflicts.length ? 'Dependency Conflict' : !input.backupVerified ? 'Backup Required' : !input.relationshipVerified || !input.executorVerified ? 'Relationship Verification Required' : 'Ready for Deletion';
  return { status, reasons, executable: reasons.length === 0 };
}