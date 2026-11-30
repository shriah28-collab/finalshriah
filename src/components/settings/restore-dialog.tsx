import { useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { ChevronDown, ChevronRight, RotateCcw, TriangleAlert } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { WIPE_GROUPS, SHOPS_GROUP } from '@/lib/data-wipe';
import { previewRestore, runRestore } from '@/lib/db-restore.functions';

type Src = { source: 'drive' | 'storage'; ref: string; name: string };
type Row = { name: string; rows: number; current: number };

/** Choose which data to bring back from a backup file: whole groups or single tables. */
export function RestoreButton({ src }: { src: Src }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button size="sm" variant="outline" onClick={() => setOpen(true)}><RotateCcw className="h-4 w-4" />Restore</Button>
    {open && <RestoreDialog src={src} onClose={() => setOpen(false)} />}
  </>;
}

function RestoreDialog({ src, onClose }: { src: Src; onClose: () => void }) {
  const preview = useServerFn(previewRestore);
  const run = useServerFn(runRestore);
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['restore-preview', src.ref], queryFn: () => preview({ data: { source: src.source, ref: src.ref } }), retry: false, staleTime: Infinity });
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [openG, setOpenG] = useState<Set<string>>(new Set());
  const [replace, setReplace] = useState(false);
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const rows = new Map((q.data?.tables ?? []).map(t => [t.name, t as Row]));
    const used = new Set<string>();
    const mk = (key: string, label: string, names: string[]) => {
      const list = names.map(n => rows.get(n)).filter((r): r is Row => !!r);
      list.forEach(r => used.add(r.name));
      return { key, label, list };
    };
    const g = [...WIPE_GROUPS.map(w => mk(w.key, w.label, w.tables)), mk('shops', SHOPS_GROUP.label, ['shops', 'cashiers'])];
    const rest = [...rows.keys()].filter(n => !used.has(n)).sort();
    g.push(mk('other', 'Other data & settings tables', rest));
    return g.filter(x => x.list.length > 0);
  }, [q.data]);

  const toggle = (names: string[], on: boolean) => setPicked(p => { const n = new Set(p); names.forEach(x => on ? n.add(x) : n.delete(x)); return n; });
  const toggleOpen = (k: string) => setOpenG(p => { const n = new Set(p); n.has(k) ? n.delete(k) : n.add(k); return n; });
  const totalRows = (q.data?.tables ?? []).filter(t => picked.has(t.name)).reduce((s, t) => s + t.rows, 0);

  const go = async () => {
    setBusy(true);
    try {
      const r = await run({ data: { source: src.source, ref: src.ref, tables: [...picked], replace, confirm } });
      const n = Object.values(r.counts).reduce((s, v) => s + Number(v), 0);
      toast.success(`Restored ${n} records in ${Object.keys(r.counts).length} tables`, { description: r.safetyCopy ? `Today's data was saved first: ${r.safetyCopy}` : undefined, duration: 9000 });
      await qc.invalidateQueries();
      onClose();
    } catch (e: any) { toast.error(e?.message ?? 'Restore failed'); } finally { setBusy(false); }
  };

  return <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
    <DialogContent className="max-h-[88vh] max-w-lg overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Restore from backup</DialogTitle>
        <DialogDescription className="break-all">{src.name}{q.data?.created_at ? ` · made ${new Date(q.data.created_at).toLocaleString()}` : ''}</DialogDescription>
      </DialogHeader>
      {q.isLoading && <p className="py-6 text-center text-sm text-muted-foreground">Reading the backup file…</p>}
      {q.isError && <p className="text-sm text-destructive">{(q.error as Error)?.message ?? 'Could not read this backup'}</p>}
      {q.data && <div className="space-y-4">
        <p className="text-xs text-muted-foreground">Tick what you want back. Logins, roles, permissions and settings connections are never changed by a restore.</p>
        <div className="divide-y divide-border rounded-xl border border-border">
          {groups.map(g => {
            const names = g.list.map(r => r.name);
            const on = names.filter(n => picked.has(n)).length;
            const state: boolean | 'indeterminate' = on === 0 ? false : on === names.length ? true : 'indeterminate';
            const rowsIn = g.list.reduce((s, r) => s + r.rows, 0);
            const isOpen = openG.has(g.key);
            return <div key={g.key}>
              <div className="flex items-center gap-3 px-3 py-3">
                <Checkbox checked={state} onCheckedChange={v => toggle(names, v === true)} aria-label={g.label} />
                <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={() => toggleOpen(g.key)}>
                  {isOpen ? <ChevronDown className="h-4 w-4 shrink-0" /> : <ChevronRight className="h-4 w-4 shrink-0" />}
                  <span className="min-w-0 flex-1 text-sm font-medium">{g.label}</span>
                </button>
                <span className="shrink-0 text-xs text-muted-foreground">{rowsIn} in file</span>
              </div>
              {isOpen && <div className="space-y-1 bg-muted/30 px-3 py-2">
                {g.list.map(r => <label key={r.name} className="flex items-center gap-3 py-1 text-xs">
                  <Checkbox checked={picked.has(r.name)} onCheckedChange={v => toggle([r.name], v === true)} />
                  <span className="min-w-0 flex-1 truncate font-mono">{r.name}</span>
                  <span className="shrink-0 text-muted-foreground">{r.rows} in file · {r.current} now</span>
                </label>)}
              </div>}
            </div>;
          })}
        </div>
        <div className="grid grid-cols-1 gap-2">
          {[[false, 'Add missing records only', 'Keeps what is in the app now. Only records that are not there get added back.'], [true, 'Replace with the backup', 'Empties the ticked tables first, then puts the backup records in. Anything newer than the backup in those tables is lost.']].map(([v, t, d]) =>
            <button key={String(v)} type="button" onClick={() => setReplace(v as boolean)} className={cn('rounded-xl border p-3 text-left', replace === v ? 'border-primary bg-primary/5' : 'border-border')}>
              <p className="text-sm font-medium">{t as string}</p><p className="text-xs text-muted-foreground">{d as string}</p>
            </button>)}
        </div>
        {replace && picked.size > 0 && <p className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-3 text-xs text-destructive"><TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />Replace deletes the current records of {picked.size} ticked table(s). A copy of today's data is saved first.</p>}
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">Type <b>RESTORE</b> to confirm. {picked.size} table(s), {totalRows} records.</p>
          <Input value={confirm} onChange={e => setConfirm(e.target.value)} placeholder="RESTORE" autoCapitalize="characters" />
          <Button className="w-full" disabled={busy || picked.size === 0 || confirm.trim() !== 'RESTORE'} onClick={go}><RotateCcw className="h-4 w-4" />{busy ? 'Restoring…' : 'Restore selected'}</Button>
        </div>
      </div>}
    </DialogContent>
  </Dialog>;
}
