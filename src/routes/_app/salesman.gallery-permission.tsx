import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Images, ShieldCheck, ShieldAlert, ShieldX, Loader2, RefreshCw, Clock, Hash,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAuth } from "@/hooks/use-auth";
import {
  checkDevicePermission, requestDevicePermission, pickGalleryImages, syncImages,
  fetchPermission, setPermissionStatus, isNative, type SyncProgress,
} from "@/lib/salesman-gallery";

export const Route = createFileRoute("/_app/salesman/gallery-permission")({
  component: GalleryPermissionPage,
});

function fmt(ts: string | null | undefined) {
  if (!ts) return "Never";
  return new Date(ts).toLocaleString(undefined, {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

function GalleryPermissionPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const uid = user?.id ?? "";

  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [revokeOpen, setRevokeOpen] = useState(false);
  const autoRan = useRef(false);

  const { data: perm } = useQuery({
    queryKey: ["salesman-gallery-permission", uid],
    enabled: !!uid,
    queryFn: () => fetchPermission(uid),
  });

  const { data: devicePerm = "prompt" } = useQuery({
    queryKey: ["salesman-gallery-device-permission"],
    queryFn: () => checkDevicePermission(),
    staleTime: 10_000,
  });

  const granted = perm?.status === "granted";

  const runSync = useCallback(
    async (silent = false) => {
      if (!uid || busy) return;
      setBusy(true);
      setProgress(null);
      try {
        const images = await pickGalleryImages();
        if (!images.length) {
          if (!silent) toast.info("No photos selected.");
          return;
        }
        const res = await syncImages(uid, images, setProgress);
        toast.success(
          `Sync complete — ${res.uploaded} new photo${res.uploaded === 1 ? "" : "s"} uploaded` +
            (res.skipped ? `, ${res.skipped} already synced` : ""),
        );
        qc.invalidateQueries({ queryKey: ["salesman-gallery-permission", uid] });
      } catch (e: any) {
        toast.error(e?.message ?? "Sync failed");
      } finally {
        setBusy(false);
        setProgress(null);
      }
    },
    [uid, busy, qc],
  );

  // Auto-refresh counters when the page opens while permission is granted.
  useEffect(() => {
    if (!granted || autoRan.current) return;
    autoRan.current = true;
    qc.invalidateQueries({ queryKey: ["salesman-gallery-permission", uid] });
  }, [granted, uid, qc]);

  const grant = async () => {
    if (!uid || busy) return;
    if (granted) return; // never re-request when already granted
    setBusy(true);
    try {
      const res = await requestDevicePermission();
      if (res !== "granted") {
        toast.error(
          res === "denied"
            ? "Gallery permission denied. Enable Photos access in device settings."
            : "Gallery permission was not granted.",
        );
        return;
      }
      await setPermissionStatus(uid, "granted");
      qc.invalidateQueries({ queryKey: ["salesman-gallery-permission", uid] });
      qc.invalidateQueries({ queryKey: ["salesman-gallery-device-permission"] });
      toast.success("Gallery permission granted");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not grant permission");
    } finally {
      setBusy(false);
    }
    // Kick off the first sync straight away.
    runSync(true);
  };

  const revoke = async () => {
    if (!uid) return;
    try {
      await setPermissionStatus(uid, "revoked");
      qc.invalidateQueries({ queryKey: ["salesman-gallery-permission", uid] });
      toast.success("Gallery syncing stopped. Already synced photos are kept.");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not revoke permission");
    }
  };

  return (
    <div className="space-y-3 px-4 py-4">
      <Card className="overflow-hidden border-border/60 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-primary/12 text-primary ring-1 ring-primary/20">
            <Images className="h-6 w-6" strokeWidth={1.75} />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="text-base font-semibold tracking-tight">Gallery Permission</h1>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">
              Allow the app to read photos from your device gallery and sync them so the Admin
              can review your field work.
            </p>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between rounded-xl border border-border/60 bg-muted/25 px-3 py-2.5">
          <span className="text-[12.5px] font-medium text-muted-foreground">Gallery Access Status</span>
          {granted ? (
            <Badge className="gap-1 bg-emerald-500/15 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400">
              <ShieldCheck className="h-3 w-3" /> Granted
            </Badge>
          ) : perm?.status === "revoked" ? (
            <Badge className="gap-1 bg-amber-500/15 text-amber-600 hover:bg-amber-500/15 dark:text-amber-400">
              <ShieldX className="h-3 w-3" /> Revoked
            </Badge>
          ) : (
            <Badge variant="secondary" className="gap-1 text-muted-foreground">
              <ShieldAlert className="h-3 w-3" /> Not Granted
            </Badge>
          )}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-border/60 bg-card px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Hash className="h-3 w-3" /> Total Photos
            </p>
            <p className="mt-0.5 text-lg font-semibold tabular-nums">{perm?.total_photos ?? 0}</p>
          </div>
          <div className="rounded-xl border border-border/60 bg-card px-3 py-2.5">
            <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
              <Clock className="h-3 w-3" /> Last Sync
            </p>
            <p className="mt-0.5 text-[12.5px] font-medium">{fmt(perm?.last_sync_at)}</p>
          </div>
        </div>

        {progress && (
          <div className="mt-3 rounded-xl border border-primary/25 bg-primary/5 px-3 py-2.5">
            <div className="flex items-center justify-between text-[12px] font-medium">
              <span>Syncing photos…</span>
              <span className="tabular-nums text-muted-foreground">
                {progress.done}/{progress.total}
              </span>
            </div>
            <Progress
              className="mt-2 h-1.5"
              value={progress.total ? (progress.done / progress.total) * 100 : 0}
            />
            <p className="mt-1.5 text-[11px] text-muted-foreground">
              {progress.uploaded} uploaded · {progress.skipped} already synced
            </p>
          </div>
        )}

        {!granted ? (
          <Button className="mt-4 h-11 w-full rounded-xl" onClick={grant} disabled={busy}>
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Grant Gallery Permission
          </Button>
        ) : (
          <div className="mt-4 space-y-2">
            <Button
              className="h-11 w-full rounded-xl"
              onClick={() => runSync(false)}
              disabled={busy}
            >
              {busy ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-4 w-4" />
              )}
              Sync Photos Now
            </Button>
            <Button
              variant="outline"
              className="h-11 w-full rounded-xl text-destructive hover:text-destructive"
              onClick={() => setRevokeOpen(true)}
              disabled={busy}
            >
              Revoke Permission
            </Button>
          </div>
        )}

        {granted && (
          <p className="mt-4 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 py-2.5 text-[12px] leading-relaxed text-emerald-700 dark:text-emerald-400">
            Gallery access is active. New photos are uploaded on each sync; photos already synced
            are never uploaded twice.
          </p>
        )}

        {!isNative() && (
          <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
            On the web version photos are selected through the browser file picker. Install the
            Android app for direct gallery access.
          </p>
        )}
        {isNative() && devicePerm === "denied" && (
          <p className="mt-3 text-[11px] leading-relaxed text-destructive">
            Photos access is blocked at the device level. Enable it in Android Settings → Apps →
            Permissions → Photos.
          </p>
        )}
      </Card>

      <AlertDialog open={revokeOpen} onOpenChange={setRevokeOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke gallery permission?</AlertDialogTitle>
            <AlertDialogDescription>
              Future photo syncing stops immediately. Photos already synced stay available to the
              Admin until an Admin deletes them.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={revoke}>Revoke</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
