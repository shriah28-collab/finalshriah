# Project rules

- Permission-denied feedback goes through `showPermissionWarning` / `showActionError` in `src/lib/permission-warning.tsx` — one consistent top-of-screen warning and friendly mapping of database permission errors.
- Delivery & Sales settings live in the single `app_settings` row (id = 1); `ensure_app_settings()` creates it if missing — keeps one source of truth with no duplicates.
- Free quantity is stored as `free_qty` inside each `shop_sales.items` entry: `qty` is the full stock-out quantity and only `qty - free_qty` is chargeable — stock triggers stay unchanged.
- Wholesale expenses live in `wholesale_expenses` and are mirrored into `transactions` (source `wholesale_expense`) by trigger — so cash/bank balances and reports include them without client-side double entry.
- All client product reads use the `shop_products_safe` view (purchase_price nulled unless `can_view_cost()`); writes still target `shop_products` — direct table reads are blocked for users who may not see cost.

- ZATCA documents (invoices, credit and debit notes) live in zatca_invoices: number/UUID/ICV are assigned by DB trigger, content is immutable, hash/QR are write-once, money is integer halalas; XML, signing and FATOORA calls run only in src/lib/zatca/zatca.functions.ts (private key in zatca_egs_secrets, service role only); A4 renders the stored record and the 88mm option reuses 80mm by AM unchanged — no separate 88mm ZATCA layout.
