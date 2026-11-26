import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Capacitor } from '@capacitor/core';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Bell, BellOff, ChevronDown, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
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

type Change = [module: string, action: string, on: boolean];
const applyChanges = (rules: PushRules, changes: Change[]): PushRules => { const out: PushRules = { ...rules }; for (const [m, a, v] of changes) out[m] = { ...(out[m] ?? {}), [a]: v }; return out; };
const ALL = '*';

/** A dropdown button: tap, pick from the list (a tick marks what is chosen). `multi` keeps the list open so several can be ticked. */
function PickList({ label, text, children }: { label: string; text: string; children: ReactNode }) {
  return <div className="space-y-1.5">
    <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><button type="button" className="flex h-12 w-full items-center justify-between rounded-xl border border-border bg-card px-4 text-left text-base shadow-sm"><span className="truncate">{text}</span><ChevronDown className="h-5 w-5 shrink-0 text-muted-foreground" /></button></DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-[60vh] w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto">{children}</DropdownMenuContent>
    </DropdownMenu>
  </div>;
}
const keepOpen = (e: Event) => e.preventDefault();

/** Alert type dropdown (with All) + an Alerts dropdown (All / New / Edit / Delete / Restore). Ticking saves straight away. */
function RuleBrowser({ value, onApply, disabled, visible }: { value: (m: string, a: string) => boolean; onApply: (changes: Change[]) => void; disabled: boolean; visible?: (m: string, a: string) => boolean }) {
  const tr = useTr(); const bn = useIsBn();
  const [typeSel, setTypeSel] = useState<string>(ALL);
  const acts = (m: string) => PUSH_ACTIONS.map(a => a.key as string).filter(a => !visible || visible(m, a));
  const rows = PUSH_MODULES.filter(m => acts(m.label).length > 0);
  const nameOf = (label: string) => { const m = PUSH_MODULES.find(x => x.label === label); return bn ? m?.bn ?? label : label; };
  const short = (a: string) => tr(...ACTION_LABEL[a]!);
  if (!rows.length) return <p className="rounded-2xl bg-card p-4 text-sm text-muted-foreground">{tr('No alerts have been given to you yet.', 'আপনাকে এখনো কোনো অ্যালার্ট দেওয়া হয়নি।')}</p>;
  const sel = typeSel !== ALL && rows.some(r => r.label === typeSel) ? typeSel : ALL;
  const targets = sel === ALL ? rows.map(r => r.label) : [sel];
  const actionList = PUSH_ACTIONS.map(a => a.key as string).filter(a => targets.some(m => acts(m).includes(a)));
  const cells = (a: string) => targets.filter(m => acts(m).includes(a));
  const isOn = (a: string) => cells(a).every(m => value(m, a));
  const allOn = actionList.every(isOn);
  const setAction = (a: string, v: boolean) => onApply(cells(a).map(m => [m, a, v] as Change));
  const setEvery = (v: boolean) => onApply(actionList.flatMap(a => cells(a).map(m => [m, a, v] as Change)));
  const onNames = actionList.filter(isOn);
  const actionText = allOn ? tr('All', 'সব') : onNames.length ? onNames.map(short).join(' · ') : tr('Off', 'বন্ধ');
  return <div className="space-y-3">
    <PickList label={tr('Alert type', 'অ্যালার্ট টাইপ')} text={sel === ALL ? tr('All types', 'সব টাইপ') : nameOf(sel)}>
      <DropdownMenuRadioGroup value={sel} onValueChange={setTypeSel}>
        <DropdownMenuRadioItem value={ALL} className="py-3 text-base">{tr('All types', 'সব টাইপ')}</DropdownMenuRadioItem>
        {rows.map(m => <DropdownMenuRadioItem key={m.label} value={m.label} className="py-3 text-base">{bn ? m.bn : m.label}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </PickList>
    <PickList label={tr('Alerts', 'অ্যালার্ট')} text={actionText}>
      <DropdownMenuCheckboxItem checked={allOn} disabled={disabled} onSelect={keepOpen} onCheckedChange={v => setEvery(!!v)} className="py-3 text-base font-semibold">{tr('All', 'সব')}</DropdownMenuCheckboxItem>
      <DropdownMenuSeparator />
      {actionList.map(a => <DropdownMenuCheckboxItem key={a} checked={isOn(a)} disabled={disabled} onSelect={keepOpen} onCheckedChange={v => setAction(a, !!v)} className="py-3 text-base">{short(a)}</DropdownMenuCheckboxItem>)}
    </PickList>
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
      <RuleBrowser value={(m, a) => pushRuleOn(g.rules, m, a)} onApply={changes => saveGlobalNext({ ...g, rules: applyChanges(g.rules, changes) })} disabled={busy || !g.enabled} />
    </> : <>
      <RuleBrowser value={(m, a) => state.prefs[m]?.[a] !== false} onApply={changes => saveMineNext(applyChanges(state.prefs, changes))} disabled={busy} visible={(m, a) => state.granted[m]?.[a] === true} />
    </>}
  </div>;
}

/** Admin only: pick a user, then grant which alerts that user may receive. */
export function PushUsersPanel() {
  const tr = useTr();
  const list = useServerFn(listPushUsers), save = useServerFn(savePushUserAccess);
  const [users, setUsers] = useState<PushUser[]>([]);
  const [who, setWho] = useState<string>(ALL);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => { void list().then(r => { setUsers(r.users as PushUser[]); }).catch(() => undefined).finally(() => setLoaded(true)); }, [list]);
  const targets = useMemo(() => (who === ALL ? users : users.filter(u => u.id === who)), [users, who]);
  const apply = async (changes: Change[]) => {
    if (!targets.length) return;
    setBusy(true);
    try {
      const next = targets.map(u => ({ id: u.id, access: applyChanges(u.access, changes) }));
      await Promise.all(next.map(n => save({ data: { userId: n.id, access: n.access } })));
      setUsers(us => us.map(u => next.find(n => n.id === u.id) ? { ...u, access: next.find(n => n.id === u.id)!.access } : u));
      toast.success(tr('Saved', 'সেভ হয়েছে'));
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); }
  };
  if (!loaded) return <p role="status" className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('Loading users…', 'ইউজার লোড হচ্ছে…')}</p>;
  if (!users.length) return <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">{tr('There are no non-admin users yet. Admins always receive every enabled alert.', 'এখনো কোনো সাধারণ ইউজার নেই। Admin সবসময় সব চালু অ্যালার্ট পায়।')}</p>;
  const current = who === ALL || users.some(u => u.id === who) ? who : ALL;
  return <div className="space-y-3">
    <PickList label={tr('Person', 'ইউজার')} text={current === ALL ? tr('All people', 'সব ইউজার') : users.find(u => u.id === current)?.name ?? ''}>
      <DropdownMenuRadioGroup value={current} onValueChange={setWho}>
        <DropdownMenuRadioItem value={ALL} className="py-3 text-base">{tr('All people', 'সব ইউজার')}</DropdownMenuRadioItem>
        {users.map(u => <DropdownMenuRadioItem key={u.id} value={u.id} className="py-3 text-base">{u.name}</DropdownMenuRadioItem>)}
      </DropdownMenuRadioGroup>
    </PickList>
    <RuleBrowser key={current} value={(m, a) => targets.length > 0 && targets.every(u => u.access[m]?.[a] === true)} onApply={changes => { void apply(changes); }} disabled={busy} />
  </div>;
}
