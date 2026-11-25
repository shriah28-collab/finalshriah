import { useCallback, useEffect, useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { getPushState, subscribePush, unsubscribePush, savePushSettings, sendTestPush } from '@/lib/push.functions';
import { PUSH_ACTIONS, PUSH_MODULES, pushRuleOn, type PushRules } from '@/lib/push-modules';
import { PreferenceSwitch } from './preference-controls';

type State = { publicKey: string; enabled: boolean; notifySelf: boolean; rules: PushRules; myEndpoints: string[]; totalDevices: number };
const keyBytes = (b64u: string) => { const p = b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4); const raw = atob(p); return Uint8Array.from(raw, c => c.charCodeAt(0)); };
const b64u = (buf: ArrayBuffer | null) => { if (!buf) return ''; let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const supported = () => typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function currentRegistration() {
  const existing = await navigator.serviceWorker.getRegistration('/');
  if (existing) return navigator.serviceWorker.ready;
  await navigator.serviceWorker.register('/firebase-messaging-sw.js', { scope: '/' });
  return navigator.serviceWorker.ready;
}

/** Admin-only: pushes for every entry created / edited / deleted by anyone. What notifies is chosen here. */
export function PushEntrySettings() {
  const load = useServerFn(getPushState), subscribe = useServerFn(subscribePush), unsubscribe = useServerFn(unsubscribePush), save = useServerFn(savePushSettings), test = useServerFn(sendTestPush);
  const [state, setState] = useState<State | null>(null);
  const [denied, setDenied] = useState(false);
  const [thisDevice, setThisDevice] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      const s = await load();
      if (!s.allowed) { setState(null); return; }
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
  if (!state) return null;

  const run = async (fn: () => Promise<void>) => { setBusy(true); try { await fn(); } catch (e) { toast.error(e instanceof Error ? e.message : 'Failed'); } finally { setBusy(false); } };
  const persist = (next: Partial<Pick<State, 'enabled' | 'notifySelf' | 'rules'>>) => run(async () => {
    const merged = { enabled: state.enabled, notifySelf: state.notifySelf, rules: state.rules, ...next };
    await save({ data: merged });
    setState({ ...state, ...merged });
    toast.success('Push settings saved');
  });
  const turnOnHere = () => run(async () => {
    if (!supported()) throw new Error('এই ব্রাউজারে Push সাপোর্ট নেই (iPhone হলে অ্যাপটি Home Screen-এ যোগ করে খুলতে হবে)।');
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') { setDenied(permission === 'denied'); throw new Error('Notification permission দেওয়া হয়নি।'); }
    const reg = await currentRegistration();
    const existing = await reg.pushManager.getSubscription();
    const sub = existing ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(state.publicKey) });
    await subscribe({ data: { endpoint: sub.endpoint, p256dh: b64u(sub.getKey('p256dh')), auth: b64u(sub.getKey('auth')), userAgent: navigator.userAgent.slice(0, 280) } });
    toast.success('এই ডিভাইসে Push চালু হয়েছে');
    await refresh();
  });
  const turnOffHere = () => run(async () => {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager.getSubscription();
    if (sub) { await unsubscribe({ data: { endpoint: sub.endpoint } }); await sub.unsubscribe(); }
    toast.success('এই ডিভাইসে Push বন্ধ হয়েছে');
    await refresh();
  });
  const sendTest = () => run(async () => {
    const r = await test();
    if (r.sent > 0) toast.success('টেস্ট Push পাঠানো হয়েছে'); else throw new Error('কোনো ডিভাইসে পাঠানো যায়নি — আগে "এই ডিভাইসে চালু করো" চাপো।');
  });
  const toggle = (module: string, action: string, value: boolean) => persist({ rules: { ...state.rules, [module]: { ...(state.rules[module] ?? {}), [action]: value } } });
  const setAll = (action: string, value: boolean) => persist({ rules: Object.fromEntries(PUSH_MODULES.map(m => [m.label, { ...(state.rules[m.label] ?? {}), [action]: value }])) });

  return <div className="space-y-4 border-t border-border pt-5">
    <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">এন্ট্রি Push Notification <span className="text-xs font-normal text-muted-foreground">(শুধু Admin)</span></h3><Badge variant="secondary">{state.totalDevices} ডিভাইস চালু</Badge></div>
    <p className="text-xs text-muted-foreground">কেউ এন্ট্রি দিলে/এডিট/ডিলিট করলে Admin-এর ফোনে Push আসবে। নিচে ঠিক করো কোন কাজের জন্য আসবে।</p>
    <div className="flex flex-wrap gap-2">
      {thisDevice
        ? <Button size="sm" variant="outline" disabled={busy} onClick={turnOffHere}>এই ডিভাইসে বন্ধ করো</Button>
        : <Button size="sm" disabled={busy || denied} onClick={turnOnHere}>এই ডিভাইসে চালু করো</Button>}
      <Button size="sm" variant="secondary" disabled={busy || !thisDevice} onClick={sendTest}>টেস্ট Push পাঠাও</Button>
    </div>
    {denied && <p className="text-xs text-destructive">ব্রাউজারে Notification ব্লক করা আছে — সাইট সেটিংস থেকে Allow করো।</p>}
    <div>
      <PreferenceSwitch label="এন্ট্রি Push চালু" checked={state.enabled} onChange={v => persist({ enabled: v })} disabled={busy} />
      <PreferenceSwitch label="নিজের করা কাজের Push-ও পাব" detail="বন্ধ থাকলে যে Admin নিজে এন্ট্রি দিল, সে নিজের জন্য পাবে না।" checked={state.notifySelf} onChange={v => persist({ notifySelf: v })} disabled={busy} />
    </div>
    <div className="overflow-x-auto rounded-md border border-border">
      <table className="w-full text-sm"><thead><tr className="border-b border-border bg-muted/40 text-left"><th className="p-2">কী ধরনের এন্ট্রি</th>{PUSH_ACTIONS.map(a => <th key={a.key} className="p-2 text-center">{a.bn}</th>)}</tr>
        <tr className="border-b border-border text-xs text-muted-foreground"><td className="p-2">সব একসাথে</td>{PUSH_ACTIONS.map(a => <td key={a.key} className="p-2 text-center"><button type="button" className="underline disabled:opacity-50" disabled={busy} onClick={() => setAll(a.key, !PUSH_MODULES.every(m => pushRuleOn(state.rules, m.label, a.key)))}>{PUSH_MODULES.every(m => pushRuleOn(state.rules, m.label, a.key)) ? 'সব বন্ধ' : 'সব চালু'}</button></td>)}</tr></thead>
        <tbody>{PUSH_MODULES.map(m => <tr key={m.label} className="border-b border-border last:border-0"><td className="p-2">{m.bn}</td>{PUSH_ACTIONS.map(a => <td key={a.key} className="p-2 text-center"><Switch checked={pushRuleOn(state.rules, m.label, a.key)} disabled={busy || !state.enabled} onCheckedChange={v => toggle(m.label, a.key, v)} aria-label={`${m.label} ${a.key}`} /></td>)}</tr>)}</tbody></table>
    </div>
  </div>;
}
