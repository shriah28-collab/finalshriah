ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS presentation_preferences jsonb NOT NULL DEFAULT '{}'::jsonb;
COMMENT ON COLUMN public.app_settings.presentation_preferences IS 'Presentation-only global defaults; never changes stored currency, business dates or accounting.';
CREATE TABLE public.app_user_preferences (user_id uuid PRIMARY KEY, preferences jsonb NOT NULL DEFAULT '{}'::jsonb, updated_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT,INSERT,UPDATE ON public.app_user_preferences TO authenticated;
GRANT ALL ON public.app_user_preferences TO service_role;
ALTER TABLE public.app_user_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Read own display preferences" ON public.app_user_preferences FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY "Insert own display preferences" ON public.app_user_preferences FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid());
CREATE POLICY "Update own display preferences" ON public.app_user_preferences FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
CREATE TABLE public.app_operation_audit (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL, module text NOT NULL, action text NOT NULL, status text NOT NULL DEFAULT 'success', details jsonb NOT NULL DEFAULT '{}'::jsonb, created_at timestamptz NOT NULL DEFAULT now());
GRANT SELECT ON public.app_operation_audit TO authenticated;
GRANT ALL ON public.app_operation_audit TO service_role;
ALTER TABLE public.app_operation_audit ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Admin read operation audit" ON public.app_operation_audit FOR SELECT TO authenticated USING(public.has_role(auth.uid(),'admin') OR public.has_role(auth.uid(),'super_admin'));
CREATE OR REPLACE FUNCTION public.audit_app_preference_change() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN
IF TG_TABLE_NAME='app_settings' THEN
IF OLD.presentation_preferences IS DISTINCT FROM NEW.presentation_preferences THEN
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(auth.uid(),'General Settings','settings_changed',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.presentation_preferences) key)));
END IF;
ELSE
NEW.updated_at:=now();
INSERT INTO public.app_operation_audit(user_id,module,action,details) VALUES(NEW.user_id,'Appearance & Notifications','preferences_saved',jsonb_build_object('fields',(SELECT jsonb_agg(key) FROM jsonb_object_keys(NEW.preferences) key)));
END IF;
RETURN NEW; END $$;
CREATE TRIGGER app_general_preferences_audit BEFORE UPDATE ON public.app_settings FOR EACH ROW EXECUTE FUNCTION public.audit_app_preference_change();
CREATE TRIGGER app_user_preferences_audit BEFORE INSERT OR UPDATE ON public.app_user_preferences FOR EACH ROW EXECUTE FUNCTION public.audit_app_preference_change();
CREATE TABLE public.app_admin_operation_attempts (user_id uuid PRIMARY KEY, failed_count integer NOT NULL DEFAULT 0, last_failed_at timestamptz, locked_until timestamptz);
GRANT ALL ON public.app_admin_operation_attempts TO service_role;
ALTER TABLE public.app_admin_operation_attempts ENABLE ROW LEVEL SECURITY;
COMMENT ON TABLE public.app_admin_operation_attempts IS 'Private durable rate limits for future verified recovery/deletion operations; not browser-readable.';