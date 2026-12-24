-- Company Vault redesign: private notes, several files per entry, per-item reminders.

create or replace function public.vault_files_ok(_files jsonb, _prefix text)
returns boolean language sql immutable set search_path to 'public' as $$
  select jsonb_typeof(_files) = 'array' and jsonb_array_length(_files) <= 20
    and not exists (select 1 from jsonb_array_elements(_files) f where coalesce(f->>'path','') not like _prefix || '%');
$$;

alter table public.vault_documents add column if not exists remind_time time;
alter table public.vault_document_versions add column if not exists extra_files jsonb not null default '[]'::jsonb;
alter table public.vault_transactions add column if not exists extra_files jsonb not null default '[]'::jsonb;
alter table public.vault_document_versions add constraint vault_ver_extra_ok check (public.vault_files_ok(extra_files, 'docs/' || document_id::text || '/'));
alter table public.vault_transactions add constraint vault_txn_extra_ok check (public.vault_files_ok(extra_files, 'receipts/'));

create table public.vault_notes (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops(id),
  title text not null check (length(btrim(title)) > 0),
  body text,
  pinned boolean not null default false,
  remind_date date,
  remind_days integer[] not null default '{1,0}',
  remind_time time not null default '09:00',
  is_done boolean not null default false,
  files jsonb not null default '[]'::jsonb,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  is_deleted boolean not null default false,
  deleted_at timestamptz,
  deleted_by uuid,
  constraint vault_note_files_ok check (public.vault_files_ok(files, 'notes/' || created_by::text || '/'))
);
create index vault_notes_owner_idx on public.vault_notes (created_by);
create index vault_notes_shop_idx on public.vault_notes (shop_id);
alter table public.vault_notes enable row level security;
revoke all on public.vault_notes from anon, authenticated;
grant select, insert, update on public.vault_notes to authenticated;
-- A note is private: only its writer and admins.
create policy "vault note read" on public.vault_notes for select to authenticated
  using (public.vault_can('view') and (created_by = (select auth.uid()) or public.vault_is_admin()));
create policy "vault note insert" on public.vault_notes for insert to authenticated
  with check (public.vault_can('view') and created_by = (select auth.uid()));
create policy "vault note update" on public.vault_notes for update to authenticated
  using (public.vault_can('view') and (created_by = (select auth.uid()) or public.vault_is_admin()))
  with check (public.vault_can('view') and (created_by = (select auth.uid()) or public.vault_is_admin()));

create policy "vault note files upload" on storage.objects for insert to authenticated
  with check (bucket_id = 'company-vault' and name like 'notes/' || (select auth.uid())::text || '/%' and public.vault_can('view'));
create policy "vault note files private" on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'company-vault' or name not like 'notes/%' or split_part(name, '/', 2) = (select auth.uid())::text or public.vault_is_admin());
create policy "vault note files own folder" on storage.objects as restrictive for insert to authenticated
  with check (bucket_id <> 'company-vault' or name not like 'notes/%' or split_part(name, '/', 2) = (select auth.uid())::text);

alter policy "rba vault files read" on storage.objects using (
  bucket_id <> 'company-vault'
  or not public.rba_controlled(auth.uid())
  or name like 'notes/%'
  or exists (select 1 from public.vault_document_versions v
     where (v.file_path = objects.name or v.extra_files @> jsonb_build_array(jsonb_build_object('path', objects.name)))
       and public.vault_doc_visible(v.document_id))
  or exists (select 1 from public.vault_transactions t
     where (t.receipt_path = objects.name or t.extra_files @> jsonb_build_array(jsonb_build_object('path', objects.name)))
       and public.vault_can('view_transactions') and (t.document_id is null or public.vault_doc_visible(t.document_id)))
);

