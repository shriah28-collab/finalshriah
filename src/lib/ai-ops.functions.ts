import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import type { OpsFacts } from './ai-ops';
import type { PushRules } from './push-modules';

type Ctx = { supabase: SupabaseClient; userId: string };
const rulesOf = (v: unknown): PushRules => (v && typeof v === 'object' ? (v as PushRules) : {});
const nameOf = (p: { full_name?: string | null; username?: string | null; email?: string | null }) => String(p.full_name || p.username || String(p.email ?? '').split('@')[0] || 'User');

/** Real settings and results for Ask AI (Push, Google Sheets, Deleted & Changed Log). Admin-only parts stay admin-only. */
export const aiOpsFacts = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) => z.object({ topic: z.enum(['push', 'gsheet', 'changelog']) }).parse(d))
  .handler(async ({ context, data }): Promise<OpsFacts> => {
    const ctx = context as unknown as Ctx;
    const roles = await ctx.supabase.from('user_roles').select('role').eq('user_id', ctx.userId);
    const isAdmin = !roles.error && !!roles.data?.some(r => r.role === 'admin' || r.role === 'super_admin');
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as unknown as SupabaseClient;
    const facts: OpsFacts = { isAdmin };
    if (data.topic === 'push') {
      const [mine, mineAccess, settings, all, last] = await Promise.all([
        db.from('push_subscriptions').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId),
        db.from('push_user_access').select('access,prefs').eq('user_id', ctx.userId).maybeSingle(),
        db.from('push_settings').select('enabled,notify_self,rules').eq('id', 1).maybeSingle(),
        isAdmin ? db.from('push_subscriptions').select('id', { count: 'exact', head: true }) : Promise.resolve({ count: null }),
        db.from('push_outbox').select('module,action,sent_at').not('sent_at', 'is', null).order('id', { ascending: false }).limit(1).maybeSingle(),
      ]);
      let admins: string[] = []; let users: Array<{ name: string; access: PushRules; prefs: PushRules }> = [];
      if (isAdmin) {
        const [profiles, rs, acc] = await Promise.all([
          db.from('profiles').select('id,full_name,username,email,is_disabled'),
          db.from('user_roles').select('user_id,role'),
          db.from('push_user_access').select('user_id,access,prefs'),
        ]);
        const adminIds = new Set((rs.data ?? []).filter(r => r.role === 'admin' || r.role === 'super_admin').map(r => r.user_id as string));
        const prof = (profiles.data ?? []).filter(p => p.is_disabled !== true);
        admins = prof.filter(p => adminIds.has(p.id as string)).map(nameOf);
        const accMap = new Map((acc.data ?? []).map(a => [a.user_id as string, a]));
        users = prof.filter(p => !adminIds.has(p.id as string) && accMap.has(p.id as string)).map(p => ({ name: nameOf(p), access: rulesOf(accMap.get(p.id as string)?.access), prefs: rulesOf(accMap.get(p.id as string)?.prefs) }));
      }
      facts.push = {
        enabled: settings.data ? settings.data.enabled !== false : null,
        notifySelf: isAdmin ? settings.data?.notify_self === true : null,
        rules: isAdmin ? rulesOf(settings.data?.rules) : null,
        granted: rulesOf(mineAccess.data?.access), prefs: rulesOf(mineAccess.data?.prefs),
        myDevices: mine.count ?? 0, totalDevices: isAdmin ? (all as { count: number | null }).count ?? 0 : null,
        last: last.data ? { module: String(last.data.module), action: String(last.data.action), at: String(last.data.sent_at) } : null,
        admins, users,
      };
    } else if (!isAdmin) {
      // Google Sheets and the change log are admin-only.
    } else if (data.topic === 'gsheet') {
      const t = await db.from('gs_sync_targets').select('*').eq('user_id', ctx.userId).maybeSingle();
      const counts = { pending: 0, processing: 0, successful: 0, failed: 0 };
      await Promise.all((Object.keys(counts) as Array<keyof typeof counts>).map(async s => {
        const r = await db.from('gs_sync_jobs').select('id', { count: 'exact', head: true }).eq('user_id', ctx.userId).eq('status', s);
        counts[s] = r.count ?? 0;
      }));
      const failed = await db.from('gs_sync_jobs').select('source_table,error,created_at,completed_at').eq('user_id', ctx.userId).eq('status', 'failed').order('id', { ascending: false }).limit(1).maybeSingle();
      let serviceEmail: string | null = null;
      try { serviceEmail = (await import('./google-auth.server')).serviceAccountEmail() ?? null; } catch { serviceEmail = null; }
      const d = t.data as Record<string, unknown> | null;
      facts.gsheet = d ? {
        configured: !!process.env['GOOGLE_SERVICE_ACCOUNT_JSON'], enabled: d.enabled === true, paused: d.paused === true, reconnectRequired: d.reconnect_required === true,
        title: (d.spreadsheet_title as string) ?? null, serviceEmail, accountEmail: (d.account_email as string) ?? null, monthFilter: (d.month_filter as string) ?? null,
        lastSuccessAt: (d.last_success_at as string) ?? null, lastAttemptAt: (d.last_attempt_at as string) ?? null, nextAttemptAt: (d.next_attempt_at as string) ?? null,
        counts, lastFailed: failed.data ? { module: String(failed.data.source_table), error: String(failed.data.error ?? 'unknown error'), at: String(failed.data.completed_at ?? failed.data.created_at) } : null,
        reports: ((d.extra_reports as string[] | null) ?? []).map(k => k.replace(/_/g, ' ')),
      } : null;
    } else {
      const rows = await (db.rpc as unknown as (n: string, a: unknown) => Promise<{ data: OpsRow[] | null; error: { message: string } | null }>)('gs_change_log_rows', { _limit: 60 });
      const total = await db.from('gs_change_log').select('id', { count: 'exact', head: true });
      facts.changelog = { total: total.count ?? 0, rows: (rows.data ?? []).map(r => ({ day: r.day, time: r.time, action: r.action, module: r.module, amount: Number(r.amount) || 0, who: r.who, details: r.details })) };
    }
    return facts;
  });
type OpsRow = { day: string; time: string; action: string; module: string; amount: number; who: string; details: string };
