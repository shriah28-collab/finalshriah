-- Price Compare → Import from Invoice
-- 1) Item code memory: supplier's printed item code / barcode → product (per company).
alter table public.price_compare_name_aliases add column if not exists item_code text;
create unique index if not exists price_compare_name_aliases_code_uq
  on public.price_compare_name_aliases (company_id, item_code) where item_code is not null;
-- 2) Corrections the owner made before saving (AI value → final value), used as examples for
--    the next scans of the same company and for the accuracy report.
create table if not exists public.price_compare_import_corrections (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.purchaser_companies(id) on delete cascade,
  field text not null check (field in ('name','price')),
  ai_value text,
  final_value text,
  line_text text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists pc_corr_company_idx on public.price_compare_import_corrections (company_id, created_at desc);
alter table public.price_compare_import_corrections enable row level security;
create policy "pc corr read" on public.price_compare_import_corrections for select to authenticated using (public.pc_can_access((select auth.uid() as uid)));
create policy "pc corr insert" on public.price_compare_import_corrections for insert to authenticated with check (public.pc_can_access((select auth.uid() as uid)));
create policy "pc corr delete" on public.price_compare_import_corrections for delete to authenticated
  using (public.has_role((select auth.uid() as uid), 'admin'::public.app_role) or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));
grant select, insert, delete on public.price_compare_import_corrections to authenticated;
-- 3) Accuracy numbers per import.
alter table public.price_compare_imports add column if not exists lines_total int not null default 0;
alter table public.price_compare_imports add column if not exists lines_corrected int not null default 0;
