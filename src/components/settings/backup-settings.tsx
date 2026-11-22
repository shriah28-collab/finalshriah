import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Download, DatabaseBackup, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useUserAccess } from '@/hooks/use-user-access';
import { getBackupStatus, createBackupNow, getBackupDownloadUrl } from '@/lib/settings-admin.functions';
import { fmtBytes } from './storage-settings';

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
    <section><h3 className="mb-2 text-sm font-semibold">Saved backup files</h3>
      {query.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {query.isError && <p className="text-sm text-destructive">Could not load backups.</p>}
      {d && !d.files.length && <p className="text-sm text-muted-foreground">No files yet.</p>}
      <div className="divide-y divide-border border-y border-border">{d?.files.map(f => <div key={f.name} className="flex items-center justify-between gap-3 py-3"><div className="min-w-0"><p className="truncate text-sm font-medium">{f.name}</p><p className="text-xs text-muted-foreground">{when(f.created_at)} · {fmtBytes(f.bytes)}</p></div>{access.isSuperAdmin && <Button size="sm" variant="outline" onClick={() => download(f.name)}><Download className="h-4 w-4" />Download</Button>}</div>)}</div>
    </section>
    <section><h3 className="mb-2 text-sm font-semibold">History</h3>
      <div className="divide-y divide-border border-y border-border">{d?.runs.map(r => <div key={r.id} className="flex items-start justify-between gap-3 py-2"><div className="min-w-0"><p className="truncate text-xs">{r.file_name}</p><p className="text-xs text-muted-foreground">{when(r.run_at)}{r.error ? ` · ${r.error}` : ''}</p></div><Badge variant={r.status === 'ok' ? 'secondary' : 'destructive'}>{r.status}</Badge></div>)}</div>
    </section>
    <p className="text-xs text-muted-foreground">A backup contains all records and the login accounts list. Uploaded images and PDFs are not inside it. Automatic daily backup is currently off; make one manually before big changes. Backup files are stored privately in this same project, so keep a downloaded copy elsewhere too.</p>
  </div>;
}
