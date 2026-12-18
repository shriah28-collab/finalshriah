import { useState } from "react";
import { Download, Loader2, RefreshCw, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { canInstallUpdates, checkForUpdate, downloadAndInstall, inAppUpdateAvailable, openInstallPermission, type UpdateCheck } from "@/lib/app-update";

/** Settings → App update (Android app only). */
export function AppUpdateCard() {
  const [busy, setBusy] = useState<"" | "check" | "dl">("");
  const [res, setRes] = useState<UpdateCheck | null>(null);
  const [pct, setPct] = useState(0);
  const [needPerm, setNeedPerm] = useState(false);
  if (!inAppUpdateAvailable()) return null;

  async function check() {
    setBusy("check");
    try { setRes(await checkForUpdate()); } catch (e: any) { toast.error(e?.message ?? "Could not check for updates"); }
    finally { setBusy(""); }
  }
  async function update() {
    if (!res?.latest) return;
    if (!(await canInstallUpdates())) { setNeedPerm(true); return; }
    setNeedPerm(false); setBusy("dl"); setPct(0);
    try { await downloadAndInstall(res.latest.url, setPct); }
    catch (e: any) {
      if (/allow installing/i.test(String(e?.message))) setNeedPerm(true);
      else toast.error(e?.message ?? "Update failed");
    } finally { setBusy(""); }
  }

  return (
    <div className="rounded-2xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-center gap-3">
        <span className="h-10 w-10 grid place-items-center rounded-xl bg-primary/10 text-primary"><RefreshCw className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <div className="text-base font-semibold">App update</div>
          <div className="text-xs text-muted-foreground">Installed: v{res?.current.name ?? "…"}{res ? ` (${res.current.code})` : ""}</div>
        </div>
        <Button size="sm" variant="secondary" className="rounded-xl" disabled={!!busy} onClick={check}>
          {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : "Check update"}
        </Button>
      </div>
      {res && !res.hasUpdate && <p className="text-sm text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5"><ShieldCheck className="h-4 w-4" />You have the latest version.</p>}
      {res?.hasUpdate && res.latest && (
        <div className="rounded-xl bg-primary/5 border border-primary/20 p-3 space-y-2">
          <div className="text-sm font-bold">New version v{res.latest.name} is ready{res.latest.size ? ` · ${(res.latest.size / 1048576).toFixed(1)} MB` : ""}</div>
          {res.latest.notes && <p className="text-xs text-muted-foreground line-clamp-3 whitespace-pre-line">{res.latest.notes}</p>}
          {busy === "dl" ? (
            <div className="space-y-1">
              <div className="h-2 rounded-full bg-muted overflow-hidden"><div className="h-full bg-primary transition-all" style={{ width: `${Math.max(3, pct)}%` }} /></div>
              <div className="text-xs text-muted-foreground">Downloading… {pct >= 0 ? `${pct}%` : ""}</div>
            </div>
          ) : (
            <Button className="w-full rounded-xl gap-1.5" onClick={update}><Download className="h-4 w-4" />Update now</Button>
          )}
          {needPerm && (
            <div className="text-xs space-y-1.5">
              <p>One-time step: allow this app to install updates, then tap <b>Update now</b> again.</p>
              <Button size="sm" variant="outline" className="rounded-xl" onClick={() => void openInstallPermission()}>Open setting</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
