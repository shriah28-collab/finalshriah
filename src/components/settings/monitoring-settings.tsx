import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Link } from '@tanstack/react-router';
import { Activity, RefreshCw, Database, ShieldCheck, Bell, Mail, HardDrive, Archive, Clock } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { getSystemDiagnostics, getSettingsAudit } from '@/lib/global-settings.functions';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { useAuth } from '@/hooks/use-auth';
import { formatPresentationDate } from '@/lib/global-preferences';
import { PreferenceSelect } from './preference-controls';

export function SystemHealthSettings() {
  const { user } = useAuth();
  const get = useServerFn(getSystemDiagnostics);
  const { general } = useGlobalPreferences();
  const query = useQuery({ queryKey: ['system-diagnostics', user?.id], queryFn: () => get(), enabled: !!user, retry: false });
  return <div className="space-y-5"><div className="flex items-center justify-between gap-3"><p className="text-xs text-muted-foreground">{query.data ? `Checked ${formatPresentationDate(query.data.checkedAt, general)}` : 'Not yet checked'}</p><Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => query.refetch()}><RefreshCw className={query.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />Refresh</Button></div>
    {query.isLoading && <p role="status">Checking services…</p>}{query.isError && <p role="alert" className="text-destructive">Diagnostics could not be loaded.</p>}
    {query.data && <div className="grid gap-3 sm:grid-cols-2">{([{ key: 'database', label: 'Database connection', Icon: Database }, { key: 'authentication', label: 'Authentication', Icon: ShieldCheck }, { key: 'push', label: 'Push registration', Icon: Bell }, { key: 'email', label: 'Email delivery', Icon: Mail }, { key: 'storage', label: 'Storage usage', Icon: HardDrive }, { key: 'backup', label: 'Backup snapshots', Icon: Archive }, { key: 'jobs', label: 'Background jobs', Icon: Clock }] as const).map(({ key, label, Icon }) => {
      const item = query.data[key];
      return <div key={key} className="rounded-md border border-border p-4"><div className="flex items-start justify-between gap-3"><Icon className="h-5 w-5 text-muted-foreground" /><Badge variant={item.status === 'critical' ? 'destructive' : 'secondary'} className={item.status === 'healthy' ? 'bg-success/10 text-success' : item.status === 'warning' ? 'bg-warning/10 text-warning' : ''}>{item.status}</Badge></div><h3 className="mt-3 text-sm font-semibold">{label}</h3><p className="mt-1 text-xs text-muted-foreground">{item.detail}</p></div>;
    })}</div>}
  </div>;
}

export function AuditSettings() {
  const get = useServerFn(getSettingsAudit);
  const { user: account } = useAuth();
  const preferences = useGlobalPreferences();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('all');
  const [module, setModule] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(0);
  const query = useQuery({ queryKey: ['settings-operation-audit', account?.id], queryFn: () => get(), retry: false });
  const rows = (query.data ?? []).filter(row => (status === 'all' || row.status === status) && (module === 'all' || row.module === module) && (!from || row.created_at.slice(0, 10) >= from) && (!to || row.created_at.slice(0, 10) <= to) && `${row.module} ${row.action} ${row.user_id} ${row.userName}`.toLowerCase().includes(search.toLowerCase()));
  const size = preferences.user.appearance.pageSize;
  return <div className="space-y-5"><div className="flex flex-wrap gap-2"><Button asChild variant="outline"><Link to="/activity"><Activity className="h-4 w-4" />Business activity log</Link></Button><Button size="icon" variant="outline" title="Refresh operation history" aria-label="Refresh operation history" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" /></Button></div>
    <div className="grid gap-3 sm:grid-cols-2"><Input aria-label="Search operation history" placeholder="Search module, action or user ID" value={search} onChange={event => { setSearch(event.target.value); setPage(0); }} /><PreferenceSelect label="Result" value={status} options={['all', 'success', 'failed', 'blocked'].map(value => ({ value, label: value }))} onChange={value => { setStatus(value); setPage(0); }} /></div>
    <div className="grid gap-3 sm:grid-cols-3"><PreferenceSelect label="Module" value={module} options={['all', ...new Set((query.data ?? []).map(row => row.module))].map(value => ({ value, label: value }))} onChange={value => { setModule(value); setPage(0); }} /><div className="space-y-2"><label htmlFor="audit-from" className="text-sm font-medium">From (UTC)</label><Input id="audit-from" type="date" value={from} max={to || undefined} onChange={event => { setFrom(event.target.value); setPage(0); }} /></div><div className="space-y-2"><label htmlFor="audit-to" className="text-sm font-medium">To (UTC)</label><Input id="audit-to" type="date" value={to} min={from || undefined} onChange={event => { setTo(event.target.value); setPage(0); }} /></div></div>
    {query.isLoading && <p>Loading protected history…</p>}{query.isError && <p role="alert" className="text-destructive">Operation history is unavailable for this account.</p>}
    <div className="divide-y divide-border border-y border-border">{rows.slice(page * size, (page + 1) * size).map(row => <div key={row.id} className="py-3"><div className="flex justify-between gap-3"><p className="text-sm font-medium">{row.module}</p><Badge variant="secondary">{row.status}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{row.action.replaceAll('_', ' ')} · {formatPresentationDate(row.created_at, preferences.general)}</p><p className="mt-1 break-all text-xs text-muted-foreground">User: {row.userName}</p></div>)}</div>
    {!query.isLoading && !query.isError && !rows.length && <p className="text-sm text-muted-foreground">No matching operation history.</p>}
    {rows.length > size && <div className="flex justify-between"><Button variant="outline" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</Button><span className="text-xs">Page {page + 1}</span><Button variant="outline" disabled={(page + 1) * size >= rows.length} onClick={() => setPage(page + 1)}>Next</Button></div>}
    <p className="text-xs text-muted-foreground">Latest 100 settings operations. Business changes remain in the existing Activity log. Security and audit history cannot be cleared here.</p>
  </div>;
}