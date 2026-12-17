-- Price Compare carton / piece (owner's request 17 Dec 2026).
-- Each price keeps the unit it was entered in; a product knows how many pieces are in one carton.
-- Old prices are cartons.
alter table public.price_compare_products add column if not exists pcs_per_ctn integer check (pcs_per_ctn is null or pcs_per_ctn > 0);
alter table public.price_compare_products add column if not exists sale_price_unit text not null default 'ctn' check (sale_price_unit in ('ctn','pc'));
alter table public.price_compare_records add column if not exists price_unit text not null default 'ctn' check (price_unit in ('ctn','pc'));
