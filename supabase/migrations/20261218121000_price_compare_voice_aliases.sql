-- Price Compare voice search learns: what was heard (normalised) → which product the user then opened.
create table if not exists public.price_compare_voice_aliases (
  id uuid primary key default gen_random_uuid(),
  heard_key text not null check (char_length(heard_key) between 1 and 120),
  heard text,
  product_id uuid not null references public.price_compare_products(id) on delete cascade,
  hits int not null default 1,
  created_by uuid default auth.uid(),
  updated_at timestamptz not null default now(),
  unique (heard_key, product_id)
);
create index if not exists price_compare_voice_aliases_key on public.price_compare_voice_aliases (heard_key);
alter table public.price_compare_voice_aliases enable row level security;
drop policy if exists pcva_read on public.price_compare_voice_aliases;
create policy pcva_read on public.price_compare_voice_aliases for select to authenticated using (public.pc_can_access(auth.uid()));
drop policy if exists pcva_insert on public.price_compare_voice_aliases;
create policy pcva_insert on public.price_compare_voice_aliases for insert to authenticated with check (public.pc_can_access(auth.uid()));
drop policy if exists pcva_update on public.price_compare_voice_aliases;
create policy pcva_update on public.price_compare_voice_aliases for update to authenticated using (public.pc_can_access(auth.uid())) with check (public.pc_can_access(auth.uid()));
drop policy if exists pcva_delete on public.price_compare_voice_aliases;
create policy pcva_delete on public.price_compare_voice_aliases for delete to authenticated using (public.has_role(auth.uid(), 'admin'::app_role));

-- learn(): insert or count up, in one call. Key = lower case, punctuation → space, spaces collapsed (same as the app).
create or replace function public.pc_voice_learn(p_heard text, p_product uuid)
returns void language plpgsql security invoker set search_path = public as $$
declare k text := left(trim(regexp_replace(regexp_replace(lower(coalesce(p_heard,'')), '[.,!?।"''“”:;\-]+', ' ', 'g'), '\s+', ' ', 'g')), 120);
begin
  if k = '' then return; end if;
  insert into price_compare_voice_aliases (heard_key, heard, product_id)
  values (k, left(p_heard, 200), p_product)
  on conflict (heard_key, product_id) do update set hits = price_compare_voice_aliases.hits + 1, updated_at = now();
end $$;
grant execute on function public.pc_voice_learn(text, uuid) to authenticated;
