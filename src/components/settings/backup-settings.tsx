import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Download, DatabaseBackup, RefreshCw, ExternalLink, HardDrive, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useUserAccess } from '@/hooks/use-user-access';
import { getBackupStatus, createBackupNow, getBackupDownloadUrl } from '@/lib/settings-admin.functions';
import { fmtBytes } from './storage-settings';
import { RestoreButton } from './restore-dialog';

const when = (v: string) => { const d = new Date(v); return Number.isFinite(d.getTime()) ? d.toLocaleString() : '—'; };

export function BackupSettings() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const status = useServerFn(getBackupStatus);
  const create = useServerFn(createBackupNow);
  const link = useServerFn(getBackupDownloadUrl);
  const [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['backup-status'], queryFn: () => status(), enabled: access.isAdmin, retry: false });
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required.</p>;
  const make = async () => {
    setBusy(true);
    try { const r = await create(); toast.success(`Backup ready (${fmtBytes(r.bytes)}, ${r.rows} records)`); await qc.invalidateQueries({ queryKey: ['backup-status'] }); }
    catch (e: any) { toast.error(e?.message ?? 'Backup failed'); } finally { setBusy(false); }
  };
  const download = async (name: string) => {
    try { const { url } = await link({ data: { name } }); window.location.href = url; } catch (e: any) { toast.error(e?.message ?? 'Could not download'); }
  };
  const d = query.data;
  const last = d?.runs.find(r => r.status === 'ok');
  return <div className="space-y-6">
    <div className="rounded-xl border border-border p-4">
      <p className="text-sm font-medium">Last successful backup</p>
      <p className="mt-1 text-sm text-muted-foreground">{last ? `${when(last.run_at)} · ${fmtBytes(Number(last.bytes))} · ${last.rows_count} records` : 'No backup has been made yet.'}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Button onClick={make} disabled={busy || !access.isSuperAdmin}><DatabaseBackup className="h-4 w-4" />{busy ? 'Backing up…' : 'Backup now'}</Button>
        <Button variant="outline" size="icon" aria-label="Refresh" onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} /></Button>
      </div>
      {!access.isSuperAdmin && <p className="mt-2 text-xs text-muted-foreground">Only a Super Admin can create or download backups.</p>}
    </div>
    {d && <div className={d.drive.configured && !d.drive.error ? 'rounded-xl border border-border p-4' : 'rounded-xl border border-warning/40 bg-warning/5 p-4'}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-medium">{d.drive.configured && !d.drive.error ? <HardDrive className="h-4 w-4" /> : <TriangleAlert className="h-4 w-4 text-warning" />}{d.drive.configured ? 'Saved to Google Drive' : 'Google Drive is not connected yet'}</p>
        {d.drive.folderUrl && <Button asChild size="sm" variant="outline"><a href={d.drive.folderUrl} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open Drive folder</a></Button>}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">{d.drive.configured ? 'A backup is made automatically every 12 hours. Files of the last 3 days are kept, then one per day for 30 days.' : 'Until it is connected, backups are kept inside this project (see the list below). Connect Google Drive to keep a safe copy outside the project.'}</p>
      {d.drive.error && <p role="alert" className="mt-2 text-xs text-destructive">{d.drive.error}</p>}
    </div>}
    <section><h3 className="mb-2 text-sm font-semibold">Saved backup files</h3>
      {query.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {query.isError && <p className="text-sm text-destructive">Could not load backups.</p>}
      {d?.drive.configured && !d.drive.files.length && !d.drive.error && <p className="text-sm text-muted-foreground">No files in Google Drive yet.</p>}
      {d?.drive.configured && <div className="divide-y divide-border border-y border-border">{d.drive.files.map(f => <div key={f.id} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{f.name}</p><p className="text-xs text-muted-foreground">{when(f.created_at)} · {fmtBytes(f.bytes)}</p></div><div className="flex shrink-0 gap-2">{access.isSuperAdmin && <RestoreButton src={{ source: 'drive', ref: f.id, name: f.name }} />}{f.url && <Button asChild size="sm" variant="outline"><a href={f.url} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open</a></Button>}</div></div>)}</div>}
      {d && !d.drive.configured && !d.files.length && <p className="text-sm text-muted-foreground">No files yet.</p>}
      {d && !d.drive.configured && <div className="divide-y divide-border border-y border-border">{d.files.map(f => <div key={f.name} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{f.name}</p><p className="text-xs text-muted-foreground">{when(f.created_at)} · {fmtBytes(f.bytes)}</p></div>{access.isSuperAdmin && <div className="flex shrink-0 gap-2"><RestoreButton src={{ source: 'storage', ref: f.name, name: f.name }} /><Button size="sm" variant="outline" onClick={() => download(f.name)}><Download className="h-4 w-4" />Download</Button></div>}</div>)}</div>}
    </section>
    <section><h3 className="mb-2 text-sm font-semibold">History</h3>
      <div className="divide-y divide-border border-y border-border">{d?.runs.map(r => <div key={r.id} className="flex items-start justify-between gap-3 py-2"><div className="min-w-0"><p className="truncate text-xs">{r.file_name}</p><p className="text-xs text-muted-foreground">{when(r.run_at)}{r.error ? ` · ${r.error}` : ''}</p></div><Badge variant={r.status === 'ok' ? 'secondary' : 'destructive'}>{r.status}</Badge></div>)}</div>
    </section>
    <p className="text-xs text-muted-foreground">A backup contains all records and the list of login accounts (not passwords). Uploaded images and PDFs are not inside it. A Super Admin can bring data back with the Restore button next to a file: choose the groups or tables and whether to add only missing records or replace. Today's data is saved first.</p>
  </div>;
}
