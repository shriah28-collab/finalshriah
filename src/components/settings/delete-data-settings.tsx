import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ShieldAlert, Eye } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { DATA_SCOPES } from '@/lib/data-management';
import { previewModuleData } from '@/lib/data-management.functions';
import { useUserAccess } from '@/hooks/use-user-access';
import { showActionError } from '@/lib/permission-warning';

export function DeleteDataSettings() {
  const access = useUserAccess();
  const preview = useServerFn(previewModuleData);
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof previewModuleData>> | null>(null);
  const [busy, setBusy] = useState(false);
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required. No deletion operation is available to this account.</p>;
  return <div className="space-y-5"><div className="border-l-2 border-destructive bg-destructive/5 p-4"><div className="flex items-center gap-2 font-semibold text-destructive"><ShieldAlert className="h-5 w-5" />Permanent deletion is locked</div><p className="mt-2 text-sm text-muted-foreground">A verified recoverable backup and isolated relationship tests are required. The preview below reads counts only; no records or files will be deleted.</p></div>
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => { setSelected(DATA_SCOPES.map(scope => scope.key)); setResult(null); }}>Select all modules</Button><Button variant="ghost" size="sm" onClick={() => { setSelected([]); setResult(null); }}>Clear selection</Button></div>
    <div className="divide-y divide-border border-y border-border">{DATA_SCOPES.map(scope => <label key={scope.key} className="flex cursor-pointer items-start gap-3 py-4"><Checkbox checked={selected.includes(scope.key)} onCheckedChange={checked => { setSelected(previous => checked ? [...previous, scope.key] : previous.filter(key => key !== scope.key)); setResult(null); }} aria-label={scope.label} /><div><span className="text-sm font-medium">{scope.label}</span><p className="mt-1 text-xs text-muted-foreground">{scope.reason}</p></div></label>)}</div>
    <Button disabled={!selected.length || busy} onClick={async () => { setBusy(true); try { setResult(await preview({ data: { modules: selected } })); } catch (error) { showActionError(error); } finally { setBusy(false); } }} variant="outline"><Eye className="h-4 w-4" />{busy ? 'Checking records…' : 'Preview selected data'}</Button>
    {result && <div className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">Affected-data review</h3>{result.modules.map(module => <div key={module.key} className="rounded-md border border-border p-3"><div className="flex justify-between gap-2"><p className="font-medium">{module.label}</p><Badge variant="secondary">{module.count ?? 'Unavailable'} records</Badge></div><p className="mt-2 text-xs text-muted-foreground">{module.reason}</p><details className="mt-2 text-xs"><summary>Record sources</summary>{module.records.map(row => <p key={row.source} className="mt-1 break-all">{row.source}: {row.count ?? 'Unavailable'}</p>)}</details></div>)}<p className="text-xs text-muted-foreground">{result.files}. Recoverable backup: not verified. Shared dependencies: protected, not included for deletion.</p></div>}
    <Button variant="destructive" disabled>Delete selected data — locked</Button>
    <p className="text-xs text-muted-foreground">Administrator accounts, permissions, settings, legal invoices, audit history and retired-module history are protected. Daily Report is read-only and has no separate deletion scope.</p>
  </div>;
}