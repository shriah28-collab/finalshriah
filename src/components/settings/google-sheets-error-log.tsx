import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CircleAlert, Copy, RefreshCw, RotateCcw, ChevronLeft, ChevronRight, Inbox } from 'lucide-react';
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { formatPresentationDate } from '@/lib/global-preferences';
import { showActionError } from '@/lib/permission-warning';
import { getSheetsOverview, sheetsSyncAction } from '@/lib/google-sheets-sync.functions';
import type { SyncJob, SyncSource, SyncStatus } from '@/lib/google-sheets-sync';
import { toast } from 'sonner';

type Props = { open: boolean; onOpenChange: (open: boolean) => void; sources: SyncSource[]; spreadsheetId: string | null; failedCount: number };

export function GoogleSheetsErrorLog({ open, onOpenChange, sources, spreadsheetId, failedCount }: Props) {
  const { user } = useAuth(), qc = useQueryClient(), { general } = useGlobalPreferences();
  const get = useServerFn(getSheetsOverview), action = useServerFn(sheetsSyncAction);
  const [module, setModule] = useState('all'), [status, setStatus] = useState('failed'), [from, setFrom] = useState(''), [to, setTo] = useState(''), [page, setPage] = useState(0), [busy, setBusy] = useState(false);
  const query = useQuery({ queryKey: ['google-sheets-sync', user?.id, 'error-log', module, status, from, to, page], enabled: open && !!user, retry: false,
    queryFn: () => get({ data: { page, ...(module === 'all' ? {} : { module }), ...(status === 'all' ? {} : { status: status as SyncStatus }), ...(from ? { from } : {}), ...(to ? { to } : {}) } }) });
  const title = (table: string) => sources.find(s => s.table_name === table)?.title.replace(/^ERP /, '') ?? table.replaceAll('_', ' ');
  const ts = (v?: string | null) => (v ? formatPresentationDate(v, general) : '—');
  const set = (fn: (v: string) => void) => (v: string) => { fn(v); setPage(0); };
  const run = async (fn: () => Promise<unknown>, msg: string) => { setBusy(true); try { await fn(); await qc.invalidateQueries({ queryKey: ['google-sheets-sync', user?.id] }); toast.success(msg); } catch (e) { showActionError(e); } finally { setBusy(false); } };
  const details = (j: SyncJob) => [`Module: ${title(j.source_table)} (${j.source_table})`, `Record ID: ${j.record_id}`, `Operation: ${j.operation}`, `Spreadsheet ID: ${j.spreadsheet_id ?? spreadsheetId ?? '—'}`, `Worksheet: ${j.worksheet_name ?? '—'}`, `Status: ${j.status}`, `HTTP/API status: ${j.error_status ?? '—'}${j.error_code ? ` (${j.error_code})` : ''}`, `Attempts: ${j.attempts}`, `First failed: ${j.first_failed_at ?? '—'}`, `Last retry: ${j.last_attempt_at ?? '—'}`, `Next automatic retry: ${j.auto_retry && j.status === 'failed' ? j.next_attempt_at ?? '—' : 'none'}`, `Error: ${j.error ?? '—'}`].join('\n');
  const copy = async (text: string) => { try { await navigator.clipboard.writeText(text); toast.success('Error details copied'); } catch (e) { showActionError(e); } };
  const jobs = query.data?.jobs ?? [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex w-full flex-col gap-4 overflow-y-auto sm:max-w-2xl">
        <SheetHeader><SheetTitle className="flex items-center gap-2"><CircleAlert className="h-5 w-5 text-destructive" />Sync error logs</SheetTitle><SheetDescription>Failures recorded by the Google Sheets synchronization worker. Retrying re-queues the same record; nothing is duplicated or deleted.</SheetDescription></SheetHeader>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>Module</Label><Select value={module} onValueChange={set(setModule)}><SelectTrigger aria-label="Error log module"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All modules</SelectItem>{sources.map(s => <SelectItem key={s.table_name} value={s.table_name}>{title(s.table_name)}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-1.5"><Label>Status</Label><Select value={status} onValueChange={set(setStatus)}><SelectTrigger aria-label="Error log status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="failed">Failed</SelectItem><SelectItem value="pending">Pending (re-queued)</SelectItem><SelectItem value="processing">Processing</SelectItem><SelectItem value="successful">Successful</SelectItem><SelectItem value="all">All statuses</SelectItem></SelectContent></Select></div>
          <div className="space-y-1.5"><Label htmlFor="gs-err-from">From (UTC)</Label><Input id="gs-err-from" type="date" value={from} max={to || undefined} onChange={e => set(setFrom)(e.target.value)} /></div>
          <div className="space-y-1.5"><Label htmlFor="gs-err-to">To (UTC)</Label><Input id="gs-err-to" type="date" value={to} min={from || undefined} onChange={e => set(setTo)(e.target.value)} /></div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy || (query.data?.counts.failed ?? failedCount) === 0} onClick={() => run(() => action({ data: { action: 'retry_all' } }), 'All failed records queued for retry')}><RotateCcw className="h-4 w-4" />Retry All Failed ({query.data?.counts.failed ?? failedCount})</Button>
          <Button size="sm" variant="outline" disabled={!jobs.length} onClick={() => copy(jobs.map(details).join('\n\n---\n\n'))}><Copy className="h-4 w-4" />Copy all shown</Button>
          <Button size="sm" variant="ghost" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Refresh</Button>
        </div>
        {query.isLoading ? <p role="status" className="text-sm text-muted-foreground">Loading error logs…</p>
          : query.isError ? <div role="alert" className="space-y-2"><p className="text-sm text-destructive">Error logs could not be loaded: {(query.error as Error)?.message}</p><Button size="sm" variant="outline" onClick={() => query.refetch()}>Try again</Button></div>
          : !jobs.length ? <div className="flex flex-col items-center gap-2 rounded-md border border-dashed border-border py-10 text-center"><Inbox className="h-8 w-8 text-muted-foreground" /><p className="font-medium">No sync records match</p><p className="text-sm text-muted-foreground">There are no {status === 'all' ? '' : status} records for these filters.</p></div>
          : <ul className="space-y-3">{jobs.map(j => (
            <li key={j.id} className="space-y-3 rounded-md border border-border p-3">
              <div className="flex flex-wrap items-start justify-between gap-2"><div className="min-w-0"><p className="font-medium">{title(j.source_table)}</p><p className="text-xs text-muted-foreground">{j.operation} · job #{j.id}</p></div><Badge variant={j.status === 'failed' ? 'destructive' : 'secondary'} className="capitalize">{j.status}</Badge></div>
              {j.error && <p role="alert" className="whitespace-pre-wrap break-words rounded bg-destructive/10 p-2 text-sm text-destructive">{j.error}</p>}
              <dl className="grid grid-cols-1 gap-x-4 gap-y-1.5 text-xs sm:grid-cols-2">
                {([['Record ID', j.record_id], ['HTTP/API status', j.error_status ? `${j.error_status}${j.error_code ? ` · ${j.error_code}` : ''}` : (j.error_code ?? '—')], ['Spreadsheet ID', j.spreadsheet_id ?? spreadsheetId ?? '—'], ['Worksheet', j.worksheet_name ?? title(j.source_table)], ['Attempts', String(j.attempts)], ['First failed', ts(j.first_failed_at)], ['Last retry', ts(j.last_attempt_at)], ['Next auto retry', j.status === 'failed' && j.auto_retry ? ts(j.next_attempt_at) : 'None']] as const).map(([k, v]) => <div key={k} className="min-w-0"><dt className="text-muted-foreground">{k}</dt><dd className="break-all font-mono">{v}</dd></div>)}
              </dl>
              <div className="flex flex-wrap gap-2">{j.status === 'failed' && <Button size="sm" variant="outline" disabled={busy} aria-label={`Retry job ${j.id}`} onClick={() => run(() => action({ data: { action: 'retry', jobId: j.id } }), 'Record queued for retry')}><RotateCcw className="h-3 w-3" />Retry</Button>}<Button size="sm" variant="ghost" onClick={() => copy(details(j))}><Copy className="h-3 w-3" />Copy error details</Button></div>
            </li>))}</ul>}
        {(page > 0 || jobs.length === 50) && <div className="flex items-center justify-between"><Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button><span className="text-xs text-muted-foreground">Page {page + 1}</span><Button variant="outline" size="icon" aria-label="Next page" disabled={jobs.length < 50} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button></div>}
      </SheetContent>
    </Sheet>
  );
}
