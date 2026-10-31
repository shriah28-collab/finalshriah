CREATE TABLE public.pt_report_templates (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL DEFAULT auth.uid(),
 name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 100),
 configuration jsonb NOT NULL CHECK (jsonb_typeof(configuration) = 'object'),
 is_default boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pt_report_templates TO authenticated;
GRANT ALL ON public.pt_report_templates TO service_role;
ALTER TABLE public.pt_report_templates ENABLE ROW LEVEL SECURITY;
CREATE POLICY pt_report_templates_owner ON public.pt_report_templates FOR ALL TO authenticated USING (user_id = auth.uid() AND public.pt_is_admin()) WITH CHECK (user_id = auth.uid() AND public.pt_is_admin());
CREATE UNIQUE INDEX pt_report_templates_one_default ON public.pt_report_templates(user_id) WHERE is_default;
CREATE OR REPLACE FUNCTION public.pt_set_default_report_template(template_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
BEGIN
 IF NOT public.pt_is_admin() OR auth.uid() IS NULL THEN RAISE EXCEPTION 'Permission denied'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 78));
 IF NOT EXISTS (SELECT 1 FROM public.pt_report_templates WHERE id = template_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Template not found'; END IF;
 UPDATE public.pt_report_templates SET is_default = false WHERE user_id = auth.uid() AND is_default;
 UPDATE public.pt_report_templates SET is_default = true WHERE id = template_id AND user_id = auth.uid();
END;
$$;
REVOKE ALL ON FUNCTION public.pt_set_default_report_template(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pt_set_default_report_template(uuid) TO authenticated;