import { createFileRoute } from '@tanstack/react-router';
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth';
export const Route = createFileRoute('/api/public/jobs/google-sheets-sync')({server:{handlers:{POST:async ({request}) => {
  const failure = await authenticateCronRequest(request);
  if (failure) return failure;
  const {processGoogleSheetsBatch} = await import('@/lib/google-sheets-sync.server');
  return Response.json(await processGoogleSheetsBatch(),{headers:{'Cache-Control':'no-store'}});
}}}});