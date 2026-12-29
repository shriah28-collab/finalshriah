import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/api/public/jobs/push-event')({
  server: { handlers: { POST: async ({ request }) => {
    const text = await request.text();
    if (text.length > 512) return new Response('Invalid request', { status: 413 });
    let input: unknown;
    try { input = JSON.parse(text); } catch { return new Response('Invalid request', { status: 400 }); }
    const parsed = z.object({ ticket: z.string().regex(/^[a-f0-9-]{72}$/) }).strict().safeParse(input);
    if (!parsed.success) return new Response('Unauthorized', { status: 401 });
    const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
    const db = supabaseAdmin as unknown as import('@/lib/push.server').LooseDb;
    // One-time capability issued by the database right after the notification was queued.
    const ok = await db.rpc('push_consume_ticket_for', { _token: parsed.data.ticket, _purpose: 'push' });
    if (ok.error) return new Response('Delivery authorization unavailable', { status: 503 });
    if (!ok.data) return new Response('Unauthorized', { status: 401 });
    const { adminUserIds, deliver, recipientsFor } = await import('@/lib/push.server');
    const settings = await db.from('push_settings').select('enabled,notify_self').eq('id', 1).maybeSingle();
    const notifySelf = settings.data?.notify_self === true;
    const admins = await adminUserIds(db);
    let total = 0;
    // Loop in case more rows arrive while we deliver (the DB only issues one ticket at a time).
    for (let round = 0; round < 5; round++) {
      const claimed = await db.rpc('push_claim_outbox', { _limit: 20 });
      if (claimed.error) throw claimed.error;
      const rows = (claimed.data ?? []) as { id: number; module: string; action: string; title: string; body: string; url: string; actor: string | null; target: string | null }[];
      if (!rows.length) break;
      for (const row of rows) {
        const to = row.target ? [row.target] : await recipientsFor(db, admins, row.module, row.action, row.actor, notifySelf);
        await deliver(db, to, { title: row.title, body: row.body, url: row.url, tag: `erp-${row.id}` });
        total++;
      }
    }
    return Response.json({ delivered: total }, { headers: { 'Cache-Control': 'no-store' } });
  } } },
});
