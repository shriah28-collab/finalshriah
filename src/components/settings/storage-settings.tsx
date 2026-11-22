import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { RefreshCw, Database, HardDrive } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { getStorageUsage } from '@/lib/settings-admin.functions';
import { useUserAccess } from '@/hooks/use-user-access';

export const fmtBytes = (n: number) => {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; const i = Math.min(u.length - 1, Math.floor(Math.log(n) / Math.log(1024)));
  return `${(n / 1024 ** i).toFixed(i ? 1 : 0)} ${u[i]}`;
};
const Bar = ({ value, max }: { value: number; max: number }) => <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${max ? Math.max(2, Math.round((value / max) * 100)) : 0}%` }} /></div>;

export function StorageSettings() {
  const access = useUserAccess();
  const get = useServerFn(getStorageUsage);
  const query = useQuery({ queryKey: ['storage-usage'], queryFn: () => get(), enabled: access.isAdmin, retry: false });
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required.</p>;
  const d = query.data;
  const fileBytes = d?.buckets.reduce((s, b) => s + b.bytes, 0) ?? 0;
  const fileCount = d?.buckets.reduce((s, b) => s + b.files, 0) ?? 0;
  return <div className="space-y-6">
    <div className="flex justify-end"><Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />Refresh</Button></div>
    {query.isLoading && <p role="status" className="text-sm text-muted-foreground">Calculating…</p>}
    {query.isError && <p role="alert" className="text-sm text-destructive">Could not load storage usage.</p>}
    {d && <>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border p-4"><Database className="h-5 w-5 text-muted-foreground" /><p className="mt-2 text-2xl font-semibold">{fmtBytes(d.db_bytes)}</p><p className="text-xs text-muted-foreground">Database (all records)</p></div>
        <div className="rounded-xl border border-border p-4"><HardDrive className="h-5 w-5 text-muted-foreground" /><p className="mt-2 text-2xl font-semibold">{fmtBytes(fileBytes)}</p><p className="text-xs text-muted-foreground">Files — {fileCount} files (images, PDFs, backups)</p></div>
      </div>
      <section><h3 className="mb-3 text-sm font-semibold">Files by folder</h3>
        {d.buckets.length ? <div className="space-y-3">{d.buckets.map(b => <div key={b.name}><div className="flex justify-between text-sm"><span className="truncate">{b.name}</span><span className="text-muted-foreground">{fmtBytes(b.bytes)} · {b.files} files</span></div><Bar value={b.bytes} max={d.buckets[0].bytes} /></div>)}</div> : <p className="text-sm text-muted-foreground">No files stored.</p>}
      </section>
      <section><h3 className="mb-3 text-sm font-semibold">Biggest database tables</h3>
        <div className="space-y-3">{d.tables.map(t => <div key={t.name}><div className="flex justify-between text-sm"><span className="truncate">{t.name}</span><span className="text-muted-foreground">{fmtBytes(t.bytes)} · ~{t.rows} rows</span></div><Bar value={t.bytes} max={d.tables[0].bytes} /></div>)}</div>
      </section>
      <p className="text-xs text-muted-foreground">Row counts are estimates. To free space use Recycle Bin or Delete All Data.</p>
    </>}
  </div>;
}
