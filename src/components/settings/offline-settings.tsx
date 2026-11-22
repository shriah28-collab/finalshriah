import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { RefreshCw, Wifi, WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { offlineStatus, isOfflinePreview } from '@/lib/offline-support';
import { showActionError } from '@/lib/permission-warning';
import { PreferenceSwitch } from './preference-controls';

export function OfflineSettings() {
  const preferences = useGlobalPreferences();
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['offline-device-status'], queryFn: offlineStatus });
  const preview = typeof window === 'undefined' || isOfflinePreview(location.hostname, window.self !== window.top, import.meta.env.PROD, false);
  return <div className="space-y-5"><PreferenceSwitch label="Enable Offline Mode" detail="Older optional offline page. Offline entry (shop, wholesale, employee expenses) is always on and does not need this switch." checked={preferences.user.offline} disabled={busy} onChange={async offline => { setBusy(true); try { await preferences.updateUser({ ...preferences.user, offline }); await query.refetch(); } catch (error) { showActionError(error); } finally { setBusy(false); } }} />
    <div className="divide-y divide-border border-y border-border">{[
      ['Connection', query.data?.online ? 'Online' : 'Offline'], ['Offline availability', preview ? 'Disabled in editor preview' : query.data?.installed ? 'Offline page installed' : 'Not installed'],
      ['Pending synchronization', '0 — offline changes are not supported'], ['Last successful synchronization', 'Not applicable — no queued writes'],
      ['Local browser storage', query.data?.usage === null || query.data?.usage === undefined ? 'Unavailable' : `${(query.data.usage / 1024 / 1024).toFixed(2)} MB (all origin storage)`],
    ].map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-2 py-3 text-sm"><span className="text-muted-foreground">{label}</span><span>{value}</span></div>)}</div>
    {query.isError && <p role="alert" className="text-destructive">Device storage status could not be read.</p>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Refresh status</Button><Button asChild variant="outline"><Link to="/offline"><WifiOff className="h-4 w-4" />Offline workspace</Link></Button></div>
    <p className="text-xs text-muted-foreground">Sync Now is unavailable: no financial or other record writes are queued. Sales, purchases, payments, employee ledgers and private documents require an online connection and current permissions.</p>
  </div>;
}