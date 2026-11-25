import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type WebsiteSettings = {
  // Branding & text content
  headerTitle: string;
  headerTagline: string;
  heroTitle: string;
  heroSubtitle: string;
  announcementText: string;
  contactText: string;
  footerText: string;
  orderWhatsappMessage: string;

  // Product visibility
  showOutOfStock: boolean;
  hideOutOfStockCompletely: boolean;
  showOnlyInStock: boolean;
  showProductQty: boolean;
  showProductPrice: boolean;
  showDiscountPrice: boolean;
  showNewArrivalBadge: boolean;
  showFeaturedOnly: boolean;

  // Out of stock / Backorder (only relevant when showOutOfStock=true)
  allowBackorder: boolean;
  backorderUnlimited: boolean;
  backorderMaxQty: number;
  backorderPriceMode: "sale" | "special" | "custom";
  backorderCustomPrice: number;

  // Order
  enableOnlineOrders: boolean;
  enableCOD: boolean;
  enableOrderNotes: boolean;
  allowGuestCheckout: boolean;
  minOrderAmount: number;
  maxOrderAmount: number;

  // Customer
  customerRegistration: boolean;
  loginRequired: boolean;
  otpVerification: boolean;
  allowWishlist: boolean;
  allowReviews: boolean;

  // Homepage
  showHeroBanner: boolean;
  showCategories: boolean;
  showFeaturedProducts: boolean;
  showBestSelling: boolean;
  showNewArrivals: boolean;
  showBrands: boolean;
  showOffers: boolean;

  // Product page
  showRelatedProducts: boolean;
  showSimilarProducts: boolean;
  showProductDescription: boolean;
  showProductSpecification: boolean;
  showShareButton: boolean;
  showWhatsappButton: boolean;

  // Pricing
  showOriginalPrice: boolean;
  showDiscountPercentage: boolean;
  showSavingsAmount: boolean;
  showStockStatus: boolean;
  showOnlyXLeft: boolean;
  onlyXLeftThreshold: number;

  // Contact
  enableWhatsappChat: boolean;
  enablePhoneCall: boolean;
  enableMessenger: boolean;
  enableContactForm: boolean;
  showContactSection: boolean;
  contactTitle: string;
  contactWhatsapp: string;

  // Delivery
  deliveryCharge: number;
  freeDeliveryLimit: number;
  estimatedDeliveryTime: string;
  codAvailable: boolean;

  // Maintenance
  maintenanceMode: boolean;
  maintenanceMessage: string;
  estimatedReopenTime: string;

  // SEO
  websiteTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogImage: string;
  favicon: string;

  // Theme
  primaryColor: string;
  secondaryColor: string;
  buttonStyle: "rounded" | "pill" | "square";
  borderRadius: "sm" | "md" | "lg" | "xl";
  fontFamily: string;
  darkModeSupport: boolean;

  // Banner manager
  heroBannerUrl: string;
  heroBannerEnabled: boolean;
  promoBannerUrl: string;
  promoBannerEnabled: boolean;
  popupBannerUrl: string;
  popupBannerEnabled: boolean;

  // Analytics
  facebookPixelId: string;
  googleAnalyticsId: string;
  googleTagManagerId: string;

  // Footer
  companyName: string;
  companyAddress: string;
  companyEmail: string;
  companyPhone: string;
  socialFacebook: string;
  socialInstagram: string;
  socialTwitter: string;
  socialYoutube: string;
  socialTiktok: string;
  copyrightText: string;
};

