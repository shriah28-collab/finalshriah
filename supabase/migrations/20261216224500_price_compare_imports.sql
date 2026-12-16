-- Price Compare → Import from Invoice: one row per saved import (history + duplicate-invoice warning).
create table if not exists public.price_compare_imports (
  id uuid primary key default gen_random_uuid(),
  company_id uuid references public.purchaser_companies(id) on delete set null,
  company_name text,
  invoice_no text,
  invoice_date date,
  total numeric,
  lines_saved int not null default 0,
  lines_skipped int not null default 0,
  attachment_url text,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists price_compare_imports_inv_idx on public.price_compare_imports (company_id, invoice_no);
create index if not exists price_compare_imports_created_idx on public.price_compare_imports (created_at desc);

alter table public.price_compare_imports enable row level security;
create policy "pc imports read" on public.price_compare_imports
  for select to authenticated using (public.pc_can_access((select auth.uid() as uid)));
create policy "pc imports insert" on public.price_compare_imports
  for insert to authenticated with check (public.pc_can_access((select auth.uid() as uid)) and created_by = (select auth.uid()));
create policy "pc imports delete" on public.price_compare_imports
  for delete to authenticated
  using (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
      or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));
grant select, insert, delete on public.price_compare_imports to authenticated;
