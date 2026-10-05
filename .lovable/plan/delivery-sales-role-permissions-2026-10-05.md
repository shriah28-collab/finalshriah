# Delivery & Sales — Role Permissions

Add 16 permission settings for the Delivery & Sales role. They are saved in the database, apply to every Delivery & Sales user, and are enforced both on screen and by the database, so they can't be bypassed.

## What the admin sees

A new **Delivery & Sales** card under Settings → Roles & Permissions with:

- Toggles: Sale Price Change, Negative Stock Sale, Credit/Due Sale, Customer Creation, Customer Edit, Invoice Edit, Invoice Delete, Backdated Sale, Sales Return, Return Without Invoice, Free Products, View Purchase Rate, View Other Salesperson Sales, Expense, Due Collection
- Number field: Maximum Discount (%), from 0 to 100
- A Save button. Every change is recorded in the activity log with who changed it and the old and new values.

Default values are the safe ones: everything is OFF except Customer Creation and Due Collection, and Maximum Discount is 0%. The settings never apply to Admins or Managers.

## How each setting is enforced

| Setting | On screen | In the database |
|---|---|---|
| Price change | Price box is read-only | Rejects a line price that differs from the product's selling price |
| Max discount | Shows an error before saving | Rejects line or invoice discounts above the limit |
| Negative stock | Blocks adding more than is in stock | Rejects a sale that would push stock below zero |
| Credit/Due sale | Hides the Due/Partial payment options | Rejects a sale where paid is less than the total |
| Customer create/edit | Hides the add and edit buttons | Rules on the customer tables |
| Invoice edit/delete | Hides the edit and delete actions | Rejects updates and deletes |
| Backdated sale | Date picker can't go before today | Rejects any sale date before today |
| Sales return / without invoice | Hides the return option or the "no invoice" mode | Checked inside the existing return process |
| Free products | Blocks a price of 0 and the free-item option | Rejects lines priced at 0 |
| Purchase rate | Hides cost and profit columns | Not shown in the app's views |
| Other salesperson sales | Shows only the user's own sales | Rules allow reading only rows the user created |
| Expense | Hides the expense entry | Rejects new expense rows |
| Due collection | Hides the collect-payment action | Rejects new payment and collection rows |

The existing rules stay as they are: no withdraw entries, no editing records older than today, and no hard deletes.

## Technical details

- **Storage:** a new `app_settings` key `sales_delivery_permissions` (JSONB). It fits the project's existing settings pattern and keeps the role-wide settings in one row.
- **Shared definitions:** `src/lib/sales-delivery-permissions.ts` lists every key with its default and a `merge()` helper, similar to `sales-permissions.ts`.
- **Frontend:** a `useSalesDeliveryPermissions()` hook exposes `can(key)`, `maxDiscount` and `enforce()`. It returns all-true for anyone who isn't Delivery & Sales and refreshes live when the settings row changes.
- **Database:** a security-definer function `sd_perm(key text) returns jsonb` reads the settings. The existing `enforce_sales_delivery_limits()` trigger is extended with checks for each table (sales, sale items, payments, customers, expenses, `process_sales_return`). The trigger is attached to the tables the Wholesale screen writes to (`warehouse_ledger`, `shop_sales`, `pos_customers`, `pos_payments`, `employee_expenses`, sales returns). RLS SELECT on sales tables gets the condition `created_by = auth.uid() OR sd_perm('view_other_sales')`.
- **Write access:** only admins can write the settings row, through the existing admin RLS on `app_settings`.
- **Audit:** settings changes are logged to `entity_history`, and blocked actions to `entry_warning_log`.
- **UI wiring:** in the Wholesale screen (`store-admin.tsx`) and the sale, customer, return and expense dialogs it uses, action buttons are gated with `can()`. The frozen invoice and print files are not touched.
- **Testing:** use a Delivery & Sales test account, switch each toggle off and on, and try the action both in the app and as a direct database request.

## Order of work

1. Database migration: settings row, helper function, triggers and RLS changes
2. Shared definitions and the hook
3. Settings card
4. Gating the Wholesale screen and its dialogs
5. Checks with a test account
