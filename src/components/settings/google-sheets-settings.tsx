import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, CircleAlert, FileSpreadsheet, Link2, Unplug, RefreshCw, Pause, Play, History, RotateCcw, ChevronLeft, ChevronRight, Plus, PlugZap, Settings2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Progress } from '@/components/ui/progress';
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { useConfirm } from '@/hooks/use-confirm';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { formatPresentationDate } from '@/lib/global-preferences';
import { showActionError } from '@/lib/permission-warning';
import { getSheetsOverview, startSheetsConnect, completeSheetsConnect, chooseSheetsSpreadsheet, sheetsSyncAction, updateSheetsSyncSettings, testSheetsConnection } from '@/lib/google-sheets-sync.functions';
import type { SyncStatus } from '@/lib/google-sheets-sync';
import { toast } from 'sonner';
import { GoogleSheetsErrorLog } from './google-sheets-error-log';

function waitForGoogle(popup: Window) {
  return new Promise<{code: string; nonce: string}>((resolve,reject) => {
    const cleanup = () => { window.removeEventListener('message',receive); window.clearInterval(poll); window.clearTimeout(timeout); };
    const receive = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== popup || event.data?.connectorId !== 'google_sheets' || !['appUserConnectorOAuthComplete','appUserConnectorOAuthFailed'].includes(event.data?.type)) return;
      cleanup();
      if (event.data.type==='appUserConnectorOAuthComplete' && typeof event.data.code==='string' && typeof event.data.nonce==='string') resolve({code:event.data.code,nonce:event.data.nonce});
      else reject(new Error(event.data.offlineAccess==='false' ? 'Enable offline access for the Google connector before connecting.' : 'Google authorization did not complete.'));
    };
    window.addEventListener('message',receive);
    const poll = window.setInterval(() => { if (popup.closed) {cleanup();reject(new Error('Google connection window closed.'));} },500);
    const timeout = window.setTimeout(() => {cleanup();popup.close();reject(new Error('Google connection timed out. Try again.'));},600000);
  });
}

