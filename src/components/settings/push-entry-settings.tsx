import { useCallback, useEffect, useMemo, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Bell, BellOff, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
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

/** Module x action switch grid. `visible` hides rows/cells the viewer has no access to. */
function Matrix({ value, onChange, disabled, visible, bulk }: { value: (m: string, a: string) => boolean; onChange: (m: string, a: string, v: boolean) => void; disabled: boolean; visible?: (m: string, a: string) => boolean; bulk?: (a: string, v: boolean) => void }) {
  const tr = useTr(); const bn = useIsBn();
  const rows = PUSH_MODULES.filter(m => !visible || PUSH_ACTIONS.some(a => visible(m.label, a.key)));
  const actionLabel: Record<string, [string, string]> = { Created: ['New', 'নতুন'], Edited: ['Edit', 'এডিট'], Deleted: ['Delete', 'ডিলিট'], Restored: ['Restore', 'ফেরত'] };
  if (!rows.length) return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('No notifications have been assigned to you yet.', 'আপনাকে এখনো কোনো নোটিফিকেশন দেওয়া হয়নি।')}</p>;
  const grid = 'grid grid-cols-[minmax(0,1fr)_repeat(4,44px)] items-center';
  return <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
    <div className={cn(grid, 'min-h-11 bg-muted/60 px-3 text-[11px] font-semibold text-muted-foreground')}><div>{tr('Entry type', 'এন্ট্রি-টাইপ')}</div>{PUSH_ACTIONS.map(a => <div key={a.key} className="text-center">{tr(...actionLabel[a.key]!)}</div>)}</div>
    {bulk && <div className={cn(grid, 'min-h-11 border-t border-border px-3 text-xs text-muted-foreground')}><div>{tr('All at once', 'সব একসাথে')}</div>{PUSH_ACTIONS.map(a => { const allOn = rows.every(m => value(m.label, a.key)); return <div key={a.key} className="text-center"><button type="button" disabled={disabled} className="min-h-8 px-1 text-[11px] font-semibold text-primary disabled:opacity-50" onClick={() => bulk(a.key, !allOn)}>{allOn ? tr('All off', 'সব বন্ধ') : tr('All on', 'সব চালু')}</button></div>; })}</div>}
    {rows.map(m => <div key={m.label} className={cn(grid, 'min-h-[52px] border-t border-border px-3')}><div className="pr-2 text-[13px] font-medium">{bn ? m.bn : m.label}</div>{PUSH_ACTIONS.map(a => <div key={a.key} className="flex justify-center">{!visible || visible(m.label, a.key) ? <Switch className="scale-90" checked={value(m.label, a.key)} disabled={disabled} onCheckedChange={v => onChange(m.label, a.key, v)} aria-label={`${m.label} ${a.key}`} /> : <span className="text-muted-foreground/40">—</span>}</div>)}</div>)}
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

  const refresh = useCallback(async () => {
    try {
      const s = await load();
      setState(s);
      if (supported()) {
        setDenied(Notification.permission === 'denied');
        const reg = await navigator.serviceWorker.getRegistration('/');
        const sub = await reg?.pushManager.getSubscription();
        setThisDevice(!!sub && s.myEndpoints.includes(sub.endpoint));
      }
    } catch { setState(null); }
  }, [load]);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { const h = () => { void refresh(); }; window.addEventListener('native-push-registered', h); return () => window.removeEventListener('native-push-registered', h); }, [refresh]);
  if (!state) return null;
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
  const setIn = (rules: PushRules, m: string, a: string, v: boolean): PushRules => ({ ...rules, [m]: { ...(rules[m] ?? {}), [a]: v } });

  return <div className="space-y-4">
    <div className="space-y-3 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="flex items-center gap-3">
        <div className={cn('flex h-11 w-11 shrink-0 items-center justify-center rounded-xl', on ? 'bg-emerald-500/15 text-emerald-600' : 'bg-muted text-muted-foreground')}>{on ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}</div>
        <div className="min-w-0 flex-1"><p className="font-semibold">{on ? tr('Push is on for this device', 'এই ডিভাইসে চালু আছে') : tr('Push is off for this device', 'এই ডিভাইসে বন্ধ আছে')}</p>{state.isAdmin && <p className="text-xs text-muted-foreground">{tr(`${state.totalDevices} device(s) receiving push`, `মোট ${state.totalDevices}টি ডিভাইসে Push যাচ্ছে`)}</p>}</div>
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
        <PreferenceSwitch label={tr('Entry push enabled', 'এন্ট্রি Push চালু')} detail={tr('Admins are notified when anyone creates, edits or deletes an entry.', 'কেউ এন্ট্রি দিলে/এডিট/ডিলিট করলে Admin-এর কাছে যাবে।')} checked={g.enabled} onChange={v => saveGlobalNext({ ...g, enabled: v })} disabled={busy} />
        <PreferenceSwitch label={tr('Also notify me about my own actions', 'নিজের কাজের Push-ও পাব')} detail={tr('When off, the person who made the entry is not notified.', 'বন্ধ থাকলে যে এন্ট্রি দিল সে নিজের জন্য পাবে না।')} checked={g.notifySelf} onChange={v => saveGlobalNext({ ...g, notifySelf: v })} disabled={busy} />
      </div>
      <p className="px-1 text-xs text-muted-foreground">{tr('Choose which entry events send a push at all. Use the Users tab to decide who receives them.', 'কোন এন্ট্রি-ইভেন্টে Push যাবে তা এখানে ঠিক করো। কে পাবে তা Users ট্যাবে ঠিক করো।')}</p>
      <Matrix value={(m, a) => pushRuleOn(g.rules, m, a)} onChange={(m, a, v) => saveGlobalNext({ ...g, rules: setIn(g.rules, m, a, v) })} disabled={busy || !g.enabled} bulk={(a, v) => saveGlobalNext({ ...g, rules: Object.fromEntries(PUSH_MODULES.map(mm => [mm.label, { ...(g.rules[mm.label] ?? {}), [a]: v }])) })} />
    </> : <>
      <p className="px-1 text-xs text-muted-foreground">{tr('These are the notifications assigned to you. Switch any of them off for yourself.', 'আপনাকে যে নোটিফিকেশনগুলো দেওয়া হয়েছে সেগুলো এখানে। নিজের জন্য চাইলে বন্ধ করতে পারেন।')}</p>
      <Matrix value={(m, a) => state.prefs[m]?.[a] !== false} onChange={(m, a, v) => saveMineNext(setIn(state.prefs, m, a, v))} disabled={busy} visible={(m, a) => state.granted[m]?.[a] === true} />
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
  useEffect(() => { void list().then(r => { setUsers(r.users as PushUser[]); setUserId(r.users[0]?.id ?? ''); }).catch(() => undefined).finally(() => setLoaded(true)); }, [list]);
  const user = useMemo(() => users.find(u => u.id === userId), [users, userId]);
  const apply = async (access: PushRules) => {
    if (!user) return;
    setBusy(true);
    try { await save({ data: { userId: user.id, access } }); setUsers(us => us.map(u => u.id === user.id ? { ...u, access } : u)); toast.success(tr('Saved', 'সেভ হয়েছে')); } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); }
  };
  if (!loaded) return <p role="status" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('Loading users…', 'ইউজার লোড হচ্ছে…')}</p>;
  if (!users.length) return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('There are no non-admin users yet. Admins always receive every enabled alert.', 'এখনো কোনো সাধারণ ইউজার নেই। Admin সবসময় সব চালু অ্যালার্ট পায়।')}</p>;
  const access = user?.access ?? {};
  return <div className="space-y-4">
    <div className="space-y-2 rounded-2xl border border-border bg-card p-4 shadow-sm">
      <p className="text-sm font-semibold">{tr('Select user', 'ইউজার বাছাই করো')}</p>
      <Select value={userId} onValueChange={setUserId}><SelectTrigger className="w-full"><SelectValue /></SelectTrigger><SelectContent>{users.map(u => <SelectItem key={u.id} value={u.id}>{u.name} · {u.role}</SelectItem>)}</SelectContent></Select>
      <p className="text-xs text-muted-foreground">{tr('Only the notifications you switch on below will appear for this user. Admins always receive everything that is enabled.', 'নিচে যেগুলো চালু করবে শুধু সেগুলোই এই ইউজার দেখবে ও পাবে। Admin সবসময় সব চালু অ্যালার্ট পায়।')}</p>
    </div>
    <Matrix value={(m, a) => access[m]?.[a] === true} onChange={(m, a, v) => apply({ ...access, [m]: { ...(access[m] ?? {}), [a]: v } })} disabled={busy} bulk={(a, v) => apply(Object.fromEntries(PUSH_MODULES.map(mm => [mm.label, { ...(access[mm.label] ?? {}), [a]: v }])))} />
  </div>;
}
