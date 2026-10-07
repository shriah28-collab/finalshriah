// Rules By Ahsan — permission registry.
// To register a new feature, add a node here. Keys are stable: <module>.<section>.<action>.
import { ALL_PAGES } from "@/lib/page-access";

export type RbaAction =
  | "view" | "create" | "add" | "edit" | "update" | "delete" | "restore" | "approve" | "reject"
  | "print" | "share" | "export" | "import" | "download" | "upload" | "manage" | "configure"
  | "view_cost" | "view_profit" | "view_sensitive"
  | "view_own" | "view_all" | "edit_own" | "edit_all" | "delete_own" | "delete_all"
  | "adjust" | "view_balance" | "view_history";

export const ACTION_LABEL: Record<RbaAction, string> = {
  view: "View", create: "Create", add: "Add", edit: "Edit", update: "Update", delete: "Delete",
  restore: "Restore", approve: "Approve", reject: "Reject", print: "Print", share: "Share",
  export: "Export", import: "Import", download: "Download", upload: "Upload", manage: "Manage",
  configure: "Configure Settings", view_cost: "View Cost", view_profit: "View Profit",
  view_sensitive: "View Sensitive Data",
  view_own: "View Own", view_all: "View All Shop", edit_own: "Edit Own", edit_all: "Edit All Shop",
  delete_own: "Delete Own", delete_all: "Delete All Shop", adjust: "Adjust",
  view_balance: "View Balance", view_history: "View History",
};

export type RbaSection = { key: string; label: string; actions: RbaAction[] };
export type RbaModule = { key: string; label: string; pageKey?: string; sections: RbaSection[] };

const CRUD: RbaAction[] = ["view", "create", "edit", "delete"];

/** Detailed modules. Every app page also gets an automatic "Page access → View". */
const FIN: RbaAction[] = ["view", "create", "edit", "delete", "approve"];

const DETAILED: RbaModule[] = [
  {
    // Shop operations. All checks are per assigned shop (database enforced for shop entries).
    key: "shop", label: "Shop", pageKey: "shop", sections: [
      { key: "dashboard", label: "Shop Dashboard", actions: ["view"] },
      { key: "sales", label: "Sales", actions: ["view_own", "view_all", "create", "edit_own", "edit_all", "delete_own", "delete_all"] },
      { key: "sale_return", label: "Sale Return", actions: ["view", "create", "edit", "delete"] },
      { key: "purchase", label: "Purchase", actions: ["view", "create", "edit", "delete"] },
      { key: "purchase_return", label: "Purchase Return", actions: ["view", "create"] },
      { key: "withdraw", label: "Withdraw", actions: FIN },
      { key: "deposit", label: "Deposit", actions: FIN },
      { key: "expense", label: "Expense", actions: FIN },
      { key: "cash", label: "Cash", actions: ["view_balance", "view_history", "adjust"] },
      { key: "products", label: "Products", actions: ["view", "create", "edit", "delete"] },
      { key: "inventory", label: "Inventory & Stock", actions: ["view", "adjust"] },
      { key: "transfer", label: "Stock Transfer", actions: ["view", "create"] },
      { key: "customers", label: "Customers", actions: ["view", "create", "edit", "delete"] },
      { key: "suppliers", label: "Suppliers", actions: ["view", "create", "edit", "delete"] },
      { key: "invoice", label: "Invoice", actions: ["print", "share"] },
      { key: "recent_entries", label: "Recent Entries", actions: ["view"] },
      { key: "reports", label: "Reports", actions: ["view", "export"] },
      { key: "cost_price", label: "Cost Price", actions: ["view"] },
      { key: "profit", label: "Profit", actions: ["view"] },
      { key: "activity", label: "Activity Logs", actions: ["view"] },
    ],
  },
  {
    key: "wholesale", label: "Wholesale", pageKey: "store-admin", sections: [
      { key: "sales", label: "Sales", actions: [...CRUD, "print", "share", "export"] },
      { key: "purchase", label: "Purchase", actions: [...CRUD, "print", "export"] },
      { key: "sale_return", label: "Sale Return", actions: [...CRUD, "print"] },
      { key: "purchase_return", label: "Purchase Return", actions: [...CRUD, "print"] },
      { key: "recent_entry", label: "Recent Entry", actions: ["view"] },
      { key: "customers", label: "Customers", actions: [...CRUD, "export"] },
      { key: "suppliers", label: "Suppliers", actions: [...CRUD, "export"] },
      { key: "products", label: "Products", actions: [...CRUD, "view_cost", "export", "import"] },
      { key: "website", label: "Website", actions: ["view", "manage", "configure"] },
      { key: "reports", label: "Reports", actions: ["view", "export", "print", "view_profit"] },
      { key: "invoice_settings", label: "Invoice Settings", actions: ["view", "configure"] },
    ],
  },
  {
    key: "important_papers", label: "Important Papers", pageKey: "company-vault", sections: [
      { key: "documents", label: "Documents", actions: [...CRUD, "upload", "download", "share", "view_sensitive"] },
      { key: "transactions", label: "Transactions", actions: CRUD },
    ],
  },
  {
    key: "price_compare", label: "Price Compare", pageKey: "price-compare", sections: [
      { key: "records", label: "Records", actions: [...CRUD, "export"] },
    ],
  },
  {
    key: "settings", label: "Settings", pageKey: "settings", sections: [
      { key: "rules_by_ahsan", label: "Rules By Ahsan", actions: ["manage"] },
    ],
  },
];

const PAGE_SECTION = (pageKey: string): RbaSection => ({ key: `page`, label: "Page access", actions: ["view"] });

/** Full tree: every app page (future pages appear automatically from ALL_PAGES). */
export const RBA_TREE: RbaModule[] = (() => {
  const out: RbaModule[] = [];
  const used = new Set<string>();
  for (const m of DETAILED) {
    out.push({ ...m, sections: [PAGE_SECTION(m.pageKey ?? m.key), ...m.sections] });
    if (m.pageKey) used.add(m.pageKey);
  }
  for (const p of ALL_PAGES) {
    if (used.has(p.key)) continue;
    out.push({ key: p.key.replace(/-/g, "_"), label: p.label, pageKey: p.key, sections: [PAGE_SECTION(p.key)] });
  }
  return out;
})();

export const permKey = (m: string, s: string, a: string) => `${m}.${s}.${a}`;

export const ALL_PERMISSION_KEYS: string[] = RBA_TREE.flatMap((m) =>
  m.sections.flatMap((s) => s.actions.map((a) => permKey(m.key, s.key, a))),
);

export function moduleKeys(m: RbaModule) { return m.sections.flatMap((s) => s.actions.map((a) => permKey(m.key, s.key, a))); }
export function sectionKeys(m: RbaModule, s: RbaSection) { return s.actions.map((a) => permKey(m.key, s.key, a)); }

/** Which app pages a set of granted keys opens. */
export function pagesFromKeys(keys: Set<string>): string[] {
  return RBA_TREE.filter((m) => m.pageKey && keys.has(permKey(m.key, "page", "view"))).map((m) => m.pageKey!);
}

/** Human label for a key. */
export function labelForKey(k: string): string {
  const [mk, sk, a] = k.split(".");
  const m = RBA_TREE.find((x) => x.key === mk);
  const s = m?.sections.find((x) => x.key === sk);
  return `${m?.label ?? mk} → ${s?.label ?? sk} → ${ACTION_LABEL[a as RbaAction] ?? a}`;
}

/** Wholesale action keys enforced by the database (wholesale.sales.create etc.). */
export const RBA_MANAGE_KEY = "settings.rules_by_ahsan.manage";
