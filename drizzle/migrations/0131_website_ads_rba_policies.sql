-- Wholesale → Website: users with the RBA permission (banners_manage / ads_manage / popups_manage) can manage them,
-- even when they are not admin/manager. Website Settings stays separate.
CREATE OR REPLACE FUNCTION public.ws_can(_key text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  SELECT auth.uid() IS NOT NULL AND public.rba_has(auth.uid(), _key)
$$;
GRANT EXECUTE ON FUNCTION public.ws_can(text) TO authenticated;
DROP POLICY IF EXISTS shop_banners_rba ON public.shop_banners;
CREATE POLICY shop_banners_rba ON public.shop_banners FOR ALL TO authenticated USING (public.ws_can('wholesale.website.banners_manage')) WITH CHECK (public.ws_can('wholesale.website.banners_manage'));
DROP POLICY IF EXISTS shop_ads_rba ON public.shop_ads;
CREATE POLICY shop_ads_rba ON public.shop_ads FOR ALL TO authenticated USING (public.ws_can('wholesale.website.ads_manage')) WITH CHECK (public.ws_can('wholesale.website.ads_manage'));
DROP POLICY IF EXISTS shop_popup_ads_rba ON public.shop_popup_ads;
CREATE POLICY shop_popup_ads_rba ON public.shop_popup_ads FOR ALL TO authenticated USING (public.ws_can('wholesale.website.popups_manage')) WITH CHECK (public.ws_can('wholesale.website.popups_manage'));
DROP POLICY IF EXISTS shop_ad_popup_rba_ins ON public.shop_ad_popup;
CREATE POLICY shop_ad_popup_rba_ins ON public.shop_ad_popup FOR INSERT TO authenticated WITH CHECK (public.ws_can('wholesale.website.popups_manage'));
DROP POLICY IF EXISTS shop_ad_popup_rba_upd ON public.shop_ad_popup;
CREATE POLICY shop_ad_popup_rba_upd ON public.shop_ad_popup FOR UPDATE TO authenticated USING (public.ws_can('wholesale.website.popups_manage')) WITH CHECK (public.ws_can('wholesale.website.popups_manage'));
