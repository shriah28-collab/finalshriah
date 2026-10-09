// Rules By Ahsan — permission registry. PAGE → FEATURE → ACTION.
// Add new pages/features/actions here; the role builder and effective-access screens render from it.
// Access logic always checks permission keys; anything not explicitly granted is denied.

import type { PageKey } from "@/lib/page-access";

export const ACTION_LABEL: Record<string, string> = {
  view: "View", create: "Create", edit: "Edit", delete: "Delete", share: "Share", print: "Print",
  download: "Download", upload: "Upload", import: "Import", export: "Export", approve: "Approve", reject: "Reject",
  restore: "Restore", manage: "Manage", configure: "Configure", view_cost: "View Cost", view_profit: "View Profit",
  view_sensitive: "View Sensitive Data", view_details: "View Full Details", replace: "Replace",
  view_own: "View Own", view_assigned: "View Assigned Cashiers", view_all: "All View",
  edit_own: "Edit Own", edit_assigned: "Edit Assigned Cashiers", edit_all: "Edit All Shop Entries",
  delete_own: "Delete Own", delete_assigned: "Delete Assigned Cashiers", delete_all: "Delete All Shop Entries",
  transactions_view: "View Transactions", transactions_create: "Add Transactions", transactions_edit: "Edit Transactions",
  categories_manage: "Manage Categories", folders_manage: "Manage Shops",
  banners_manage: "Manage Banners", ads_manage: "Manage Ads", popups_manage: "Manage Popup Ads", notifications_manage: "Manage Notifications",
  categories: "Category", customer_ledger: "Customer Ledger", alerts: "Alert", banner_ads: "Banner Ads", website_banners: "Website Banners",
  website_settings: "Website Settings", invoice_settings: "Invoice Settings", suppliers_menu: "Suppliers", stock_count: "Stock Count",
  import_vyapar: "Import (Vyapar)", status: "Activate / Deactivate", deactivate: "Deactivate",
  view_assigned_purchasers: "View Assigned Purchasers", view_all_purchasers: "View All Authorized Purchasers", report_export: "Export Wholesale Report", customize_tabs: "Customize Tabs",
};

export type RbaFeature = { key: string; label: string; actions: string[]; viewOnly?: string[] };
export type RbaPage = { key: string; label: string; pageKey: PageKey; features: RbaFeature[]; shopScoped?: boolean };

const SHOP_ENTRY_ACTIONS = ["view_all", "view", "view_own", "view_assigned", "create", "edit_own", "edit_assigned", "edit_all", "delete_own", "delete_assigned", "delete_all", "share", "print"];
const shopFeature = (key: string, label: string): RbaFeature => ({ key, label, actions: SHOP_ENTRY_ACTIONS, viewOnly: ["view", "view_own"] });
const crud = ["view", "create", "edit", "delete"];
/** Items inside the Wholesale 3-dot menu — each one has its own permission. */
export const MORE_MENU_ITEMS = ["categories", "customer_ledger", "alerts", "banner_ads", "website_banners", "website_settings", "invoice_settings", "suppliers_menu", "stock_count", "import_vyapar", "report_export", "customize_tabs"];

