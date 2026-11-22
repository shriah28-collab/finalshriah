-- Security hardening applied after migration (run once on a fresh database).
-- These functions are only ever called from the server with the service-role key.
REVOKE ALL ON FUNCTION public.set_erp_user_password(uuid,text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_erp_login(text,text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.bump_failed_login(text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.find_login_email(text) FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.archive_all_previous_day() FROM public, anon, authenticated;
REVOKE ALL ON FUNCTION public.start_stock_count_session(uuid) FROM public, anon;
REVOKE ALL ON FUNCTION public.refresh_stock_count_progress(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.set_erp_user_password(uuid,text), public.verify_erp_login(text,text), public.bump_failed_login(text), public.find_login_email(text), public.archive_all_previous_day() TO service_role;
GRANT EXECUTE ON FUNCTION public.start_stock_count_session(uuid), public.refresh_stock_count_progress(uuid) TO authenticated, service_role;
