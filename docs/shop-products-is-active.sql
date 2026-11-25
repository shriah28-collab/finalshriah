-- Applied 2026-11-25: Active/Inactive products (inactive hidden from default product search).
alter table public.shop_products add column if not exists is_active boolean not null default true;
-- shop_products_safe view recreated with is_active appended as the last column.
