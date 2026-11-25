import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { PushRules } from './push-modules';

async function adminDb(context: { supabase: SupabaseClient; userId: string }) {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  if (roles.error || !roles.data?.some(r => r.role === 'admin' || r.role === 'super_admin')) throw new Error('Administrator access required for push notifications.');
  const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
  return supabaseAdmin as unknown as SupabaseClient;
}

export const getPushState = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  const isAdmin = !roles.error && !!roles.data?.some(r => r.role === 'admin' || r.role === 'super_admin');
  if (!isAdmin) return { allowed: false as const };
  const db = await adminDb(context as never);
  const { getVapid } = await import('./push.server');
  const [keys, settings, mine, all] = await Promise.all([
    getVapid(db),
    db.from('push_settings').select('enabled,notify_self,rules').eq('id', 1).maybeSingle(),
    db.from('push_subscriptions').select('endpoint').eq('user_id', context.userId),
    db.from('push_subscriptions').select('id', { count: 'exact', head: true }),
  ]);
  return {
    allowed: true as const,
    publicKey: keys.publicKey,
    enabled: settings.data?.enabled !== false,
    notifySelf: settings.data?.notify_self === true,
    rules: (settings.data?.rules ?? {}) as PushRules,
    myEndpoints: (mine.data ?? []).map(r => r.endpoint as string),
    totalDevices: all.count ?? 0,
  };
});

const sub = z.object({ endpoint: z.string().url().max(1000).startsWith('https://'), p256dh: z.string().min(80).max(120), auth: z.string().min(16).max(40), userAgent: z.string().max(300).optional() });
export const subscribePush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => sub.parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as never);
  const saved = await db.from('push_subscriptions').upsert({ user_id: context.userId, endpoint: data.endpoint, p256dh: data.p256dh, auth: data.auth, user_agent: data.userAgent ?? null }, { onConflict: 'endpoint' });
  if (saved.error) throw saved.error;
  return { ok: true };
});

export const unsubscribePush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ endpoint: z.string().max(1000) }).parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as never);
  const r = await db.from('push_subscriptions').delete().eq('user_id', context.userId).eq('endpoint', data.endpoint);
  if (r.error) throw r.error;
  return { ok: true };
});

const rulesSchema = z.record(z.string().max(40), z.record(z.string().max(20), z.boolean()));
export const savePushSettings = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).inputValidator((d: unknown) => z.object({ enabled: z.boolean(), notifySelf: z.boolean(), rules: rulesSchema }).parse(d)).handler(async ({ context, data }) => {
  const db = await adminDb(context as never);
  const r = await db.from('push_settings').update({ enabled: data.enabled, notify_self: data.notifySelf, rules: data.rules, updated_at: new Date().toISOString() }).eq('id', 1);
  if (r.error) throw r.error;
  return { ok: true };
});

export const sendTestPush = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const db = await adminDb(context as never);
  const { deliver } = await import('./push.server');
  const result = await deliver(db, [context.userId], { title: 'ShRiAh ERP · Test', body: 'Push notification ঠিকমতো কাজ করছে ✅', url: '/', tag: 'erp-test' });
  return result;
});
