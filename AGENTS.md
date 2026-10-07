# Project rules

- Permission-denied feedback goes through `showPermissionWarning` / `showActionError` in `src/lib/permission-warning.tsx` — one consistent top-of-screen warning and friendly mapping of database permission errors.
- Delivery & Sales settings live in the single `app_settings` row (id = 1); `ensure_app_settings()` creates it if missing — keeps one source of truth with no duplicates.
- Free quantity is stored as `free_qty` inside each `shop_sales.items` entry: `qty` is the full stock-out quantity and only `qty - free_qty` is chargeable — stock triggers stay unchanged.
- Wholesale expenses live in `wholesale_expenses` and are mirrored into `transactions` (source `wholesale_expense`) by trigger — so cash/bank balances and reports include them without client-side double entry.
- All client product reads use the `shop_products_safe` view (purchase_price nulled unless `can_view_cost()`); writes still target `shop_products` — direct table reads are blocked for users who may not see cost.

- ZATCA documents (invoices, credit and debit notes) live in zatca_invoices: number/UUID/ICV are assigned by DB trigger, content is immutable, hash/QR are write-once, money is integer halalas; XML, signing and FATOORA calls run only in src/lib/zatca/zatca.functions.ts (private key in zatca_egs_secrets, service role only); A4 renders the stored record (legal data/amounts) with live presentation from shared settings, and the 88mm option is the existing 80mm by AM — no separate 88mm ZATCA layout.

- Shared invoice settings (business profile in zatca_seller_profile, presentation/default format/balance/columns in invoice_settings id=1) are read only via src/lib/invoice-shared-settings.ts by both A4 and 80mm by AM; generic Invoice actions use getDefaultInvoiceFormat/openDefaultInvoiceForSale; both renderers take money only from computeFromSale — one source of truth, no renderer-specific math. Edit rights: can_manage_invoice_settings() (admin or page grant 'invoice-settings').

- Rules By Ahsan is direct User → Permissions (no roles): rba_user_settings.enabled switches a non-admin user on, rba_user_shops holds assigned shops, rba_user_permissions holds allowed keys (default deny); database checks go through rba_controlled/rba_has/rba_shop_ok and user_can_access_shop — so it coexists with the untouched legacy user_roles system. rba_roles/rba_role_permissions/rba_user_roles are deprecated.
