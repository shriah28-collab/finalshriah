# Project rules

- Permission-denied feedback goes through `showPermissionWarning` / `showActionError` in `src/lib/permission-warning.tsx` — one consistent top-of-screen warning and friendly mapping of database permission errors.
- Delivery & Sales settings live in the single `app_settings` row (id = 1); `ensure_app_settings()` creates it if missing — keeps one source of truth with no duplicates.
- Free quantity is stored as `free_qty` inside each `shop_sales.items` entry: `qty` is the full stock-out quantity and only `qty - free_qty` is chargeable — stock triggers stay unchanged.
- Wholesale expenses live in `wholesale_expenses` and are mirrored into `transactions` (source `wholesale_expense`) by trigger — so cash/bank balances and reports include them without client-side double entry.
- All client product reads use the `shop_products_safe` view (purchase_price nulled unless `can_view_cost()`); writes still target `shop_products` — direct table reads are blocked for users who may not see cost.

- ZATCA invoices live in zatca_invoices (immutable via trigger, one per sale) with money stored in integer halalas; A4 and 88mm layouts only render the stored record — never recalculate.