export const RBA_PAGES: RbaPage[] = [
  { key: "shop", label: "Shop Page", pageKey: "shop", shopScoped: true, features: [
    shopFeature("sale", "Sale"), shopFeature("withdraw", "Withdraw"), shopFeature("purchase", "Purchase"), shopFeature("expense", "Expense"),
  ] },
  { key: "wholesale", label: "Wholesale", pageKey: "store-admin", features: [
    { key: "dashboard", label: "Dashboard", actions: ["view"] },
    { key: "sale", label: "Sale", actions: ["view", "view_all", "create", "edit", "delete", "share", "print", "export"], viewOnly: ["view", "view_all"] },
    { key: "purchase", label: "Purchase", actions: ["view", "view_all", "create", "edit", "delete", "share", "print", "export"], viewOnly: ["view", "view_all"] },
    { key: "sale_return", label: "Sale Return", actions: [...crud, "print", "share"] },
    { key: "customers", label: "Customers", actions: [...crud, "share", "export"] },
    { key: "orders", label: "Orders", actions: ["view", "edit", "delete", "share"] },
    { key: "expense", label: "W. Expense", actions: ["view", "view_all", "create", "edit", "delete", "share", "print"], viewOnly: ["view", "view_all"] },
    { key: "payment", label: "Payment", actions: ["view", "create", "edit", "delete"] },
    { key: "website", label: "Website", actions: ["view", "banners_manage", "ads_manage", "popups_manage", "notifications_manage"] },
    { key: "products", label: "Products", actions: [...crud, "view_cost"] },
    { key: "suppliers", label: "Suppliers", actions: crud },
    { key: "invoice", label: "Invoice", actions: ["print", "share"] },
    { key: "reports", label: "Reports", actions: ["view", "export", "view_cost", "view_profit"] },
    { key: "more_menu", label: "3-Dot Menu", actions: ["view", ...MORE_MENU_ITEMS] },
  ] },
  { key: "important_papers", label: "Important Papers", pageKey: "company-vault", features: [
    { key: "documents", label: "Documents", actions: ["view", "view_own", "view_details", "create", "edit", "edit_own", "delete", "delete_own", "share", "download"], viewOnly: ["view", "view_details"] },
    { key: "attachment", label: "File / Attachment", actions: ["upload", "replace"], viewOnly: [] },
    { key: "", label: "Sensitive, transactions & setup", actions: ["view_sensitive", "transactions_view", "transactions_create", "transactions_edit", "categories_manage", "folders_manage"], viewOnly: [] },
  ] },
  { key: "price_compare", label: "Price Compare", pageKey: "price-compare", features: [
    { key: "", label: "Products & prices", actions: ["create", "edit", "delete", "export"] },
  ] },
  { key: "my_wallet", label: "My Wallet", pageKey: "my-expenses", features: [
    { key: "entry", label: "Expense Entries", actions: ["create", "edit", "delete", "export"] },
  ] },
  { key: "reports", label: "Reports", pageKey: "reports", features: [
    { key: "", label: "Report output", actions: ["export", "print", "share"] },
  ] },
  { key: "summary", label: "Home / Summary", pageKey: "summary", features: [
    { key: "cash_snapshot", label: "Cash in Hand Snapshot", actions: ["create", "delete"] },
  ] },
  { key: "finance_workflow", label: "Finance Workflow", pageKey: "finance-workflow", features: [
    { key: "cash_in", label: "Cash In", actions: ["create", "edit", "delete"] },
    { key: "purchases", label: "Purchases", actions: ["create", "edit", "delete"] },
    { key: "attachments", label: "Purchase Attachments", actions: ["create", "delete"] },
    { key: "day_lock", label: "Day Lock", actions: ["create", "edit"] },
    { key: "custody", label: "Cash Handovers", actions: ["create", "edit"] },
    { key: "cash_returns", label: "Cash Returns", actions: ["create"] },
    { key: "closing_proof", label: "Closing Proof", actions: ["create", "delete"] },
  ] },
  { key: "daily_closing", label: "Daily Closing", pageKey: "daily-closing", features: [
    { key: "", label: "Closings", actions: ["create", "edit", "export", "share"] },
  ] },
  { key: "employees", label: "Employees", pageKey: "employees", features: [
    { key: "records", label: "Employee Records", actions: ["create", "edit", "export"] },
    { key: "entries", label: "Salary & Payment Entries", actions: ["create", "edit"] },
    { key: "expenses", label: "Employee Expenses", actions: ["create", "edit", "delete"] },
    { key: "expense_categories", label: "Expense Categories", actions: ["create", "edit", "delete"] },
  ] },
  { key: "company_transactions", label: "Company Transactions", pageKey: "company-transactions", features: [
    { key: "", label: "Transactions", actions: ["export"] },
  ] },
  { key: "sales_return", label: "Sales Returns", pageKey: "sales-return", features: [
    { key: "", label: "Returns", actions: ["create", "edit", "delete", "share", "export"] },
  ] },
  { key: "salesman", label: "Salesman", pageKey: "salesman", features: [
    { key: "expenses", label: "Expenses", actions: ["create", "edit", "delete"] },
    { key: "cash_deposit", label: "Cash Deposit", actions: ["create"] },
    { key: "collections", label: "Collections", actions: ["create"] },
    { key: "stock_request", label: "Stock Request", actions: ["create"] },
    { key: "stock_return", label: "Stock Return", actions: ["create"] },
  ] },
  { key: "salesman_management", label: "Salesman Management", pageKey: "salesman-management", features: [
    { key: "expenses", label: "Salesman Expenses", actions: ["create", "edit", "delete"] },
    { key: "cash_deposits", label: "Cash Deposits", actions: ["create", "edit", "delete"] },
    { key: "customer_assign", label: "Customer Assignment", actions: ["create", "delete"] },
    { key: "stock", label: "Salesman Stock", actions: ["create", "edit"] },
    { key: "stock_requests", label: "Stock Requests", actions: ["edit"] },
    { key: "templates", label: "Notification Templates", actions: ["create", "edit", "delete"] },
  ] },
  { key: "purchaser_mgmt", label: "Purchaser Management", pageKey: "purchaser-management", features: [
    // Global — read-only; never grants actions.
    { key: "", label: "View All", actions: ["view_all"] },
    // Overview tab
    { key: "overview", label: "Overview", actions: ["view", "view_financial", "view_cash_received", "view_purchase", "view_remaining", "view_company", "view_closing"] },
    // Daily Entries tab
    { key: "daily", label: "Daily Entries · Page", actions: ["view", "view_details", "view_payment_type", "view_edit_history", "share_entry", "export_entry", "view_invoice", "upload_invoice", "view_same_shop_entries", "view_same_shop_balance"] },
    { key: "daily_export", label: "Daily Entries · Export & Sharing", actions: ["export_pdf", "export_images", "share_statement"] },
    { key: "purchases", label: "Daily Entries · Purchases", actions: ["create_cash", "create_bank", "create_due", "create", "edit", "edit_others", "change_payment", "edit_amount", "edit_date", "void", "void_others"] },
    { key: "cash", label: "Daily Entries · Money Received", actions: ["view", "create_own", "request", "give", "confirm", "dispute"] },
    { key: "returns", label: "Daily Entries · Cash Return", actions: ["view", "create", "confirm", "dispute"] },
    // Verification tab
    { key: "verification", label: "Verification", actions: ["view", "view_queue", "view_reconciliation", "verify_purchase", "verify_cash", "verify_return", "verify", "bulk", "reject", "request_correction", "override", "assigned_only", "view_assigned_shops", "upload_evidence", "final_verify", "view_image", "reopen_final", "manage_verifiers"] },
    { key: "closing", label: "Verification · Closing", actions: ["view_status", "review", "close", "view_locked", "reopen"] },
    // History tab
    { key: "history", label: "History", actions: ["view", "view_transactions", "view_own", "view_others", "view_edit", "view_verification", "view_closing", "export_pdf", "export_images", "share_transaction", "share_statement", "print"] },
    { key: "audit", label: "History · Audit", actions: ["view"] },
    // Management tab
    { key: "management", label: "Management", actions: ["view"] },
    { key: "companies", label: "Management · Companies", actions: ["view", "create", "edit", "status"] },
    { key: "assignments", label: "Management · Assignments", actions: ["view", "assign_purchaser", "assign_manager", "assign_verifier", "create", "edit", "deactivate"] },
    { key: "shop_scope", label: "Management · Shop Assignments", actions: ["view", "manage"] },
    { key: "settings", label: "Management · Settings", actions: ["view", "manage"] },
    { key: "profile", label: "Management · Own Profile", actions: ["view_own"] },
    { key: "purchasers", label: "Management · Purchasers", actions: ["view_assigned_purchasers", "view_all_purchasers"] },
    { key: "ledger", label: "Management · Ledgers", actions: ["view_all"] },
  ] },
  { key: "ai_insights", label: "Ask AI", pageKey: "ai-insights", features: [] },
  { key: "settings", label: "Settings", pageKey: "settings", features: [] },
];

