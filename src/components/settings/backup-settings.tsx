import { Link } from '@tanstack/react-router';
import { Button } from '@/components/ui/button';
import { Archive, ExternalLink, ShieldCheck } from 'lucide-react';
import { useUserAccess } from '@/hooks/use-user-access';

export function BackupSettings() {
  const access = useUserAccess();
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Backup and recovery management requires administrator access.</p>;
  return <div className="space-y-6"><div className="flex items-center gap-2 text-sm font-medium"><ShieldCheck className="h-5 w-5 text-primary" />Full database recovery is platform-managed</div>
    <dl className="divide-y divide-border border-y border-border">{[['Daily snapshots', 'Lovable Cloud provides daily database snapshots; inventory not verified here.'], ['Scheduling & retention', 'Platform-managed; roughly 14 days. No custom scheduler or retention control connected.'], ['File attachments', 'Not included in database backups or exports. Download separately from More → Storage.'], ['Current backup evidence', 'Not verified. Check the newest UTC snapshot in More → Database → Manage → Backups.']].map(([label, value]) => <div key={label} className="py-4"><dt className="text-sm font-medium">{label}</dt><dd className="mt-1 text-xs text-muted-foreground">{value}</dd></div>)}</dl>
    <div><h3 className="font-semibold">Create a full database export</h3><p className="mt-2 text-sm text-muted-foreground">Open More → Database → Manage → Settings → Export project data. This includes schema, records and account identities, but not storage files or provider configuration.</p></div>
    <div className="border-l-2 border-warning bg-warning/5 p-4"><h3 className="font-medium">Before restoring</h3><p className="mt-2 text-sm text-muted-foreground">Export the current state first. A restore permanently loses changes after the snapshot, reverts schema with data, and makes the database unavailable for a few minutes. Test the app afterward.</p></div>
    <Button asChild variant="outline"><Link to="/backup-center"><Archive className="h-4 w-4" />Convenience exports & file validation</Link></Button>
    <p className="text-xs text-muted-foreground">Convenience exports contain only their listed record sources and attachment references, not a complete restorable backup. Arbitrary in-app restore remains locked pending isolated recovery verification.</p>
  </div>;
}