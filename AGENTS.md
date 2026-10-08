# Project rules

- Permission-denied feedback goes through `showPermissionWarning` / `showActionError` in `src/lib/permission-warning.tsx` — one consistent top-of-screen warning and friendly mapping of database permission errors.
- Delivery & Sales settings live in the single `app_settings` row (id = 1); `ensure_app_settings()` creates it if missing — keeps one source of truth with no duplicates.
- Free quantity is stored as `free_qty` inside each `shop_sales.items` entry: `qty` is the full stock-out quantity and only `qty - free_qty` is chargeable — stock triggers stay unchanged.
- Wholesale expenses live in `wholesale_expenses` and are mirrored into `transactions` (source `wholesale_expense`) by trigger — so cash/bank balances and reports include them without client-side double entry.
- All client product reads use the `shop_products_safe` view (purchase_price nulled unless `can_view_cost()`); writes still target `shop_products` — direct table reads are blocked for users who may not see cost.

- ZATCA documents (invoices, credit and debit notes) live in zatca_invoices: number/UUID/ICV are assigned by DB trigger, content is immutable, hash/QR are write-once, money is integer halalas; XML, signing and FATOORA calls run only in src/lib/zatca/zatca.functions.ts (private key in zatca_egs_secrets, service role only); A4 renders the stored record (legal data/amounts) with live presentation from shared settings, and the 88mm option is the existing 80mm by AM — no separate 88mm ZATCA layout.

- Shared invoice settings (business profile in zatca_seller_profile, presentation/default format/balance/columns in invoice_settings id=1) are read only via src/lib/invoice-shared-settings.ts by both A4 and 80mm by AM; generic Invoice actions use getDefaultInvoiceFormat/openDefaultInvoiceForSale; both renderers take money only from computeFromSale — one source of truth, no renderer-specific math. Edit rights: can_manage_invoice_settings() (admin or page grant 'invoice-settings').

- Rules By Ahsan is dynamic roles with per-assignment scope: rba_roles + rba_role_permissions (keys from src/lib/rba/registry.ts) say WHAT; rba_user_roles + rba_role_shop_scope/rba_role_cashier_scope say WHERE; a non-admin with an active assignment is controlled (default deny, union of active roles, scope checked per assignment) via rba_controlled/rba_has/rba_has_scoped/rba_entry_ok, user_can_access_shop, vault_can and pc_can_access — role names never drive logic and the legacy user_roles system stays untouched. rba_user_permissions/rba_user_shops/rba_user_settings.enabled are deprecated.
- Employee login accounts are created/linked/reset/disabled only via src/lib/employee-login.functions.ts (admin-checked, ERP password RPC, audit to rba_audit_logs + entity_history); access still comes solely from Rules By Ahsan roles on the linked user — no second permission system.

- Employee directory and detail routes reuse EmployeeProfile and presentation-only helpers; retain employee_entries totals and employee-wallet calculation sources so layout changes never create alternate financial logic.
- In-app help: tooltips use `FeatureHint` ids from src/lib/feature-hints.ts; header Feature Guides come from src/lib/page-guides/* keyed by route id and may reference hint ids — one documentation source, never changes feature behavior.
