-- Price Compare → Import from Invoice
-- 1) Layout "fingerprint" saved with each company rule (VAT no., printed seller name,
--    item-table column headers) — used to warn when a scanned invoice doesn't look like
--    the taught sample.
-- 2) Name memory: invoice line name (per company) → existing Price Compare product, so the
--    next invoice from the same company lands on the right product automatically.
alter table public.price_compare_invoice_rules
  add column if not exists fingerprint jsonb;

create table if not exists public.price_compare_name_aliases (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.purchaser_companies(id) on delete cascade,
  invoice_name text not null,          -- normalized: lower-case, single spaces
  product_id uuid not null references public.price_compare_products(id) on delete cascade,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id, invoice_name)
);

alter table public.price_compare_name_aliases enable row level security;

create policy "pc alias read" on public.price_compare_name_aliases
  for select to authenticated using (public.pc_can_access((select auth.uid() as uid)));
create policy "pc alias insert" on public.price_compare_name_aliases
  for insert to authenticated with check (public.pc_can_access((select auth.uid() as uid)));
create policy "pc alias update" on public.price_compare_name_aliases
  for update to authenticated using (public.pc_can_access((select auth.uid() as uid)))
  with check (public.pc_can_access((select auth.uid() as uid)));
create policy "pc alias delete" on public.price_compare_name_aliases
  for delete to authenticated
  using (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
      or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));

drop trigger if exists pc_alias_updated_at on public.price_compare_name_aliases;
create trigger pc_alias_updated_at before update on public.price_compare_name_aliases
  for each row execute function public.update_updated_at_column();

grant select, insert, update, delete on public.price_compare_name_aliases to authenticated;
