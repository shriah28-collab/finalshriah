-- Ahsan Account v3: saved cash counts + edit history for entries (additive only)

create table if not exists public.ahsan_cash_counts (
  id uuid primary key default gen_random_uuid(),
  amount numeric(14,2) not null check (amount >= 0),
  breakdown jsonb not null default '{}'::jsonb,
  counted_at timestamptz not null default now(),
  counted_by uuid default auth.uid()
);
create index if not exists ahsan_cash_counts_time_idx on public.ahsan_cash_counts (counted_at desc);

alter table public.ahsan_cash_counts enable row level security;
revoke all on public.ahsan_cash_counts from anon;
grant select, insert on public.ahsan_cash_counts to authenticated;

drop policy if exists "ahsan admin cash counts" on public.ahsan_cash_counts;
create policy "ahsan admin cash counts" on public.ahsan_cash_counts
  for all to authenticated
  using (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'))
  with check (public.has_role(auth.uid(), 'admin') or public.has_role(auth.uid(), 'super_admin'));

-- History: updates use the shared logger; creation gets its own snapshot (includes txn_type).
create or replace function public.log_ahsan_entry_creation()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare
  v_new jsonb := to_jsonb(NEW);
  v_snap jsonb := '{}'::jsonb;
  k text;
begin
  foreach k in array array['txn_date','txn_type','category','amount','shop_id','employee_id','notes'] loop
    if (v_new->k) is not null and (v_new->>k) is not null and (v_new->>k) <> '' then
      v_snap := v_snap || jsonb_build_object(k, jsonb_build_object('from', null, 'to', v_new->k));
    end if;
  end loop;
  insert into public.entity_history (entity_type, entity_id, action, changes, changed_by)
  values (TG_TABLE_NAME, NEW.id, 'create', v_snap, auth.uid());
  return NEW;
end $$;

drop trigger if exists trg_log_create_ahsan_entries on public.ahsan_account_entries;
create trigger trg_log_create_ahsan_entries after insert on public.ahsan_account_entries
  for each row execute function public.log_ahsan_entry_creation();

drop trigger if exists trg_log_ahsan_entries on public.ahsan_account_entries;
create trigger trg_log_ahsan_entries after update on public.ahsan_account_entries
  for each row execute function public.log_entity_changes();
