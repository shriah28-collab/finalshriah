-- The two product views are owned by postgres and auto-updatable, so write grants on them bypassed RLS (audit CRIT-01).
revoke insert, update, delete, truncate, references, trigger on public.shop_products_public, public.shop_products_safe from public, anon, authenticated;
