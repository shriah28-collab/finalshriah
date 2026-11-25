import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, CircleAlert, FileSpreadsheet, ExternalLink, Unplug, RefreshCw, History, RotateCcw, ChevronLeft, ChevronRight, Plus, PlugZap, Store, Users, Boxes, Mail, ChevronDown, Receipt, Wallet, CalendarCheck, CalendarRange, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { Select, SelectTrigger, SelectContent, SelectItem, SelectValue } from '@/components/ui/select';
import { useAuth } from '@/hooks/use-auth';
import { useConfirm } from '@/hooks/use-confirm';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { formatPresentationDate } from '@/lib/global-preferences';
import { showActionError } from '@/lib/permission-warning';
import { getSheetsOverview, connectSheetsServiceAccount, chooseSheetsSpreadsheet, sheetsSyncAction, testSheetsConnection, enableShopReportSync, enableWholesaleSummarySync, enableStockInventorySync, setExtraReportSync } from '@/lib/google-sheets-sync.functions';
import type { SyncStatus } from '@/lib/google-sheets-sync';
import { EXTRA_REPORTS, type ExtraKey } from '@/lib/google-sheets-extra-reports';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { GoogleSheetsErrorLog } from './google-sheets-error-log';

const sheetUrl = (id: string) => `https://docs.google.com/spreadsheets/d/${id}/edit`;
const jobTitle = (job: { worksheet_name?: string | null; record_id: string; source_table: string }) =>
  job.worksheet_name === 'Wholesale Invoice Summary' ? 'Customer Statements'
  : job.worksheet_name === 'Wholesale Stock Inventory' ? 'Stock Inventory'
  : job.record_id === 'shop-daily-report' ? 'Shop Daily Report'
  : job.record_id.startsWith('extra-report-') ? (EXTRA_REPORTS.find(r => r.key === job.record_id.slice(13))?.title ?? job.worksheet_name ?? job.source_table)
  : job.source_table.replaceAll('_', ' ');

function Card({ children, className }: { children?: ReactNode; className?: string }) {
  return <section className={cn('rounded-2xl border border-border bg-card p-5 shadow-sm', className)}>{children}</section>;
}

function Step({ n, done, title, children }: { n: number; done?: boolean; title: string; children?: ReactNode }) {
  return <div className="flex gap-4">
    <div className={cn('flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold', done ? 'bg-success/15 text-success' : 'bg-primary/10 text-primary')}>
      {done ? <CheckCircle2 className="h-4 w-4" /> : n}
    </div>
    <div className="min-w-0 flex-1 space-y-3 pb-1">
      <p className="pt-1 text-sm font-semibold">{title}</p>
      {children}
    </div>
  </div>;
}

