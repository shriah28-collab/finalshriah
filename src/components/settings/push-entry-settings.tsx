import { useCallback, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Bell, BellOff, ChevronLeft, ChevronRight, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { cn } from '@/lib/utils';
import { getPushState, subscribePush, unsubscribePush, savePushSettings, saveMyPushPrefs, sendTestPush, listPushUsers, savePushUserAccess, nativePushStatus } from '@/lib/push.functions';
import { PUSH_ACTIONS, PUSH_MODULES, pushRuleOn, type PushRules } from '@/lib/push-modules';
import { useTr, useIsBn } from '@/lib/use-tr';
import { PreferenceSwitch } from './preference-controls';

type PushState = Awaited<ReturnType<typeof getPushState>>;
type PushUser = { id: string; name: string; email: string; role: string; access: PushRules };
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const keyBytes = (b64u: string) => { const p = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4); const raw = atob(p); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
const b64u = (buf: ArrayBuffer | null) => { if (!buf) return ''; let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
async function currentRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return navigator.serviceWorker.ready;
  await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
  return navigator.serviceWorker.ready;
}

const ACTION_LABEL: Record<string, [string, string]> = { Created: ['New', 'নতুন'], Edited: ['Edit', 'এডিট'], Deleted: ['Delete', 'ডিলিট'], Restored: ['Restore', 'ফেরত'] };

/** Alert types list; tap one to switch its New / Edit / Delete / Restore alerts. `visible` hides what the viewer cannot use. */
function RuleBrowser({ value, onChange, onModule, disabled, visible }: { value: (m: string, a: string) => boolean; onChange: (m: string, a: string, v: boolean) => void; onModule: (m: string, actions: string[], v: boolean) => void; disabled: boolean; visible?: (m: string, a: string) => boolean }) {
  const tr = useTr(); const bn = useIsBn();
  const [open, setOpen] = useState<string | null>(null);
  const acts = (m: string) => PUSH_ACTIONS.map(a => a.key as string).filter(a => !visible || visible(m, a));
  const rows = PUSH_MODULES.filter(m => acts(m.label).length > 0);
  const nameOf = (label: string) => { const m = PUSH_MODULES.find(x => x.label === label); return bn ? m?.bn ?? label : label; };
  const short = (a: string) => tr(...ACTION_LABEL[a]!);
  if (!rows.length) return <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground">{tr('No alerts have been given to you yet.', 'আপনাকে এখনো কোনো অ্যালার্ট দেওয়া হয়নি।')}</p>;
  const current = open && rows.some(r => r.label === open) ? open : null;
  if (current) {
    const list = acts(current);
    return <div className="space-y-4">
      <div className="flex items-center gap-3"><button type="button" aria-label={tr('Back', 'পেছনে')} onClick={() => setOpen(null)} className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card"><ChevronLeft className="h-5 w-5" /></button><h3 className="text-xl font-bold">{nameOf(current)}</h3></div>
      <div className="overflow-hidden rounded-2xl bg-card shadow-sm">{list.map((a, i) => <div key={a} className={cn('flex min-h-16 items-center justify-between px-4', i > 0 && 'border-t border-border')}><span className="text-base">{short(a)}</span><Switch checked={value(current, a)} disabled={disabled} onCheckedChange={v => onChange(current, a, v)} aria-label={`${current} ${a}`} /></div>)}</div>
      <div className="grid grid-cols-2 gap-2"><Button variant="outline" disabled={disabled} onClick={() => onModule(current, list, true)}>{tr('All on', 'সব চালু')}</Button><Button variant="outline" disabled={disabled} className="text-muted-foreground" onClick={() => onModule(current, list, false)}>{tr('All off', 'সব বন্ধ')}</Button></div>
    </div>;
  }
  return <div className="space-y-2">
    <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr('Alert types', 'অ্যালার্ট টাইপ')}</p>
    <div className="overflow-hidden rounded-2xl bg-card shadow-sm">{rows.map((m, i) => { const on = acts(m.label).filter(a => value(m.label, a)); const sum = on.length === 0 ? tr('Off', 'বন্ধ') : on.length === acts(m.label).length && on.length > 1 ? tr('All', 'সব') : on.map(short).join(' · '); return <button key={m.label} type="button" onClick={() => setOpen(m.label)} className={cn('flex min-h-[60px] w-full items-center gap-3 px-4 text-left', i > 0 && 'border-t border-border')}><span className="flex-1 text-base font-medium">{bn ? m.bn : m.label}</span><span className="text-[13px] text-muted-foreground">{sum}</span><ChevronRight className="h-[18px] w-[18px] text-muted-foreground/60" /></button>; })}</div>
  </div>;
}

