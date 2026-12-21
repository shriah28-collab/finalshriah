-- Ahsan Account: owner's own income/expense ledger (admins only).
-- Separate from company_transactions: no Cashier access, no Google Sheets sync, no month lock.

create table if not exists public.ahsan_account_entries (
  id uuid primary key default gen_random_uuid(),
  txn_date date not null,
  txn_type text not null check (txn_type in ('income', 'expense')),
  category text not null,
  amount numeric(14,2) not null check (amount > 0),
  notes text,
  attachment_url text,
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  deleted_by uuid,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists ahsan_account_entries_active_date_idx
  on public.ahsan_account_entries (txn_date desc) where is_deleted = false;

create table if not exists public.ahsan_account_openings (
  month date primary key,
  amount numeric(14,2) not null default 0,
  updated_by uuid default auth.uid(),
  updated_at timestamptz not null default now()
);

alter table public.ahsan_account_entries enable row level security;
alter table public.ahsan_account_openings enable row level security;

revoke all on public.ahsan_account_entries from anon;
revoke all on public.ahsan_account_openings from anon;
grant select, insert, update on public.ahsan_account_entries to authenticated;
grant select, insert, update on public.ahsan_account_openings to authenticated;

create policy "ahsan admin entries" on public.ahsan_account_entries
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));

create policy "ahsan admin openings" on public.ahsan_account_openings
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));
