import { useEffect, useState, type ReactNode } from "react";
import { MapPin, Settings, ShieldAlert, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ensurePermission,
  queryPermissionState,
  type PermissionState,
} from "@/lib/location-tracker";
import { useUserAccess } from "@/hooks/use-user-access";

/**
 * Blocks the entire salesman app until location permission is granted.
 * Applies ONLY to users with the `salesman` role — admins pass through.
 * Re-checks permission every 5s so revocation via device settings re-blocks
 * the app immediately.
 */
export function SalesmanLocationGate({ children }: { children: ReactNode }) {
  const { isSalesman, isAdmin, isSuperAdmin, loading } = useUserAccess();
  const [perm, setPerm] = useState<PermissionState>("unknown");
  const [checking, setChecking] = useState(false);
  const enforce = !loading && isSalesman && !isAdmin && !isSuperAdmin;

  // Initial check + prompt.
  useEffect(() => {
    if (!enforce) return;
    let cancelled = false;
    (async () => {
      const state = await ensurePermission();
      if (!cancelled) setPerm(state);
    })();
    return () => { cancelled = true; };
  }, [enforce]);

  // Poll every 5s to detect revocation.
  useEffect(() => {
    if (!enforce) return;
    const t = setInterval(async () => {
      const state = await queryPermissionState();
      setPerm((prev) => (prev === state ? prev : state));
    }, 5_000);
    return () => clearInterval(t);
  }, [enforce]);

  // Re-check when tab becomes visible (user returns from settings).
  useEffect(() => {
    if (!enforce) return;
    const onVis = async () => {
      if (document.visibilityState === "visible") {
        const state = await queryPermissionState();
        setPerm(state);
      }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [enforce]);

  if (!enforce) return <>{children}</>;
  if (perm === "granted") return <>{children}</>;

  const handleGrant = async () => {
    setChecking(true);
    const state = await ensurePermission();
    setPerm(state);
    setChecking(false);
  };

  const isDenied = perm === "denied";

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-gradient-to-b from-background via-background to-primary/5 p-6">
      <div className="w-full max-w-md rounded-3xl border border-border/60 bg-card/90 p-6 shadow-2xl backdrop-blur">
        <div className="mx-auto mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          {isDenied ? <ShieldAlert className="h-8 w-8" /> : <MapPin className="h-8 w-8" />}
        </div>
        <h1 className="text-center text-xl font-semibold">Location Access Required</h1>
        <p className="mt-2 text-center text-sm text-muted-foreground">
          This application requires Location Permission to continue. Please enable
          Location Permission to use this application.
        </p>

        {isDenied && (
          <div className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 p-3 text-xs text-destructive">
            Location is currently <strong>blocked</strong>. Open your browser or
            device site settings, allow Location for this site, then return here.
          </div>
        )}

        <div className="mt-6 flex flex-col gap-2.5">
          <Button
            size="lg"
            className="w-full"
            onClick={handleGrant}
            disabled={checking}
          >
            {checking ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Checking…
              </>
            ) : (
              <>
                <MapPin className="mr-2 h-4 w-4" /> Grant Location Permission
              </>
            )}
          </Button>
          <Button
            size="lg"
            variant="outline"
            className="w-full"
            onClick={() => {
              // Best-effort deep link; browsers vary.
              window.open("app-settings:", "_blank") ||
                alert(
                  "Open your browser/device Settings → Site settings → Location, allow this site, then return here.",
                );
            }}
          >
            <Settings className="mr-2 h-4 w-4" /> Open Device Settings
          </Button>
        </div>

        <p className="mt-4 text-center text-[11px] text-muted-foreground">
          Status: <span className="font-medium">{perm}</span>
        </p>
      </div>
    </div>
  );
}
