import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, CircleAlert, FileSpreadsheet, ExternalLink, Unplug, RefreshCw, History, RotateCcw, ChevronLeft, ChevronRight, Plus, PlugZap, Store, Users, Boxes, Mail, ChevronDown, Receipt, Wallet, CalendarCheck, CalendarRange, Building2, Truck } from 'lucide-react';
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
import { getSheetsOverview, connectSheetsServiceAccount, chooseSheetsSpreadsheet, switchSheetsSpreadsheet, revertSheetsSpreadsheet, setMonthFilter, listChangeLog, purgeChangeLog, sheetsSyncAction, testSheetsConnection, enableShopReportSync, enableWholesaleSummarySync, enableStockInventorySync, setExtraReportSync, setLegacyReportSync } from '@/lib/google-sheets-sync.functions';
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

type ToggleRowProps = { icon: ReactNode; title: string; text: string; enabled: boolean; locked?: boolean; hint?: string; busy: boolean; onChange: (on: boolean) => void; onRefresh?: () => void };
function ToggleRow({ icon, title, text, enabled, locked, hint, busy, onChange, onRefresh }: ToggleRowProps) {
  return <div className="flex items-center gap-3 py-3">
    <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-lg', enabled ? 'bg-success/15 text-success' : 'bg-muted text-muted-foreground')}>{icon}</span>
    <div className="min-w-0 flex-1">
      <p className="text-sm font-semibold leading-tight">{title}</p>
      <p className="text-xs leading-snug text-muted-foreground">{locked && hint ? hint : text}</p>
    </div>
    {enabled && onRefresh && <Button size="icon" variant="ghost" className="h-8 w-8 shrink-0" aria-label={`Refresh ${title} now`} title="Refresh now" disabled={busy} onClick={onRefresh}><RefreshCw className="h-4 w-4" /></Button>}
    <Switch checked={enabled} disabled={busy || locked} aria-label={title} onCheckedChange={onChange} />
  </div>;
}

