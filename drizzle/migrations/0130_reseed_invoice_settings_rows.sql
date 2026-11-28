-- Invoice Settings page needs these single rows (id=1); they were missing so the page loaded forever.
INSERT INTO public.zatca_seller_profile (id) VALUES (1) ON CONFLICT DO NOTHING;
INSERT INTO public.zatca_egs (id) VALUES (1) ON CONFLICT DO NOTHING;
INSERT INTO public.invoice_settings (id) VALUES (1) ON CONFLICT DO NOTHING;
