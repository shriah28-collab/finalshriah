import { useEffect, useRef, useState } from "react";
import { AlertDialog, AlertDialogContent, AlertDialogDescription, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { AppUpdateInstall } from "@/components/app-update-install";
import { BrandLogo } from "@/components/brand-logo";
import { checkForUpdate, inAppUpdateAvailable, type UpdateCheck } from "@/lib/app-update";

const REOPEN_AFTER_MS = 30 * 60 * 1000;

/** Android app only: asks to install a newer APK each time the app is opened. */
export function AppUpdatePopup() {
  const [latest, setLatest] = useState<UpdateCheck["latest"]>(null);
  const [open, setOpen] = useState(false);
  const busy = useRef(false);

  useEffect(() => {
    if (!inAppUpdateAvailable()) return;
    let hiddenAt = 0;
    async function check() {
      try {
        const res = await checkForUpdate();
        if (res.hasUpdate) { setLatest(res.latest); setOpen(true); }
      } catch { /* offline or GitHub unreachable: ask again on the next open */ }
    }
    // Android keeps the app alive in the background, so coming back after a while also counts as opening it.
    function onVisibility() {
      if (document.visibilityState === "hidden") hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > REOPEN_AFTER_MS) void check();
    }
    void check();
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  if (!latest) return null;

  return (
    <AlertDialog open={open} onOpenChange={(v) => { if (!busy.current) setOpen(v); }}>
      <AlertDialogContent className="max-w-sm">
        <div className="text-center space-y-1">
          <BrandLogo variant="emblem" className="mx-auto h-16 w-16 object-contain" />
          <AlertDialogTitle>Update available</AlertDialogTitle>
          <AlertDialogDescription>ShRiAh ERP v{latest.name}</AlertDialogDescription>
        </div>
        {latest.notes && (
          <div className="rounded-xl bg-muted p-3">
            <div className="text-sm font-semibold">What's new</div>
            <p className="mt-1 max-h-40 overflow-y-auto whitespace-pre-line text-sm text-muted-foreground">{latest.notes}</p>
          </div>
        )}
        <AppUpdateInstall url={latest.url} onBusy={(v) => { busy.current = v; }} />
        <Button variant="ghost" className="rounded-xl" onClick={() => { if (!busy.current) setOpen(false); }}>Remind Me Later</Button>
      </AlertDialogContent>
    </AlertDialog>
  );
}