export const pageViewKey = (p: RbaPage) => `${p.key}.view`;
export const featureKey = (p: RbaPage, f: RbaFeature, a: string) => (f.key ? `${p.key}.${f.key}.${a}` : `${p.key}.${a}`);
export const featureKeys = (p: RbaPage, f: RbaFeature) => f.actions.map((a) => featureKey(p, f, a));
export const pageKeys = (p: RbaPage) => [pageViewKey(p), ...p.features.flatMap((f) => featureKeys(p, f))];
export const ALL_KEYS = [...new Set(RBA_PAGES.flatMap(pageKeys))];

/** PageKey → Rules By Ahsan view key. */
export const PAGE_VIEW_KEY: Partial<Record<PageKey, string>> = Object.fromEntries(RBA_PAGES.map((p) => [p.pageKey, pageViewKey(p)]));

export const isShopKey = (k: string) => k.startsWith("shop.");
export const isPaperKey = (k: string) => k.startsWith("important_papers.documents.") || k.startsWith("important_papers.attachment.");
export const hasAnyShopPerm = (keys: Set<string>) => [...keys].some(isShopKey);

/** Rows for the rba_permissions table (synced by admins). */
export const registryRows = () => RBA_PAGES.flatMap((p) => [
  { permission_key: pageViewKey(p), module: p.key, section: null, feature: null, action: "view", description: `${p.label} · View page` },
  ...p.features.flatMap((f) => f.actions.map((a) => ({
    permission_key: featureKey(p, f, a), module: p.key, section: f.key || null, feature: f.label, action: a,
    description: `${p.label} · ${f.label} · ${ACTION_LABEL[a] ?? a}`,
  }))),
]);

