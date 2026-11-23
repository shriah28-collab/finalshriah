import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { flushLocations, startTracking, stopTracking } from "@/lib/location-tracker";

/** Starts sending this user's location while an admin has switched tracking on for them. */
export function useLocationTracking(userId: string | undefined) {
  const { data: enabled } = useQuery({
    queryKey: ["emp_tracking_self", userId],
    enabled: !!userId,
    refetchInterval: 120_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data } = await (supabase as any).from("emp_tracking").select("tracking_enabled").eq("user_id", userId).maybeSingle();
      return !!data?.tracking_enabled;
    },
  });
  useEffect(() => {
    if (!userId || !enabled) { stopTracking(); return; }
    startTracking();
    return () => { void flushLocations(); stopTracking(); };
  }, [userId, enabled]);
}