type ReportCardProps = { icon: ReactNode; title: string; text: string; enabled: boolean; disabled?: boolean; hint?: string; busy: boolean; onEnable: () => void; onRefresh: () => void };
function ReportCard({ icon, title, text, enabled, disabled, hint, busy, onEnable, onRefresh }: ReportCardProps) {
  return <div className={cn('flex flex-col justify-between gap-4 rounded-xl border p-4 transition-colors', enabled ? 'border-success/30 bg-success/5' : 'border-border bg-background')}>
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className={cn('flex h-9 w-9 items-center justify-center rounded-lg', enabled ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>{icon}</span>
        <Badge variant="secondary" className={enabled ? 'bg-success/15 text-success' : ''}>{enabled ? 'Active' : 'Off'}</Badge>
      </div>
      <p className="font-semibold">{title}</p>
      <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
    </div>
    {enabled
      ? <Button variant="outline" size="sm" disabled={busy} onClick={onRefresh}><RefreshCw className="h-4 w-4" />Refresh now</Button>
      : <div className="space-y-1"><Button size="sm" disabled={busy || disabled} onClick={onEnable}>Turn on</Button>{disabled && hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}</div>}
  </div>;
}

export function GoogleSheetsSettings() {
  const { user } = useAuth(), confirm = useConfirm(), qc = useQueryClient();
  const { general } = useGlobalPreferences();
  const get = useServerFn(getSheetsOverview), connectAccount = useServerFn(connectSheetsServiceAccount), choose = useServerFn(chooseSheetsSpreadsheet), action = useServerFn(sheetsSyncAction), test = useServerFn(testSheetsConnection);
  const enableReport = useServerFn(enableShopReportSync), enableWholesale = useServerFn(enableWholesaleSummarySync), enableInventory = useServerFn(enableStockInventorySync), setExtra = useServerFn(setExtraReportSync);
  const [logOpen, setLogOpen] = useState(false), [historyOpen, setHistoryOpen] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [status, setStatus] = useState('all'), [page, setPage] = useState(0);
  const [mode, setMode] = useState<'existing' | 'new'>('new'), [link, setLink] = useState(''), [email, setEmail] = useState(''), [title, setTitle] = useState('ShRiAh ERP'), [busy, setBusy] = useState(false);
  const query = useQuery({
    queryKey: ['google-sheets-sync', user?.id, status, page],
    queryFn: () => get({ data: { page, ...(status === 'all' ? {} : { status: status as SyncStatus }) } }),
    enabled: !!user, retry: false, refetchInterval: 60000,
  });
  const data = query.data, target = data?.target;
  const refresh = () => qc.invalidateQueries({ queryKey: ['google-sheets-sync', user?.id] });
  const run = async (fn: () => Promise<unknown>, message: string) => { setBusy(true); try { await fn(); await refresh(); toast.success(message); } catch (error) { showActionError(error); } finally { setBusy(false); } };
  const timestamp = (value: string | null | undefined) => value ? formatPresentationDate(value, general) : 'Not yet';

  // One tap: save the connection, then immediately prove that Google answers.
  const connect = async () => {
    setBusy(true); setTestResult(null);
    try { await connectAccount(); const result = await test(); setTestResult(result); await refresh(); if (result.ok) toast.success('Connected to Google'); }
    catch (error) { showActionError(error); } finally { setBusy(false); }
  };
  const runTest = async () => {
    setBusy(true); setTestResult(null);
    try { setTestResult(await test()); await refresh(); } catch (error) { showActionError(error); } finally { setBusy(false); }
  };

  if (query.isLoading) return <p role="status" className="text-sm text-muted-foreground">Loading Google Sheets…</p>;
  if (query.isError) return <div role="alert" className="space-y-3"><p className="text-destructive">Google Sheets status could not be loaded.</p><Button variant="outline" onClick={() => query.refetch()}><RefreshCw className="h-4 w-4" />Retry</Button></div>;
  if (!data?.allowed) return <p role="alert" className="text-sm text-muted-foreground">Administrator access is required.</p>;

  const hasSheet = !!target?.spreadsheet_id;
  const reportOn = !!target?.report_only;
  const needsAttention = !!target?.reconnect_required;
  const statusLabel = !data.configured ? 'Setup required' : needsAttention ? 'Needs attention' : hasSheet ? 'Connected' : target ? 'Almost ready' : 'Not connected';
  const statusTone = !data.configured || needsAttention ? 'bg-destructive/10 text-destructive' : hasSheet ? 'bg-success/15 text-success' : 'bg-warning/15 text-warning';
  const pending = data.counts.pending + data.counts.processing;

  return <div className="min-w-0 space-y-5">
    {/* Header */}
    <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success"><FileSpreadsheet className="h-6 w-6" /></span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">Google Sheets</h3>
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', statusTone)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel}</span>
          </div>
          <p className="truncate text-sm text-muted-foreground">{hasSheet ? target?.spreadsheet_title : 'Send your daily reports to a live Google spreadsheet'}</p>
        </div>
      </div>
      <div className="flex items-center gap-2">
        {hasSheet && <Button asChild variant="outline" size="sm"><a href={sheetUrl(target!.spreadsheet_id!)} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open sheet</a></Button>}
        <Button size="icon" variant="ghost" aria-label="Refresh" title="Refresh" onClick={() => query.refetch()} disabled={query.isFetching}><RefreshCw className={cn('h-4 w-4', query.isFetching && 'animate-spin')} /></Button>
      </div>
    </Card>

    {/* Get started */}
    {!hasSheet && <Card className="space-y-6">
      <div><h3 className="font-semibold">Get started</h3><p className="text-sm text-muted-foreground">Three quick steps to connect your spreadsheet.</p></div>
      <Step n={1} done={data.configured} title="Add the Google key">
        {data.configured
          ? <p className="text-sm text-muted-foreground">Key found.</p>
          : <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground"><li>In Google Cloud, enable <b>Google Sheets API</b> and <b>Google Drive API</b>.</li><li>Create a <b>Service Account</b> and download its JSON key.</li><li>Add the JSON text as the Cloudflare secret <span className="font-mono text-xs">GOOGLE_SERVICE_ACCOUNT_JSON</span>, then reload.</li></ol>}
      </Step>
      <Step n={2} done={!!target && !needsAttention} title="Connect">
        <Button disabled={busy || !data.configured} onClick={connect}><PlugZap className="h-4 w-4" />{target ? 'Test connection again' : 'Connect Google Sheets'}</Button>
        {testResult && <p role="status" className={cn('break-words text-sm', testResult.ok ? 'text-success' : 'text-destructive')}>{testResult.message}</p>}
      </Step>
      <Step n={3} title="Choose a spreadsheet">
        {target && !needsAttention ? <form className="space-y-4" onSubmit={event => { event.preventDefault(); run(() => choose({ data: mode === 'new' ? { title, email } : { id: link } }), mode === 'new' ? 'Spreadsheet created and shared with you' : 'Spreadsheet connected'); }}>
          <div className="inline-flex rounded-lg bg-muted p-1">
            <button type="button" onClick={() => setMode('new')} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm', mode === 'new' ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}><Plus className="h-4 w-4" />Create for me</button>
            <button type="button" onClick={() => setMode('existing')} className={cn('flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm', mode === 'existing' ? 'bg-background font-medium shadow-sm' : 'text-muted-foreground')}><FileSpreadsheet className="h-4 w-4" />I have one</button>
          </div>
          {mode === 'new'
            ? <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-2"><Label htmlFor="gs-title">Spreadsheet name</Label><Input id="gs-title" value={title} maxLength={120} required onChange={e => setTitle(e.target.value)} /></div>
                <div className="space-y-2"><Label htmlFor="gs-email">Your Google email</Label><Input id="gs-email" type="email" value={email} required onChange={e => setEmail(e.target.value)} placeholder="you@gmail.com" /></div>
              </div>
            : <div className="space-y-3">
                {data.serviceAccountEmail && <div className="rounded-lg border border-border bg-muted/40 p-3 text-xs"><p className="mb-1 flex items-center gap-1.5 font-medium"><Mail className="h-3.5 w-3.5" />Share your sheet with this email (Editor)</p><p className="break-all font-mono">{data.serviceAccountEmail}</p></div>}
                <div className="space-y-2"><Label htmlFor="gs-link">Spreadsheet link</Label><Input id="gs-link" value={link} required onChange={e => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" /></div>
              </div>}
          <Button type="submit" disabled={busy}><FileSpreadsheet className="h-4 w-4" />{mode === 'new' ? 'Create spreadsheet' : 'Use this spreadsheet'}</Button>
        </form> : <p className="text-sm text-muted-foreground">Finish step 2 first.</p>}
      </Step>
    </Card>}

    {/* Reports */}
    {hasSheet && <Card className="space-y-4">
      <div><h3 className="font-semibold">What to send</h3><p className="text-sm text-muted-foreground">Each report becomes a tab in your spreadsheet and stays updated automatically.</p></div>
      <div className="grid gap-3 md:grid-cols-3">
        <ReportCard icon={<Store className="h-4 w-4" />} title="Shop Daily Report" text="Daily POS, cash, bank, credit, purchase, expense and withdraw by shop and cashier." enabled={reportOn} busy={busy || needsAttention}
          onEnable={async () => { if (await confirm({ title: 'Turn on Shop Daily Report?', description: 'Shop daily transactions will be sent to your spreadsheet. An existing Shop Daily Report tab is backed up before its layout is replaced.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableReport(), 'Shop Daily Report queued'); }}
          onRefresh={() => run(() => action({ data: { action: 'initial' } }), 'Refresh queued')} />
        <ReportCard icon={<Users className="h-4 w-4" />} title="Customer Statements" text="Wholesale invoices, payments and running balance for every customer." enabled={!!target?.wholesale_summary_enabled} disabled={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
          onEnable={async () => { if (await confirm({ title: 'Turn on Customer Statements?', description: 'Customer invoices, payments and advances will be kept updated in your spreadsheet.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableWholesale(), 'Customer Statements queued'); }}
          onRefresh={() => run(() => enableWholesale(), 'Refresh queued')} />
        <ReportCard icon={<Boxes className="h-4 w-4" />} title="Stock Inventory" text="Wholesale product stock and purchase value in one overview." enabled={!!target?.stock_inventory_enabled} disabled={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
          onEnable={async () => { if (await confirm({ title: 'Turn on Stock Inventory?', description: 'Wholesale product stock and purchase value will be added to your spreadsheet.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableInventory(), 'Stock Inventory queued'); }}
          onRefresh={() => run(() => enableInventory(), 'Refresh queued')} />
      </div>

      <div className="grid gap-3 md:grid-cols-3">
        {([
          ['purchase_tax', <Receipt key="a" className="h-4 w-4" />, 'Every purchase invoice with supplier, shop, before-tax, VAT, after-tax, paid and outstanding due.'],
          ['daily_closing', <CalendarCheck key="b" className="h-4 w-4" />, 'Each daily closing: cash, expected vs counted, difference and the shop + Wholesale distribution.'],
          ['monthly_summary', <CalendarRange key="c" className="h-4 w-4" />, 'Month by month, shop by shop: sales by type, purchase, expense, withdraw and net.'],
          ['employee_statements', <Users key="d" className="h-4 w-4" />, 'Money given to and received from every employee, with notes.'],
          ['my_wallet', <Wallet key="e" className="h-4 w-4" />, 'Employee wallet deposits and expenses by category and status.'],
          ['company_txn', <Building2 key="f" className="h-4 w-4" />, 'Company income and expense transactions by category.'],
        ] as [ExtraKey, ReactNode, string][]).map(([key, icon, text]) => {
          const spec = EXTRA_REPORTS.find(r => r.key === key)!;
          return <ReportCard key={key} icon={icon} title={spec.title} text={text} enabled={(target?.extra_reports ?? []).includes(key)} disabled={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
            onEnable={async () => { if (await confirm({ title: `Turn on ${spec.title}?`, description: `A "${spec.sheetTitle}" tab will be created in your spreadsheet and kept updated automatically. Existing tabs are never overwritten.`, confirmText: 'Turn on', tone: 'safe' })) run(() => setExtra({ data: { key, enabled: true } }), `${spec.title} queued`); }}
            onRefresh={() => run(() => setExtra({ data: { key, enabled: true } }), 'Refresh queued')} />;
        })}
      </div>
    </Card>}

    {/* Status */}
    {hasSheet && <Card className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h3 className="font-semibold">Sync status</h3><p className="text-sm text-muted-foreground">Last successful sync: <span className="font-medium text-foreground">{timestamp(target?.last_success_at)}</span></p></div>
        <label className="flex items-center gap-3 text-sm"><span>Automatic sync</span><Switch checked={!target?.paused} disabled={busy} onCheckedChange={value => run(() => action({ data: { action: value ? 'resume' : 'pause' } }), value ? 'Automatic sync on' : 'Automatic sync paused')} /></label>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([['pending', 'Waiting', 'bg-warning'], ['processing', 'Sending', 'bg-primary'], ['successful', 'Done', 'bg-success'], ['failed', 'Failed', 'bg-destructive']] as const).map(([key, label, dot]) =>
          <div key={key} className="rounded-xl border border-border bg-background p-3"><p className="flex items-center gap-2 text-xs text-muted-foreground"><span className={cn('h-2 w-2 rounded-full', dot)} />{label}</p><p className="mt-1.5 text-2xl font-semibold tabular-nums">{data.counts[key].toLocaleString()}</p></div>)}
      </div>
      {pending > 0 && <p className="text-xs text-muted-foreground">{pending} update{pending === 1 ? '' : 's'} on the way to Google.</p>}
      {data.counts.failed > 0 && <Button variant="outline" size="sm" onClick={() => setLogOpen(true)}><CircleAlert className="h-4 w-4 text-destructive" />Review {data.counts.failed} failed</Button>}
      <GoogleSheetsErrorLog open={logOpen} onOpenChange={setLogOpen} sources={data.sources} spreadsheetId={target?.spreadsheet_id ?? null} failedCount={data.counts.failed} />
    </Card>}

    {/* History */}
    {hasSheet && <Card className="space-y-4">
      <button type="button" className="flex w-full items-center justify-between text-left" onClick={() => setHistoryOpen(v => !v)} aria-expanded={historyOpen}>
        <span className="flex items-center gap-2 font-semibold"><History className="h-4 w-4" />Recent activity</span>
        <ChevronDown className={cn('h-4 w-4 text-muted-foreground transition-transform', historyOpen && 'rotate-180')} />
      </button>
      {historyOpen && <div className="space-y-4">
        <div className="max-w-[200px]"><Select value={status} onValueChange={value => { setStatus(value); setPage(0); }}><SelectTrigger aria-label="Filter by status"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem>{(['pending', 'processing', 'successful', 'failed'] as const).map(value => <SelectItem key={value} value={value} className="capitalize">{value}</SelectItem>)}</SelectContent></Select></div>
        <div className="divide-y divide-border">
          {data.jobs.map(job => <div key={job.id} className="space-y-1 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium capitalize">{jobTitle(job)}</p>
              <Badge variant={job.status === 'failed' ? 'destructive' : 'secondary'}>{job.status === 'successful' ? <CheckCircle2 className="mr-1 h-3 w-3" /> : job.status === 'failed' ? <CircleAlert className="mr-1 h-3 w-3" /> : null}{job.status}</Badge>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
              <span>{timestamp(job.created_at)} · {job.attempts} attempt{job.attempts === 1 ? '' : 's'}</span>
              {job.status === 'failed' && <Button variant="outline" size="sm" disabled={busy} aria-label={`Retry job ${job.id}`} onClick={() => run(() => action({ data: { action: 'retry', jobId: job.id } }), 'Queued for retry')}><RotateCcw className="h-3 w-3" />Retry</Button>}
            </div>
            {job.error && <p role="alert" className="break-words text-xs text-destructive">{job.error}</p>}
          </div>)}
        </div>
        {!data.jobs.length && <p className="py-4 text-center text-sm text-muted-foreground">Nothing here yet.</p>}
        {(page > 0 || data.jobs.length === 50) && <div className="flex items-center justify-between">
          <Button variant="outline" size="icon" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="text-xs text-muted-foreground">Page {page + 1}</span>
          <Button variant="outline" size="icon" aria-label="Next page" disabled={data.jobs.length < 50} onClick={() => setPage(page + 1)}><ChevronRight className="h-4 w-4" /></Button>
        </div>}
      </div>}
    </Card>}

    {/* Manage */}
    {target && <div className="flex flex-wrap items-center justify-between gap-3 px-1">
      <div className="min-w-0 text-xs text-muted-foreground">{target.account_email && <p className="truncate">Google account: <span className="font-mono">{target.account_email}</span></p>}{testResult && hasSheet && <p className={cn('break-words', testResult.ok ? 'text-success' : 'text-destructive')}>{testResult.message}</p>}</div>
      <div className="flex gap-2">
        {hasSheet && <Button variant="outline" size="sm" disabled={busy} onClick={runTest}><PlugZap className="h-4 w-4" />Test connection</Button>}
        <Button variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={async () => { if (await confirm({ title: 'Disconnect Google Sheets?', description: 'Automatic sending will stop and the spreadsheet choice is cleared. Your Google spreadsheet and ERP records are not deleted.', confirmText: 'Disconnect', tone: 'warning' })) run(() => action({ data: { action: 'disconnect' } }), 'Google Sheets disconnected'); }}><Unplug className="h-4 w-4" />Disconnect</Button>
      </div>
    </div>}
  </div>;
}
