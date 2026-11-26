import { useState, type ReactNode } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { CheckCircle2, CircleAlert, FileSpreadsheet, ExternalLink, Unplug, RefreshCw, History, RotateCcw, ChevronLeft, ChevronRight, Plus, PlugZap, Store, Users, Boxes, Mail, ChevronDown, Copy, Check, Receipt, Wallet, CalendarCheck, CalendarRange, Building2, Truck } from 'lucide-react';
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
import { getSheetsOverview, connectSheetsServiceAccount, chooseSheetsSpreadsheet, switchSheetsSpreadsheet, revertSheetsSpreadsheet, listMonthFiles, setMonthFilter, listChangeLog, purgeChangeLog, sheetsSyncAction, testSheetsConnection, enableShopReportSync, enableWholesaleSummarySync, enableStockInventorySync, setExtraReportSync, setLegacyReportSync } from '@/lib/google-sheets-sync.functions';
import type { SyncStatus } from '@/lib/google-sheets-sync';
import { EXTRA_REPORTS, type ExtraKey } from '@/lib/google-sheets-extra-reports';
import { toast } from 'sonner';
import { useAuth } from '@/hooks/use-auth';
import { monthFileTitle } from '@/lib/month-file-title';
import { cn } from '@/lib/utils';
import { GoogleSheetsErrorLog } from './google-sheets-error-log';
import { useTr } from '@/lib/use-tr';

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

/** Tap-to-copy box for the Google service-account email the user must share the sheet with. */
function CopyEmail({ email }: { email: string }) {
  const tr = useTr();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(email); } catch {
      const area = document.createElement('textarea'); area.value = email; document.body.appendChild(area); area.select();
      try { document.execCommand('copy'); } catch { /* the email stays visible to copy by hand */ }
      area.remove();
    }
    setCopied(true); toast.success(tr('Email copied', 'মেইল কপি হয়েছে')); window.setTimeout(() => setCopied(false), 2000);
  };
  return <button type="button" onClick={copy} aria-label={tr('Copy email', 'মেইল কপি করো')} className="flex min-h-14 w-full items-center gap-3 rounded-xl border-2 border-dashed border-success/50 bg-success/5 px-3 py-2 text-left transition-colors hover:bg-success/10">
    <span className="min-w-0 flex-1 break-all font-mono text-[13px] font-semibold leading-snug">{email}</span>
    <span className={cn('inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold', copied ? 'bg-success text-success-foreground' : 'border border-success/50 bg-background text-success')}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? tr('Copied', 'কপি হয়েছে') : tr('Copy', 'কপি')}</span>
  </button>;
}

