-- These SECURITY DEFINER functions write. They were executable by PUBLIC, so the read-only role studio_reader could call them.
-- anon, authenticated and service_role already have their own grant and keep it.
revoke execute on function public.cancel_public_shop_order(uuid, text) from public;
revoke execute on function public.create_public_shop_order(text, text, text, text, jsonb, numeric) from public;
revoke execute on function public.update_public_shop_order(uuid, text, jsonb, numeric, text) from public;
revoke execute on function public.shop_ad_track(uuid, text) from public;
