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
