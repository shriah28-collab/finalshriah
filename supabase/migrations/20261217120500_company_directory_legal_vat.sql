-- Company pickers search by Short Name, legal English name, Arabic name and VAT number (owner's request 17 Dec 2026).
drop function if exists public.company_directory(text, text);
create function public.company_directory(_q text default null, _field text default null)
returns table(id uuid, code text, name text, arabic_name text, is_active boolean, legal_name text, vat_number text)
language sql stable security definer set search_path to 'public' as $$
  select c.id, c.code, c.name, c.arabic_name, coalesce(c.is_active, true), c.legal_name, c.vat_number
  from purchaser_companies c
  where auth.uid() is not null
    and (coalesce(_q,'') = '' or case coalesce(_field,'')
      when 'code' then c.code ilike '%'||_q||'%'
      when 'name' then c.name ilike '%'||_q||'%' or c.legal_name ilike '%'||_q||'%'
      when 'arabic_name' then c.arabic_name ilike '%'||_q||'%'
      else c.code ilike '%'||_q||'%' or c.name ilike '%'||_q||'%' or c.legal_name ilike '%'||_q||'%'
        or c.arabic_name ilike '%'||_q||'%' or replace(c.vat_number,' ','') ilike '%'||replace(_q,' ','')||'%' end)
  order by coalesce(nullif(c.code,''), c.name)
  limit case when coalesce(_q,'') = '' then 2000 else 12 end;
$$;
revoke all on function public.company_directory(text, text) from public, anon;
grant execute on function public.company_directory(text, text) to authenticated;
