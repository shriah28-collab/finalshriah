-- Ahsan Account: manual categories (admins only). Entries keep their category text,
-- so deleting a category (is_active = false) never changes old entries.

create table if not exists public.ahsan_account_categories (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('income', 'expense')),
  name text not null,
  is_active boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  unique (kind, name)
);

alter table public.ahsan_account_categories enable row level security;
revoke all on public.ahsan_account_categories from anon;
grant select, insert, update on public.ahsan_account_categories to authenticated;

create policy "ahsan admin categories" on public.ahsan_account_categories
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));

insert into public.ahsan_account_categories (kind, name) values
  ('income', 'Rent Income'), ('income', 'Commission'), ('income', 'Rebate'), ('income', 'Other'),
  ('expense', 'Vehicle Expense'), ('expense', 'Office Expense'), ('expense', 'Internet Bill'),
  ('expense', 'Government Fee'), ('expense', 'Salary'), ('expense', 'Maintenance'), ('expense', 'Other')
on conflict (kind, name) do nothing;