export const DEFAULT_WEBSITE_SETTINGS: WebsiteSettings = {
  headerTitle: "", headerTagline: "", heroTitle: "", heroSubtitle: "",
  announcementText: "", contactText: "", footerText: "", orderWhatsappMessage: "",
  showOutOfStock: true,
  hideOutOfStockCompletely: false,
  showOnlyInStock: false,
  showProductQty: true,
  showProductPrice: true,
  showDiscountPrice: true,
  showNewArrivalBadge: true,
  showFeaturedOnly: false,

  allowBackorder: false,
  backorderUnlimited: false,
  backorderMaxQty: 5,
  backorderPriceMode: "sale",
  backorderCustomPrice: 0,


  enableOnlineOrders: true,
  enableCOD: true,
  enableOrderNotes: true,
  allowGuestCheckout: false,
  minOrderAmount: 0,
  maxOrderAmount: 0,

  customerRegistration: true,
  loginRequired: false,
  otpVerification: false,
  allowWishlist: true,
  allowReviews: true,

  showHeroBanner: true,
  showCategories: true,
  showFeaturedProducts: true,
  showBestSelling: true,
  showNewArrivals: true,
  showBrands: false,
  showOffers: true,

  showRelatedProducts: true,
  showSimilarProducts: true,
  showProductDescription: true,
  showProductSpecification: true,
  showShareButton: true,
  showWhatsappButton: true,

  showOriginalPrice: true,
  showDiscountPercentage: true,
  showSavingsAmount: true,
  showStockStatus: true,
  showOnlyXLeft: true,
  onlyXLeftThreshold: 5,

  enableWhatsappChat: true,
  enablePhoneCall: true,
  enableMessenger: false,
  enableContactForm: true,
  showContactSection: true,
  contactTitle: "",
  contactWhatsapp: "",

  deliveryCharge: 0,
  freeDeliveryLimit: 0,
  estimatedDeliveryTime: "1-3 days",
  codAvailable: true,

  maintenanceMode: false,
  maintenanceMessage: "We'll be right back. The store is temporarily under maintenance.",
  estimatedReopenTime: "",

  websiteTitle: "",
  metaDescription: "",
  metaKeywords: "",
  ogImage: "",
  favicon: "",

  primaryColor: "#2563eb",
  secondaryColor: "#f59e0b",
  buttonStyle: "rounded",
  borderRadius: "md",
  fontFamily: "Inter",
  darkModeSupport: false,

  heroBannerUrl: "",
  heroBannerEnabled: true,
  promoBannerUrl: "",
  promoBannerEnabled: false,
  popupBannerUrl: "",
  popupBannerEnabled: false,

  facebookPixelId: "",
  googleAnalyticsId: "",
  googleTagManagerId: "",

  companyName: "",
  companyAddress: "",
  companyEmail: "",
  companyPhone: "",
  socialFacebook: "",
  socialInstagram: "",
  socialTwitter: "",
  socialYoutube: "",
  socialTiktok: "",
  copyrightText: "",
};

const QUERY_KEY = ["website-settings"] as const;

export function useWebsiteSettings() {
  const qc = useQueryClient();

  const query = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async (): Promise<WebsiteSettings> => {
      const { data, error } = await supabase
        .from("website_settings" as any)
        .select("settings")
        .eq("id", 1)
        .maybeSingle();
      if (error) throw error;
      const stored = ((data as any)?.settings ?? {}) as Partial<WebsiteSettings>;
      // Guest ordering is permanently off.
      return { ...DEFAULT_WEBSITE_SETTINGS, ...stored, allowGuestCheckout: false };
    },
    staleTime: 30_000,
    // Website Settings drives customer-website behaviour (Pre-Order,
    // Add-to-Cart gating, checkout min/max, etc.) so every mount MUST
    // refetch to avoid a stale in-memory cache blocking new toggles.
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    // (no polling: the realtime subscription below already refreshes on every change)
  });

  useEffect(() => {
    const channel = supabase
      .channel("website-settings-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "website_settings" },
        () => qc.invalidateQueries({ queryKey: QUERY_KEY }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [qc]);

  return query;
}

export async function saveWebsiteSettings(settings: WebsiteSettings): Promise<void> {
  const { error } = await supabase
    .from("website_settings" as any)
    .upsert({ id: 1, settings: settings as any }, { onConflict: "id" });
  if (error) throw error;
}
