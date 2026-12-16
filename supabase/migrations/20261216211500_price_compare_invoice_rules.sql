-- 16_invoice_import_rules.sql
-- Price Compare → "Import from Invoice": per-company invoice layout rules.
-- One row per purchaser company: plain-English instructions (AI-drafted from a
-- sample invoice, editable by the owner) + the sample picture. Applied to every
-- later scan of that company's invoices.

create table if not exists public.price_compare_invoice_rules (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.purchaser_companies(id) on delete cascade,
  instructions text not null default '',
  sample_url text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (company_id)
);

alter table public.price_compare_invoice_rules enable row level security;

create policy "pc rules read" on public.price_compare_invoice_rules
  for select to authenticated
  using (public.pc_can_access((select auth.uid() as uid)));

create policy "pc rules insert" on public.price_compare_invoice_rules
  for insert to authenticated
  with check (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
             or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));

create policy "pc rules update" on public.price_compare_invoice_rules
  for update to authenticated
  using (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
        or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role))
  with check (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
            or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));

create policy "pc rules delete" on public.price_compare_invoice_rules
  for delete to authenticated
  using (public.has_role((select auth.uid() as uid), 'admin'::public.app_role)
        or public.has_role((select auth.uid() as uid), 'super_admin'::public.app_role));

drop trigger if exists pc_rules_updated_at on public.price_compare_invoice_rules;
create trigger pc_rules_updated_at
  before update on public.price_compare_invoice_rules
  for each row execute function public.update_updated_at_column();

grant select on public.price_compare_invoice_rules to authenticated;
grant insert, update, delete on public.price_compare_invoice_rules to authenticated;
