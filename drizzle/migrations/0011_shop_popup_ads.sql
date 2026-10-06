CREATE TABLE public.shop_popup_ads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text, subtitle text, image_url text,
  button_text text, button_link text,
  is_active boolean NOT NULL DEFAULT true,
  sort_order integer NOT NULL DEFAULT 0,
  auto_minimize_seconds integer NOT NULL DEFAULT 5 CHECK (auto_minimize_seconds IN (0,3,5)),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.shop_popup_ads TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.shop_popup_ads TO authenticated;
GRANT ALL ON public.shop_popup_ads TO service_role;
ALTER TABLE public.shop_popup_ads ENABLE ROW LEVEL SECURITY;
CREATE POLICY "popup public read" ON public.shop_popup_ads FOR SELECT TO anon, authenticated
  USING (is_active = true OR has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'manager'::app_role));
CREATE POLICY "popup admin all" ON public.shop_popup_ads FOR ALL TO authenticated
  USING (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'manager'::app_role))
  WITH CHECK (has_role(auth.uid(),'admin'::app_role) OR has_role(auth.uid(),'manager'::app_role));
INSERT INTO public.shop_popup_ads (title, subtitle, image_url, button_text, button_link, is_active, sort_order)
SELECT title, message, image_url, button_text, button_link, is_active, 0 FROM public.shop_ad_popup
WHERE id = 1 AND (title IS NOT NULL OR image_url IS NOT NULL);