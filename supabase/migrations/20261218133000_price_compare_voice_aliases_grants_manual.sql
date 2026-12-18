-- Voice learning: table privileges were missing (RLS alone is not enough) → nothing was saved before this.
grant select, insert, update, delete on public.price_compare_voice_aliases to authenticated;
-- Owner-taught phrases ("Voice names" in Matching Rules) are manual = true.
alter table public.price_compare_voice_aliases add column if not exists manual boolean not null default false;
-- Owner's examples (18 Dec): kudrat = Code Red, merai kolar halib = Almarai Banana Milk, betty cooker = Betty Crocker.
insert into public.price_compare_voice_aliases (heard_key, heard, product_id, hits, manual)
select v.k, v.k, p.id, 100, true
from (values ('kudrat','CODE RED 250ML'),('kudrot','CODE RED 250ML'),('কুদরত','CODE RED 250ML'),
             ('merai kolar halib','Almarai Banana Milk 125ml'),('মেরাই কলার হালিব','Almarai Banana Milk 125ml'),
             ('betty cooker','BETTY CROCKER MILK CHOCO'),('cooker','BETTY CROCKER MILK CHOCO'),('বেটি কুকার','BETTY CROCKER MILK CHOCO')) v(k, n)
join public.price_compare_products p on p.name = v.n
on conflict (heard_key, product_id) do update set manual = true, hits = greatest(price_compare_voice_aliases.hits, 100);
