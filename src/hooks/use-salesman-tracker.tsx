import { useEffect } from "react";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { startTracking, stopTracking } from "@/lib/location-tracker";

/**
 * Mounts the location tracker for the signed-in salesman.
 * Silently no-ops for non-salesman users.
 */
export function useSalesmanTracker() {
  const { user } = useAuth();
  const { isSalesman, loading } = useUserAccess();

  useEffect(() => {
    if (loading) return;
    if (!user || !isSalesman) return;
    void startTracking(user.id);
    return () => { stopTracking(); };
  }, [user, isSalesman, loading]);
}
