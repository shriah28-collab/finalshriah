import { useQuery } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';
import { RefreshCw, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useConfirm } from '@/hooks/use-confirm';
import { offlineStatus } from '@/lib/offline-support';
import { getQueueState, refreshState, subscribeQueue, OFFLINE_TABLES } from '@/lib/offline-queue';
import { clearQueryCache } from '@/lib/offline-cache';

/** What works without internet and what is waiting on this device. */
export function OfflineSettings() {
  const confirm = useConfirm();
  const q = useSyncExternalStore(subscribeQueue, getQueueState, getQueueState);
  const query = useQuery({
    queryKey: ['offline-device-status'],
    queryFn: async () => {
      await refreshState();
      const status = await offlineStatus();
      let pages = 0;
      try {
        if ('caches' in window) {
          const cache = await caches.open('shriah-shell-v1');
          pages = (await cache.keys()).filter(r => new URL(r.url).pathname.startsWith('/assets/')).length;
        }
      } catch { /* ignore */ }
      const worker = 'serviceWorker' in navigator ? !!(await navigator.serviceWorker.getRegistration('/'))?.active : false;
      return { ...status, pages, worker };
    },
  });
  const d = query.data;
  const rows: [string, string][] = [
    ['Connection', d?.online === false ? 'Offline' : 'Online'],
    ['App ready for offline', d?.worker ? (d.pages > 0 ? `Yes (${d.pages} files stored)` : 'Preparing… open the app online for a minute') : 'Not ready yet — open the app online and wait a minute'],
    ['Entries waiting to send', String(q.pending)],
    ['Entries rejected by the server', String(q.failed)],
    ['Storage used on this device', d?.usage == null ? 'Unavailable' : `${(d.usage / 1024 / 1024).toFixed(1)} MB`],
  ];
  return <div className="space-y-5">
    <div className="rounded-xl border border-border bg-muted/30 p-4 text-sm">
      <p className="font-medium">Offline entry is always on</p>
      <p className="mt-1 text-muted-foreground">Without internet you can keep adding Shop, Wholesale, Employee expense / My Wallet and Price Compare entries. They are saved on this device and sent automatically when the internet returns. Open the pages you need once while online so their lists are available offline.</p>
      <p className="mt-2 text-xs text-muted-foreground">Works for: {[...OFFLINE_TABLES].length} kinds of entries. Anything else (reports, settings, user and permission changes, deleting records) needs internet.</p>
    </div>
    <div className="divide-y divide-border border-y border-border">{rows.map(([label, value]) =>
      <div key={label} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="text-muted-foreground">{label}</span><span className="text-right">{value}</span></div>)}</div>
    {query.isError && <p role="alert" className="text-destructive">Device status could not be read.</p>}
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Refresh status</Button>
      <Button variant="outline" className="text-destructive" onClick={async () => {
        if (!(await confirm({ title: 'Clear saved data copy?', description: 'Removes the offline copy of lists and pages data from this device. Entries still waiting to be sent are NOT removed. The copy rebuilds while you use the app online.', confirmText: 'Clear copy', tone: 'warning' } as any))) return;
        await clearQueryCache(); toast.success('Offline data copy cleared'); void query.refetch();
      }}><Trash2 className="h-4 w-4" />Clear saved data copy</Button>
    </div>
  </div>;
}
