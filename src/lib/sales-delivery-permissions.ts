// Role-wide permissions for the Delivery & Sales role.
// Stored in app_settings.sales_delivery_permissions and enforced in the DB by
// sd_enforce_permissions() — keep keys/defaults in sync with public.sd_perm().

export type SDKey =
  | "allow_price_change" | "max_discount_pct" | "allow_negative_stock" | "allow_credit_sale"
  | "allow_customer_create" | "allow_customer_edit" | "allow_invoice_edit" | "allow_invoice_delete"
  | "allow_backdated" | "allow_sales_return" | "allow_return_without_invoice" | "allow_free_products"
  | "view_purchase_rate" | "view_other_sales" | "allow_expense" | "allow_due_collection";

export const SD_FIELDS: { key: SDKey; label: string; type: "toggle" | "number"; default: any }[] = [
  { key: "allow_price_change", label: "Allow Sale Price Change", type: "toggle", default: false },
  { key: "max_discount_pct", label: "Maximum Discount (%)", type: "number", default: 0 },
  { key: "allow_negative_stock", label: "Allow Negative Stock Sale", type: "toggle", default: false },
  { key: "allow_credit_sale", label: "Allow Credit / Due Sale", type: "toggle", default: false },
  { key: "allow_customer_create", label: "Allow Customer Creation", type: "toggle", default: true },
  { key: "allow_customer_edit", label: "Allow Customer Edit", type: "toggle", default: false },
  { key: "allow_invoice_edit", label: "Allow Invoice Edit", type: "toggle", default: false },
  { key: "allow_invoice_delete", label: "Allow Invoice Delete", type: "toggle", default: false },
  { key: "allow_backdated", label: "Allow Backdated Sale", type: "toggle", default: false },
  { key: "allow_sales_return", label: "Allow Sales Return", type: "toggle", default: false },
  { key: "allow_return_without_invoice", label: "Allow Return Without Invoice", type: "toggle", default: false },
  { key: "allow_free_products", label: "Allow Free Products", type: "toggle", default: false },
  { key: "view_purchase_rate", label: "View Purchase Rate", type: "toggle", default: false },
  { key: "view_other_sales", label: "View Other Salesperson Sales", type: "toggle", default: false },
  { key: "allow_expense", label: "Allow Expense", type: "toggle", default: false },
  { key: "allow_due_collection", label: "Allow Due Collection", type: "toggle", default: true },
];

export const SD_DEFAULTS: Record<SDKey, any> = Object.fromEntries(
  SD_FIELDS.map((f) => [f.key, f.default]),
) as Record<SDKey, any>;

export function mergeSD(raw: Record<string, any> | null | undefined): Record<SDKey, any> {
  const out = { ...SD_DEFAULTS };
  if (raw) for (const k of Object.keys(SD_DEFAULTS) as SDKey[]) if (raw[k] !== undefined) out[k] = raw[k];
  return out;
}

/** Short admin-facing explanation shown in the ⓘ popover for each setting. */
export const SD_INFO: Record<SDKey, string> = {
  allow_price_change: "Allows Delivery & Sales users to manually change a product's selling price during a sale.",
  max_discount_pct: "Sets the maximum discount percentage a Delivery & Sales user can apply to an invoice.",
  allow_negative_stock: "Allows sales to continue even when the available stock is lower than the requested quantity.",
  allow_credit_sale: "Allows users to complete a sale without receiving the full payment and keep the remaining amount as customer due.",
  allow_customer_create: "Allows users to create new customers.",
  allow_customer_edit: "Allows users to modify existing customer information.",
  allow_invoice_edit: "Allows users to modify an existing sales invoice.",
  allow_invoice_delete: "Allows users to delete or cancel eligible sales invoices.",
  allow_backdated: "Allows users to create sales using a previous date.",
  allow_sales_return: "Allows users to process returns against completed sales.",
  allow_return_without_invoice: "Allows users to create a sales return without selecting the original invoice.",
  allow_free_products: "Allows users to mark part of a product quantity as free. Free quantity reduces stock but has no payable value.",
  view_purchase_rate: "Allows users to view product purchase/cost rates. When disabled, cost information is completely hidden from the user.",
  view_other_sales: "Allows users to view sales created by other salespeople.",
  allow_expense: "Allows users to access Wholesale Expenses and create expense entries that are included in Wholesale financial calculations.",
  allow_due_collection: "Allows users to collect and record outstanding customer dues.",
};

/** Friendly warning shown when a restricted user tries a blocked action. */
export const SD_MESSAGES: Record<SDKey, { title: string; message: string }> = {
  allow_price_change: { title: "Sale Price Change Not Allowed", message: "You do not have permission to change the sale price." },
  max_discount_pct: { title: "Discount Not Allowed", message: "You are not allowed to apply a discount to this sale." },
  allow_negative_stock: { title: "Not Enough Stock", message: "You do not have permission to sell more than the available stock." },
  allow_credit_sale: { title: "Credit Sale Not Allowed", message: "You do not have permission to complete a sale without full payment." },
  allow_customer_create: { title: "Customer Creation Not Allowed", message: "You do not have permission to create customers." },
  allow_customer_edit: { title: "Customer Edit Not Allowed", message: "You do not have permission to edit customer information." },
  allow_invoice_edit: { title: "Invoice Edit Not Allowed", message: "You do not have permission to edit this invoice." },
  allow_invoice_delete: { title: "Invoice Delete Not Allowed", message: "You do not have permission to delete this invoice." },
  allow_backdated: { title: "Backdated Sale Not Allowed", message: "You do not have permission to create a sale using a previous date." },
  allow_sales_return: { title: "Sales Return Not Allowed", message: "You do not have permission to process sales returns." },
  allow_return_without_invoice: { title: "Return Without Invoice Not Allowed", message: "You do not have permission to create a return without the original invoice." },
  allow_free_products: { title: "Free Products Not Allowed", message: "You do not have permission to provide free products." },
  view_purchase_rate: { title: "Purchase Rate Hidden", message: "You do not have permission to view purchase rates." },
  view_other_sales: { title: "Access Restricted", message: "You can only view your own sales." },
  allow_expense: { title: "Expense Access Not Allowed", message: "You do not have permission to access or create Wholesale expenses." },
  allow_due_collection: { title: "Due Collection Not Allowed", message: "You do not have permission to collect customer dues." },
};
