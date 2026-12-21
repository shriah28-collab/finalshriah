-- Ahsan Account: optional Shop or Employee per entry. Category stays optional and independent.
-- These links are labels only: shop and employee balances are never changed by this page.

alter table public.ahsan_account_entries
  add column if not exists shop_id uuid references public.shops(id) on delete set null,
  add column if not exists employee_id uuid references public.employees(id) on delete set null;

alter table public.ahsan_account_entries
  add constraint ahsan_account_one_party check (not (shop_id is not null and employee_id is not null));

alter table public.ahsan_account_entries alter column category drop not null;

create index if not exists ahsan_account_entries_shop_idx on public.ahsan_account_entries (shop_id) where shop_id is not null;
create index if not exists ahsan_account_entries_employee_idx on public.ahsan_account_entries (employee_id) where employee_id is not null;
