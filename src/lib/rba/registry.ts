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
  final_verify: "Final Verify Day", verify: "Verify / Reject", close: "Close Day",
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
  { key: "purchase_tax", label: "Purchase Tax Management", pageKey: "purchase-tax", shopScoped: true, features: [
    { key: "entry", label: "Purchase Entries", actions: ["view", "create", "edit", "delete"], viewOnly: ["view"] },
    { key: "verify", label: "Verification", actions: ["view", "verify", "final_verify"], viewOnly: ["view"] },
    { key: "close", label: "Day Closing", actions: ["close"], viewOnly: [] },
    { key: "suppliers", label: "Suppliers", actions: ["view"], viewOnly: ["view"] },
  ] },
  { key: "daily_report", label: "Daily Report", pageKey: "daily-report", features: [] },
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
/** Shop-scoped non-shop modules (Important Papers, Purchase Tax) — their assignments also carry a shop scope. */
export const isPaperKey = (k: string) => k.startsWith("important_papers.documents.") || k.startsWith("important_papers.attachment.") || k.startsWith("purchase_tax.");
export const hasAnyShopPerm = (keys: Set<string>) => [...keys].some(isShopKey);

/** Rows for the rba_permissions table (synced by admins). */
export const registryRows = () => RBA_PAGES.flatMap((p) => [
  { permission_key: pageViewKey(p), module: p.key, section: null, feature: null, action: "view", description: `${p.label} · View page` },
  ...p.features.flatMap((f) => f.actions.map((a) => ({
    permission_key: featureKey(p, f, a), module: p.key, section: f.key || null, feature: f.label, action: a,
    description: `${p.label} · ${f.label} · ${ACTION_LABEL[a] ?? a}`,
  }))),
]);



/* ───────────── Levels (simple view of the permission keys) ───────────── */

export type Level = "none" | "view" | "entry" | "full";
export const LEVELS: { value: Level; label: string; hint: string }[] = [
  { value: "none", label: "No access", hint: "Cannot open this part" },
  { value: "view", label: "View only", hint: "Can look, cannot change anything" },
  { value: "entry", label: "View & entry", hint: "Can add and edit, cannot delete" },
  { value: "full", label: "Full control", hint: "Everything, including delete" },
];
const ENTRY_ACTIONS = ["create", "edit", "edit_own", "print", "share", "upload", "replace", "download", "view_details", "verify"];
const isViewAction = (a: string) => a === "view" || (a.startsWith("view_") && !["view_cost", "view_profit", "view_sensitive"].includes(a));

/** Action names a feature grants at a level. */
export function levelActions(f: RbaFeature, level: Level): string[] {
  if (level === "none") return [];
  if (level === "full") return f.actions;
  const view = f.viewOnly ?? f.actions.filter(isViewAction);
  if (level === "view") return view;
  return [...new Set([...view, ...f.actions.filter((a) => ENTRY_ACTIONS.includes(a))])];
}
export const levelKeys = (p: RbaPage, f: RbaFeature, level: Level) => levelActions(f, level).map((a) => featureKey(p, f, a));

const featureMatches = (p: RbaPage, f: RbaFeature, keys: Set<string>, level: Level) => {
  const want = levelKeys(p, f, level);
  const have = featureKeys(p, f).filter((k) => keys.has(k));
  return want.length === have.length && want.every((k) => keys.has(k));
};
const PRESETS: Level[] = ["view", "entry", "full"];

