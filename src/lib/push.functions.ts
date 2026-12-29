import { publicUrl } from '@/lib/public-url';
import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { PUSH_ACTIONS, PUSH_MODULES, type PushRules } from './push-modules';

type Ctx = { supabase: SupabaseClient; userId: string };
const roleOf = async (context: Ctx) => {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  return !roles.error && !!roles.data?.some(r => r.role === 'admin' || r.role === 'super_admin');
};
async function serviceDb() {
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as SupabaseClient;
}
async function adminDb(context: Ctx) {
  if (!(await roleOf(context))) throw new Error('Administrator access required.');
  return serviceDb();
}
const allOn = (): PushRules => Object.fromEntries(PUSH_MODULES.map(m => [m.label, Object.fromEntries(PUSH_ACTIONS.map(a => [a.key, true]))]));
// Keep only known modules/actions with real booleans.
const clean = (input: unknown): PushRules => {
  const out: PushRules = {};
  for (const m of PUSH_MODULES) {
    const row = (input as PushRules | null | undefined)?.[m.label];
    if (!row) continue;
    for (const a of PUSH_ACTIONS) if (typeof row[a.key] === 'boolean') (out[m.label] ??= {})[a.key] = row[a.key]!;
  }
  return out;
};

export const getPushState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const ctx = context as unknown as Ctx;
  const isAdmin = await roleOf(ctx);
  const db = await serviceDb();
  const { getVapid } = await import('./push.server');
  const [keys, mine, mineAccess, phones] = await Promise.all([
    getVapid(db),
    db.from('push_subscriptions').select('endpoint').eq('user_id', ctx.userId),
    db.from('push_user_access').select('access,prefs').eq('user_id', ctx.userId).maybeSingle(),
    db.from('notification_tokens').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId),
  ]);
  const base = { publicKey: keys.publicKey, myPhones: phones.count ?? 0, isAdmin, myEndpoints: (mine.data ?? []).map(r => r.endpoint as string), granted: isAdmin ? allOn() : clean(mineAccess.data?.access), prefs: clean(mineAccess.data?.prefs) };
  if (!isAdmin) return { ...base, global: null, totalDevices: 0 };
  const [settings, all] = await Promise.all([
    db.from('push_settings').select('enabled,notify_self,rules,alert_times').eq('id', 1).maybeSingle(),
    db.from('push_subscriptions').select('id', { count: 'exact', head: true }),
  ]);
  return { ...base, global: { enabled: settings.data?.enabled !== false, notifySelf: settings.data?.notify_self === true, rules: (settings.data?.rules ?? {}) as PushRules, times: (settings.data?.alert_times ?? {}) as Record<string, string> }, totalDevices: all.count ?? 0 };
});

const sub = z.object({ endpoint: z.string().url().max(1000).startsWith('https://').refine(publicUrl, 'Invalid push address'), p256dh: z.string().min(80).max(120), auth: z.string().min(16).max(40), userAgent: z.string().max(300).optional() });
export const subscribePush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => sub.parse(d)).handler(async ({ context, data }) => {
  const db = await serviceDb();
  const existing = await db.from('push_subscriptions').select('user_id,p256dh,auth').eq('endpoint', data.endpoint).maybeSingle();
  if (existing.error) throw existing.error;
  const old = existing.data;
  // Another account may take over an address only from the same browser (same keys).
  if (old && old.user_id !== context.userId && (old.p256dh !== data.p256dh || old.auth !== data.auth)) throw new Error('This device address belongs to another account');
  const saved = await db.from('push_subscriptions').upsert({ user_id: context.userId, endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth, user_agent: data.userAgent ?? null }, { onConflict: 'endpoint' });
  if (saved.error) throw saved.error;
  return { ok: true };
});

export const unsubscribePush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ endpoint: z.string().max(1000) }).parse(d)).handler(async ({ context, data }) => {
  const db = await serviceDb();
  const r = await db.from('push_subscriptions').delete().eq('user_id', context.userId).eq('endpoint', data.endpoint);
  if (r.error) throw r.error;
  return { ok: true };
});

const rulesSchema = z.record(z.string().max(40), z.record(z.string().max(20), z.boolean()));
export const savePushSettings = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ enabled: z.boolean(), notifySelf: z.boolean(), rules: rulesSchema }).parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as unknown as Ctx);
  const r = await db.from('push_settings').update({ enabled: data.enabled, notify_self: data.notifySelf, rules: clean(data.rules), updated_at: new Date().toISOString() }).eq('id', 1);
  if (r.error) throw r.error;
  return { ok: true };
});

export const ALERT_TIME_KEYS = ['Closing Pending', 'Daily Summary', 'Document Expiry', 'No Entry'] as const;
export const savePushAlertTimes = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ times: z.record(z.string().max(40), z.string().regex(/^(\d{2}:\d{2})?$/)) }).parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as unknown as Ctx);
  const times: Record<string, string> = {};
  for (const k of ALERT_TIME_KEYS) { const v = data.times[k]; if (v !== undefined && (v === '' || (/^([01]\d|2[0-3]):[0-5]\d$/.test(v)))) times[k] = v; }
  const r = await db.from('push_settings').update({ alert_times: times, alert_last: {}, updated_at: new Date().toISOString() }).eq('id', 1);
  if (r.error) throw r.error;
  return { ok: true };
});

