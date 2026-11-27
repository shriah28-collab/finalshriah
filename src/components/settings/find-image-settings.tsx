import { useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronLeft, ChevronRight, ExternalLink, FlaskConical, GripVertical, Loader2, RefreshCw, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useTr } from '@/lib/use-tr';
import { showActionError } from '@/lib/permission-warning';
import { AiUsagePanel } from '@/components/ai-usage-panel';
import { HostingUsage } from '@/components/settings/hosting-usage';
import { useConfirm } from '@/hooks/use-confirm';
import {
  getImageSearchConfig, saveImageProvider, saveImageOrder, saveImageSettings, refreshImageBalances, testImageProvider, clearImageCache,
} from '@/lib/image-search-config.functions';

type Provider = 'serper' | 'serpapi' | 'brave' | 'duckduckgo' | 'bing';
type Row = Awaited<ReturnType<typeof getImageSearchConfig>>['providers'][number];
const SHORT: Record<Provider, string> = { serper: 'Serper', serpapi: 'SerpApi', brave: 'Brave', duckduckgo: 'DuckDuckGo', bing: 'Bing' };
const KEY_URL: Partial<Record<Provider, string>> = { serper: 'https://serper.dev', serpapi: 'https://serpapi.com/manage-api-key', brave: 'https://api-dashboard.search.brave.com' };
const ROW_H = 68;

const Section = ({ children }: { children: string }) => <p className="mb-2 ml-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{children}</p>;

function subtitle(p: Row, tr: (en: string, bn: string) => string) {
  if (p.limitReached) return { text: tr('Limit reached', 'লিমিট শেষ'), tone: 'text-destructive' };
  if (!p.needsKey) return { text: tr('Free', 'ফ্রি'), tone: 'text-muted-foreground' };
  if (!p.hasKey) return { text: tr('Add key', 'কি দাও'), tone: 'text-muted-foreground' };
  if (p.balance != null) return { text: tr(`${p.balance.toLocaleString()} left`, `${p.balance.toLocaleString()} বাকি`), tone: 'text-primary' };
  return { text: tr('Key saved', 'কি সেভ আছে'), tone: 'text-primary' };
}

