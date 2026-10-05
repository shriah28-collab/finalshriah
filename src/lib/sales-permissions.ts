// Sales Permissions schema — admin-configurable per-salesman flags.
// Stored on profiles.salesman_settings JSONB alongside existing keys.
// Keys are prefixed sp_ to avoid collisions with older setting keys.

export type SPFieldType = "toggle" | "number";
export type SPField = {
  key: string;
  label: string;
  hint?: string;
  type: SPFieldType;
  default: any;
};
export type SPGroup = { title: string; fields: SPField[] };

export const SALES_PERMISSION_GROUPS: SPGroup[] = [
  { title: "Pricing", fields: [
    { key: "sp_allow_change_price",       label: "Allow Change Sale Price", hint: "OFF: sale price is read-only everywhere.", type: "toggle", default: false },
    { key: "sp_allow_discount",           label: "Allow Discount",          type: "toggle", default: true },
    { key: "sp_max_discount_pct",         label: "Maximum Discount (%)",    hint: "Salesman cannot exceed this percentage.", type: "number", default: 10 },
    { key: "sp_allow_manual_qty_edit",    label: "Allow Manual Quantity Edit", hint: "OFF: quantity only via + / - buttons.", type: "toggle", default: true },
    { key: "sp_allow_below_min_price",    label: "Allow Sell Below Minimum Price", type: "toggle", default: false },
  ]},
  { title: "Invoice", fields: [
    { key: "sp_allow_edit_draft",         label: "Allow Edit Draft Invoice",     type: "toggle", default: true },
    { key: "sp_allow_edit_completed",     label: "Allow Edit Completed Invoice", type: "toggle", default: false },
    { key: "sp_allow_delete_invoice",     label: "Allow Delete Invoice",         type: "toggle", default: false },
    { key: "sp_allow_cancel_invoice",     label: "Allow Cancel Invoice",         type: "toggle", default: false },
    { key: "sp_allow_backdated",          label: "Allow Backdated Invoice",      type: "toggle", default: false },
    { key: "sp_allow_future_date",        label: "Allow Future Date Invoice",    type: "toggle", default: false },
  ]},
  { title: "Collection", fields: [
    { key: "sp_allow_cash_collection",    label: "Allow Cash Collection",        type: "toggle", default: true },
    { key: "sp_allow_due_collection",     label: "Allow Due Collection",         type: "toggle", default: true },
    { key: "sp_allow_edit_collection",    label: "Allow Edit Collection",        type: "toggle", default: false },
    { key: "sp_allow_delete_collection",  label: "Allow Delete Collection",      type: "toggle", default: false },
  ]},
  { title: "Sales Return", fields: [
    { key: "sp_allow_sales_return",       label: "Allow Sales Return",           type: "toggle", default: true },
    { key: "sp_allow_edit_sales_return",  label: "Allow Edit Sales Return",      type: "toggle", default: false },
    { key: "sp_allow_delete_sales_return",label: "Allow Delete Sales Return",    type: "toggle", default: false },
  ]},
  { title: "Customer", fields: [
    { key: "sp_allow_create_customer_in_sale", label: "Allow Create Customer During Sale", type: "toggle", default: true },
    { key: "sp_allow_edit_customer",      label: "Allow Edit Customer Information", type: "toggle", default: true },
  ]},
  { title: "Printing & Sharing", fields: [
    { key: "sp_allow_print_invoice",      label: "Allow Print Invoice",          type: "toggle", default: true },
    { key: "sp_allow_bluetooth_print",    label: "Allow Bluetooth Printing",     type: "toggle", default: true },
    { key: "sp_allow_share_invoice",      label: "Allow Share Invoice",          type: "toggle", default: true },
  ]},
  { title: "Payment", fields: [
    { key: "sp_allow_change_payment_method", label: "Allow Change Payment Method", type: "toggle", default: true },
    { key: "sp_allow_mark_paid",          label: "Allow Mark Invoice as Paid",   type: "toggle", default: true },
    { key: "sp_allow_mark_due",           label: "Allow Mark Invoice as Due",    type: "toggle", default: true },
  ]},
  { title: "Financial", fields: [
    { key: "sp_view_cost_price",          label: "Allow View Cost Price",        type: "toggle", default: false },
    { key: "sp_view_profit",              label: "Allow View Profit",            type: "toggle", default: false },
    { key: "sp_view_margin",              label: "Allow View Margin",            type: "toggle", default: false },
  ]},
  { title: "Advanced", fields: [
    { key: "sp_allow_offline_sales",      label: "Allow Offline Sales",          type: "toggle", default: false },
    { key: "sp_allow_change_vat",         label: "Allow Change Tax / VAT",       type: "toggle", default: false },
    { key: "sp_allow_manual_charges",     label: "Allow Apply Manual Charges",   type: "toggle", default: false },
    { key: "sp_allow_manual_shipping",    label: "Allow Apply Manual Shipping Cost", type: "toggle", default: false },
  ]},
  { title: "Personal Business", fields: [
    { key: "sp_allow_personal_business",       label: "Allow Personal Product Business", hint: "Master switch. OFF hides all Personal Product options.", type: "toggle", default: false },
    { key: "sp_allow_personal_product_edit",   label: "Allow Personal Product Edit",     type: "toggle", default: true  },
    { key: "sp_allow_personal_product_delete", label: "Allow Personal Product Delete",   type: "toggle", default: false },
    { key: "sp_allow_personal_stock_update",   label: "Allow Personal Stock Update",     type: "toggle", default: true  },
    { key: "sp_allow_admin_monitoring",        label: "Allow Admin Monitoring",          hint: "Admins can view this salesman's personal business reports.", type: "toggle", default: true },
    { key: "sp_allow_personal_report_export",  label: "Allow Personal Report Export",    type: "toggle", default: true  },
  ]},
];

export const SALES_PERMISSION_DEFAULTS: Record<string, any> = Object.fromEntries(
  SALES_PERMISSION_GROUPS.flatMap((g) => g.fields.map((f) => [f.key, f.default])),
);

export type SalesPermissionKey = keyof typeof SALES_PERMISSION_DEFAULTS;

export function mergeSalesPermissions(settings: Record<string, any> | null | undefined) {
  const out: Record<string, any> = { ...SALES_PERMISSION_DEFAULTS };
  if (settings) for (const k of Object.keys(SALES_PERMISSION_DEFAULTS)) {
    if (settings[k] !== undefined) out[k] = settings[k];
  }
  return out;
}
