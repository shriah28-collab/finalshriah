// Starter role templates for shop operations. These only pre-fill a NEW role's permissions;
// once created, the role is an ordinary editable role. App logic never checks role names.
export type RbaTemplate = { key: string; name: string; description: string; icon: string; perms: string[] };

const P = (s: string) => s.split(/\s+/).filter(Boolean);
const CASHIER = P(`
  shop.page.view shop.dashboard.view shop.sales.view_own shop.sales.create
  shop.customers.view shop.customers.create shop.products.view shop.inventory.view
  shop.invoice.print shop.invoice.share price_compare.page.view`);
const SENIOR = [...CASHIER, ...P(`shop.sale_return.view shop.sale_return.create shop.sales.edit_own shop.sales.view_all shop.cash.view_balance shop.reports.view`)];
const MANAGER = P(`
  shop.page.view shop.dashboard.view shop.sales.view_all shop.sales.create shop.sales.edit_all
  shop.sale_return.view shop.sale_return.create shop.sale_return.edit
  shop.customers.view shop.customers.create shop.customers.edit shop.products.view shop.products.create shop.products.edit
  shop.inventory.view shop.expense.view shop.expense.create shop.expense.edit
  shop.reports.view shop.reports.export shop.recent_entries.view shop.invoice.print shop.invoice.share`);
const SHOP_ADMIN = [...MANAGER, ...P(`
  shop.purchase.view shop.purchase.create shop.purchase.edit shop.suppliers.view shop.suppliers.create shop.suppliers.edit
  shop.purchase_return.view shop.purchase_return.create shop.inventory.adjust shop.transfer.view shop.transfer.create
  shop.deposit.view shop.deposit.create shop.cash.view_balance shop.cash.view_history shop.activity.view`)];

export const RBA_TEMPLATES: RbaTemplate[] = [
  { key: "cashier", name: "Cashier", icon: "cart", description: "Creates sales for assigned shops, prints and shares invoices.", perms: CASHIER },
  { key: "senior_cashier", name: "Senior Cashier", icon: "cart", description: "Cashier plus sale returns, own-sale edits and cash summary.", perms: SENIOR },
  { key: "shop_manager", name: "Shop Manager", icon: "store", description: "Runs daily shop operations. No delete, withdraw, cost or profit by default.", perms: MANAGER },
  { key: "shop_admin", name: "Shop Admin", icon: "crown", description: "Full operations for assigned shops. Withdraw, delete, cost and profit stay separate.", perms: SHOP_ADMIN },
  { key: "sales_operator", name: "Sales Operator", icon: "users", description: "Sales, customers, products and invoices.", perms: P(`shop.page.view shop.sales.view_own shop.sales.create shop.customers.view shop.customers.create shop.products.view shop.invoice.print shop.invoice.share`) },
  { key: "purchase_operator", name: "Purchase Operator", icon: "truck", description: "Purchases, suppliers, products and stock.", perms: P(`shop.page.view shop.purchase.view shop.purchase.create shop.purchase.edit shop.suppliers.view shop.suppliers.create shop.products.view shop.inventory.view`) },
  { key: "inventory_manager", name: "Inventory Manager", icon: "warehouse", description: "Products, stock, adjustments and transfers. No cash.", perms: P(`shop.page.view shop.products.view shop.products.create shop.products.edit shop.inventory.view shop.inventory.adjust shop.transfer.view shop.transfer.create shop.purchase.view`) },
  { key: "accountant", name: "Accountant", icon: "calculator", description: "Expenses, deposits, withdrawals, cash and financial reports. No sale creation.", perms: P(`shop.page.view shop.dashboard.view shop.expense.view shop.expense.create shop.expense.edit shop.deposit.view shop.deposit.create shop.withdraw.view shop.withdraw.create shop.cash.view_balance shop.cash.view_history shop.reports.view shop.reports.export shop.sales.view_all shop.purchase.view`) },
  { key: "auditor", name: "Auditor", icon: "audit", description: "Read-only access to transactions, reports and activity.", perms: P(`shop.page.view shop.dashboard.view shop.sales.view_all shop.sale_return.view shop.purchase.view shop.expense.view shop.withdraw.view shop.deposit.view shop.cash.view_balance shop.cash.view_history shop.reports.view shop.recent_entries.view shop.activity.view`) },
  { key: "shop_viewer", name: "Shop Viewer", icon: "shield", description: "Basic read-only shop access.", perms: P(`shop.page.view shop.dashboard.view shop.products.view shop.inventory.view`) },
];
