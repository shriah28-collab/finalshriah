// Rules By Ahsan — permission registry. PAGE → FEATURE → ACTION.
// Add new pages/features/actions here; the role builder and effective-access screens render from it.
// Access logic always checks permission keys; anything not explicitly granted is denied.

import type { PageKey } from "@/lib/page-access";

export const ACTION_LABEL: Record<string, string> = {
  view: "View", create: "Create", edit: "Edit", delete: "Delete", share: "Share", print: "Print",
  download: "Download", upload: "Upload", import: "Import", export: "Export", approve: "Approve", reject: "Reject",
  restore: "Restore", manage: "Manage", configure: "Configure", view_cost: "View Cost", view_profit: "View Profit",
  view_sensitive: "View Sensitive Data",
  view_own: "View Own", view_assigned: "View Assigned Cashiers", view_all: "View All Shop Entries",
  edit_own: "Edit Own", edit_assigned: "Edit Assigned Cashiers", edit_all: "Edit All Shop Entries",
  delete_own: "Delete Own", delete_assigned: "Delete Assigned Cashiers", delete_all: "Delete All Shop Entries",
  transactions_view: "View Transactions", transactions_create: "Add Transactions", transactions_edit: "Edit Transactions",
  categories_manage: "Manage Categories", folders_manage: "Manage Shops",
};

export type RbaFeature = { key: string; label: string; actions: string[]; viewOnly?: string[] };
export type RbaPage = { key: string; label: string; pageKey: PageKey; features: RbaFeature[]; shopScoped?: boolean };

const SHOP_ENTRY_ACTIONS = ["view", "view_own", "view_assigned", "view_all", "create", "edit_own", "edit_assigned", "edit_all", "delete_own", "delete_assigned", "delete_all", "share", "print"];
const shopFeature = (key: string, label: string): RbaFeature => ({ key, label, actions: SHOP_ENTRY_ACTIONS, viewOnly: ["view", "view_own"] });
const crud = ["view", "create", "edit", "delete"];

export const RBA_PAGES: RbaPage[] = [
  { key: "shop", label: "Shop Page", pageKey: "shop", shopScoped: true, features: [
    shopFeature("sale", "Sale"), shopFeature("withdraw", "Withdraw"), shopFeature("purchase", "Purchase"), shopFeature("expense", "Expense"),
  ] },
  { key: "wholesale", label: "Wholesale", pageKey: "store-admin", features: [
    { key: "sale", label: "Sale", actions: [...crud, "print", "share"] },
    { key: "purchase", label: "Purchase", actions: [...crud, "print"] },
    { key: "sale_return", label: "Sale Return", actions: [...crud, "print", "share"] },
    { key: "customers", label: "Customers", actions: crud },
    { key: "suppliers", label: "Suppliers", actions: crud },
    { key: "products", label: "Products", actions: [...crud, "view_cost"] },
    { key: "invoice", label: "Invoice", actions: ["print", "share"] },
    { key: "reports", label: "Reports", actions: ["view", "export", "view_cost", "view_profit"] },
  ] },
  { key: "important_papers", label: "Important Papers", pageKey: "company-vault", features: [
    { key: "", label: "Documents", actions: ["create", "edit", "delete", "share", "download", "view_sensitive"] },
    { key: "", label: "Transactions & setup", actions: ["transactions_view", "transactions_create", "transactions_edit", "categories_manage", "folders_manage"] },
  ] },
  { key: "price_compare", label: "Price Compare", pageKey: "price-compare", features: [
    { key: "", label: "Products & prices", actions: ["create", "edit", "delete", "export"] },
  ] },
  { key: "my_wallet", label: "My Wallet", pageKey: "my-expenses", features: [] },
  { key: "reports", label: "Reports", pageKey: "reports", features: [] },
  { key: "summary", label: "Home / Summary", pageKey: "summary", features: [] },
  { key: "finance_workflow", label: "Finance Workflow", pageKey: "finance-workflow", features: [] },
  { key: "daily_closing", label: "Daily Closing", pageKey: "daily-closing", features: [] },
  { key: "employees", label: "Employees", pageKey: "employees", features: [] },
  { key: "company_transactions", label: "Company Transactions", pageKey: "company-transactions", features: [] },
  { key: "sales_return", label: "Sales Returns", pageKey: "sales-return", features: [] },
  { key: "salesman", label: "Salesman", pageKey: "salesman", features: [] },
  { key: "salesman_management", label: "Salesman Management", pageKey: "salesman-management", features: [] },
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
export const hasAnyShopPerm = (keys: Set<string>) => [...keys].some(isShopKey);

/** Rows for the rba_permissions table (synced by admins). */
export const registryRows = () => RBA_PAGES.flatMap((p) => [
  { permission_key: pageViewKey(p), module: p.key, section: null, feature: null, action: "view", description: `${p.label} · View page` },
  ...p.features.flatMap((f) => f.actions.map((a) => ({
    permission_key: featureKey(p, f, a), module: p.key, section: f.key || null, feature: f.label, action: a,
    description: `${p.label} · ${f.label} · ${ACTION_LABEL[a] ?? a}`,
  }))),
]);
