import { useState } from "react";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { canInstallUpdates, downloadAndInstall, openInstallPermission } from "@/lib/app-update";

/** "Update now" button with download progress and the one-time install permission step. */
export function AppUpdateInstall({ url, onBusy }: { url: string; onBusy?: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [pct, setPct] = useState(0);
  const [needPerm, setNeedPerm] = useState(false);

  function mark(v: boolean) { setBusy(v); onBusy?.(v); }

  async function update() {
    if (!(await canInstallUpdates())) { setNeedPerm(true); return; }
    setNeedPerm(false); setPct(0); mark(true);
    try { await downloadAndInstall(url, setPct); }
    catch (e: any) {
      if (/allow installing/i.test(String(e?.message))) setNeedPerm(true);
      else toast.error(e?.message ?? "Update failed");
    } finally { mark(false); }
  }

  return (
    <div className="space-y-2">
      {busy ? (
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
  );
}