export function GoogleSheetsSettings() {
  const {user} = useAuth(), confirm = useConfirm(), qc = useQueryClient();
  const {general} = useGlobalPreferences();
  const get = useServerFn(getSheetsOverview), start = useServerFn(startSheetsConnect), complete = useServerFn(completeSheetsConnect), choose = useServerFn(chooseSheetsSpreadsheet), action = useServerFn(sheetsSyncAction), saveSettings = useServerFn(updateSheetsSyncSettings), test = useServerFn(testSheetsConnection);
  const [logOpen,setLogOpen] = useState(false);
  const [testResult,setTestResult] = useState<{ok:boolean;message:string}|null>(null);
  const [module,setModule] = useState('all'), [status,setStatus] = useState('all'), [from,setFrom] = useState(''), [to,setTo] = useState(''), [page,setPage] = useState(0);
  const [mode,setMode] = useState<'existing'|'new'>('new'), [link,setLink] = useState(''), [title,setTitle] = useState('ShRiAh ERP — Transactions'), [busy,setBusy] = useState(false);
  const query = useQuery({queryKey:['google-sheets-sync',user?.id,module,status,from,to,page],queryFn:() => get({data:{page,...(module==='all'?{}:{module}),...(status==='all'?{}:{status:status as SyncStatus}),...(from?{from}:{}),...(to?{to}:{})}}),enabled:!!user,retry:false,refetchInterval:60000});
  const data = query.data, target = data?.target;
  const refresh = () => qc.invalidateQueries({queryKey:['google-sheets-sync',user?.id]});
  const run = async (fn:()=>Promise<unknown>,message:string) => {setBusy(true);try {await fn();await refresh();toast.success(message);}catch(error){showActionError(error);}finally{setBusy(false);}};
  const connect = async () => {
    const popup = window.open('','google-sheets-oauth','width=600,height=720');
    if (!popup) {showActionError(new Error('Allow popups to connect Google.'));return;}
    setBusy(true);
    try {const {authorizationUrl} = await start();const completion = waitForGoogle(popup);popup.location.href=authorizationUrl;const result = await completion;await complete({data:result});setTestResult(null);await refresh();toast.success('Google authorization saved. Run Test Connection before synchronization.');}
    catch(error){popup.close();showActionError(error);}finally{setBusy(false);}
  };
  const setFilter = (setter:(value:string)=>void,value:string) => {setter(value);setPage(0);};
  const timestamp = (value: string|null|undefined) => value ? formatPresentationDate(value,general) : 'Not yet';
  if (query.isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading Google Sheets…</p>;
  if (query.isError) return <div role="alert" className="space-y-3"><p className="text-destructive">Google Sheets status could not be loaded.</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4"/>Retry</Button></div>;
  if (!data?.allowed) return <p role="alert" className="text-sm text-muted-foreground">Administrator access is required for full ERP exports.</p>;
  const pending = data.counts.pending+data.counts.processing;
  const initialDone = !!target?.initial_completed && pending===0 && data.counts.failed===0;
  return <div className="min-w-0 space-y-7">
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5"><div className="flex items-center gap-3"><FileSpreadsheet className="h-8 w-8 text-success"/><div><h3 className="font-semibold">Google Sheets</h3><p className="text-xs text-muted-foreground">{target?.account_email ?? (data.connected?'Authorized Google account':'No Google account connected')}</p></div></div><div className="flex items-center gap-2"><Badge variant={target?.reconnect_required?'destructive':'secondary'}>{target?.reconnect_required?'Reconnect required':data.connected?'Connected':data.configured?'Not connected':'Setup required'}</Badge><Button size="icon" variant="ghost" aria-label="Refresh Google Sheets status" title="Refresh status" onClick={() => query.refetch()} disabled={query.isFetching}><RefreshCw className="h-4 w-4"/></Button></div></div>
    {!data.configured && <p role="alert" className="text-sm text-destructive">A workspace administrator must configure Google Sheets in App User Connectors.</p>}
    <div className="flex flex-wrap gap-2"><Button onClick={connect} disabled={busy || !data.configured}><Link2 className="h-4 w-4"/>{data.connected?'Reconnect Google Account':'Connect Google Account'}</Button>{data.connected && <Button variant="outline" disabled={busy} onClick={async()=>{setBusy(true);setTestResult(null);try{const res=await test();setTestResult(res);await refresh();}catch(error){showActionError(error);}finally{setBusy(false);}}}><PlugZap className="h-4 w-4"/>Test Connection</Button>}{data.connected && <Button variant="outline" disabled={busy} onClick={async () => {if(await confirm({title:'Disconnect Google Account?',description:'Automatic export will stop and the saved spreadsheet selection will be cleared. Existing Google worksheets and ERP records will remain unchanged.',confirmText:'Disconnect',tone:'warning'})) run(() => action({data:{action:'disconnect'}}),'Google Sheets disconnected');}}><Unplug className="h-4 w-4"/>Disconnect Google Account</Button>}</div>
    {testResult && <p role="status" className={`break-words text-sm ${testResult.ok?'text-success':'text-destructive'}`}>{testResult.message}</p>}
    {data.connected && !target?.spreadsheet_id && <form className="space-y-4 border-y border-border py-5" onSubmit={async event => {event.preventDefault();if(await confirm({title:'Start full ERP export?',description:`Export all ${data.sources.length} active business record sources, including financial, employee and operational data, to this Google spreadsheet. People with spreadsheet access can view exported records.`,confirmText:'Start export',tone:'warning'})) run(() => choose({data:mode==='new'?{title}:{id:link}}),'Spreadsheet selected; historical export queued');}}>
      <div className="flex flex-wrap gap-2"><Button type="button" variant={mode==='new'?'secondary':'ghost'} onClick={() => setMode('new')}><Plus className="h-4 w-4"/>New spreadsheet</Button><Button type="button" variant={mode==='existing'?'secondary':'ghost'} onClick={() => setMode('existing')}><FileSpreadsheet className="h-4 w-4"/>Existing spreadsheet</Button></div>
      {mode==='new'?<div className="space-y-2"><Label htmlFor="gs-title">Spreadsheet name</Label><Input id="gs-title" value={title} maxLength={120} required onChange={e=>setTitle(e.target.value)}/></div>:<div className="space-y-2"><Label htmlFor="gs-link">Google spreadsheet link or ID</Label><Input id="gs-link" value={link} required onChange={e=>setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…"/></div>}
      <Button type="submit" disabled={busy || target?.reconnect_required}><FileSpreadsheet className="h-4 w-4"/>{mode==='new'?'Create & start export':'Select & start export'}</Button>
    </form>}
    {target?.spreadsheet_id && <section className="space-y-4 border-y border-border py-5"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><a href={`https://docs.google.com/spreadsheets/d/${target.spreadsheet_id}/edit`} target="_blank" rel="noopener noreferrer" className="break-words font-medium text-primary underline underline-offset-4">{target.spreadsheet_title}</a><p className="mt-1 break-all text-xs text-muted-foreground">Spreadsheet ID: <span className="font-mono">{target.spreadsheet_id}</span></p><p className="mt-1 text-xs text-muted-foreground">Last successful sync: {timestamp(target.last_success_at)}</p></div><Badge variant="secondary">{target.paused?'Paused':target.reconnect_required?'Connection expired':'Automatic sync active'}</Badge></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={busy} onClick={()=>run(()=>action({data:{action:target.paused?'resume':'pause'}}),target.paused?'Synchronization resumed':'Synchronization paused')}>{target.paused?<Play className="h-4 w-4"/>:<Pause className="h-4 w-4"/>}{target.paused?'Resume':'Pause'}</Button><Button variant="outline" size="sm" disabled={busy || target.initial_requested} onClick={async()=>{if(await confirm({title:'Synchronize historical records again?',description:'Existing worksheet records will be matched by their unique ERP IDs.',confirmText:'Queue full sync'})) run(()=>action({data:{action:'initial'}}),'Historical synchronization queued');}}><History className="h-4 w-4"/>Full historical sync</Button></div>
      <div className="space-y-2"><div className="flex justify-between gap-2 text-xs"><span>{initialDone?'Historical export complete':target.initial_requested?'Scanning historical records':target.initial_completed?'Historical delivery pending':'Historical export not started'}</span><span>{Math.min(target.initial_source,data.sources.length)} / {data.sources.length} sources scanned</span></div><Progress value={data.sources.length?Math.min(100,target.initial_source/data.sources.length*100):0}/>{data.counts.failed>0 && <p className="text-xs text-destructive">{data.counts.failed} failed jobs need attention.</p>}</div>
    </section>}
    {target?.spreadsheet_id && <section className="space-y-3 border-b border-border pb-5"><h3 className="flex items-center gap-2 font-semibold"><Settings2 className="h-4 w-4"/>Sync settings</h3>
      {([['auto','Automatic synchronization','Deliver queued changes to Google Sheets in the background.'],['sync_immediate','Sync every transaction immediately','When off, changes are delivered together once per hour.'],['sync_create','Sync new records','Send created records.'],['sync_update','Sync edits','Send updated records.'],['sync_delete','Sync deletions','Mark deleted records in the sheet.']] as const).map(([key,label,hint])=>{const checked = key==='auto' ? !target.paused : target[key] !== false;return <div key={key} className="flex items-start justify-between gap-4 rounded-md border border-border p-3"><div className="min-w-0"><Label htmlFor={`gs-${key}`} className="font-medium">{label}</Label><p className="text-xs text-muted-foreground">{hint}</p></div><Switch id={`gs-${key}`} checked={checked} disabled={busy} onCheckedChange={value=>run(()=>key==='auto'?action({data:{action:value?'resume':'pause'}}):saveSettings({data:{[key]:value}}),'Sync settings saved')}/></div>;})}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-border p-3 text-sm"><span>Last successful sync</span><span className="font-medium">{timestamp(target.last_success_at)}</span></div>
      <Button variant="outline" size="sm" onClick={()=>setLogOpen(true)}><CircleAlert className="h-4 w-4"/>View sync error logs ({data.counts.failed})</Button><GoogleSheetsErrorLog open={logOpen} onOpenChange={setLogOpen} sources={data.sources} spreadsheetId={target?.spreadsheet_id ?? null} failedCount={data.counts.failed}/>
    </section>}
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{(['pending','processing','successful','failed'] as const).map(value=><div key={value} className="rounded-md border border-border p-3"><p className="text-xs capitalize text-muted-foreground">{value}</p><p className="mt-2 text-2xl font-semibold tabular-nums">{data.counts[value].toLocaleString()}</p></div>)}</div>
    <section className="min-w-0 space-y-4"><div className="flex items-center justify-between gap-3"><h3 className="flex items-center gap-2 font-semibold"><History className="h-4 w-4"/>Sync history</h3><span className="text-xs text-muted-foreground">{data.sources.length} record sources</span></div><div className="grid min-w-0 gap-3 sm:grid-cols-2"><div className="min-w-0 space-y-2"><Label>Module</Label><Select value={module} onValueChange={value=>setFilter(setModule,value)}><SelectTrigger aria-label="Sync module"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All modules</SelectItem>{data.sources.map(source=><SelectItem key={source.table_name} value={source.table_name}>{source.title.replace(/^ERP /,'')}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label>Status</Label><Select value={status} onValueChange={value=>setFilter(setStatus,value)}><SelectTrigger aria-label="Sync status"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All statuses</SelectItem>{(['pending','processing','successful','failed'] as const).map(value=><SelectItem key={value} value={value}>{value}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><Label htmlFor="gs-from">From (UTC)</Label><Input id="gs-from" type="date" value={from} max={to || undefined} onChange={e=>setFilter(setFrom,e.target.value)}/></div><div className="space-y-2"><Label htmlFor="gs-to">To (UTC)</Label><Input id="gs-to" type="date" value={to} min={from || undefined} onChange={e=>setFilter(setTo,e.target.value)}/></div></div>
      <div className="divide-y divide-border border-y border-border">{data.jobs.map(job=><div key={job.id} className="space-y-2 py-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-sm font-medium capitalize">{job.source_table.replaceAll('_',' ')}</p><Badge variant={job.status==='failed'?'destructive':'secondary'}>{job.status==='successful'?<CheckCircle2 className="mr-1 h-3 w-3"/>:job.status==='failed'?<CircleAlert className="mr-1 h-3 w-3"/>:null}{job.status}</Badge></div><p className="break-all text-xs text-muted-foreground">{job.transaction_number?`${job.transaction_number} · `:''}{job.record_id}</p><div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground"><span>{job.operation} · {timestamp(job.created_at)} · {job.attempts} attempts</span>{job.status==='failed' && <Button variant="outline" size="sm" disabled={busy} aria-label={`Retry job ${job.id}`} onClick={()=>run(()=>action({data:{action:'retry',jobId:job.id}}),'Job queued for retry')}><RotateCcw className="h-3 w-3"/>Retry</Button>}</div>{job.error && <p role="alert" className="break-words text-xs text-destructive">{job.error}</p>}</div>)}</div>
      {!data.jobs.length && <p className="py-5 text-center text-sm text-muted-foreground">No matching synchronization jobs.</p>}
      {(page>0 || data.jobs.length===50) && <div className="flex items-center justify-between"><Button variant="outline" size="icon" title="Previous page" aria-label="Previous sync history page" disabled={page===0} onClick={()=>setPage(page-1)}><ChevronLeft className="h-4 w-4"/></Button><span className="text-xs text-muted-foreground">Page {page+1}</span><Button variant="outline" size="icon" title="Next page" aria-label="Next sync history page" disabled={data.jobs.length<50} onClick={()=>setPage(page+1)}><ChevronRight className="h-4 w-4"/></Button></div>}
    </section>
  </div>;
}