import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useTr } from '@/lib/use-tr';
import { getHostingUsage } from '@/lib/hosting-usage.functions';
import { fmtBytes } from '@/components/settings/storage-settings';

const GB = 1024 ** 3;
const usd = (n: number) => `$${n.toFixed(2)}`;
type Plan = 'free' | 'paid';

function Meter({ label, used, limit, text, left }: { label: string; used: number; limit: number; text: string; left: string }) {
  const pct = Math.min(100, (used / limit) * 100);
  return <div className="space-y-1.5">
    <div className="flex items-baseline justify-between gap-2 text-sm"><span className="font-medium">{label}</span><span className="text-muted-foreground">{text}</span></div>
    <div className="h-2 overflow-hidden rounded-full bg-muted"><div className={cn('h-full rounded-full', pct > 85 ? 'bg-destructive' : pct > 60 ? 'bg-amber-500' : 'bg-primary')} style={{ width: `${Math.max(pct, 1)}%` }} /></div>
    <p className="text-xs text-muted-foreground">{left}</p>
  </div>;
}

function Stat({ label, value, bad }: { label: string; value: string; bad?: boolean }) {
  return <div className="rounded-xl bg-muted/50 px-2 py-2.5"><p className={cn('text-base font-bold', bad && 'text-destructive')}>{value}</p><p className="text-[11px] text-muted-foreground">{label}</p></div>;
}