/** The viewer's own device + their own alerts (admins also set which alerts exist at all). */
export function PushAlertsPanel() {
  const tr = useTr();
  const load = useServerFn(getPushState), subscribe = useServerFn(subscribePush), unsubscribe = useServerFn(unsubscribePush), saveGlobal = useServerFn(savePushSettings), saveMine = useServerFn(saveMyPushPrefs), test = useServerFn(sendTestPush), appStatus = useServerFn(nativePushStatus);
  const [app, setApp] = useState<{ state: 'missing' | 'ready' | 'rejected'; phones: number; detail?: string } | null>(null);
  useEffect(() => { void appStatus().then(setApp).catch(() => undefined); }, [appStatus]);
  const [state, setState] = useState<PushState | null>(null);
  const [denied, setDenied] = useState(false);
  const [thisDevice, setThisDevice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const s = await load();
      setState(s); setFailed(false);
      if (supported()) {
        setDenied(Notification.permission === 'denied');
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        setThisDevice(!!sub && s.myEndpoints.includes(sub.endpoint));
      }
    } catch { setState(null); setFailed(true); }
  }, [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { const h = () => { void refresh(); }; window.addEventListener('native-push-registered', h); return () => window.removeEventListener('native-push-registered', h); }, [refresh]);
  if (!state) return failed ? null : <div aria-busy="true" className="space-y-4"><div className="h-[140px] animate-pulse rounded-2xl bg-card shadow-sm" /><div className="h-[120px] animate-pulse rounded-2xl bg-card shadow-sm" /><div className="h-[360px] animate-pulse rounded-2xl bg-card shadow-sm" /></div>;
  const native = Capacitor.isNativePlatform();
  const on = native ? state.myPhones > 0 : thisDevice;

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); } };
  const turnOn = () => run(async () => {
    if (!supported()) throw new Error(tr('This browser does not support push (on iPhone, add the app to the Home Screen first).', 'এই ব্রাউজারে Push সাপোর্ট নেই (iPhone হলে অ্যাপটি Home Screen-এ যোগ করে খুলতে হবে)।'));
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') { setDenied(permission === 'denied'); throw new Error(tr('Notification permission was not granted.', 'Notification permission দেওয়া হয়নি।')); }
    const reg = await currentRegistration();
    const sub = (await reg.pushManager.getSubscription()) ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(state.publicKey) });
    await subscribe({ data: { endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')), userAgent: navigator.userAgent.slice(0, 280) } });
    toast.success(tr('Push is on for this device', 'এই ডিভাইসে Push চালু হয়েছে'));
    await refresh();
  });
  const turnOff = () => run(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await unsubscribe({ data: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
    toast.success(tr('Push is off for this device', 'এই ডিভাইসে Push বন্ধ হয়েছে'));
    await refresh();
  });
  const sendTest = () => run(async () => {
    const r = await test();
    if (r.sent > 0) toast.success(tr('Test push sent', 'টেস্ট Push পাঠানো হয়েছে')); else throw new Error(tr('Could not reach any device. Turn push on for this device first.', 'কোনো ডিভাইসে পাঠানো যায়নি — আগে এই ডিভাইসে চালু করো।'));
  });

  const g = state.global;
  const saveGlobalNext = (next: { enabled: boolean; notifySelf: boolean; rules: PushRules }) => run(async () => { await saveGlobal({ data: next }); setState({ ...state, global: next }); toast.success(tr('Saved', 'সেভ হয়েছে')); });
  const saveMineNext = (prefs: PushRules) => run(async () => { await saveMine({ data: { prefs } }); setState({ ...state, prefs }); toast.success(tr('Saved', 'সেভ হয়েছে')); });
  const setMany = (rules: PushRules, m: string, as: string[], v: boolean): PushRules => ({ ...rules, [m]: { ...(rules[m] ?? {}), ...Object.fromEntries(as.map(a => [a, v])) } });
  const setIn = (rules: PushRules, m: string, a: string, v: boolean): PushRules => ({ ...rules, [m]: { ...(rules[m] ?? {}), [a]: v } });

  return <div className="space-y-4">
    <div className="space-y-3 rounded-2xl bg-card p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', on ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground')}>{on ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}</div>
        <div className="min-w-0 flex-1"><p className="font-semibold">{on ? tr('This phone', 'এই ফোন') : tr('This device', 'এই ডিভাইস')}</p><p className={cn('text-[13px] font-medium', on ? 'text-emerald-600' : 'text-muted-foreground')}>{on ? tr('Ready', 'চালু আছে') : tr('Off', 'বন্ধ আছে')}</p></div>
        {on && <span className="h-2.5 w-2.5 rounded-full bg-emerald-500 ring-4 ring-emerald-500/20" />}
      </div>
      <div className={cn('grid gap-2', native && on ? 'grid-cols-1' : 'grid-cols-2')}>
        {native
          ? (!on && <Button disabled={busy} onClick={() => window.dispatchEvent(new Event('native-push-retry'))}>{tr('Turn on here', 'এই ফোনে চালু করো')}</Button>)
          : (thisDevice ? <Button variant="outline" disabled={busy} onClick={turnOff}>{tr('Turn off here', 'এই ডিভাইসে বন্ধ')}</Button> : <Button disabled={busy || denied} onClick={turnOn}>{tr('Turn on here', 'এই ডিভাইসে চালু করো')}</Button>)}
        <Button variant="secondary" disabled={busy || !on} onClick={sendTest}><Send className="h-4 w-4" />{tr('Send test', 'টেস্ট পাঠাও')}</Button>
      </div>
      {app && state.isAdmin && !('hidden' in app) && <p className={cn('text-xs', app.state === 'ready' ? 'text-muted-foreground' : 'text-destructive')}>{app.state === 'ready' ? tr(`Phone app push ready · ${app.phones} phone(s)`, `ফোন অ্যাপ Push তৈরি · ${app.phones}টা ফোন`) : app.state === 'missing' ? tr('Phone app push: key not added', 'ফোন অ্যাপ Push: চাবি বসানো নেই') : tr('Phone app push: Firebase key rejected', 'ফোন অ্যাপ Push: Firebase চাবি কাজ করছে না')}</p>}
      {denied && !native && <p className="text-xs text-destructive">{tr('Notifications are blocked in the browser. Allow them in site settings.', 'ব্রাউজারে Notification ব্লক করা আছে — সাইট সেটিংস থেকে Allow করো।')}</p>}
    </div>

    {state.isAdmin && g ? <>
      <div className="rounded-2xl border border-border bg-card px-4 shadow-sm">
        <PreferenceSwitch label={tr('Alerts on', 'অ্যালার্ট চালু')} checked={g.enabled} onChange={v => saveGlobalNext({ ...g, enabled: v })} disabled={busy} />
        <PreferenceSwitch label={tr('My own actions', 'আমার নিজের কাজ')} checked={g.notifySelf} onChange={v => saveGlobalNext({ ...g, notifySelf: v })} disabled={busy} />
      </div>
      <RuleBrowser value={(m, a) => pushRuleOn(g.rules, m, a)} onChange={(m, a, v) => saveGlobalNext({ ...g, rules: setIn(g.rules, m, a, v) })} onModule={(m, as, v) => saveGlobalNext({ ...g, rules: setMany(g.rules, m, as, v) })} disabled={busy || !g.enabled} />
    </> : <>
      <RuleBrowser value={(m, a) => state.prefs[m]?.[a] !== false} onChange={(m, a, v) => saveMineNext(setIn(state.prefs, m, a, v))} onModule={(m, as, v) => saveMineNext(setMany(state.prefs, m, as, v))} disabled={busy} visible={(m, a) => state.granted[m]?.[a] === true} />
    </>}
  </div>;
}

/** Admin only: pick a user, then grant which alerts that user may receive. */
export function PushUsersPanel() {
  const tr = useTr();
  const list = useServerFn(listPushUsers), save = useServerFn(savePushUserAccess);
  const [users, setUsers] = useState<PushUser[]>([]);
  const [userId, setUserId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { void list().then(r => { setUsers(r.users as PushUser[]); }).catch(() => undefined).finally(() => setLoaded(true)); }, [list]);
  const user = useMemo(() => users.find(u => u.id === userId), [users, userId]);
  const apply = async (access: PushRules) => {
    if (!user) return;
    setBusy(true);
    try { await save({ data: { userId: user.id, access } }); setUsers(us => us.map(u => u.id === user.id ? { ...u, access } : u)); toast.success(tr('Saved', 'সেভ হয়েছে')); } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); }
  };
  if (!loaded) return <p role="status" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('Loading users…', 'ইউজার লোড হচ্ছে…')}</p>;
  if (!users.length) return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('There are no non-admin users yet. Admins always receive every enabled alert.', 'এখনো কোনো সাধারণ ইউজার নেই। Admin সবসময় সব চালু অ্যালার্ট পায়।')}</p>;
  const count = (u: PushUser) => PUSH_MODULES.reduce((n, m) => n + PUSH_ACTIONS.filter(a => u.access[m.label]?.[a.key] === true).length, 0);
  if (!user) return <div className="overflow-hidden rounded-2xl bg-card shadow-sm">{users.map((u, idx) => { const c = count(u); return <button key={u.id} type="button" onClick={() => setUserId(u.id)} className={cn('flex min-h-[72px] w-full items-center gap-3.5 px-4 text-left', idx > 0 && 'border-t border-border')}><span className="flex h-11 w-11 items-center justify-center rounded-full bg-primary/10 text-[17px] font-bold text-primary">{u.name.slice(0, 1).toUpperCase()}</span><span className="min-w-0 flex-1"><span className="block truncate text-base font-semibold">{u.name}</span><span className="block text-[13px] capitalize text-muted-foreground">{u.role.replace(/_/g, ' ')}</span></span><span className="text-sm font-semibold text-primary">{c ? tr(`${c} alerts`, `${c}টা অ্যালার্ট`) : tr('None', 'নেই')}</span><ChevronRight className="h-[18px] w-[18px] text-muted-foreground/60" /></button>; })}</div>;
  const access = user.access;
  const setMany = (m: string, as: string[], v: boolean): PushRules => ({ ...access, [m]: { ...(access[m] ?? {}), ...Object.fromEntries(as.map(a => [a, v])) } });
  return <div className="space-y-4">
    <div className="flex items-center gap-3"><button type="button" aria-label={tr('Back', 'পেছনে')} onClick={() => setUserId('')} className="flex h-11 w-11 items-center justify-center rounded-full border border-border bg-card"><ChevronLeft className="h-5 w-5" /></button><h3 className="truncate text-xl font-bold">{user.name}</h3></div>
    <RuleBrowser value={(m, a) => access[m]?.[a] === true} onChange={(m, a, v) => apply({ ...access, [m]: { ...(access[m] ?? {}), [a]: v } })} onModule={(m, as, v) => apply(setMany(m, as, v))} disabled={busy} />
  </div>;
}
