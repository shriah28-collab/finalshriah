ALTER TABLE public.shop_popup_ads
  ADD COLUMN IF NOT EXISTS link_type text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS link_value text;
ALTER TABLE public.shop_popup_ads DROP CONSTRAINT IF EXISTS shop_popup_ads_link_type_chk;
ALTER TABLE public.shop_popup_ads ADD CONSTRAINT shop_popup_ads_link_type_chk CHECK (link_type IN ('none','product','category','url'));
UPDATE public.shop_popup_ads SET link_type = 'url', link_value = button_link WHERE button_link IS NOT NULL AND btrim(button_link) <> '' AND link_type = 'none';