export function FindImageSettings() {
  const tr = useTr();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const cfgFn = useServerFn(getImageSearchConfig), saveProv = useServerFn(saveImageProvider), saveOrder = useServerFn(saveImageOrder);
  const saveSet = useServerFn(saveImageSettings), refresh = useServerFn(refreshImageBalances), clear = useServerFn(clearImageCache);
  const q = useQuery({ queryKey: ['image-search-config'], queryFn: () => cfgFn() });
  const [openProv, setOpenProv] = useState<Provider | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [drag, setDrag] = useState<{ from: number; dy: number } | null>(null);
  const dragRef = useRef<{ from: number; startY: number } | null>(null);

  const reload = () => qc.invalidateQueries({ queryKey: ['image-search-config'] });
  const run = async (id: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(id);
    try { await fn(); if (ok) toast.success(ok); await reload(); } catch (e) { showActionError(e); } finally { setBusy(null); }
  };

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.error || !q.data) return <p className="text-sm text-destructive">{tr('Only administrators can open this page.', 'শুধু অ্যাডমিন এই পেজ খুলতে পারবে।')}</p>;
  const { providers, settings } = q.data;

  // ---------- detail screen ----------
  const current = openProv ? providers.find(p => p.provider === openProv) : null;
  if (current) return <Detail p={current} onBack={() => setOpenProv(null)} onSaved={reload} run={run} busy={busy} saveProv={saveProv} />;

  // ---------- drag to reorder ----------
  const onDown = (e: React.PointerEvent, i: number) => {
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = { from: i, startY: e.clientY }; setDrag({ from: i, dy: 0 });
  };
  const onMove = (e: React.PointerEvent) => { if (dragRef.current) setDrag({ from: dragRef.current.from, dy: e.clientY - dragRef.current.startY }); };
  const onUp = () => {
    const d = dragRef.current; dragRef.current = null;
    if (!d) return;
    const dy = drag?.dy ?? 0; setDrag(null);
    const to = Math.max(0, Math.min(providers.length - 1, d.from + Math.round(dy / ROW_H)));
    if (to === d.from) return;
    const order = providers.map(p => p.provider as Provider);
    const [m] = order.splice(d.from, 1); order.splice(to, 0, m);
    void run('order', () => saveOrder({ data: { order } }));
  };

  return <div className="space-y-5">
    <div>
      <div className="mb-2 flex items-center justify-between">
        <p className="ml-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Search order', 'সার্চের ক্রম')}</p>
        <Button size="icon" variant="outline" className="h-11 w-11 rounded-full" aria-label={tr('Refresh credits', 'ক্রেডিট রিফ্রেশ')} disabled={busy === 'bal'}
          onClick={() => run('bal', () => refresh(), tr('Updated', 'আপডেট হয়েছে'))}><RefreshCw className={cn('h-5 w-5', busy === 'bal' && 'animate-spin')} /></Button>
      </div>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {providers.map((p, i) => {
          const sub = subtitle(p, tr);
          const dragging = drag?.from === i;
          return <div key={p.provider} style={{ height: ROW_H, transform: dragging ? `translateY(${drag!.dy}px)` : undefined }}
            className={cn('relative flex items-center gap-3 px-3.5', i < providers.length - 1 && 'border-b border-border', dragging && 'z-10 bg-card shadow-lg')}>
            <button type="button" aria-label="Drag to reorder" onPointerDown={e => onDown(e, i)} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
              className="-ml-1 flex h-11 w-8 shrink-0 cursor-grab touch-none items-center justify-center text-muted-foreground"><GripVertical className="h-5 w-5" /></button>
            <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setOpenProv(p.provider as Provider)}>
              <span className="block truncate text-base font-semibold">{SHORT[p.provider as Provider]}</span>
              <span className={cn('block text-[13px]', sub.tone)}>{sub.text}</span>
            </button>
            <Switch checked={p.enabled} disabled={busy === p.provider} onCheckedChange={v => run(p.provider, () => saveProv({ data: { provider: p.provider as Provider, enabled: v } }))} aria-label={`${SHORT[p.provider as Provider]} on or off`} />
          </div>;
        })}
      </div>
    </div>

    <div>
      <Section>{tr('Save credit', 'ক্রেডিট বাঁচানো')}</Section>
      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        <div className="flex min-h-[60px] items-center justify-between gap-3 border-b border-border px-3.5">
          <span className="text-base">{tr('Try next source by itself', 'পরের সোর্স নিজে চেষ্টা করুক')}</span>
          <Switch checked={settings.auto_fallback} onCheckedChange={v => run('set', () => saveSet({ data: { autoFallback: v } }))} aria-label="Try next source by itself" />
        </div>
        <label className="relative flex min-h-[60px] items-center justify-between border-b border-border px-3.5">
          <span className="text-base">{tr('Pictures per search', 'প্রতি সার্চে ছবি')}</span>
          <span className="flex items-center gap-1 text-base text-muted-foreground">{settings.results_per_search}<ChevronRight className="h-4 w-4" /></span>
          <select aria-label="Pictures per search" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={settings.results_per_search} onChange={e => run('set', () => saveSet({ data: { resultsPerSearch: Number(e.target.value) } }))}>
            {[6, 8, 10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="relative flex min-h-[60px] items-center justify-between px-3.5">
          <span className="text-base">{tr('Keep results', 'রেজাল্ট জমা থাকবে')}</span>
          <span className="flex items-center gap-1 text-base text-muted-foreground">{settings.cache_days} {tr('days', 'দিন')}<ChevronRight className="h-4 w-4" /></span>
          <select aria-label="Keep results (days)" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" value={settings.cache_days} onChange={e => run('set', () => saveSet({ data: { cacheDays: Number(e.target.value) } }))}>
            {[7, 15, 30, 60, 90].map(n => <option key={n} value={n}>{n} days</option>)}
          </select>
        </label>
      </div>
    </div>

    <div className="space-y-2">
      <Section>{tr('Claude usage', 'Claude ব্যবহার')}</Section>
      <AiUsagePanel />
    </div>

    <HostingUsage />

    <button type="button" disabled={busy === 'clr'} className="min-h-11 px-1 text-[15px] font-semibold text-destructive disabled:opacity-50"
      onClick={async () => { if (await confirm({ title: tr('Clear saved results?', 'জমা রেজাল্ট মুছবে?'), description: tr('Pictures you attached before are kept.', 'আগে লাগানো ছবি থাকবে।'), confirmText: tr('Clear', 'মোছো'), tone: 'warning' })) run('clr', () => clear(), tr('Cleared', 'মোছা হয়েছে')); }}>
      {tr('Clear saved results', 'জমা রেজাল্ট মোছো')}
    </button>
  </div>;
}

function Detail({ p, onBack, onSaved, run, busy, saveProv }: {
  p: Row; onBack: () => void; onSaved: () => unknown; busy: string | null;
  run: (id: string, fn: () => Promise<unknown>, ok?: string) => Promise<void>;
  saveProv: ReturnType<typeof useServerFn<typeof saveImageProvider>>;
}) {
  const tr = useTr();
  const confirm = useConfirm();
  const prov = p.provider as Provider;
  const testFn = useServerFn(testImageProvider);
  const [replace, setReplace] = useState(!p.hasKey);
  const [key, setKey] = useState('');
  const [limit, setLimit] = useState(p.creditLimit ? String(p.creditLimit) : '');
  const [term, setTerm] = useState('');
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; message: string; pictures: Array<{ thumbnail: string; title: string }> } | null>(null);

  const doTest = async () => {
    if (testing) return;
    setTesting(true); setResult(null);
    try {
      const r = await testFn({ data: { provider: prov, query: term.trim() || undefined } });
      setResult({ ok: r.ok, message: r.ok ? tr(`${r.count} pictures`, `${r.count}টা ছবি`) : r.message, pictures: r.pictures ?? [] });
      await onSaved();
    } catch (e) { showActionError(e); } finally { setTesting(false); }
  };

  return <div className="space-y-4">
    <div className="flex items-center gap-2">
      <Button size="icon" variant="outline" className="h-11 w-11 shrink-0 rounded-full" aria-label="Back" onClick={onBack}><ChevronLeft className="h-5 w-5" /></Button>
      <h3 className="min-w-0 flex-1 truncate text-2xl font-bold tracking-tight">{SHORT[prov]}</h3>
      <Switch checked={p.enabled} disabled={busy === prov} onCheckedChange={v => run(prov, () => saveProv({ data: { provider: prov, enabled: v } }))} aria-label={`${SHORT[prov]} on or off`} />
    </div>

    <div className="grid grid-cols-2 gap-3 rounded-2xl border border-border bg-card p-5">
      <div><p className="text-[13px] text-muted-foreground">{tr('Credits left', 'ক্রেডিট বাকি')}</p>
        <p className="mt-1 text-4xl font-bold tracking-tight text-primary">{!p.needsKey ? tr('Free', 'ফ্রি') : p.balance != null ? p.balance.toLocaleString() : '—'}</p>
        {p.needsKey && p.balance != null && <p className="mt-0.5 text-xs text-muted-foreground">{tr(`≈ ${p.balance.toLocaleString()} more searches`, `≈ আরো ${p.balance.toLocaleString()}টা সার্চ`)}</p>}</div>
      <div className="border-l border-border pl-3"><p className="text-[13px] text-muted-foreground">{tr('Used this month', 'এই মাসে ব্যবহার')}</p>
        <p className="mt-1 text-4xl font-bold tracking-tight">{p.usedThisMonth.toLocaleString()}</p>
        <p className="mt-0.5 text-xs text-muted-foreground">{tr('searches', 'সার্চ')}</p></div>
    </div>

    {p.needsKey && <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="space-y-1.5">
        <label htmlFor="fi-key" className="text-[13px] font-semibold text-muted-foreground">API key</label>
        {replace
          ? <div className="flex gap-2">
              <Input id="fi-key" type="password" name={`image-key-${prov}`} autoComplete="new-password" data-1p-ignore data-lpignore="true" className="h-12 text-base" value={key} onChange={e => setKey(e.target.value)} placeholder={tr('Paste key', 'কি পেস্ট করো')} />
              <Button className="h-12" disabled={!key.trim() || busy === prov} onClick={async () => {
                if (p.hasKey && !(await confirm({ title: tr('Update the key?', 'কি আপডেট করবে?'), description: tr('The old key stays until this is saved.', 'সেভ না হওয়া পর্যন্ত আগেরটাই থাকবে।'), confirmText: tr('Update', 'আপডেট'), tone: 'warning' }))) return;
                await run(prov, async () => { await saveProv({ data: { provider: prov, apiKey: key } }); setKey(''); setReplace(false); }, tr('Saved', 'সেভ হয়েছে'));
              }}>{tr('Save', 'সেভ')}</Button>
              {p.hasKey && <Button variant="outline" className="h-12" onClick={() => { setKey(''); setReplace(false); }}>{tr('Cancel', 'বাদ')}</Button>}
            </div>
          : <div className="flex gap-2">
              <Input id="fi-key" readOnly className="h-12 bg-muted/40 text-base" value={`•••• ${p.keyTail ?? ''}`} />
              <Button variant="outline" className="h-12" onClick={() => setReplace(true)}>{tr('Update', 'আপডেট')}</Button>
            </div>}
        {KEY_URL[prov] && <a href={KEY_URL[prov]} target="_blank" rel="noreferrer" className="inline-flex min-h-8 items-center gap-1 text-sm font-semibold text-primary">{tr('Get a key', 'কি নাও')}<ExternalLink className="h-3.5 w-3.5" /></a>}
      </div>
      <div className="space-y-1.5">
        <label htmlFor="fi-limit" className="text-[13px] font-semibold text-muted-foreground">{tr('Stop after (per month)', 'মাসে এতগুলোর পর বন্ধ')}</label>
        <Input id="fi-limit" inputMode="numeric" className="h-12 text-base" placeholder={tr('No limit', 'সীমা নেই')} value={limit} onChange={e => setLimit(e.target.value.replace(/\D/g, ''))}
          onBlur={() => { const n = limit ? Number(limit) : null; if ((n ?? null) !== (p.creditLimit ?? null)) void run(prov, () => saveProv({ data: { provider: prov, creditLimit: n } }), tr('Saved', 'সেভ হয়েছে')); }} />
      </div>
    </div>}

    <div className="space-y-3 rounded-2xl border border-border bg-card p-4">
      <label htmlFor="fi-test" className="text-[13px] font-semibold text-muted-foreground">{tr('Try a search', 'সার্চ করে দেখো')}</label>
      <div className="flex gap-2">
        <Input id="fi-test" className="h-12 text-base" value={term} onChange={e => setTerm(e.target.value)} placeholder={tr('Type a product', 'প্রোডাক্টের নাম লেখো')} onKeyDown={e => { if (e.key === 'Enter') void doTest(); }} />
        <Button className="h-12 gap-1.5" disabled={testing || (p.needsKey && !p.hasKey)} onClick={doTest}>
          {testing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}{tr('Test', 'টেস্ট')}
        </Button>
      </div>
      {p.needsKey && <p className="text-xs text-muted-foreground">{tr('1 test = 1 credit', '১ টেস্ট = ১ ক্রেডিট')}</p>}
      {result && (result.pictures.length
        ? <div className="space-y-2">
            <p className="text-sm font-semibold text-primary">{result.message}</p>
            <div className="grid grid-cols-3 gap-2">{result.pictures.map(x => <img key={x.thumbnail} src={x.thumbnail} alt={x.title} loading="lazy" className="aspect-square w-full rounded-lg border border-border object-cover" />)}</div>
          </div>
        : <p className="text-sm text-destructive">{result.message}</p>)}
      {p.lastError && !result && <p className="text-xs text-destructive">{p.lastError}</p>}
    </div>
  </div>;
}
