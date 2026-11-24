import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Capacitor } from "@capacitor/core";
import { MapPin } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { Button } from "@/components/ui/button";

type Perm = "granted" | "prompt" | "denied" | "unknown";

/**
 * When an admin has switched location tracking on for this person, location permission is required
 * to use the app — without it there is no location history. Admins can skip it for their own account.
 */
export function LocationPermissionGate() {
  const { user } = useAuth();
  const { isAdmin } = useUserAccess();
  const native = Capacitor.isNativePlatform();
  const { data: enabled } = useQuery({
    queryKey: ["emp_tracking_self", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await (supabase as any).from("emp_tracking").select("tracking_enabled").eq("user_id", user!.id).maybeSingle();
      return !!data?.tracking_enabled;
    },
  });
  const [perm, setPerm] = useState<Perm>("unknown");
  const [okOnce, setOkOnce] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!enabled || native || !("permissions" in navigator)) return;
    let st: PermissionStatus | null = null;
    const read = () => st && setPerm(st.state as Perm);
    navigator.permissions.query({ name: "geolocation" as PermissionName }).then((s) => { st = s; read(); s.addEventListener("change", read); }).catch(() => {});
    return () => { st?.removeEventListener("change", read); };
  }, [enabled, native]);

  if (!enabled || native || skipped || perm === "granted" || okOnce) return null;

  const ask = () => {
    setBusy(true);
    navigator.geolocation.getCurrentPosition(
      () => { setOkOnce(true); setBusy(false); },
      (e) => { setBusy(false); if (e.code === 1) setPerm("denied"); },
      { enableHighAccuracy: true, timeout: 20_000 },
    );
  };

  return (
    <div role="dialog" aria-modal="true" aria-label="Location permission required" className="fixed inset-0 z-[9999] grid place-items-center bg-background/95 p-6 backdrop-blur">
      <div className="w-full max-w-sm space-y-4 rounded-2xl border bg-card p-6 text-center shadow-xl">
        <span className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary/10 text-primary"><MapPin className="h-7 w-7" /></span>
        <h2 className="text-lg font-bold">Location permission required</h2>
        <p className="text-sm text-muted-foreground">Your location is being tracked for work. Please allow location access to continue using the app.</p>
        {perm === "denied" && <p className="rounded-lg bg-destructive/10 p-2 text-xs text-destructive">Location is blocked. Open your browser or phone Settings → this site/app → Location → Allow, then come back.</p>}
        <Button className="h-11 w-full rounded-xl" onClick={ask} disabled={busy}>{busy ? "Waiting…" : perm === "denied" ? "Try again" : "Allow location"}</Button>
        {isAdmin && <Button variant="ghost" className="w-full" onClick={() => setSkipped(true)}>Skip for now</Button>}
      </div>
    </div>
  );
}
