import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CloudOff, RefreshCw, Trash2, RotateCcw, CheckCircle2 } from "lucide-react";
import { supabase, getSupabasePublicConfig } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  discardItem, flushQueue, getQueueState, refreshState, retryItem, setOnQueued, subscribeQueue, setQueueOwner,
} from "@/lib/offline-queue";
import { clearQueryCache, restoreQueryCache, startQueryCachePersistence } from "@/lib/offline-cache";
import { useGlobalPreferences } from "@/components/global-preferences-provider";
import { isOfflinePreview } from "@/lib/offline-support";

function useOnline() {
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
}

/**
 * Keeps the app usable without internet: saved-on-device entries, automatic sending when the internet is back,
 * a copy of loaded data for offline start, and the status pill + list of entries waiting or rejected.
 */
export function OfflineManager() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const online = useOnline();
  const q = useSyncExternalStore(subscribeQueue, getQueueState, getQueueState);
  const [open, setOpen] = useState(false);
  useEffect(() => { setQueueOwner(user?.id ?? null); return () => setQueueOwner(null); }, [user?.id]);

  const sync = useCallback(async () => {
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    const cfg = getSupabasePublicConfig();
    const res = await flushQueue({
      base: (input, init) => fetch(input, init),
      apiKey: cfg.key,
      getToken: async () => (await supabase.auth.getSession()).data.session?.access_token ?? null,
      onSynced: (n) => {
        toast.success(`${n} offline ${n === 1 ? "entry was" : "entries were"} sent to the server`);
        void qc.invalidateQueries();
      },
    }).catch(() => ({ sent: 0, failed: 0 }));
    if (res.failed) toast.error(`${res.failed} offline ${res.failed === 1 ? "entry was" : "entries were"} rejected by the server. Tap the red badge to review.`);
  }, [qc]);

  const { user: prefs, loading: prefsLoading } = useGlobalPreferences();
  const offlineOn = prefs.offline;

  // App shell worker: lets the app open without internet. Never in previews.
  useEffect(() => {
    if (!user || typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    if (isOfflinePreview(window.location.hostname, window.self !== window.top, import.meta.env.PROD, false)) return;
    void navigator.serviceWorker.register("/firebase-messaging-sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // Download every page's code only after the app has finished loading and the phone is idle, so it never slows the page the user opened.
        const conn = (navigator as any).connection;
        // Downloading every page costs mobile data, so only when Offline Mode is on.
        if (!offlineOn || !navigator.onLine || conn?.saveData) return;
        window.setTimeout(() => {
          const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => void);
          const go = () => reg.active?.postMessage({ type: "precache" });
          if (ric) ric(go, { timeout: 20_000 }); else go();
        }, 25_000);
      })
      .catch(() => {});
  }, [user?.id, offlineOn]);

  // Offline start: bring back the saved copy of the data. Online: keep the copy fresh.
  // Only when the user turned Offline Mode on: otherwise nothing is copied to the device and any old copy is removed.
  useEffect(() => {
    if (!user || prefsLoading) return undefined;
    if (!offlineOn) { void clearQueryCache().catch(() => {}); return undefined; }
    if (navigator.onLine === false) void restoreQueryCache(qc, user.id).catch(() => {});
    return startQueryCachePersistence(qc, user.id);
  }, [user?.id, qc, offlineOn, prefsLoading]);

  useEffect(() => {
    void refreshState().then(() => { void sync(); });
    setOnQueued(() => {
      if (navigator.onLine === false) toast.success("No internet: saved on this phone. It will be sent automatically when the internet returns.");
      else window.setTimeout(() => { void sync(); }, 300);
    });
    const onOnline = () => window.setTimeout(() => { void sync(); }, 1500);
    window.addEventListener("online", onOnline);
    const t = window.setInterval(() => { if (getQueueState().pending > 0) void sync(); }, 20_000);
    return () => { window.removeEventListener("online", onOnline); window.clearInterval(t); setOnQueued(null); };
  }, [sync]);

  if (!user) return null;
  const waiting = q.pending;
  if (online && !waiting && !q.failed && !q.legacy) return null;

  return (
    <>
      <div className="pointer-events-none fixed inset-x-0 bottom-20 z-[60] flex justify-center px-3 md:bottom-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="pointer-events-auto flex items-center gap-2 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium shadow-lg"
        >
          {!online ? <CloudOff className="h-4 w-4 text-amber-500" /> : q.flushing ? <RefreshCw className="h-4 w-4 animate-spin text-primary" /> : <RefreshCw className="h-4 w-4 text-primary" />}
          {!online && <span>Offline</span>}
          {waiting > 0 && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-600 dark:text-amber-400">{waiting} waiting to send</span>}
          {!!q.legacy && <span className="text-amber-600">Legacy entries need review</span>}
          {q.failed > 0 && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-destructive">{q.failed} rejected</span>}
        </button>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>Offline entries</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            {online ? "Entries saved while offline are sent automatically. You can also send them now." : "You are offline. Entries you save are kept on this phone and sent when the internet returns."}
          </p>
          {online && waiting > 0 && (
            <Button size="sm" className="w-full" disabled={q.flushing} onClick={() => void sync()}>
              <RefreshCw className={`mr-2 h-4 w-4 ${q.flushing ? "animate-spin" : ""}`} />Send now
            </Button>
          )}
          {!!q.legacy && <p className="text-sm text-amber-600">Older entries without a verified owner are preserved on this device and will not be sent automatically. Contact an administrator for recovery.</p>}
          <ul className="space-y-2">
            {q.items.map((i) => (
              <li key={i.seq} className="rounded-xl border border-border/60 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-medium">{i.label}</p>
                    {i.summary && <p className="truncate text-xs text-muted-foreground">{i.summary}</p>}
                    <p className="text-[11px] text-muted-foreground">Saved {new Date(i.createdAt).toLocaleString()}</p>
                  </div>
                  {i.status === "pending"
                    ? <span className="shrink-0 text-xs text-amber-600 dark:text-amber-400">Waiting</span>
                    : <span className="shrink-0 text-xs text-destructive">Rejected</span>}
                </div>
                {i.status === "failed" && (
                  <>
                    <p className="mt-2 rounded-lg bg-destructive/10 p-2 text-xs text-destructive">{i.error}</p>
                    <div className="mt-2 flex gap-2">
                      <Button size="sm" variant="outline" onClick={() => { void retryItem(i.seq!).then(sync); }}><RotateCcw className="mr-1 h-3.5 w-3.5" />Try again</Button>
                      <Button size="sm" variant="ghost" className="text-destructive" onClick={async () => {
                        if (await confirm({ title: "Discard this entry?", description: "It was rejected by the server and will be removed from this phone. This cannot be undone.", confirmText: "Discard", tone: "danger" } as any)) void discardItem(i.seq!);
                      }}><Trash2 className="mr-1 h-3.5 w-3.5" />Discard</Button>
                    </div>
                  </>
                )}
              </li>
            ))}
            {!q.items.length && <li className="flex items-center gap-2 py-4 text-sm text-muted-foreground"><CheckCircle2 className="h-4 w-4 text-emerald-500" />Nothing waiting.</li>}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