function PlanPick({ value, onChange, names }: { value: Plan; onChange: (p: Plan) => void; names: [string, string] }) {
  return <div className="flex rounded-full bg-muted p-0.5 text-xs font-semibold">
    {(['free', 'paid'] as Plan[]).map((p, i) => <button key={p} type="button" onClick={() => onChange(p)}
      className={cn('rounded-full px-3 py-1 transition-colors', value === p ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}>{names[i]}</button>)}
  </div>;
}

function usePlan(key: string, def: Plan): [Plan, (p: Plan) => void] {
  const [p, setP] = useState<Plan>(def);
  useEffect(() => { try { const v = localStorage.getItem(key); if (v === 'free' || v === 'paid') setP(v); } catch { /* ignore */ } }, [key]);
  return [p, v => { setP(v); try { localStorage.setItem(key, v); } catch { /* ignore */ } }];
}

export function HostingUsage() {
  const tr = useTr();
  const fn = useServerFn(getHostingUsage);
  const [open, setOpen] = useState(false);
  const q = useQuery({ queryKey: ['hosting-usage'], queryFn: () => fn(), retry: false, enabled: open });
  const [sp, setSp] = usePlan('hosting-plan-supabase', 'free');
  const [cp, setCp] = usePlan('hosting-plan-cloudflare', 'free');
  const d = q.data;

  // Supabase: Free = 0.5 GB database / 1 GB files, $0. Pro = $25, 8 GB / 100 GB included, extra $0.125 / $0.021 per GB.
  const dbLimit = sp === 'free' ? 0.5 * GB : 8 * GB, fileLimit = sp === 'free' ? 1 * GB : 100 * GB;
  const sCost = d ? (sp === 'free' ? 0 : 25 + Math.max(0, d.supabase.dbBytes - dbLimit) / GB * 0.125 + Math.max(0, d.supabase.fileBytes - fileLimit) / GB * 0.021) : 0;
  // Cloudflare Workers: Free = 100,000 requests a day, $0. Paid = $5, 10 million a month included, extra $0.30 per million.
  const cf = d?.cloudflare;
  const cCost = cf ? (cp === 'free' ? 0 : 5 + Math.max(0, cf.month - 10_000_000) / 1_000_000 * 0.3) : 0;

  const card = 'space-y-4 rounded-2xl border border-border bg-card p-4';
  const sPct = d ? Math.max(d.supabase.dbBytes / (0.5 * GB), d.supabase.fileBytes / GB) : 0;
  const sWarn = sp === 'free' && sPct >= 0.8;
  const cWarn = cp === 'free' && !!cf?.connected && (cf.today >= 80_000 || (cf.neurons ?? 0) >= 8_000 || ((cf.errors ?? 0) > 0 && (cf.cpuP99 ?? 0) > 10));
  const Advice = ({ warn, ok, now }: { warn: boolean; ok: string; now: string }) => <p className={cn('rounded-xl px-3 py-2 text-xs leading-relaxed', warn ? 'bg-destructive/10 font-semibold text-destructive' : 'bg-muted/50 text-muted-foreground')}>{warn ? now : ok}</p>;
  return <div className="space-y-3">
    <div className="flex items-center justify-between gap-2">
      <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex min-h-11 flex-1 items-center justify-between gap-2 rounded-2xl border border-border bg-card px-4 text-left">
        <span className="text-base font-semibold">{tr('Hosting usage', 'হোস্টিং ব্যবহার')}</span>
        <ChevronDown className={cn('h-5 w-5 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <Button size="icon" variant="outline" className="h-11 w-11 shrink-0 rounded-full" aria-label="Refresh" disabled={q.isFetching} onClick={() => q.refetch()}><RefreshCw className={cn('h-5 w-5', q.isFetching && 'animate-spin')} /></Button>}
    </div>
    {open && q.isLoading && <p className="text-sm text-muted-foreground">{tr('Loading…', 'লোড হচ্ছে…')}</p>}
    {open && q.isError && <p className="text-sm text-destructive">{tr('Could not load usage.', 'ব্যবহার লোড হয়নি।')}</p>}
    {open && d && <>
      <div className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="text-base font-semibold">Supabase</h3><PlanPick value={sp} onChange={setSp} names={['Free', 'Pro']} /></div>
        <Meter label={tr('Database', 'ডাটাবেস')} used={d.supabase.dbBytes} limit={dbLimit} text={`${fmtBytes(d.supabase.dbBytes)} / ${fmtBytes(dbLimit)}`} left={tr(`${fmtBytes(Math.max(0, dbLimit - d.supabase.dbBytes))} left`, `${fmtBytes(Math.max(0, dbLimit - d.supabase.dbBytes))} বাকি`)} />
        <Meter label={tr('Files', 'ফাইল')} used={d.supabase.fileBytes} limit={fileLimit} text={`${fmtBytes(d.supabase.fileBytes)} / ${fmtBytes(fileLimit)}`} left={tr(`${fmtBytes(Math.max(0, fileLimit - d.supabase.fileBytes))} left`, `${fmtBytes(Math.max(0, fileLimit - d.supabase.fileBytes))} বাকি`)} />
        <div className="flex items-baseline justify-between border-t border-border pt-3"><span className="text-sm text-muted-foreground">{tr('Cost this month', 'এই মাসের খরচ')}</span><span className="text-xl font-bold">{usd(sCost)}</span></div>
        {sp === 'free' && <Advice warn={sWarn}
          now={tr('Go Pro now: you are close to the free limit.', 'এখনই Pro নাও: ফ্রি লিমিটের কাছাকাছি।')}
          ok={tr('Free is enough for now. Go Pro when the database passes 400 MB or files pass 800 MB, or when you need automatic daily backups.', 'এখন ফ্রি-ই যথেষ্ট। ডাটাবেস ৪০০ MB বা ফাইল ৮০০ MB পার হলে, অথবা অটো ডেইলি ব্যাকআপ লাগলে Pro নাও।')} />}
      </div>
      <div className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="text-base font-semibold">Cloudflare</h3><PlanPick value={cp} onChange={setCp} names={['Free', 'Paid']} /></div>
        {cf?.connected && !cf.error ? <>
          {cp === 'free'
            ? <Meter label={tr('Requests today', 'আজকের রিকোয়েস্ট')} used={cf.today} limit={100_000} text={`${cf.today.toLocaleString()} / 100,000`} left={tr(`${Math.max(0, 100_000 - cf.today).toLocaleString()} left today`, `আজ ${Math.max(0, 100_000 - cf.today).toLocaleString()} বাকি`)} />
            : <Meter label={tr('Requests this month', 'এই মাসের রিকোয়েস্ট')} used={cf.month} limit={10_000_000} text={`${cf.month.toLocaleString()} / 10,000,000`} left={tr(`${Math.max(0, 10_000_000 - cf.month).toLocaleString()} included left`, `${Math.max(0, 10_000_000 - cf.month).toLocaleString()} বাকি`)} />}
          {cf.neurons != null && <Meter label={tr('Workers AI today', 'Workers AI আজ')} used={cf.neurons} limit={10_000} text={`${Math.round(cf.neurons).toLocaleString()} / 10,000`} left={tr(`${Math.max(0, Math.round(10_000 - cf.neurons)).toLocaleString()} neurons left today`, `আজ ${Math.max(0, Math.round(10_000 - cf.neurons)).toLocaleString()} বাকি`)} />}
          <div className="grid grid-cols-3 gap-2 text-center">
            <Stat label={tr('Errors today', 'আজ এরর')} value={cf.errors == null ? '—' : cf.errors.toLocaleString()} bad={!!cf.errors} />
            <Stat label={tr('CPU median', 'CPU মিডিয়ান')} value={cf.cpuP50 == null ? '—' : `${cf.cpuP50.toFixed(1)} ms`} />
            <Stat label={tr('CPU slowest 1%', 'CPU ধীর ১%')} value={cf.cpuP99 == null ? '—' : `${cf.cpuP99.toFixed(1)} ms`} bad={cp === 'free' && (cf.cpuP99 ?? 0) > 10} />
          </div>
          {cf.subrequests != null && <p className="text-xs text-muted-foreground">{tr(`Calls to other services today: ${cf.subrequests.toLocaleString()}`, `আজ অন্য সার্ভিসে কল: ${cf.subrequests.toLocaleString()}`)}</p>}
          <div className="flex items-baseline justify-between border-t border-border pt-3"><span className="text-sm text-muted-foreground">{tr('Cost this month', 'এই মাসের খরচ')}</span><span className="text-xl font-bold">{usd(cCost)}</span></div>
          {cp === 'free' && <Advice warn={cWarn}
            now={tr('Go Paid now ($5 a month): limit is close or pages are failing.', 'এখনই Paid নাও (মাসে $5): লিমিট কাছে বা পেজ ফেইল করছে।')}
            ok={tr('Free is enough for now. Go Paid ($5 a month) when daily requests pass 80,000, Workers AI passes 8,000 a day, or pages start failing with CPU limit errors.', 'এখন ফ্রি-ই যথেষ্ট। দৈনিক রিকোয়েস্ট ৮০,০০০ বা Workers AI ৮,০০০ পার হলে, অথবা CPU লিমিটে পেজ ফেইল করলে Paid নাও (মাসে $5)।')} />}
        </> : <p className="text-sm text-muted-foreground">{cf?.error
          ? tr(`Cloudflare did not answer: ${cf.error}`, `Cloudflare উত্তর দেয়নি: ${cf.error}`)
          : tr('Not connected. Add CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID in the Cloudflare dashboard to see requests and cost.', 'এখনো কানেক্ট নেই। রিকোয়েস্ট ও খরচ দেখতে Cloudflare ড্যাশবোর্ডে CLOUDFLARE_API_TOKEN ও CLOUDFLARE_ACCOUNT_ID দাও।')}</p>}
      </div>
      <p className="flex flex-wrap gap-x-4 gap-y-1 px-1 text-xs font-semibold text-primary">
        <a href="https://supabase.com/dashboard/org/zcltlzrnnlpojpyombam/billing" target="_blank" rel="noreferrer">Upgrade Supabase ↗</a>
        <a href="https://dash.cloudflare.com/541acf6d4463d5dce3b088fa55f7ef01/workers/plans" target="_blank" rel="noreferrer">Upgrade Cloudflare ↗</a>
      </p>
      <p className="px-1 text-xs text-muted-foreground">{tr('Costs are estimates from the public plan prices.', 'খরচ পাবলিক প্ল্যান দামের হিসাবে আনুমানিক।')}</p>
    </>}
  </div>;
}
