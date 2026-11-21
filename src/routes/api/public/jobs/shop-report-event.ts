import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

export const Route = createFileRoute('/api/public/jobs/shop-report-event')({
  server: { handlers: { POST: async ({ request }) => {
    if (Number(request.headers.get('content-length') ?? 0) > 512) return new Response('Invalid request', { status: 413 });
    const text = await request.text();
    if (text.length > 512) return new Response('Invalid request', { status: 413 });
    let input: unknown;
    try { input = JSON.parse(text); } catch { return new Response('Invalid request', { status: 400 }); }
    const parsed = z.object({ ticket: z.string().regex(/^[a-f0-9-]{72}$/) }).strict().safeParse(input);
    if (!parsed.success) return new Response('Unauthorized', { status: 401 });
    // The database issues a short-lived capability only after committed enqueue.
    // Consume atomically before any provider call; replay and guessed tickets fail.
    const { supabaseAdmin: db } = await import('@/integrations/supabase/client.server');
    const verified = await db.rpc('gs_consume_report_ticket', { _token: parsed.data.ticket });
    if (verified.error) return new Response('Delivery authorization unavailable', { status: 503 });
    if (!verified.data) return new Response('Unauthorized', { status: 401 });
    const { processGoogleSheetsBatch } = await import('@/lib/google-sheets-sync.server');
    const result = await processGoogleSheetsBatch(verified.data);
    return Response.json({ state: result.state, processed: result.processed }, { headers: { 'Cache-Control': 'no-store' } });
  } } },
});