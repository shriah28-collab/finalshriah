import type { SupabaseClient } from '@supabase/supabase-js';
import { generateVapidKeys, sendWebPush, type VapidKeys } from './web-push.server';

export type LooseDb = SupabaseClient;
export const VAPID_SUBJECT = 'mailto:sh.ri.ah28@gmail.com';

export async function getVapid(db: LooseDb): Promise<VapidKeys> {
  const found = await db.from('push_vapid').select('public_key,private_key').eq('id', 1).maybeSingle();
  if (found.error) throw found.error;
  if (found.data) return { publicKey: found.data.public_key as string, privateKey: found.data.private_key as string };
  const keys = await generateVapidKeys();
  // First writer wins; a concurrent request re-reads the stored pair.
  await db.from('push_vapid').upsert({ id: 1, public_key: keys.publicKey, private_key: keys.privateKey }, { onConflict: 'id', ignoreDuplicates: true });
  const again = await db.from('push_vapid').select('public_key,private_key').eq('id', 1).single();
  if (again.error) throw again.error;
  return { publicKey: again.data.public_key as string, privateKey: again.data.private_key as string };
}

export async function adminUserIds(db: LooseDb): Promise<string[]> {
  const r = await db.from('user_roles').select('user_id').in('role', ['admin', 'super_admin']);
  if (r.error) throw r.error;
  return [...new Set<string>((r.data ?? []).map(x => x.user_id as string))];
}

export type PushMessage = { title: string; body: string; url?: string; tag?: string };

/** Sends to every device of the given users. Dead subscriptions (404/410) are removed. */
export async function deliver(db: LooseDb, userIds: string[], message: PushMessage): Promise<{ sent: number; failed: number }> {
  if (!userIds.length) return { sent: 0, failed: 0 };
  const subs = await db.from('push_subscriptions').select('id,endpoint,p256dh,auth').in('user_id', userIds);
  if (subs.error) throw subs.error;
  const keys = await getVapid(db);
  const payload = { data: { title: message.title, body: message.body, url: message.url ?? '/', tag: message.tag ?? `erp-${Date.now()}` } };
  let sent = 0; let failed = 0; const gone: number[] = [];
  await Promise.all((subs.data ?? []).map(async s => {
    const r = await sendWebPush({ endpoint: s.endpoint as string, p256dh: s.p256dh as string, auth: s.auth as string }, payload, keys, VAPID_SUBJECT);
    if (r.ok) sent++; else { failed++; if (r.gone) gone.push(s.id as number); }
  }));
  if (gone.length) await db.from('push_subscriptions').delete().in('id', gone);
  return { sent, failed };
}

type Matrix = Record<string, Record<string, boolean>>;

/** Who gets this alert: every admin, plus users the admin granted it to; minus anyone who switched it off for themselves. */
export async function recipientsFor(db: LooseDb, admins: string[], module: string, action: string, actor: string | null, notifySelf: boolean): Promise<string[]> {
  const rows = await db.from('push_user_access').select('user_id,access,prefs');
  if (rows.error) throw rows.error;
  const ids = new Set<string>(admins);
  const off = new Set<string>();
  for (const r of rows.data ?? []) {
    const uid = r.user_id as string;
    if (((r.access ?? {}) as Matrix)[module]?.[action] === true) ids.add(uid);
    if (((r.prefs ?? {}) as Matrix)[module]?.[action] === false) off.add(uid);
  }
  return [...ids].filter(id => !off.has(id) && (notifySelf || !actor || id !== actor));
}
