// Every page (and Settings section) the Ask AI box can open. Pure data + matching, no AI needed.

export type AiPage = {
  id: string;
  label: string;              // shown in suggestions
  to: string;
  search?: Record<string, string>;
  keywords: string;           // extra words that should find it
};

const SETTINGS: Array<[string, string, string]> = [
  ["general", "General Settings", "app name language currency format login page"],
  ["appearance", "Appearance & Display", "theme dark light font size layout density"],
  ["notifications", "Notification Center", "alerts email notice push"],
  ["storage", "Storage Usage", "space database files size"],
  ["backup", "Backup", "download restore export data copy"],
  ["recycle", "Recycle Bin", "deleted restore trash"],
  ["delete", "Delete All Data", "wipe remove erase reset"],
  ["audit", "Activity & Audit Log", "who changed history log"],
  ["security", "Login Security", "sessions devices sign out password"],
  ["offline", "Offline Mode", "internet connection cache"],
  ["google-sheets", "Google Sheets Integration", "sheet sync spreadsheet"],
];

export const AI_PAGES: AiPage[] = [
  { id: "home", label: "Home", to: "/summary", keywords: "summary dashboard overview company balance opening invest" },
  { id: "shop", label: "Shop", to: "/shop", keywords: "entry entries sale purchase expense withdraw delivery cashier" },
  { id: "daily-report", label: "Daily Report", to: "/daily-report", keywords: "report today day" },
  { id: "wholesale", label: "Wholesale", to: "/store-admin", keywords: "store admin warehouse stock customers invoice pos" },
  { id: "wholesale-expenses", label: "Wholesale › Expenses", to: "/store-admin/expenses", keywords: "wholesale expense w expense" },
  { id: "store-admin", label: "Store Admin", to: "/store-admin", keywords: "wholesale warehouse admin" },
  { id: "wholesale-dashboard", label: "Wholesale Dashboard", to: "/store-admin", keywords: "wholesale store overview" },
  { id: "wholesale-return", label: "Wholesale Return", to: "/sales-return", keywords: "wholesale return refund credit note" },
  { id: "wholesale-returns", label: "Wholesale Returns", to: "/sales-return", keywords: "wholesale return refund credit note" },
  { id: "wholesale-profit", label: "Wholesale Profit", to: "/profit-summary", keywords: "wholesale profit loss margin" },
  { id: "warehouse-ledger", label: "Warehouse Ledger", to: "/reports", keywords: "warehouse ledger supplier payments purchases" },
  { id: "reports", label: "Reports", to: "/reports", keywords: "report analysis" },
  { id: "sales-return", label: "Sales Return", to: "/sales-return", keywords: "return refund" },
  { id: "wallet", label: "Wallet", to: "/my-expenses", keywords: "my expenses employee wallet" },
  { id: "price-compare", label: "Price Compare", to: "/price-compare", keywords: "price product compare supplier cheap" },
  { id: "purchase-tax", label: "Purchase Tax Management", to: "/purchase-tax", keywords: "vat tax supplier suppliers invoice ledger zatca" },
  { id: "shop-management", label: "Shop Management", to: "/shop-management", keywords: "shops cashiers delivery men manage" },
  { id: "company-vault", label: "Company Vault", to: "/company-vault", keywords: "documents license files vault" },
  { id: "daily-closing", label: "Daily Closing", to: "/daily-closing", keywords: "closing close day cash" },
  { id: "monthly-snapshot", label: "Monthly Snapshot", to: "/monthly-snapshot", keywords: "month snapshot summary" },
  { id: "profit-summary", label: "Profit Summary", to: "/profit-summary", keywords: "profit loss margin" },
  { id: "company-transactions", label: "Company Transactions", to: "/company-transactions", keywords: "company transaction ledger bank" },
  { id: "monthly-closing", label: "Monthly Closing", to: "/monthly-closing", keywords: "month close lock" },
  { id: "employees", label: "Employees", to: "/employees", keywords: "employee staff salary payroll" },
  { id: "employee-wallet", label: "Employees › Wallet / Expenses", to: "/employees/expenses", keywords: "employee expense wallet" },
  { id: "stock-count", label: "Stock Count", to: "/stock-count", keywords: "inventory count stock take" },
  { id: "low-stock", label: "Low Stock", to: "/low-stock", keywords: "stock reorder finishing" },
  { id: "live-tracking", label: "Live Tracking", to: "/live-tracking", keywords: "location driver map gps" },
  { id: "activity", label: "Activity", to: "/activity", keywords: "activity log history" },
  { id: "invoice-settings", label: "Invoice Settings", to: "/invoice-settings", keywords: "invoice print template a4 thermal" },
  { id: "website-settings", label: "Website Settings", to: "/website-settings", keywords: "website store online" },
  { id: "website-banners", label: "Website Banners", to: "/website-banners", keywords: "banner slider ads" },
  { id: "banner-ads", label: "Banner Ads", to: "/banner-ads", keywords: "ads popup banner" },
  { id: "rules", label: "Rules By Ahsan", to: "/rules-by-ahsan", keywords: "roles permissions access users rules" },
  { id: "ai-center", label: "AI Center", to: "/ai-center", keywords: "ai recent memory guide credit train" },
  { id: "ask-ai", label: "Ask AI", to: "/ai-insights", keywords: "ai assistant" },
  { id: "settings", label: "Settings", to: "/settings", keywords: "preferences" },
  ...SETTINGS.map(([key, label, kw]): AiPage => ({ id: `settings-${key}`, label: `Settings › ${label}`, to: "/settings", search: { section: key }, keywords: `settings ${kw}` })),
];