/* ---------- Purchaser Management role-editor metadata ---------- */
const P = "purchaser_mgmt.";
/** Friendly labels for Purchaser Management keys (full key → label). */
export const PM_LABEL: Record<string, string> = {
  [P + "view_all"]: "View All",
  [P + "overview.view"]: "View Overview Tab", [P + "overview.view_financial"]: "View Financial Summary", [P + "overview.view_cash_received"]: "View Cash Received Summary",
  [P + "overview.view_purchase"]: "View Purchase Summary", [P + "overview.view_remaining"]: "View Remaining Cash Balance", [P + "overview.view_company"]: "View Company-wise Summary", [P + "overview.view_closing"]: "View Daily Closing Status",
  [P + "daily.view"]: "View Daily Entries Tab", [P + "daily.view_details"]: "View Transaction Details", [P + "daily.view_payment_type"]: "View Payment Type", [P + "daily.view_edit_history"]: "View Entry Edit History",
  [P + "daily.share_entry"]: "Share Individual Entry", [P + "daily.export_entry"]: "Export Individual Entry", [P + "daily.view_invoice"]: "View Invoice Attachment", [P + "daily.upload_invoice"]: "Upload / Replace Invoice",
  [P + "daily.view_same_shop_entries"]: "View Other Purchasers' Entries (same Shop)", [P + "daily.view_same_shop_balance"]: "View Other Purchasers' Cash Balance (same Shop)",
  [P + "daily_export.export_pdf"]: "Export PDF", [P + "daily_export.export_images"]: "Export Images", [P + "daily_export.share_statement"]: "Share Filtered Statement",
  [P + "purchases.create_cash"]: "Create Cash Purchase", [P + "purchases.create_bank"]: "Create Bank Purchase", [P + "purchases.create_due"]: "Create Due Purchase",
  [P + "purchases.create"]: "Create Purchase (any type, assigned shops — older roles)",
  [P + "purchases.edit"]: "Edit Own Eligible Entries", [P + "purchases.edit_others"]: "Edit Other Authorized Entries", [P + "purchases.change_payment"]: "Change Payment Type",
  [P + "purchases.edit_amount"]: "Edit Entry Amount", [P + "purchases.edit_date"]: "Edit Entry Date", [P + "purchases.void"]: "Delete / Void Own Entries", [P + "purchases.void_others"]: "Delete / Void Other Entries",
  [P + "cash.view"]: "View Money Received", [P + "cash.create_own"]: "Create Own Money Received", [P + "cash.request"]: "Request Cash", [P + "cash.give"]: "Create / Give Cash Transfer", [P + "cash.confirm"]: "Confirm Money Received", [P + "cash.dispute"]: "Dispute Money Received",
  [P + "returns.view"]: "View Cash Return", [P + "returns.create"]: "Submit Cash Return", [P + "returns.confirm"]: "Confirm Cash Return", [P + "returns.dispute"]: "Dispute Cash Return",
  [P + "verification.view"]: "View Verification Tab", [P + "verification.view_queue"]: "View Verification Queue", [P + "verification.view_reconciliation"]: "View Reconciliation Summary",
  [P + "verification.verify_purchase"]: "Verify Purchase Entries", [P + "verification.verify_cash"]: "Verify Money Received", [P + "verification.verify_return"]: "Verify Cash Return",
  [P + "verification.verify"]: "Verify (all types, assigned purchasers — older roles)", [P + "verification.bulk"]: "Bulk Verify Eligible Entries", [P + "verification.reject"]: "Reject Entries",
  [P + "verification.request_correction"]: "Request Entry Correction", [P + "verification.override"]: "Admin Verification Override (Admin-only)", [P + "verification.assigned_only"]: "Verify Only Assigned Purchasers",
  [P + "verification.view_assigned_shops"]: "View Assigned Verification Shops", [P + "verification.upload_evidence"]: "Upload Verification Evidence", [P + "verification.final_verify"]: "Complete Final Verification (Day)",
  [P + "verification.view_image"]: "View Verification Image", [P + "verification.reopen_final"]: "Reopen Final Verification", [P + "verification.manage_verifiers"]: "Manage Shop Verification Assignments",
  [P + "closing.view_status"]: "View Daily Closing Status", [P + "closing.review"]: "Daily Reconciliation Review", [P + "closing.close"]: "Close & Lock Day", [P + "closing.view_locked"]: "View Locked Ledger", [P + "closing.reopen"]: "Reopen Locked Day (Admin-only)",
  [P + "history.view"]: "View History Tab", [P + "history.view_transactions"]: "View Transaction History", [P + "history.view_own"]: "View Own Entry History", [P + "history.view_others"]: "View Other Authorized History",
  [P + "history.view_edit"]: "View Edit History", [P + "history.view_verification"]: "View Verification History", [P + "history.view_closing"]: "View Daily Closing History",
  [P + "history.export_pdf"]: "Export PDF", [P + "history.export_images"]: "Export Images", [P + "history.share_transaction"]: "Share Transaction", [P + "history.share_statement"]: "Share Filtered Statement", [P + "history.print"]: "Print Statement",
  [P + "audit.view"]: "View Financial Audit History",
  [P + "management.view"]: "View Management Tab",
  [P + "companies.view"]: "View Company List", [P + "companies.create"]: "Create Company", [P + "companies.edit"]: "Edit Company", [P + "companies.status"]: "Activate / Deactivate Company",
  [P + "assignments.view"]: "View Purchaser Assignments", [P + "assignments.assign_purchaser"]: "Assign Purchaser", [P + "assignments.assign_manager"]: "Assign Manager", [P + "assignments.assign_verifier"]: "Assign Verifier",
  [P + "assignments.create"]: "Create Any Assignment (older roles)", [P + "assignments.edit"]: "Edit Assignments", [P + "assignments.deactivate"]: "Deactivate Assignments",
  [P + "shop_scope.view"]: "View Shop Assignments", [P + "shop_scope.manage"]: "Manage Shop Assignments",
  [P + "settings.view"]: "View Purchaser Settings", [P + "settings.manage"]: "Manage Purchaser Settings",
  [P + "profile.view_own"]: "View Own Purchaser Profile", [P + "purchasers.view_assigned_purchasers"]: "View Assigned Purchasers", [P + "purchasers.view_all_purchasers"]: "View All Authorized Purchasers",
  [P + "ledger.view_all"]: "View All Daily Ledgers",
};

