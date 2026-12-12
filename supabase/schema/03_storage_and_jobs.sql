-- Storage buckets and scheduled jobs (pg_cron). Times are UTC.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('attachments', 'attachments', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('company-vault', 'company-vault', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('db-backups', 'db-backups', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('notification-attachments', 'notification-attachments', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('owner-snapshots', 'owner-snapshots', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('pt-company-documents', 'pt-company-documents', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('pt-invoice-attachments', 'pt-invoice-attachments', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('purchase-tax-verification', 'purchase-tax-verification', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('purchaser-invoices', 'purchaser-invoices', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('purchaser-verification', 'purchaser-verification', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('salesman-gallery', 'salesman-gallery', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('shop-logos', 'shop-logos', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('shop-product-images', 'shop-product-images', true, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('shop-visits', 'shop-visits', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('shop-visits-v2', 'shop-visits-v2', false, NULL, NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types) VALUES ('wa-invoices', 'wa-invoices', false, 10485760, '{image/png,application/pdf}'::text[]) ON CONFLICT (id) DO NOTHING;

SELECT cron.schedule('push-alert-tick', '*/5 * * * *', $$select public.push_alert_tick()$$);
SELECT cron.schedule('activity-log-retention', '30 0 * * *', $$select public.purge_activity_log()$$);
SELECT cron.schedule('backup-run', '5 0,12 * * *', $$select public.backup_dispatch()$$);
SELECT cron.schedule('backup-watchdog', '30 1,13 * * *', $$select public.backup_watchdog()$$);
SELECT cron.schedule('gs-month-watchdog', '0 3 * * *', $$select public.gs_month_watchdog()$$);

-- Vault: one secret is needed for encrypted password copies (erp_password_copies).
-- Create it by hand on a new project with the same name as on the old one; its value is NOT stored here.