/** Level of one feature for a set of granted keys, or "custom" when it matches no preset exactly. */
export function featureLevel(p: RbaPage, f: RbaFeature, keys: Set<string>): Level | "custom" {
  if (!featureKeys(p, f).some((k) => keys.has(k))) return "none";
  return PRESETS.find((lv) => featureMatches(p, f, keys, lv)) ?? "custom";
}
/** Level of a whole page: the lowest preset that every feature matches (features with a single action match several). */
export function pageLevel(p: RbaPage, keys: Set<string>): Level | "custom" {
  if (!p.features.length) return keys.has(pageViewKey(p)) ? "full" : "none";
  const any = p.features.some((f) => featureKeys(p, f).some((k) => keys.has(k)));
  if (!any) return keys.has(pageViewKey(p)) ? "view" : "none";
  return PRESETS.find((lv) => p.features.every((f) => featureMatches(p, f, keys, lv))) ?? "custom";
}
/** Set a whole page (all its features) to one level; returns the new key set. */
export function setPageLevel(p: RbaPage, keys: Set<string>, level: Level): Set<string> {
  const n = new Set(keys);
  pageKeys(p).forEach((k) => n.delete(k));
  if (level === "none") return n;
  n.add(pageViewKey(p));
  p.features.forEach((f) => levelKeys(p, f, level).forEach((k) => n.add(k)));
  return n;
}
/** Set one feature to a level (adds the page view key when needed). */
export function setFeatureLevel(p: RbaPage, f: RbaFeature, keys: Set<string>, level: Level): Set<string> {
  const n = new Set(keys);
  featureKeys(p, f).forEach((k) => n.delete(k));
  levelKeys(p, f, level).forEach((k) => n.add(k));
  if (level !== "none") n.add(pageViewKey(p));
  else if (!p.features.some((x) => featureKeys(p, x).some((k) => n.has(k)))) n.delete(pageViewKey(p));
  return n;
}

/* ───────────── Standard roles ───────────── */

type TemplatePage = Level | Record<string, Level>;
export type RoleTemplate = {
  name: string; description: string;
  /** page key → level (or feature key → level). */
  pages: Record<string, TemplatePage>;
  /** Exact extra keys on top of `pages`. */
  extra?: string[];
  /** Keys removed after `pages` is applied. */
  without?: (k: string) => boolean;
  /** Everyone gets this automatically; hidden from the assign list. */
  base?: boolean;
};

export const BASE_ROLE_NAME = "Basic";
const SHOP_SECTIONS = ["sale", "withdraw", "purchase", "expense"];

export const ROLE_TEMPLATES: RoleTemplate[] = [
  { name: BASE_ROLE_NAME, base: true, description: "Everyone gets this automatically: Price Compare and My Wallet.", pages: { price_compare: "full", my_wallet: "full" } },
  { name: "Cashier", description: "Adds shop entries (sale, withdraw, purchase, expense) for the shops you choose.", pages: { shop: "entry" } },
  { name: "Purchaser", description: "Adds purchase entries in Purchase Tax Management for the chosen shops. Cannot verify.", pages: { purchase_tax: { entry: "entry", suppliers: "view" } } },
  { name: "Verifier", description: "Verifies or rejects purchase entries, does final verification and closes the day. Cannot add entries.", pages: { purchase_tax: { entry: "view", verify: "full", close: "full", suppliers: "view" } } },
  { name: "Wholesaler", description: "Full access to the Wholesale page: sale, purchase and everything inside it.", pages: { wholesale: "full" } },
  { name: "Vault Man", description: "Company Vault documents and files for the chosen shops. No transactions or setup.", pages: { important_papers: { documents: "full", attachment: "full" } }, extra: ["important_papers.view_sensitive"] },
  { name: "Auditor", description: "Daily Report only, view only, for the chosen shops.", pages: { daily_report: "view" }, extra: SHOP_SECTIONS.map((s) => `shop.${s}.view_all`) },
];

/** Permission keys of a standard role. */
export function templateKeys(t: RoleTemplate): string[] {
  const out = new Set<string>();
  for (const [pk, spec] of Object.entries(t.pages)) {
    const p = RBA_PAGES.find((x) => x.key === pk);
    if (!p) continue;
    if (typeof spec === "string") setPageLevel(p, out, spec).forEach((k) => out.add(k));
    else {
      out.add(pageViewKey(p));
      for (const f of p.features) {
        const lv = spec[f.key || "_"] ?? "none";
        levelKeys(p, f, lv).forEach((k) => out.add(k));
      }
    }
  }
  (t.extra ?? []).forEach((k) => out.add(k));
  const keys = [...out].filter((k) => ALL_KEYS.includes(k));
  return t.without ? keys.filter((k) => !t.without!(k)) : keys;
}