-- Extra pages of a document version (the first file stays in file_path).
create or replace function public.vault_set_version_files(_version uuid, _files jsonb)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v public.vault_document_versions;
begin
  select * into v from public.vault_document_versions where id = _version;
  if not found or not public.vault_doc_visible(v.document_id) then raise exception 'Not allowed'; end if;
  if not (public.vault_can('edit_documents') or (public.vault_can('add_documents') and v.created_by = auth.uid())) then
    raise exception 'You are not allowed to update documents';
  end if;
  update public.vault_document_versions set extra_files = _files where id = _version;
end $$;
revoke all on function public.vault_set_version_files(uuid, jsonb) from public, anon;
grant execute on function public.vault_set_version_files(uuid, jsonb) to authenticated;

-- Reminders (Saudi time), checked every 5 minutes; each one is sent once.
create table public.vault_reminder_log (
  item_id uuid not null, on_date date not null, due_date date not null, sent_at timestamptz not null default now(),
  primary key (item_id, on_date, due_date)
);
alter table public.vault_reminder_log enable row level security;
revoke all on public.vault_reminder_log from anon, authenticated;

create or replace function public.vault_remind_tick()
returns void language plpgsql security definer set search_path to 'public' as $$
declare nowl timestamp := now() at time zone 'Asia/Riyadh'; d date := (now() at time zone 'Asia/Riyadh')::date;
  s public.push_settings; def time; r record; n int; hit int;
begin
  select * into s from public.push_settings where id = 1;
  if not found or not s.enabled then return; end if;
  if s.alert_times->>'Document Expiry' ~ '^\d{2}:\d{2}$' then def := (s.alert_times->>'Document Expiry')::time; end if;

  for r in select id, name, expiry_date, reminder_days, custom_reminders, coalesce(remind_time, def) as at
             from public.vault_documents
            where not coalesce(is_deleted,false) and not coalesce(is_archived,false) and expiry_date is not null loop
    n := r.expiry_date - d;
    if r.at is null or nowl::time < r.at then continue; end if;
    if not (n = 0 or (n > 0 and n = any(r.reminder_days)) or d = any(r.custom_reminders)) then continue; end if;
    insert into public.vault_reminder_log(item_id, on_date, due_date) values (r.id, d, r.expiry_date) on conflict do nothing;
    get diagnostics hit = row_count;
    if hit = 0 then continue; end if;
    perform public.push_enqueue_t('Document Expiry','Created','⚠ '||r.name,
      case when n = 0 then 'Expires today' when n < 0 then 'Expired' else 'Expires in '||n||' days' end||' ('||r.expiry_date||')','/company-vault',null);
  end loop;

  for r in select v.id, v.title, v.body, v.remind_date, v.remind_days, v.created_by, sh.name as shop
             from public.vault_notes v left join public.shops sh on sh.id = v.shop_id
            where not v.is_deleted and not v.is_done and v.remind_date is not null and v.remind_date >= d and nowl::time >= v.remind_time loop
    n := r.remind_date - d;
    if not (n = any(r.remind_days)) then continue; end if;
    insert into public.vault_reminder_log(item_id, on_date, due_date) values (r.id, d, r.remind_date) on conflict do nothing;
    get diagnostics hit = row_count;
    if hit = 0 then continue; end if;
    perform public.push_enqueue_to(r.created_by, '🔔 '||r.title,
      concat_ws(' · ', case when n = 0 then 'Today' when n = 1 then 'Tomorrow' else 'In '||n||' days' end, r.remind_date::text, r.shop, nullif(left(r.body,120),'')),
      '/company-vault', null);
  end loop;
end $$;
revoke all on function public.vault_remind_tick() from public, anon, authenticated;

-- Document expiry alerts now come from vault_remind_tick (it follows each document's own reminder days).
create or replace function public.push_alert_doc_expiry()
returns void language sql security definer set search_path to 'public' as $$ select null::void $$;

select cron.schedule('vault-reminders', '*/5 * * * *', 'select public.vault_remind_tick()');
