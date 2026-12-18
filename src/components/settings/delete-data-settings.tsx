import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert, Trash2, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { useUserAccess } from '@/hooks/use-user-access';
import { useAuth } from '@/hooks/use-auth';
import { showActionError } from '@/lib/permission-warning';
import { CONFIRM_PHRASE, SHOPS_GROUP, SHOPS_KEY, WIPE_GROUPS, tablesForGroups } from '@/lib/data-wipe';
import { getWipeCounts, wipeBusinessData } from '@/lib/data-wipe.functions';
import { clearQueryCache } from '@/lib/offline-cache';
import { clearQueueForTables } from '@/lib/offline-queue';

export function DeleteDataSettings() {
  const access = useUserAccess();
  const { user } = useAuth();
  const qc = useQueryClient();
  const counts = useServerFn(getWipeCounts);
  const wipe = useServerFn(wipeBusinessData);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState('');
  const safety = true; // the server always requires a safety copy before deleting
  const files = false; // file deletion is switched off on the server until it is verified module by module
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ counts: Record<string, number>; files: number; safetyCopy: string | null } | null>(null);

  const q = useQuery({
    queryKey: ['wipe-counts', user?.id],
    queryFn: () => (counts as any)(),
    enabled: access.isSuperAdmin && !!user,
    staleTime: 0,
    refetchOnWindowFocus: false,
  });

  if (!access.isSuperAdmin) return <p className="text-sm text-muted-foreground">Only a Super Admin can delete all data.</p>;

  const groups = [...WIPE_GROUPS, SHOPS_GROUP];
  const allDataKeys = WIPE_GROUPS.map((g) => g.key);
  const toggle = (key: string, on: boolean) => {
    setDone(null);
    setSelected((prev) => {
      let next = on ? [...new Set([...prev, key])] : prev.filter((k) => k !== key);
      if (!on && key !== SHOPS_KEY) next = next.filter((k) => k !== SHOPS_KEY);
      // Purchase Tax (suppliers) cannot be deleted while Price Compare data still points at it.
      if (on && key === 'purchase_tax') next = [...new Set([...next, 'price_compare'])];
      if (!on && key === 'price_compare') next = next.filter((k) => k !== 'purchase_tax' && k !== SHOPS_KEY);
      return next;
    });
  };
  const shopsOk = !selected.includes(SHOPS_KEY) || allDataKeys.every((k) => selected.includes(k));
  const ready = selected.length > 0 && shopsOk && confirm.trim() === CONFIRM_PHRASE && !busy;

  const run = async () => {
    setBusy(true);
    try {
      const wipedTables = tablesForGroups(selected).tables;
      const wipedAll = selected.length >= allDataKeys.length;
      const r = await wipe({ data: { groups: selected, confirm, deleteFiles: files, skipSafetyCopy: !safety } });
      setDone(r);
      setSelected([]);
      setConfirm('');
      await clearQueueForTables(wipedTables, files && wipedAll).catch(() => {});
      await clearQueryCache().catch(() => {});
      qc.clear();
      void q.refetch();
    } catch (e) {
      showActionError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="border-l-2 border-destructive bg-destructive/5 p-4">
        <div className="flex items-center gap-2 font-semibold text-destructive"><ShieldAlert className="h-5 w-5" />Delete All Data</div>
        <p className="mt-2 text-sm text-muted-foreground">Permanently removes the selected business data (useful for clearing demo data). Login accounts, roles, permissions, settings and ZATCA setup are never deleted. This cannot be undone.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => { setSelected(allDataKeys); setDone(null); }}>Select all data</Button>
        <Button variant="outline" size="sm" onClick={() => { setSelected([...allDataKeys, SHOPS_KEY]); setDone(null); }}>Select everything incl. shops</Button>
        <Button variant="ghost" size="sm" onClick={() => setSelected([])}>Clear</Button>
      </div>

      <div className="divide-y divide-border border-y border-border">
        {groups.map((g) => (
          <label key={g.key} className="flex items-start gap-3 py-3">
            <Checkbox checked={selected.includes(g.key)} onCheckedChange={(c) => toggle(g.key, !!c)} aria-label={g.label} />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium">{g.label}</span>
                <span className="text-xs text-muted-foreground">{q.isPending ? '…' : `${q.data?.groups[g.key] ?? 0} records`}</span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{g.description}</p>
              {(g as { warning?: string }).warning && <p className="mt-1 text-xs text-destructive">{(g as { warning?: string }).warning}</p>}
            </div>
          </label>
        ))}
      </div>
      {!shopsOk && <p className="text-xs text-destructive">To delete shops, every data group above must also be selected.</p>}

      <div className="space-y-3">
        <label className="flex items-center gap-2 text-sm opacity-80"><Checkbox checked disabled />A safety copy is always saved first</label>
        <p className="text-xs text-muted-foreground">Uploaded files (attachments, images) are kept; only records are deleted.</p>
        <div>
          <p className="mb-1 text-sm">Type <span className="font-mono font-semibold">{CONFIRM_PHRASE}</span> to confirm</p>
          <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={CONFIRM_PHRASE} autoComplete="off" />
        </div>
        <Button variant="destructive" disabled={!ready} onClick={run}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}{busy ? 'Deleting…' : 'Delete selected data'}
        </Button>
      </div>

      {done && (
        <div className="space-y-1 border-t border-border pt-4 text-sm">
          <p className="font-semibold">Deleted successfully.</p>
          <p className="text-xs text-muted-foreground">{Object.values(done.counts ?? {}).reduce((a, b) => a + Number(b || 0), 0)} records removed{done.files ? `, ${done.files} files removed` : ''}.</p>
          {done.safetyCopy && <p className="text-xs text-muted-foreground">Safety copy: {done.safetyCopy}</p>}
        </div>
      )}
    </div>
  );
}
