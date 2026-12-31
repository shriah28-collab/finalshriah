import { useState } from "react";
import { Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { AppUpdateInstall } from "@/components/app-update-install";
import { checkForUpdate, inAppUpdateAvailable, type UpdateCheck } from "@/lib/app-update";

/** Settings → App update (Android app only). */
export function AppUpdateCard() {
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<UpdateCheck | null>(null);
  if (!inAppUpdateAvailable()) return null;

  async function check() {
    setBusy(true);
    try { setRes(await checkForUpdate()); } catch (e: any) { toast.error(e?.message ?? "Could not check for updates"); }
    finally { setBusy(false); }
  }
  return (
    <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 grid place-items-center rounded-xl bg-primary/10 text-primary"><RefreshCw className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold">App update</div>
          <div className="text-xs text-muted-foreground">Installed: v{res?.current.name ?? "…"}{res ? ` (${res.current.code})` : ""}</div>
        </div>
        <Button size="sm" variant="secondary" className="rounded-xl" disabled={busy} onClick={check}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check update"}
        </Button>
      </div>
      {res && !res.hasUpdate && <p className="text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" />You have the latest version.</p>}
      {res?.hasUpdate && res.latest && (
        <div className="rounded-xl bg-primary/5 border border-primary/20 p-3 space-y-2">
          <div className="text-sm font-bold">New version v{res.latest.name} is ready{res.latest.size ? ` · ${(res.latest.size / 1048576).toFixed(1)} MB` : ""}</div>
          {res.latest.notes && <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line">{res.latest.notes}</p>}
          <AppUpdateInstall url={res.latest.url} />
        </div>
      )}
    </div>
  );
}