/** Tab groups in the role editor, in display order. `parent` = the tab's View key every other key needs. */
export const PM_GROUPS: { id: string; label: string; parent: string; features: string[] }[] = [
  { id: "overview", label: "Overview Tab", parent: P + "overview.view", features: ["overview"] },
  { id: "daily", label: "Daily Entries Tab", parent: P + "daily.view", features: ["daily", "daily_export", "purchases", "cash", "returns"] },
  { id: "verification", label: "Verification Tab", parent: P + "verification.view", features: ["verification", "closing"] },
  { id: "history", label: "History Tab", parent: P + "history.view", features: ["history", "audit"] },
  { id: "management", label: "Management Tab", parent: P + "management.view", features: ["management", "companies", "assignments", "shop_scope", "settings", "profile", "purchasers", "ledger"] },
];
/** Keys used across several tabs (e.g. company list for the purchase form) — never hidden by a tab switch. */
const PM_NO_PARENT = new Set([P + "companies.view", P + "profile.view_own", P + "purchasers.view_assigned_purchasers", P + "purchasers.view_all_purchasers", P + "ledger.view_all", P + "history.export_pdf", P + "history.export_images", P + "history.share_statement", P + "history.print"]);
const PM_FEATURE_GROUP: Record<string, string> = Object.fromEntries(PM_GROUPS.flatMap((g) => g.features.map((f) => [f, g.parent])));
/** Parent key a Purchaser Management key depends on (null for tab keys / View All). */
export function pmParent(key: string): string | null {
  if (!key.startsWith(P) || PM_NO_PARENT.has(key)) return null;
  const f = key.slice(P.length).split(".")[0];
  const parent = PM_FEATURE_GROUP[f];
  return parent && parent !== key ? parent : null;
}
/** Effective keys: drop any Purchaser Management key whose tab View key is missing. Short keys (without prefix) accepted. */
export function pmEffective(keys: Iterable<string>, short = false): Set<string> {
  const all = new Set(keys);
  const full = (k: string) => (short ? P + k : k);
  return new Set([...all].filter((k) => { const par = pmParent(full(k)); return !par || all.has(short ? par.slice(P.length) : par); }));
}
