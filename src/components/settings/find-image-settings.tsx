import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ArrowDown, ArrowUp, CheckCircle2, CircleAlert, RefreshCw, Trash2, FlaskConical, ExternalLink } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { useTr } from '@/lib/use-tr';
import { showActionError } from '@/lib/permission-warning';
import {
  getImageSearchConfig, saveImageProvider, saveImageOrder, saveImageSettings, refreshImageBalances, testImageProvider, clearImageCache,
} from '@/lib/image-search-config.functions';

type Provider = 'serper' | 'serpapi' | 'brave' | 'duckduckgo' | 'bing';
const HELP: Record<Provider, { url?: string; text: string }> = {
  serper: { url: 'https://serper.dev', text: 'Google Images results. Free start: about 2,500 searches (one time). 1 search = 1 credit.' },
  serpapi: { url: 'https://serpapi.com/manage-api-key', text: 'Google Images results. Small free plan every month. 1 search = 1 search.' },
  brave: { url: 'https://api-dashboard.search.brave.com', text: 'Brave image search. The balance appears after the first search.' },
  duckduckgo: { text: 'Free, no key. Often blocked from servers, so it may fail. No credit to count.' },
  bing: { text: 'Free built-in source (no key). Used as the last choice. No credit to count.' },
};

export function FindImageSettings() {
  const tr = useTr();
  const qc = useQueryClient();
  const cfgFn = useServerFn(getImageSearchConfig), saveProv = useServerFn(saveImageProvider), saveOrder = useServerFn(saveImageOrder);
  const saveSet = useServerFn(saveImageSettings), refresh = useServerFn(refreshImageBalances), test = useServerFn(testImageProvider), clear = useServerFn(clearImageCache);
  const q = useQuery({ queryKey: ['image-search-config'], queryFn: () => cfgFn() });
  const [busy, setBusy] = useState<string | null>(null);
  const [keys, setKeys] = useState<Record<string, string>>({});
  const [limits, setLimits] = useState<Record<string, string>>({});
  const [results, setResults] = useState<Record<string, { ok: boolean; msg: string }>>({});

  const reload = () => qc.invalidateQueries({ queryKey: ['image-search-config'] });
  const run = async (id: string, fn: () => Promise<unknown>, ok?: string) => {
    setBusy(id);
    try { await fn(); if (ok) toast.success(ok); await reload(); } catch (e) { showActionError(e); } finally { setBusy(null); }
  };

  if (q.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (q.error || !q.data) return <p className="text-sm text-destructive">Could not load. Only administrators can open this page.</p>;
  const { providers, settings } = q.data;

  const move = (i: number, d: -1 | 1) => {
    const order = providers.map(p => p.provider as Provider); const j = i + d;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    void run('order', () => saveOrder({ data: { order } }));
  };

  return <div className="space-y-5">
    <div className="space-y-1">
      <p className="text-sm text-muted-foreground">{tr('Find Image looks in this order: pictures you saved before, then the saved results, then the first source that is ON. Only one source is used per search.', 'Find Image এই ক্রমে খোঁজে: আগে সেভ করা ছবি, তারপর জমা থাকা রেজাল্ট, তারপর প্রথম চালু সোর্স। প্রতি সার্চে একটাই সোর্স ব্যবহার হয়।')}</p>
      <Button variant="outline" size="sm" disabled={busy === 'bal'} onClick={() => run('bal', () => refresh(), tr('Balances updated', 'ব্যালেন্স আপডেট হয়েছে'))}><RefreshCw className={cn('h-4 w-4', busy === 'bal' && 'animate-spin')} />{tr('Refresh balances', 'ব্যালেন্স রিফ্রেশ')}</Button>
    </div>

    <div className="space-y-3">
      {providers.map((p, i) => {
        const prov = p.provider as Provider; const help = HELP[prov]; const res = results[prov];
        const limitText = limits[prov] ?? (p.creditLimit ? String(p.creditLimit) : '');
        return <div key={prov} className={cn('space-y-3 rounded-2xl border p-4', p.enabled ? 'border-primary/30 bg-card' : 'border-border bg-muted/30')}>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">{i + 1}</span>
            <div className="min-w-0 flex-1"><p className="truncate text-[15px] font-semibold">{p.label}</p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {p.needsKey && (p.hasKey ? <Badge variant="secondary">Key saved ••••{p.keyTail}</Badge> : <Badge variant="outline">No key</Badge>)}
                {p.limitReached && <Badge variant="destructive">Limit reached</Badge>}
              </div></div>
            <Button size="icon" variant="outline" className="h-8 w-8" disabled={i === 0 || busy === 'order'} aria-label="Move up" onClick={() => move(i, -1)}><ArrowUp className="h-4 w-4" /></Button>
            <Button size="icon" variant="outline" className="h-8 w-8" disabled={i === providers.length - 1 || busy === 'order'} aria-label="Move down" onClick={() => move(i, 1)}><ArrowDown className="h-4 w-4" /></Button>
            <Switch checked={p.enabled} disabled={busy === prov} onCheckedChange={v => run(prov, () => saveProv({ data: { provider: prov, enabled: v } }))} aria-label={`${p.label} on/off`} />
          </div>

          <p className="text-xs text-muted-foreground">{help.text} {help.url && <a className="inline-flex items-center gap-0.5 font-medium text-primary" href={help.url} target="_blank" rel="noreferrer">Get a key <ExternalLink className="h-3 w-3" /></a>}</p>

          {p.needsKey && <div className="flex gap-2">
            <Input type="password" name={`image-key-${prov}`} autoComplete="new-password" data-1p-ignore data-lpignore="true" value={keys[prov] ?? ''} onChange={e => setKeys(k => ({ ...k, [prov]: e.target.value }))} placeholder={p.hasKey ? 'Paste a new key to replace' : 'Paste API key'} />
            <Button size="sm" disabled={!keys[prov]?.trim() || busy === prov} onClick={() => run(prov, async () => { await saveProv({ data: { provider: prov, apiKey: keys[prov] } }); setKeys(k => ({ ...k, [prov]: '' })); }, tr('Key saved', 'কি সেভ হয়েছে'))}>{tr('Save key', 'কি সেভ')}</Button>
            {p.hasKey && <Button size="icon" variant="outline" className="h-9 w-9 shrink-0" aria-label="Remove key" disabled={busy === prov} onClick={() => run(prov, () => saveProv({ data: { provider: prov, clearKey: true } }), tr('Key removed', 'কি মুছেছে'))}><Trash2 className="h-4 w-4" /></Button>}
          </div>}

          <div className="grid grid-cols-2 gap-2 text-center">
            <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">{tr('Credit left', 'ক্রেডিট বাকি')}</p>
              <p className="text-sm font-bold">{p.needsKey ? (p.balance != null ? p.balance.toLocaleString() : '—') : tr('Free', 'ফ্রি')}</p>
              {p.needsKey && p.balance == null && <p className="text-[10px] text-muted-foreground">{prov === 'brave' ? 'shows after a search' : 'tap Refresh'}</p>}</div>
            <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">{tr('Searches this month', 'এই মাসে সার্চ')}</p><p className="text-sm font-bold">{p.usedThisMonth.toLocaleString()}</p></div>
          </div>

          {p.needsKey && <div className="flex items-center gap-2">
            <label htmlFor={`lim-${prov}`} className="shrink-0 text-xs text-muted-foreground">{tr('Stop after (searches/month)', 'মাসে এতগুলোর পর বন্ধ')}</label>
            <Input id={`lim-${prov}`} inputMode="numeric" className="h-9 max-w-[7rem]" placeholder="no limit" value={limitText} onChange={e => setLimits(l => ({ ...l, [prov]: e.target.value.replace(/\D/g, '') }))} />
            <Button size="sm" variant="outline" disabled={busy === prov} onClick={() => run(prov, () => saveProv({ data: { provider: prov, creditLimit: limitText ? Number(limitText) : null } }), tr('Limit saved', 'লিমিট সেভ হয়েছে'))}>Save</Button>
          </div>}

          {p.lastError && <p className="flex items-start gap-1.5 text-xs text-destructive"><CircleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />{p.lastError}</p>}
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={busy === `t-${prov}` || (p.needsKey && !p.hasKey)} onClick={async () => {
              setBusy(`t-${prov}`);
              try { const r = await test({ data: { provider: prov } }); setResults(x => ({ ...x, [prov]: { ok: r.ok, msg: r.ok ? `Working — ${r.count} pictures${p.needsKey ? ' (used 1 credit)' : ''}` : r.message } })); await reload(); }
              catch (e) { showActionError(e); } finally { setBusy(null); }
            }}><FlaskConical className={cn('h-4 w-4', busy === `t-${prov}` && 'animate-pulse')} />{tr('Test', 'টেস্ট')}</Button>
            {res && <span className={cn('flex items-center gap-1 text-xs', res.ok ? 'text-success' : 'text-destructive')}>{res.ok ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}{res.msg}</span>}
          </div>
        </div>;
      })}
    </div>

    <div className="space-y-4 rounded-2xl border border-border p-4">
      <h3 className="text-[15px] font-semibold">{tr('Save credit', 'ক্রেডিট বাঁচানো')}</h3>
      <div className="flex items-start justify-between gap-3">
        <div><p className="text-sm font-medium">{tr('Try the next source automatically', 'পরের সোর্স নিজে নিজে চেষ্টা করুক')}</p>
          <p className="text-xs text-muted-foreground">{tr('OFF (recommended): if a search finds few pictures, a "Try next source" button appears and a second credit is spent only when you tap it.', 'বন্ধ (ভালো): কম ছবি পেলে "Try next source" বাটন আসবে, বাটন চাপলেই কেবল দ্বিতীয় ক্রেডিট যাবে।')}</p></div>
        <Switch checked={settings.auto_fallback} onCheckedChange={v => run('set', () => saveSet({ data: { autoFallback: v } }))} aria-label="Auto fallback" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="space-y-1 text-xs text-muted-foreground">{tr('Pictures per search', 'প্রতি সার্চে ছবি')}
          <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground" value={settings.results_per_search} onChange={e => run('set', () => saveSet({ data: { resultsPerSearch: Number(e.target.value) } }))}>
            {[6, 8, 10, 15, 20].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
        <label className="space-y-1 text-xs text-muted-foreground">{tr('Keep results (days)', 'রেজাল্ট জমা থাকবে (দিন)')}
          <select className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground" value={settings.cache_days} onChange={e => run('set', () => saveSet({ data: { cacheDays: Number(e.target.value) } }))}>
            {[7, 15, 30, 60, 90].map(n => <option key={n} value={n}>{n}</option>)}
          </select></label>
      </div>
      <p className="text-xs text-muted-foreground">{tr('Typing never searches: a search runs only when you tap the search button or press Enter. The same search twice shows the saved result. Pictures you attached before show first and cost nothing.', 'টাইপ করলে সার্চ হয় না: সার্চ বাটন বা Enter চাপলেই হয়। একই সার্চ আবার করলে জমা রেজাল্ট দেখায়। আগে লাগানো ছবি আগে দেখায়, ক্রেডিট লাগে না।')}</p>
      <Button variant="outline" size="sm" disabled={busy === 'clr'} onClick={() => run('clr', () => clear(), tr('Saved results cleared', 'জমা রেজাল্ট মোছা হয়েছে'))}><Trash2 className="h-4 w-4" />{tr('Clear saved results', 'জমা রেজাল্ট মোছো')}</Button>
    </div>
  </div>;
}