/** Each person's own on/off choice, only inside what they were granted. */
export const saveMyPushPrefs = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ prefs: rulesSchema }).parse(d)).handler(async ({ context, data }) => {
  const ctx = context as unknown as Ctx;
  const isAdmin = await roleOf(ctx);
  const db = await serviceDb();
  const row = await db.from('push_user_access').select('access').eq('user_id', ctx.userId).maybeSingle();
  const granted = isAdmin ? allOn() : clean(row.data?.access);
  const wanted = clean(data.prefs);
  const prefs: PushRules = {};
  for (const [m, acts] of Object.entries(wanted)) for (const [a, v] of Object.entries(acts)) if (granted[m]?.[a]) (prefs[m] ??= {})[a] = v;
  const r = await db.from('push_user_access').upsert({ user_id: ctx.userId, prefs, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (r.error) throw r.error;
  return { ok: true };
});

export const listPushUsers = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context as unknown as Ctx);
  const [profiles, roles, access] = await Promise.all([
    db.from('profiles').select('id,full_name,username,email,is_disabled'),
    db.from('user_roles').select('user_id,role'),
    db.from('push_user_access').select('user_id,access'),
  ]);
  if (profiles.error) throw profiles.error;
  const roleMap = new Map<string, string[]>();
  for (const r of roles.data ?? []) roleMap.set(r.user_id as string, [...(roleMap.get(r.user_id as string) ?? []), r.role as string]);
  const accessMap = new Map((access.data ?? []).map(a => [a.user_id as string, clean(a.access)]));
  const users = (profiles.data ?? [])
    .filter(p => !(roleMap.get(p.id as string) ?? []).some(r => r === 'admin' || r === 'super_admin') && p.is_disabled !== true)
    .map(p => ({ id: p.id as string, name: (p.full_name || p.username || String(p.email ?? '').split('@')[0] || 'User') as string, email: (p.email ?? '') as string, role: (roleMap.get(p.id as string) ?? ['staff'])[0] ?? 'staff', access: accessMap.get(p.id as string) ?? {} }));
  users.sort((a, b) => a.name.localeCompare(b.name));
  return { users };
});

export const savePushUserAccess = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ userId: z.string().uuid(), access: rulesSchema }).parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as unknown as Ctx);
  const r = await db.from('push_user_access').upsert({ user_id: data.userId, access: clean(data.access), updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (r.error) throw r.error;
  return { ok: true };
});

export const sendTestPush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await serviceDb();
  const { deliver } = await import('./push.server');
  return deliver(db, [context.userId], { title: 'ShRiAh ERP · Test', body: 'Push notifications are working.', url: '/', tag: 'erp-test' });
});

/** The Android app reports its Firebase token here (one phone token belongs to one signed-in user at a time). */
export const registerNativeToken = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ token: z.string().min(20).max(400), platform: z.string().max(20).optional(), userAgent: z.string().max(300).optional() }).parse(d)).handler(async ({ context, data }) => {
  const db = await serviceDb();
  const existing = await db.from('notification_tokens').select('id,user_id').eq('token', data.token).maybeSingle();
  if (existing.data && existing.data.user_id === context.userId) {
    await db.from('notification_tokens').update({ updated_at: new Date().toISOString() }).eq('id', existing.data.id);
    return { ok: true };
  }
  const del = await db.from('notification_tokens').delete().eq('token', data.token);
  if (del.error) throw del.error;
  const roles = await db.from('user_roles').select('role').eq('user_id', context.userId);
  const role = (roles.data ?? []).some(r => r.role === 'super_admin' || r.role === 'admin') ? 'admin' : ((roles.data ?? [])[0]?.role as string | undefined) ?? 'staff';
  const ins = await db.from('notification_tokens').insert({ user_id: context.userId, token: data.token, role, platform: data.platform ?? 'android', user_agent: data.userAgent ?? null });
  if (ins.error) throw ins.error;
  return { ok: true };
});

export const removeNativeToken = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ token: z.string().max(400) }).parse(d)).handler(async ({ context, data }) => {
  const db = await serviceDb();
  await db.from('notification_tokens').delete().eq('user_id', context.userId).eq('token', data.token);
  return { ok: true };
});

export const nativePushStatus = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  if (!(await roleOf(context as unknown as Ctx))) return { state: 'missing' as const, phones: 0, hidden: true };
  const { readFirebaseAccount, sendFcm } = await import('./fcm.server');
  const db = await serviceDb();
  const c = await db.from('notification_tokens').select('id', { count: 'exact', head: true });
  const phones = c.count ?? 0;
  if (!readFirebaseAccount()) return { state: 'missing' as const, phones };
  // A made-up token: Google answers "bad token" (400/404) when our Firebase sign-in is fine, 401/403 when it is not.
  const r = await sendFcm('x'.repeat(60) + ':' + 'y'.repeat(100), { title: 'check', body: 'check' });
  const state = r.ok || /^(400|404)/.test(r.error ?? '') ? 'ready' as const : 'rejected' as const;
  return { state, phones, detail: state === 'ready' ? undefined : (r.error ?? '').slice(0, 160) };
});
