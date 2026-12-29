import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

// Called by the database scheduler (pg_cron) every 12 hours with a one-time ticket.
// Safety net next to the Cloudflare cron: if a backup already succeeded in the last 6 hours, it is skipped.
export const Route = createFileRoute('/api/public/jobs/backup-run')({
  server: { handlers: { POST: async ({ request }) => {
    const text = await request.text();
    if (text.length > 512) return new Response('Invalid request', { status: 413 });
    let input: unknown;
    try { input = JSON.parse(text); } catch { return new Response('Invalid request', { status: 400 }); }
    const parsed = z.object({ ticket: z.string().regex(/^[a-f0-9-]{72}$/) }).strict().safeParse(input);
    if (!parsed.success) return new Response('Unauthorized', { status: 401 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as any;
    const ok = await db.rpc('push_consume_ticket_for', { _token: parsed.data.ticket, _purpose: 'backup' });
    if (ok.error) return new Response('Authorization unavailable', { status: 503 });
    if (!ok.data) return new Response('Unauthorized', { status: 401 });
    const since = new Date(Date.now() - 6 * 3600_000).toISOString();
    const recent = await db.from('backup_runs').select('id').eq('status', 'ok').gte('run_at', since).limit(1);
    if (recent.data?.length) return Response.json({ skipped: true }, { headers: { 'Cache-Control': 'no-store' } });
    const { runBackup, runCleanup } = await import('@/lib/backup.server');
    const env = {
      SUPABASE_URL: process.env.SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY!,
      GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN: process.env.GDRIVE_REFRESH_TOKEN,
    };
    try {
      const res = await runBackup(env);
      await runCleanup(env).catch((e: unknown) => console.warn('cleanup failed', e));
      return Response.json({ ok: true, bytes: res.bytes }, { headers: { 'Cache-Control': 'no-store' } });
    } catch (e: any) {
      console.error('backup failed', e);
      return Response.json({ ok: false, error: 'Backup failed' }, { status: 500 });
    }
  } } },
});
