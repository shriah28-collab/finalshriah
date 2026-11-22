import { createFileRoute, Link } from '@tanstack/react-router';
import { WifiOff, ShieldCheck, ArrowLeft } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/offline')({
  head: () => ({ meta: [
    { title: 'Offline Workspace — ShRiAh ERP' }, { name: 'description', content: 'Secure offline availability status for ShRiAh ERP.' },
    { property: 'og:title', content: 'Offline Workspace — ShRiAh ERP' }, { property: 'og:description', content: 'Offline availability and automatic sync of saved entries.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }),
  component: () => <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 px-6">
    <WifiOff className="h-10 w-10 text-primary" />
    <div><p className="mb-2 text-sm font-medium text-muted-foreground">ShRiAh ERP</p><h1 className="font-display text-3xl font-semibold">Offline workspace</h1></div>
    <div className="border-y border-border py-5"><p className="font-medium">Entries are saved on this device</p><p className="mt-2 text-sm text-muted-foreground">Shop, wholesale and employee-expense entries made without internet are kept on this device and sent automatically when you reconnect. Reconnect to view current records and permissions.</p></div>
    <p className="flex items-center gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-4 w-4" /> No private business records stored in the offline page.</p>
    <Button asChild className="self-start"><Link to="/"><ArrowLeft className="h-4 w-4" /> Return to workspace</Link></Button>
  </main>,
});