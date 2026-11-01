import { createFileRoute, Link } from '@tanstack/react-router';
import { WifiOff, ShieldCheck, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/offline')({
  head: () => ({ meta: [
    { title: 'Offline Workspace — ShRiAh ERP' }, { name: 'description', content: 'Secure offline availability status for ShRiAh ERP.' },
    { property: 'og:title', content: 'Offline Workspace — ShRiAh ERP' }, { property: 'og:description', content: 'Offline availability and online-only financial workflows.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: () => <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-6">
    <WifiOff className="h-10 w-10 text-primary" />
    <div><p className="mb-2 text-sm font-medium text-muted-foreground">ShRiAh ERP</p><h1 className="font-display text-3xl font-semibold">Offline workspace</h1></div>
    <div className="border-y border-border py-5"><p className="font-medium">Financial records remain online-only</p><p className="mt-2 text-sm text-muted-foreground">No sales, payments or financial changes are queued on this device. Reconnect to view current records and permissions.</p></div>
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-4 w-4" /> No private business records stored in the offline page.</p>
    <Button asChild className="self-start"><Link to="/"><ArrowLeft className="h-4 w-4" /> Return to workspace</Link></Button>
  </main>,
});