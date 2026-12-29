// Groups of business data that "Delete All Data" can remove. Accounts, roles, permissions, settings,
// connections, ZATCA seller/device setup and reference lists (vault categories, wholesale expense
// categories) are never touched. The database enforces the same protected list on its side.
export const CONFIRM_PHRASE = "DELETE ALL DATA";

export type WipeGroup = { key: string; label: string; description: string; tables: string[]; warning?: string };

export const WIPE_GROUPS: WipeGroup[] = [
  {
    key: "shop",
    label: "Shop entries & cash flow",
    description: "Daily sale / purchase / expense / withdraw entries, cash flow, handovers, closings, snapshots, scanned slips.",
    tables: [
      "transactions", "shop_entries", "entry_warning_log", "cash_flow_cash_in", "cash_flow_day_locks", "cash_flow_purchases",
      "cash_handovers", "cash_in_hand_snapshots", "cash_returns", "cf_activity_log", 
      "shop_deliveries", "shop_delivery_men",
      "daily_closings", "monthly_closings", "monthly_snapshots", "profit_snapshots", "owner_report_snapshots", "overview_entries", "overview_categories",
    ],
  },
  {
    key: "wholesale",
    label: "Wholesale (sales, purchases, stock, products, customers)",
    description: "Wholesale sales, purchases, orders, expenses, customer payments, returns, stock counts, stock history, products, customers and suppliers lists.",
    warning: "Also removes ZATCA invoices created for these sales.",
    tables: [
      "shop_sales", "shop_purchases", "shop_orders", "wholesale_expenses", "wholesale_stock_checks", "pos_payments", "pos_payment_allocations",
      "pos_sale_edits", "pos_customer_opening_edits", "pos_opening_stock_history", "pos_customers", "sales_returns", "sales_return_items",
      "inventory_layers", "inventory_movements", "sale_line_costs", "stock_count_adjustments", "stock_count_items", "stock_count_sessions",
      "warehouse_ledger", "warehouse_items", "parties", "shop_products", "shop_categories", "categories", "sub_categories",
      "zatca_invoices", "zatca_events",
    ],
  },
  {
    key: "employees",
    label: "Employees",
    description: "Employee records, their entries, expenses and wallets. Login accounts are kept.",
    tables: ["employees", "employee_entries", "employee_expenses", "employee_wallets", "payslips"],
  },
  {
    key: "purchase_tax",
    label: "Purchase Tax & suppliers",
    description: "Purchase Tax entries, ledgers, verifications, closings, attachments, reports and the supplier list.",
    tables: [
      "pt_audit", "pt_company_documents", "pt_daily_ledgers", "pt_day_verifications", "pt_entries", "pt_entry_attachments",
      "pt_ledger_closings", "pt_report_templates", "purchaser_companies",
      // Price Compare invoice rules point at the supplier list, so they must go with it.
      "price_compare_invoice_rules",
    ],
  },
  {
    key: "company",
    label: "Company transactions & Vault",
    description: "Company transactions, opening balances, vault documents, versions, folders and history.",
    tables: [
      "company_transactions", "company_opening_balances", "company_aliases", "vault_actions", "vault_document_versions", "vault_documents",
      "vault_favorites", "vault_folders", "vault_transactions", "vault_notes",
    ],
  },
  {
    key: "ahsan",
    label: "Ahsan Account",
    description: "Ahsan Account income, expenses and opening balances. Its categories are kept.",
    tables: ["ahsan_account_entries", "ahsan_account_openings"],
  },
  {
    key: "price_compare",
    label: "Price Compare",
    description: "Price Compare products and recorded prices.",
    tables: [
      "price_compare_records", "price_compare_products", "price_compare_name_aliases", "price_compare_imports",
      "price_compare_import_drafts", "price_compare_import_corrections",
    ],
  },
  {
    key: "logs",
    label: "Activity logs & history",
    description: "Edit history, operation audit, notification logs.",
    tables: ["entity_history", "app_operation_audit", "notification_email_log", "shop_notifications", "backup_runs", "gs_report_delivery_tickets", "gs_sync_jobs"],
  },
];

export const SHOPS_KEY = "shops";
export const SHOPS_GROUP = {
  key: SHOPS_KEY,
  label: "Shops & cashiers",
  description: "The shops and their cashiers themselves. Needs every data group above to be selected. Users' shop assignments are cleared.",
};

export function tablesForGroups(keys: string[]): { tables: string[]; deleteShops: boolean } {
  const known = new Set(WIPE_GROUPS.map((g) => g.key));
  if (keys.some((k) => k !== SHOPS_KEY && !known.has(k))) throw new Error("Unknown data group");
  const tables = WIPE_GROUPS.filter((g) => keys.includes(g.key)).flatMap((g) => g.tables);
  const deleteShops = keys.includes(SHOPS_KEY);
  if (deleteShops && WIPE_GROUPS.some((g) => !keys.includes(g.key))) throw new Error("To delete shops, select every data group as well.");
  // Price Compare tables reference the supplier list; the database refuses to delete suppliers while they exist.
  if (keys.includes("purchase_tax") && !keys.includes("price_compare")) throw new Error("To delete Purchase Tax & suppliers, select Price Compare as well.");
  // Ahsan Account lines point at employees; the database cannot clear employees without them.
  if (keys.includes("employees") && !keys.includes("ahsan")) throw new Error("To delete Employees, select Ahsan Account as well.");
  return { tables: [...new Set(tables)], deleteShops };
}
