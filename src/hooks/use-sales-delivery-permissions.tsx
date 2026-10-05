import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { mergeSD, SD_DEFAULTS, type SDKey } from "@/lib/sales-delivery-permissions";

export const SD_QUERY_KEY = ["sales-delivery-permissions"];

// One shared realtime channel for all hook users (avoids re-adding listeners to a subscribed channel).
let sdChannel: ReturnType<typeof supabase.channel> | null = null;
const sdListeners = new Set<ReturnType<typeof useQueryClient>>();

export function useSalesDeliverySettings() {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: SD_QUERY_KEY,
    staleTime: 30_000,
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("app_settings").select("id, sales_delivery_permissions").order("id").limit(1).maybeSingle();
      return { id: data?.id as number | undefined, perms: mergeSD(data?.sales_delivery_permissions) };
    },
  });
  useEffect(() => {
    sdListeners.add(qc);
    if (!sdChannel) {
      sdChannel = supabase.channel("sd-perms")
        .on("postgres_changes", { event: "UPDATE", schema: "public", table: "app_settings" },
          () => sdListeners.forEach((c) => c.invalidateQueries({ queryKey: SD_QUERY_KEY })))
        .subscribe();
    }
    return () => {
      sdListeners.delete(qc);
      if (sdListeners.size === 0 && sdChannel) {
        supabase.removeChannel(sdChannel);
        sdChannel = null;
      }
    };
  }, [qc]);
  return q;
}

/** Permission checks for the current user. Non-Delivery & Sales users (and admins/managers) are unrestricted. */
export function useSalesDeliveryPermissions() {
  const { isSalesDelivery, isAdmin, isManager } = useUserAccess();
  const restricted = isSalesDelivery && !isAdmin && !isManager;
  const { data } = useSalesDeliverySettings();
  const perms = data?.perms ?? SD_DEFAULTS;

  const can = (key: SDKey): boolean => (restricted ? !!perms[key] : true);
  const maxDiscount = restricted ? Number(perms.max_discount_pct ?? 0) : 100;
  const enforce = (key: SDKey, message?: string) => {
    if (can(key)) return true;
    toast.error(message ?? "You do not have permission to perform this action.");
    return false;
  };
  return { restricted, can, maxDiscount, enforce, perms };
}
