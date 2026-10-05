
# Salesman Personal Business — Implementation Plan

Extends the Salesman module with a second, isolated inventory source ("personal") that can be sold in the same invoice as Warehouse stock. No existing table, RPC, trigger, page, or UI flow is modified in behavior — only additive.

## 1. Database (new migration)

New tables (all with GRANTs + RLS, salesman-owned):

- `salesman_personal_products`
  - `salesman_id`, `name`, `category`, `brand`, `unit`, `barcode?`, `image_url?`,
    `purchase_price` (NOT NULL), `selling_price`, `opening_stock`,
    `supplier?`, `expiry_date?`, `notes?`, `is_active`, `is_deleted`
- `salesman_personal_stock_movements`
  - `salesman_id`, `product_id`, `type` (`opening|add|sale|damage|adjustment|return`),
    `qty` (+/-), `unit_cost`, `ref_type?`, `ref_id?`, `note?`, `created_by`
- `salesman_personal_sale_lines` (audit-only mirror; the invoice itself stays in `salesman_sales`)
  - `sale_id` → `salesman_sales.id`, `salesman_id`, `product_id`, `name`,
    `qty`, `price`, `purchase_price`, `revenue`, `cost`, `profit`

Enum extension (future-ready):
- `product_source` text CHECK in (`warehouse`,`personal`) with room to add more (no enum type, keep as text + check for easy extension).

New column added additively:
- `salesman_sale_items` JSON items already store arbitrary shape — we add a `source: 'warehouse'|'personal'` and `personal_product_id?` field inside each line at write-time. No schema change to `salesman_sales` needed.

New trigger `apply_personal_sale_stock`:
- Fires AFTER INSERT on `salesman_sales`. For each item where `source='personal'`, insert a `sale` movement (negative qty) into `salesman_personal_stock_movements` and a row in `salesman_personal_sale_lines`. Warehouse items are ignored (existing FIFO trigger already handles them — unchanged).
- AFTER UPDATE with `is_deleted=true` OR `status='cancelled'`: reverse via a `return` movement and delete audit rows. No touching of existing FIFO code.

New view `salesman_personal_stock_view`:
- `salesman_id, product_id, current_stock = SUM(qty)` from movements.

## 2. Permissions

Extend `SALES_PERMISSION_DEFAULTS` in `src/lib/sales-permissions.ts`:
- `allow_personal_business`
- `allow_personal_product_edit`
- `allow_personal_product_delete`
- `allow_personal_stock_update`
- `allow_personal_report_export`
- `allow_admin_monitoring` (admin-side toggle for visibility)

Admin toggles UI: append a "Personal Business" group to the existing Salesman Permissions section — no redesign.

## 3. Salesman UI (new pages only, no existing UI touched)

- `src/routes/_app/salesman.personal-products.tsx` — list + create/edit/delete dialog + image upload + stock update dialog (add/damage/adjustment).
- Sidebar entry "Personal Products" added (only when `allow_personal_business` true). Bottom nav untouched.
- Dashboard: new card "Personal Business" appended in `salesman.index.tsx` (additive block only; existing cards untouched) showing products / investment / sales / profit / current stock via a new `usePersonalStats` hook.

### Sale screen extension
- Product picker in existing Salesman Sale composes results from warehouse stock + personal products list (concat with a `source` tag).
- Each cart row already renders name/qty/price; add a tiny `<Badge>` "Personal" / "Warehouse" only. No layout change.
- On submit, each item carries `source` and `personal_product_id` in JSON — invoice HTML unchanged.

## 4. Admin UI (additive)

- `salesman-management.$salesmanId.tsx`: add a new tab "Personal Business" alongside existing Warehouse Business tab. Contains:
  - Cards: Total Products, Current Stock, Investment, Sales, Profit, Invoices
  - Sub-sections: Products, Inventory, Sales, Profit, Customer-wise, Invoice-wise, Product-wise Profit, Daily/Monthly/Custom
  - Export: PDF / Excel / CSV / Print via existing helpers (`business-export-center` patterns) — new file `src/lib/personal-business-export.ts`.

## 5. Data source of truth

- `src/lib/personal-stats.ts` — new hook `usePersonalStats(salesmanId, range?)` mirroring `useSalesmanStats` shape but for personal ledger only. Existing `useSalesmanStats` is NOT modified.

## 6. Files to create

```
supabase migration              (new tables + trigger + view + RLS + grants)
src/lib/personal-business.ts    (types + CRUD helpers)
src/lib/personal-stats.ts       (stats hook)
src/lib/personal-business-export.ts
src/routes/_app/salesman.personal-products.tsx
src/components/personal-product-picker.tsx  (used by Sale screen)
src/components/admin-personal-business-tab.tsx
```

## 7. Files to extend (append-only)

```
src/lib/sales-permissions.ts             (add 6 keys + defaults=false)
src/routes/_app/salesman.tsx             (sidebar link, gated)
src/routes/_app/salesman.index.tsx       (append Personal Business card)
src/routes/_app/salesman.sales.tsx       (merge personal products into picker; add source badge; write source into items)
src/routes/_app/salesman-management.$salesmanId.tsx  (add new tab)
Admin Salesman Permissions UI            (add new toggles group)
```

## 8. Guarantees

- No changes to: warehouse tables, `stock_transfers`, `salesman_stock*`, FIFO triggers, Wholesale, Warehouse Settlement formula, invoice HTML/PDF, existing dashboards, POS.
- Warehouse-source items in a sale flow through the existing FIFO trigger untouched. Personal-source items are filtered out inside the new personal trigger only.
- All new tables default `is_deleted=false`, are salesman-scoped by RLS (`auth.uid() = salesman_id` for salesman; admin via `has_role`).

## 9. Rollout order

1. Migration (approval required)
2. Permissions + helpers + hook
3. Salesman Personal Products page + sidebar link
4. Sale screen picker extension + source badge
5. Admin tab + reports/export
6. Dashboard Personal Business card

Ready to proceed on approval.