export function GoogleSheetsSettings() {
  const { user } = useAuth(), confirm = useConfirm(), qc = useQueryClient();
  const { general } = useGlobalPreferences();
  const get = useServerFn(getSheetsOverview), connectAccount = useServerFn(connectSheetsServiceAccount), choose = useServerFn(chooseSheetsSpreadsheet), switchFile = useServerFn(switchSheetsSpreadsheet), revertFile = useServerFn(revertSheetsSpreadsheet), monthFilterFn = useServerFn(setMonthFilter), logList = useServerFn(listChangeLog), logPurge = useServerFn(purgeChangeLog), action = useServerFn(sheetsSyncAction), test = useServerFn(testSheetsConnection);
  const enableReport = useServerFn(enableShopReportSync), enableWholesale = useServerFn(enableWholesaleSummarySync), enableInventory = useServerFn(enableStockInventorySync), setExtra = useServerFn(setExtraReportSync), setLegacy = useServerFn(setLegacyReportSync);
  const [logOpen, setLogOpen] = useState(false), [historyOpen, setHistoryOpen] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [status, setStatus] = useState('all'), [page, setPage] = useState(0);
  const [mode, setMode] = useState<'existing' | 'new'>('new'), [link, setLink] = useState(''), [email, setEmail] = useState(''), [title, setTitle] = useState('ShRiAh ERP'), [busy, setBusy] = useState(false);
  const [swMode, setSwMode] = useState<'existing' | 'new'>('existing'), [swLink, setSwLink] = useState(''), [swTitle, setSwTitle] = useState(''), [swEmail, setSwEmail] = useState(''), [swMonth, setSwMonth] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }).slice(0, 7));
  const query = useQuery({
    queryKey: ['google-sheets-sync', user?.id, status, page],
    queryFn: () => get({ data: { page, ...(status === 'all' ? {} : { status: status as SyncStatus }) } }),
    enabled: !!user, retry: false, refetchInterval: 60000,
  });
  const data = query.data, target = data?.target;
  const logQuery = useQuery({ queryKey: ['gs-change-log', user?.id], queryFn: () => logList({ data: { limit: 30 } }), enabled: !!user && !!data?.allowed, retry: false, refetchInterval: 60000 });
  const refreshLog = () => qc.invalidateQueries({ queryKey: ['gs-change-log', user?.id] });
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
    {/* Open sheet (top) */}
    {hasSheet && <div className="space-y-2">
      <Button asChild size="lg" className="w-full sm:w-auto"><a href={sheetUrl(target!.spreadsheet_id!)} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open Google Sheet</a></Button>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium', statusTone)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel}</span>
        <span className="truncate">{target?.spreadsheet_title}</span>
        <span>· Last sync {timestamp(target?.last_success_at)}</span>
      </p>
      <p className={cn('mx-1 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium', target?.month_filter ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border bg-muted/40 text-muted-foreground')}>{target?.month_filter ? `মাস ফিল্টার চালু: ${target.month_filter} — রিপোর্ট শিটে শুধু এই মাসের ডাটা যাচ্ছে` : 'মাস ফিল্টার বন্ধ — সব মাসের ডাটা যাচ্ছে'}</p>
    </div>}
    {!hasSheet && <Card className="flex flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 items-center gap-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-success/15 text-success"><FileSpreadsheet className="h-6 w-6" /></span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold">Google Sheets</h3>
            <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium', statusTone)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel}</span>
          </div>
          <p className="truncate text-sm text-muted-foreground">Send your daily reports to a live Google spreadsheet</p>
        </div>
      </div>
      <Button size="icon" variant="ghost" aria-label="Refresh" title="Refresh" onClick={() => query.refetch()} disabled={query.isFetching}><RefreshCw className={cn('h-4 w-4', query.isFetching && 'animate-spin')} /></Button>
    </Card>}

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

    {/* Reports as toggles */}
    {hasSheet && <Card className="divide-y divide-border !p-4 sm:!p-5">
      <ToggleRow icon={<Store className="h-4 w-4" />} title="Shop Daily Report" text="Daily POS, cash, bank, credit, purchase, expense and withdraw by shop and cashier." enabled={reportOn} locked={reportOn} hint="Always on — the base report the others build on." busy={busy || needsAttention}
        onChange={async on => { if (on && await confirm({ title: 'Turn on Shop Daily Report?', description: 'Shop daily transactions will be sent to your spreadsheet. An existing Shop Daily Report tab is backed up before its layout is replaced.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableReport(), 'Shop Daily Report queued'); }}
        onRefresh={() => run(() => action({ data: { action: 'initial' } }), 'Refresh queued')} />
      <ToggleRow icon={<Users className="h-4 w-4" />} title="Customer Statements" text="Wholesale invoices, payments and running balance for every customer." enabled={!!target?.wholesale_summary_enabled} locked={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
        onChange={async on => { if (!on) { if (await confirm({ title: 'Turn off Customer Statements?', description: 'The tab stays in your spreadsheet but stops updating. Nothing is deleted.', confirmText: 'Turn off', tone: 'warning' })) run(() => setLegacy({ data: { which: 'wholesale', enabled: false } }), 'Customer Statements turned off'); return; } if (await confirm({ title: 'Turn on Customer Statements?', description: 'Customer invoices, payments and advances will be kept updated in your spreadsheet.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableWholesale(), 'Customer Statements queued'); }}
        onRefresh={() => run(() => enableWholesale(), 'Refresh queued')} />
      <ToggleRow icon={<Boxes className="h-4 w-4" />} title="Stock Inventory" text="Wholesale product stock and purchase value in one overview." enabled={!!target?.stock_inventory_enabled} locked={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
        onChange={async on => { if (!on) { if (await confirm({ title: 'Turn off Stock Inventory?', description: 'The tab stays in your spreadsheet but stops updating. Nothing is deleted.', confirmText: 'Turn off', tone: 'warning' })) run(() => setLegacy({ data: { which: 'stock', enabled: false } }), 'Stock Inventory turned off'); return; } if (await confirm({ title: 'Turn on Stock Inventory?', description: 'Wholesale product stock and purchase value will be added to your spreadsheet.', confirmText: 'Turn on', tone: 'safe' })) run(() => enableInventory(), 'Stock Inventory queued'); }}
        onRefresh={() => run(() => enableInventory(), 'Refresh queued')} />
      {([
        ['purchase_tax', <Receipt key="a" className="h-4 w-4" />, 'Every purchase invoice with supplier, VAT, paid and outstanding due.'],
        ['daily_closing', <CalendarCheck key="b" className="h-4 w-4" />, 'Daily closing: cash, expected vs counted, difference, distribution.'],
        ['monthly_summary', <CalendarRange key="c" className="h-4 w-4" />, 'Month by month, shop by shop: sales, purchase, expense, net.'],
        ['employee_statements', <Users key="d" className="h-4 w-4" />, 'Money given to and received from every employee.'],
        ['my_wallet', <Wallet key="e" className="h-4 w-4" />, 'Employee wallet deposits and expenses by category.'],
        ['company_txn', <Building2 key="f" className="h-4 w-4" />, 'Company income and expense transactions.'],
        ['shop_delivery', <Truck key="g" className="h-4 w-4" />, 'Deliveries per delivery man: date, shop, count and amount.'],
        ['change_log', <History key="h" className="h-4 w-4" />, 'Safety copy of every deleted or edited entry. Rows stay even after the ERP entry is gone.'],
      ] as [ExtraKey, ReactNode, string][]).map(([key, icon, text]) => {
        const spec = EXTRA_REPORTS.find(r => r.key === key)!;
        const on = (target?.extra_reports ?? []).includes(key);
        return <ToggleRow key={key} icon={icon} title={spec.title} text={text} enabled={on} locked={!reportOn} hint="Turn on Shop Daily Report first." busy={busy || needsAttention}
          onChange={async next => { if (!next) { if (await confirm({ title: `Turn off ${spec.title}?`, description: `The "${spec.sheetTitle}" tab stays in your spreadsheet but stops updating. Nothing is deleted.`, confirmText: 'Turn off', tone: 'warning' })) run(() => setExtra({ data: { key, enabled: false } }), `${spec.title} turned off`); return; } if (await confirm({ title: `Turn on ${spec.title}?`, description: `A "${spec.sheetTitle}" tab will be created in your spreadsheet and kept updated automatically. Existing tabs are never overwritten.`, confirmText: 'Turn on', tone: 'safe' })) run(() => setExtra({ data: { key, enabled: true } }), `${spec.title} queued`); }}
          onRefresh={() => run(() => setExtra({ data: { key, enabled: true } }), 'Refresh queued')} />;
      })}
      <div className="flex items-center gap-3 py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground"><RefreshCw className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1"><p className="text-sm font-semibold leading-tight">Automatic sync</p><p className="text-xs leading-snug text-muted-foreground">{pending > 0 ? `${pending} update${pending === 1 ? '' : 's'} on the way to Google.` : 'Keeps every tab up to date as records change.'}</p></div>
        <Switch checked={!target?.paused} disabled={busy} aria-label="Automatic sync" onCheckedChange={value => run(() => action({ data: { action: value ? 'resume' : 'pause' } }), value ? 'Automatic sync on' : 'Automatic sync paused')} />
      </div>
      {data.counts.failed > 0 && <div className="pt-3"><Button variant="outline" size="sm" onClick={() => setLogOpen(true)}><CircleAlert className="h-4 w-4 text-destructive" />Review {data.counts.failed} failed</Button></div>}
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

    {/* Deleted & changed log */}
    {hasSheet && <Card className="space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div><h3 className="text-sm font-semibold">Deleted & Changed Log</h3>
          <p className="text-xs text-muted-foreground">ডিলিট বা এডিট হওয়া প্রতিটা এন্ট্রির কপি এখানে (আর Google Sheet-এর "Deleted and Changed Log" ট্যাবে) থেকে যায়। "স্থায়ীভাবে মোছো" চাপলে এখান থেকে ও শিট থেকে একেবারে চলে যাবে।</p></div>
        {!!logQuery.data?.total && <Button variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={async () => { if (await confirm({ title: 'পুরো Log স্থায়ীভাবে মুছবে?', description: `${logQuery.data?.total} টা লাইন ডাটাবেস ও Google Sheet দুই জায়গা থেকেই চিরতরে মুছে যাবে। এটা ফেরানো যাবে না।`, confirmText: 'সব মুছে ফেলো', tone: 'warning' })) run(async () => { await logPurge({ data: { all: true } }); await refreshLog(); }, 'পুরো Log মুছে ফেলা হয়েছে'); }}>সব স্থায়ীভাবে মোছো</Button>}
      </div>
      {logQuery.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
      {logQuery.isError && <p role="alert" className="text-xs text-destructive">Log লোড করা যায়নি। Log চালু করতে উপরে "Deleted and Changed Log" অন করো।</p>}
      {!!logQuery.data && !logQuery.data.rows.length && <p className="py-3 text-center text-sm text-muted-foreground">এখনো কোনো ডিলিট বা এডিট নেই।</p>}
      <div className="space-y-2">
        {logQuery.data?.rows.map(row => <div key={row.id} className="min-w-0 space-y-1 rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">{row.action}</Badge><span className="font-medium">{row.module}</span>{row.rec_date && <span className="text-xs text-muted-foreground">{row.rec_date}</span>}{!!row.amount && <span className="text-xs font-medium">SAR {row.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>}</div>
            <Button variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={async () => { if (await confirm({ title: 'স্থায়ীভাবে মুছবে?', description: 'এই লাইনটা ডাটাবেস ও Google Sheet থেকে চিরতরে মুছে যাবে।', confirmText: 'মুছে ফেলো', tone: 'warning' })) run(async () => { await logPurge({ data: { ids: [row.id] } }); await refreshLog(); }, 'স্থায়ীভাবে মোছা হয়েছে'); }}>স্থায়ীভাবে মোছো</Button>
          </div>
          <p className="text-xs text-muted-foreground">{row.day} {row.time} · {row.who}</p>
          {row.details && <p className="break-words text-xs">{row.details}</p>}
        </div>)}
      </div>
      {!!logQuery.data && logQuery.data.total > logQuery.data.rows.length && <p className="text-center text-xs text-muted-foreground">সর্বশেষ {logQuery.data.rows.length} টা দেখানো হচ্ছে (মোট {logQuery.data.total})</p>}
    </Card>}

    {/* Monthly file switch */}
    {hasSheet && <Card className="space-y-3 p-4">
      <div><h3 className="text-sm font-semibold">নতুন মাসের Google Sheet ফাইল / Switch monthly file</h3>
        <p className="text-xs text-muted-foreground">নতুন মাসের জন্য Google Sheet বানিয়ে লিংক দিয়ে সেটাতে যাও। পুরোনো ফাইল যেমন আছে তেমনই থাকবে। রিপোর্ট শিটগুলোতে শুধু সিলেক্ট করা মাসের ডাটা যাবে।</p></div>
      <div className="space-y-1"><Label htmlFor="sw-link">নতুন মাসের Google Sheet link</Label><Input id="sw-link" value={swLink} onChange={e => setSwLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" /><p className="text-xs text-muted-foreground">Google Sheets-এ নতুন ফাইল বানিয়ে এই ইমেইলে Editor হিসেবে শেয়ার কর: <span className="font-mono">{data.serviceAccountEmail}</span></p></div>
      <div className="space-y-1"><Label htmlFor="sw-month">কোন মাসের ডাটা (Saudi)</Label><Input id="sw-month" type="month" value={swMonth} onChange={e => setSwMonth(e.target.value)} className="max-w-[12rem]" /></div>
      <Button disabled={busy || !swMonth || !swLink.trim()} onClick={async () => {
        if (!await confirm({ title: 'Google Sheet ফাইল বদলাবে?', description: `এখন থেকে ${swMonth} মাসের ডাটা নতুন ফাইলে যাবে। পুরোনো ফাইল অপরিবর্তিত থাকবে।`, confirmText: 'ফাইল বদলাও', tone: 'warning' })) return;
        run(async () => { const r = await switchFile({ data: { id: swLink.trim(), month: swMonth } }); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); setSwLink(''); }, 'ফাইল বদলানো হয়েছে, নতুন ফাইল ভরা শুরু হয়েছে');
      }}><FileSpreadsheet className="h-4 w-4" />এই ফাইলে যাও</Button>
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {target?.prev_spreadsheet_id && <Button variant="outline" size="sm" disabled={busy} onClick={async () => { if (await confirm({ title: 'আগের ফাইলে ফিরে যাবে?', description: `"${target.prev_spreadsheet_title ?? 'আগের ফাইল'}" ফাইলে আবার ডাটা যেতে শুরু করবে। এখনকার ফাইল যেমন আছে তেমনই থাকবে।`, confirmText: 'ফিরে যাও', tone: 'warning' })) run(async () => { const r = await revertFile(); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); }, 'আগের ফাইলে ফেরা হয়েছে'); }}><RotateCcw className="h-4 w-4" />আগের ফাইলে ফিরে যাও{target.prev_spreadsheet_title ? ` (${target.prev_spreadsheet_title})` : ''}</Button>}
        {target?.month_filter && <Button variant="outline" size="sm" disabled={busy} onClick={async () => { if (await confirm({ title: 'মাস ফিল্টার বন্ধ করবে?', description: 'এখন থেকে রিপোর্ট শিটে সব মাসের ডাটা যাবে।', confirmText: 'বন্ধ করো', tone: 'warning' })) run(async () => { await monthFilterFn({ data: { month: null } }); }, 'মাস ফিল্টার বন্ধ হয়েছে'); }}>মাস ফিল্টার বন্ধ করো</Button>}
        {!target?.month_filter && <Button variant="outline" size="sm" disabled={busy || !swMonth} onClick={() => run(async () => { await monthFilterFn({ data: { month: swMonth } }); }, `মাস ফিল্টার চালু: ${swMonth}`)}>এই ফাইলে শুধু {swMonth || 'নির্বাচিত'} মাস রাখো</Button>}
      </div>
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
