# Delivery & Sales — Polish and new features

This builds on the permission system that already works. Nothing that works today gets removed. All the database checks stay in place. This is a big request, so it's split into 5 phases that get built and tested one at a time, in this order.

## Phase 1 — Clear permission warnings and settings info (quick win)
- One shared "Permission Required" warning that shows at the **top** of the screen. It has a warning icon, a close button and closes by itself after about 5 seconds, and works well on phones.
- One central list of the messages, such as "Sale Price Change Not Allowed" and "Invoice Edit Not Allowed". Technical errors from the database (for example "policy violation") are turned into these friendly messages.
- Locked actions stay visible. Tapping them shows the warning instead of doing nothing. This covers sale price, customer edit, invoice edit, invoice delete, backdated date, sales return, free products, expense and discount.
- Settings → Delivery & Sales: an ⓘ icon next to every setting, with the explanation you gave. On a computer it opens on hover or click; on a phone it opens on tap. Rows are tidied as "Name ⓘ … toggle", and Maximum Discount becomes "[ 10 ] %".

## Phase 2 — Review Cart discount and totals
- A clear Discount (%) field in Review Cart that shows "Maximum allowed: X%". At 0% the field is locked and tapping it shows the warning.
- The database checks the **true combined discount** (item discounts plus invoice discount) against the limit. This also closes the gap where a price drop could slip through when price change is off.
- The totals area shows Subtotal, Discount, Free value, Payable, Paid, Due and Grand Total.

## Phase 3 — Free quantity
- Each Review Cart item gets a "Free Qty [-] n [+]" control. Paid Qty = Qty − Free, and a "2 FREE" badge appears.
- Each sale item gets a `free_qty` value (stored inside the existing sale item data, so no table rebuild). The full quantity comes out of stock. Only the paid quantity counts toward the total, the due amount and revenue.
- The database rejects free quantity when Free Products is off. It also rejects fake free items: a 0 price, or a 100% discount beyond the limit.
- Invoice details and reports show Qty / Free / Chargeable. Locked invoice and print files are not edited; free quantity shows up in them only through the quantity and amount they already print.
- Sales returns count returned units as paid units first and free units last. Returned free units restore stock but give no money back.

## Phase 4 — Wholesale Expenses
- A new **Wholesale → Expenses** page with a list, filters (today, date range, category, user), totals by category and by user, and an Add Expense form. The form has date, category, amount, payment method, note and voucher number.
- New tables `wholesale_expenses` and `wholesale_expense_categories`, filled with the default categories: Fuel, Delivery, Transport, Loading/Unloading, Vehicle, Food/Allowance, Maintenance and Other. They are kept separate from employee and salesman expenses.
- Each expense goes into the existing money records, so it lowers the cash or bank balance. It also appears as a separate "Wholesale Expenses" line in the Wholesale figures: Net after Expense = Revenue − Expenses. Revenue itself is not changed.
- Allow Expense is enforced by the database. Every create, edit and delete is recorded in the Activity Log.

## Phase 5 — Strict purchase-rate privacy
- When View Purchase Rate is off, cost fields are **not sent** to that user's device at all, not just hidden on screen. This covers `purchase_price`, cost and average cost on products, stock, sale costs and price compare.
- How: restricted users read products through a protected version that leaves out the cost. The database blocks them from reading cost directly. Profit figures are worked out in the database.
- This touches about 37 screens. It goes last because it needs the most testing to make sure nothing breaks for admins.

## Technical details
- Warning helper: `showPermissionWarning(key|{title,message})` in `src/lib/permission-warning.tsx`, plus `SD_MESSAGES` and `SD_INFO` in `sales-delivery-permissions.ts`. It uses the sonner toaster with `position="top-center"` and a custom warning look built from design tokens.
- The `sd_enforce_permissions()` trigger gets: the combined discount check, `free_qty` checks (0 ≤ free ≤ qty, and only allowed when the setting is on), and paid quantity used in the total. The FIFO and stock triggers keep using the full quantity.
- `process_sales_return` is updated to split returned units into paid and free.
- `wholesale_expenses` gets GRANTs, RLS (admins see everything, others see their own rows, inserts need `sd_can('allow_expense')` for restricted users), a sync trigger into `transactions`, and history logging.
- Purchase-rate privacy uses a `security_invoker` view or RPC without cost columns for restricted users, plus RLS/column checks. The details are decided once the 37 screens have been checked.
- Admins, super admins and managers stay unrestricted. The shared live-update connection and the settings record fix stay as they are.

## Testing
After each phase: sign in as a Delivery & Sales test user, switch each related setting off and on, and try the action both in the app and as a direct database request.
