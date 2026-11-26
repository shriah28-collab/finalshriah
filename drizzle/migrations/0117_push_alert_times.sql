-- Alert times are configurable (Notification Center). One cron job ticks every 5 minutes.
ALTER TABLE public.push_settings
  ADD COLUMN IF NOT EXISTS alert_times jsonb NOT NULL DEFAULT '{"Closing Pending":"23:00","Daily Summary":"22:30","Document Expiry":"08:00","No Entry":"14:00"}'::jsonb,
  ADD COLUMN IF NOT EXISTS alert_last jsonb NOT NULL DEFAULT '{}'::jsonb;
-- push_alert_tick() runs each alert once per day when its configured Saudi time has passed (within 3 hours).
-- cron: select cron.schedule('push-alert-tick','*/5 * * * *','select public.push_alert_tick()');