/** Card whose body is folded until the header is tapped. */
function FoldCard({ title, summary, open, onToggle, children }: { title: string; summary?: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    <button type="button" onClick={onToggle} aria-expanded={open} className="flex min-h-16 w-full items-center gap-3 px-5 text-left">
      <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">{title}</span>{summary && <span className="mt-0.5 block text-xs text-muted-foreground">{summary}</span>}</span>
      <ChevronDown className={cn('h-5 w-5 shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
    </button>
    {open && <div className="border-t border-border">{children}</div>}
  </section>;
}

export function GoogleSheetsSettings() {
  const tr = useTr();
  const [reportsOpen, setReportsOpen] = useState(false), [changeLogOpen, setChangeLogOpen] = useState(false);
  const { user } = useAuth(), confirm = useConfirm(), qc = useQueryClient();
  const { general } = useGlobalPreferences();
  const get = useServerFn(getSheetsOverview), connectAccount = useServerFn(connectSheetsServiceAccount), choose = useServerFn(chooseSheetsSpreadsheet), switchFile = useServerFn(switchSheetsSpreadsheet), revertFile = useServerFn(revertSheetsSpreadsheet), monthFilterFn = useServerFn(setMonthFilter), logList = useServerFn(listChangeLog), logPurge = useServerFn(purgeChangeLog), action = useServerFn(sheetsSyncAction), test = useServerFn(testSheetsConnection);
  const enableReport = useServerFn(enableShopReportSync), enableWholesale = useServerFn(enableWholesaleSummarySync), enableInventory = useServerFn(enableStockInventorySync), setExtra = useServerFn(setExtraReportSync), setLegacy = useServerFn(setLegacyReportSync);
  const [logOpen, setLogOpen] = useState(false), [historyOpen, setHistoryOpen] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [status, setStatus] = useState('all'), [page, setPage] = useState(0);
  const [mode, setMode] = useState<'existing' | 'new'>('new'), [link, setLink] = useState(''), [email, setEmail] = useState(''), [title, setTitle] = useState('ShRiAh ERP'), [busy, setBusy] = useState(false);
  const { user: authUser } = useAuth(); const myEmail = authUser?.email ?? '';
  const [swMode, setSwMode] = useState<'existing' | 'new'>('existing'), [swLink, setSwLink] = useState(''), [swTitle, setSwTitle] = useState(''), [swEmail, setSwEmail] = useState(''), [swMonth, setSwMonth] = useState(new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Riyadh' }).slice(0, 7));
  const query = useQuery({
    queryKey: ['google-sheets-sync', user?.id, status, page],
    queryFn: () => get({ data: { page, ...(status === 'all' ? {} : { status: status as SyncStatus }) } }),
    enabled: !!user, retry: false, refetchInterval: 60000,
  });
  const data = query.data, target = data?.target;
  const filesFn = useServerFn(listMonthFiles);
  const filesQuery = useQuery({ queryKey: ['gs-month-files', user?.id, target?.spreadsheet_id], queryFn: () => filesFn(), enabled: !!user && !!data?.allowed && !!target?.spreadsheet_id, retry: false });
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
  const reportsTotal = 11; // Shop Daily Report, Customer Statements, Stock Inventory + the 8 extra reports listed below
  const reportsEnabled = (reportOn ? 1 : 0) + (target?.wholesale_summary_enabled ? 1 : 0) + (target?.stock_inventory_enabled ? 1 : 0) + (target?.extra_reports ?? []).length;

  return <div className="min-w-0 space-y-5">
    {/* Open sheet (top) */}
    {hasSheet && <div className="space-y-2">
      <Button asChild size="lg" className="w-full sm:w-auto"><a href={sheetUrl(target!.spreadsheet_id!)} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" />Open Google Sheet</a></Button>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-muted-foreground">
        <span className={cn('inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 font-medium', statusTone)}><span className="h-1.5 w-1.5 rounded-full bg-current" />{statusLabel}</span>
        <span className="truncate">{target?.spreadsheet_title}</span>
        <span>· Last sync {timestamp(target?.last_success_at)}</span>
      </p>
      <p className={cn('mx-1 inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-medium', target?.month_filter ? 'border-primary/30 bg-primary/10 text-primary' : 'border-border bg-muted/40 text-muted-foreground')}>{target?.month_filter ? tr(`Month filter on: ${target.month_filter} — only this month's data goes to the report sheets`, `মাস ফিল্টার চালু: ${target.month_filter} — রিপোর্ট শিটে শুধু এই মাসের ডাটা যাচ্ছে`) : tr('Month filter off — data from all months is sent', 'মাস ফিল্টার বন্ধ — সব মাসের ডাটা যাচ্ছে')}</p>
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
                {data.serviceAccountEmail && <div className="space-y-2"><p className="flex items-center gap-1.5 text-xs font-medium"><Mail className="h-3.5 w-3.5" />{tr('Share your sheet with this email (Editor). Tap to copy.', 'এই মেইলে শিট Editor হিসেবে শেয়ার করো। ট্যাপ করলেই কপি হবে।')}</p><CopyEmail email={data.serviceAccountEmail} /></div>}
                <div className="space-y-2"><Label htmlFor="gs-link">Spreadsheet link</Label><Input id="gs-link" value={link} required onChange={e => setLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" /></div>
              </div>}
          <Button type="submit" disabled={busy}><FileSpreadsheet className="h-4 w-4" />{mode === 'new' ? 'Create spreadsheet' : 'Use this spreadsheet'}</Button>
        </form> : <p className="text-sm text-muted-foreground">Finish step 2 first.</p>}
      </Step>
    </Card>}

    {/* Reports as toggles */}
    {hasSheet && <FoldCard title={tr('Reports sent to the sheet', 'কোন রিপোর্ট শিটে যাবে')} summary={tr(`${reportsEnabled} of ${reportsTotal} on${data.counts.failed > 0 ? ` · ${data.counts.failed} failed` : ''}`, `${reportsTotal}টির মধ্যে ${reportsEnabled}টি চালু${data.counts.failed > 0 ? ` · ${data.counts.failed}টি ব্যর্থ` : ''}`)} open={reportsOpen} onToggle={() => setReportsOpen(v => !v)}>
    <div className="divide-y divide-border px-4 py-1 sm:px-5">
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
    </div>
    </FoldCard>}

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

    {/* Deleted & changed log (folded) */}
    {hasSheet && <FoldCard title="Deleted & Changed Log" summary={logQuery.data ? tr(`${logQuery.data.total} entries`, `${logQuery.data.total}টি এন্ট্রি`) : undefined} open={changeLogOpen} onToggle={() => setChangeLogOpen(v => !v)}>
      <div className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">{tr('A copy of every deleted or edited entry stays here (and in the "Deleted and Changed Log" tab of your Google Sheet). Deleting a line here removes it from the sheet too.', 'ডিলিট বা এডিট হওয়া প্রতিটা এন্ট্রির কপি এখানে (আর Google Sheet-এর "Deleted and Changed Log" ট্যাবে) থেকে যায়। "স্থায়ীভাবে মোছো" চাপলে এখান থেকে ও শিট থেকে একেবারে চলে যাবে।')}</p>
          {!!logQuery.data?.total && <Button variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={async () => { if (await confirm({ title: tr('Permanently delete the whole log?', 'পুরো Log স্থায়ীভাবে মুছবে?'), description: tr(`${logQuery.data?.total} lines will be removed from the database and the Google Sheet. This cannot be undone.`, `${logQuery.data?.total} টা লাইন ডাটাবেস ও Google Sheet দুই জায়গা থেকেই চিরতরে মুছে যাবে। এটা ফেরানো যাবে না।`), confirmText: tr('Delete all', 'সব মুছে ফেলো'), tone: 'warning' })) run(async () => { await logPurge({ data: { all: true } }); await refreshLog(); }, tr('The whole log was deleted', 'পুরো Log মুছে ফেলা হয়েছে')); }}>{tr('Delete all permanently', 'সব স্থায়ীভাবে মোছো')}</Button>}
        </div>
        {logQuery.isLoading && <p className="text-xs text-muted-foreground">Loading…</p>}
        {logQuery.isError && <p role="alert" className="text-xs text-destructive">{tr('The log could not be loaded. Turn on "Deleted and Changed Log" in the reports list to enable it.', 'Log লোড করা যায়নি। Log চালু করতে "Deleted and Changed Log" অন করো।')}</p>}
        {!!logQuery.data && !logQuery.data.rows.length && <p className="py-3 text-center text-sm text-muted-foreground">{tr('Nothing has been deleted or edited yet.', 'এখনো কোনো ডিলিট বা এডিট নেই।')}</p>}
        <div className="space-y-2">
          {logQuery.data?.rows.map(row => <div key={row.id} className="min-w-0 space-y-1 rounded-lg border border-border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-sm"><Badge variant="outline">{row.action}</Badge><span className="font-medium">{row.module}</span>{row.rec_date && <span className="text-xs text-muted-foreground">{row.rec_date}</span>}{!!row.amount && <span className="text-xs font-medium">SAR {row.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</span>}</div>
              <Button variant="outline" size="sm" disabled={busy} className="text-destructive hover:text-destructive" onClick={async () => { if (await confirm({ title: tr('Delete permanently?', 'স্থায়ীভাবে মুছবে?'), description: tr('This line will be removed from the database and the Google Sheet.', 'এই লাইনটা ডাটাবেস ও Google Sheet থেকে চিরতরে মুছে যাবে।'), confirmText: tr('Delete', 'মুছে ফেলো'), tone: 'warning' })) run(async () => { await logPurge({ data: { ids: [row.id] } }); await refreshLog(); }, tr('Deleted permanently', 'স্থায়ীভাবে মোছা হয়েছে')); }}>{tr('Delete', 'মোছো')}</Button>
            </div>
            <p className="text-xs text-muted-foreground">{row.day} {row.time} · {row.who}</p>
            {row.details && <p className="break-words text-xs">{row.details}</p>}
          </div>)}
        </div>
        {!!logQuery.data && logQuery.data.total > logQuery.data.rows.length && <p className="text-center text-xs text-muted-foreground">{tr(`Showing the latest ${logQuery.data.rows.length} of ${logQuery.data.total}`, `সর্বশেষ ${logQuery.data.rows.length} টা দেখানো হচ্ছে (মোট ${logQuery.data.total})`)}</p>}
      </div>
    </FoldCard>}

    {/* Share email + monthly file switch */}
    {hasSheet && data.serviceAccountEmail && <Card className="space-y-3 p-5">
      <div><h3 className="text-[15px] font-semibold">{tr('Share your sheet with this email', 'যে মেইলে শিট শেয়ার করবি')}</h3><p className="text-xs text-muted-foreground">{tr('Tap the email to copy it.', 'মেইলটা ট্যাপ করলেই কপি হয়ে যাবে')}</p></div>
      <CopyEmail email={data.serviceAccountEmail} />
      <ol className="space-y-2 text-[13px] leading-snug text-muted-foreground">
        <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-[11px] font-bold text-success">1</span><span>{tr('Open your Google Sheet and tap ', 'নিজের Google Sheet খোলো → ওপরে ডানে ')}<b>Share</b>.</span></li>
        <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-[11px] font-bold text-success">2</span><span>{tr('Paste the email above and give it ', 'ওপরের মেইলটা পেস্ট করো আর অনুমতি দাও ')}<b>Editor</b>.</span></li>
        <li className="flex gap-2.5"><span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success/15 text-[11px] font-bold text-success">3</span><span>{tr('Paste the sheet link below and switch to it.', 'শিটের লিংক নিচের মাসের ফাইলে বসিয়ে ফাইলে যাও চাপো।')}</span></li>
      </ol>
    </Card>}

    {hasSheet && <Card className="space-y-3 p-5">
      <div><h3 className="text-[15px] font-semibold">{tr('Monthly file', 'মাসের ফাইল')}</h3>
        <p className="text-xs text-muted-foreground">{tr('Create a Google Sheet for the new month and switch to it by link. The old file stays as it is. The report sheets will get only the selected month.', 'নতুন মাসের জন্য Google Sheet বানিয়ে লিংক দিয়ে সেটাতে যাও। পুরোনো ফাইল যেমন আছে তেমনই থাকবে। রিপোর্ট শিটগুলোতে শুধু সিলেক্ট করা মাসের ডাটা যাবে।')}</p></div>
      {(filesQuery.data?.files.length ?? 0) > 0 && <div className="space-y-2">
        <p className="text-[13px] font-semibold">{tr('Your month files (tap to switch)', 'তোমার মাসের ফাইলগুলো (ট্যাপ করে বদলাও)')}</p>
        <ul className="divide-y divide-border rounded-xl border border-border">
          {filesQuery.data!.files.map(f => { const current = f.spreadsheet_id === filesQuery.data!.currentId; return <li key={f.spreadsheet_id} className="flex items-center gap-3 px-3 py-2.5">
            <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-medium">{f.title ?? f.spreadsheet_id}</p><p className="text-[11px] text-muted-foreground">{f.month ?? tr('All months', 'সব মাস')}</p></div>
            {current ? <span className="rounded-full bg-success/15 px-2.5 py-1 text-[11px] font-semibold text-success">{tr('Current', 'এখন চলছে')}</span>
              : <Button size="sm" variant="outline" disabled={busy} onClick={async () => {
                if (!await confirm({ title: tr(`Switch to "${f.title ?? 'this file'}"?`, `"${f.title ?? 'এই ফাইলে'}" যাবে?`), description: tr(`From now on ${f.month ?? 'all'} data goes to this file. The current file stays unchanged.`, `এখন থেকে ${f.month ?? 'সব মাসের'} ডাটা এই ফাইলে যাবে। বর্তমান ফাইল অপরিবর্তিত থাকবে।`), confirmText: tr('Switch', 'বদলাও'), tone: 'warning' })) return;
                run(async () => { const r = await switchFile({ data: { id: f.spreadsheet_id, month: f.month ?? null } }); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); await qc.invalidateQueries({ queryKey: ['gs-month-files'] }); }, tr('File switched. It is being filled.', 'ফাইল বদলানো হয়েছে, ভরা শুরু হয়েছে'));
              }}>{tr('Switch', 'বদলাও')}</Button>}
          </li>; })}
        </ul>
      </div>}
      <div className="space-y-2 rounded-xl border border-primary/30 bg-primary/5 p-3">
        <p className="text-[13px] font-semibold">{tr('Create the new month file for me', 'আমার জন্য নতুন মাসের ফাইল বানাও')}</p>
        <p className="text-xs text-muted-foreground">{tr('Name: ', 'নাম: ')}<b>{swMonth ? monthFileTitle(swMonth) : '—'}</b>{tr('. It is shared with your Google email as Editor and the old file stays unchanged.', '। ফাইলটা তোমার Google মেইলে Editor হিসেবে শেয়ার হবে, পুরোনো ফাইল যেমন আছে তেমন থাকবে।')}</p>
        <Input type="email" value={swEmail || myEmail} onChange={e => setSwEmail(e.target.value)} placeholder="you@gmail.com" aria-label={tr('Your Google email', 'তোমার Google মেইল')} />
        <Button disabled={busy || !swMonth || !(swEmail || myEmail).trim()} onClick={async () => {
          const title = monthFileTitle(swMonth); const mail = (swEmail || myEmail).trim();
          if (!await confirm({ title: tr(`Create "${title}"?`, `"${title}" বানাবে?`), description: tr(`A new Google Sheet is created and shared with ${mail}. From now on ${swMonth} data goes to it. The old file stays unchanged.`, `নতুন Google Sheet বানিয়ে ${mail} মেইলে শেয়ার হবে। এখন থেকে ${swMonth} মাসের ডাটা ওটাতে যাবে। পুরোনো ফাইল অপরিবর্তিত থাকবে।`), confirmText: tr('Create file', 'ফাইল বানাও'), tone: 'warning' })) return;
          run(async () => { const r = await switchFile({ data: { title, email: mail, month: swMonth } }); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); }, tr('New month file created and shared with you. It is being filled.', 'নতুন মাসের ফাইল বানিয়ে তোমার সাথে শেয়ার করা হয়েছে, ভরা শুরু হয়েছে'));
        }}><FileSpreadsheet className="h-4 w-4" />{tr('Create month file', 'মাসের ফাইল বানাও')}</Button>
      </div>
      <p className="text-center text-[11px] text-muted-foreground">{tr('or use a sheet you made yourself', 'অথবা নিজের বানানো শিট ব্যবহার করো')}</p>
      <div className="space-y-1"><Label htmlFor="sw-link">{tr('New month Google Sheet link', 'নতুন মাসের Google Sheet link')}</Label><Input id="sw-link" value={swLink} onChange={e => setSwLink(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/…" /></div>
      <div className="space-y-1"><Label htmlFor="sw-month">{tr('Month of data (Saudi time)', 'কোন মাসের ডাটা (Saudi)')}</Label><Input id="sw-month" type="month" value={swMonth} onChange={e => setSwMonth(e.target.value)} className="max-w-[12rem]" /></div>
      <Button disabled={busy || !swMonth || !swLink.trim()} onClick={async () => {
        if (!await confirm({ title: tr('Switch the Google Sheet file?', 'Google Sheet ফাইল বদলাবে?'), description: tr(`From now on, ${swMonth} data goes to the new file. The old file stays unchanged.`, `এখন থেকে ${swMonth} মাসের ডাটা নতুন ফাইলে যাবে। পুরোনো ফাইল অপরিবর্তিত থাকবে।`), confirmText: tr('Switch file', 'ফাইল বদলাও'), tone: 'warning' })) return;
        run(async () => { const r = await switchFile({ data: { id: swLink.trim(), month: swMonth } }); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); setSwLink(''); }, tr('File switched. The new file is being filled.', 'ফাইল বদলানো হয়েছে, নতুন ফাইল ভরা শুরু হয়েছে'));
      }}><FileSpreadsheet className="h-4 w-4" />{tr('Switch to this file', 'এই ফাইলে যাও')}</Button>
      <div className="flex flex-wrap gap-2 border-t border-border pt-3">
        {target?.prev_spreadsheet_id && <Button variant="outline" size="sm" disabled={busy} onClick={async () => { if (await confirm({ title: tr('Go back to the previous file?', 'আগের ফাইলে ফিরে যাবে?'), description: tr(`Data will go to "${target.prev_spreadsheet_title ?? 'the previous file'}" again. The current file stays as it is.`, `"${target.prev_spreadsheet_title ?? 'আগের ফাইল'}" ফাইলে আবার ডাটা যেতে শুরু করবে। এখনকার ফাইল যেমন আছে তেমনই থাকবে।`), confirmText: tr('Go back', 'ফিরে যাও'), tone: 'warning' })) run(async () => { const r = await revertFile(); if (r.failed.length) throw new Error('Some reports could not be queued: ' + r.failed.join(', ')); }, tr('Switched back to the previous file', 'আগের ফাইলে ফেরা হয়েছে')); }}><RotateCcw className="h-4 w-4" />{tr('Back to previous file', 'আগের ফাইলে ফিরে যাও')}{target.prev_spreadsheet_title ? ` (${target.prev_spreadsheet_title})` : ''}</Button>}
        {target?.month_filter && <Button variant="outline" size="sm" disabled={busy} onClick={async () => { if (await confirm({ title: tr('Turn off the month filter?', 'মাস ফিল্টার বন্ধ করবে?'), description: tr('From now on the report sheets get data from all months.', 'এখন থেকে রিপোর্ট শিটে সব মাসের ডাটা যাবে।'), confirmText: tr('Turn off', 'বন্ধ করো'), tone: 'warning' })) run(async () => { await monthFilterFn({ data: { month: null } }); }, tr('Month filter turned off', 'মাস ফিল্টার বন্ধ হয়েছে')); }}>{tr('Turn off month filter', 'মাস ফিল্টার বন্ধ করো')}</Button>}
        {!target?.month_filter && <Button variant="outline" size="sm" disabled={busy || !swMonth} onClick={() => run(async () => { await monthFilterFn({ data: { month: swMonth } }); }, tr(`Month filter on: ${swMonth}`, `মাস ফিল্টার চালু: ${swMonth}`))}>{tr(`Keep only ${swMonth || 'the selected month'} in this file`, `এই ফাইলে শুধু ${swMonth || 'নির্বাচিত'} মাস রাখো`)}</Button>}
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