const FILLER = new Set(["open", "go", "to", "show", "page", "goto", "take", "me", "the", "my", "of", "in", "on", "খুল", "যাও"]);
const words = (s: string) => s.toLowerCase().replace(/[›>\/&,]+/g, " ").split(/[^a-z0-9ঀ-৿؀-ۿ]+/).filter(Boolean);

function queryTokens(q: string): string[] {
  return words(q).filter((t) => !FILLER.has(t));
}

/** Pages whose words start with every typed word. Best matches first. */
export function suggestPages(q: string, limit = 6): AiPage[] {
  const qt = queryTokens(q);
  if (!qt.length) return [];
  const scored: Array<[number, AiPage]> = [];
  for (const p of AI_PAGES) {
    const lw = words(p.label);
    const hw = [...lw, ...words(p.keywords)];
    const ok = qt.every((t) => hw.some((w) => w.startsWith(t)));
    if (!ok) continue;
    // label hits count more than keyword hits; shorter labels first
    const inLabel = qt.filter((t) => lw.some((w) => w.startsWith(t))).length;
    scored.push([inLabel * 10 - lw.length, p]);
  }
  return scored.sort((a, b) => b[0] - a[0]).slice(0, limit).map((x) => x[1]);
}

/** The page the whole sentence is asking for ("settings backup", "open daily closing"), or null. */
export function exactPage(q: string): AiPage | null {
  const qt = queryTokens(q);
  if (!qt.length || qt.length > 5) return null;
  if (/\d/.test(q)) return null;
  const set = new Set(qt);
  let best: AiPage | null = null;
  let bestLen = 99;
  for (const p of AI_PAGES) {
    const lw = [...new Set(words(p.label))];
    const same = lw.length === set.size && lw.every((w) => set.has(w));
    // "settings backup" also equals "Settings › Backup"; "backup" alone should still go there (unique label word)
    if (same && lw.length < bestLen) { best = p; bestLen = lw.length; }
  }
  if (best) return best;
  // Single word that only one page's label starts with (e.g. "backup", "vault")
  if (qt.length === 1) {
    const hits = AI_PAGES.filter((p) => words(p.label).some((w) => w === qt[0]));
    if (hits.length === 1) return hits[0];
  }
  return null;
}
