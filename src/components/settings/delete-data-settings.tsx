import { useState } from 'react';
import { useServerFn } from '@tanstack/react-start';
import { ShieldAlert, Eye, RefreshCw } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Badge } from '@/components/ui/badge';
import { DATA_SCOPES } from '@/lib/data-management';
import { previewModuleData } from '@/lib/data-management.functions';
import { useUserAccess } from '@/hooks/use-user-access';
import { useAuth } from '@/hooks/use-auth';
import { showActionError } from '@/lib/permission-warning';

export function DeleteDataSettings() {
  const access = useUserAccess();
  const { user } = useAuth();
  const preview = useServerFn(previewModuleData);
  const [selected, setSelected] = useState<string[]>([]);
  const [result, setResult] = useState<Awaited<ReturnType<typeof previewModuleData>> | null>(null);
  const [busy, setBusy] = useState(false);
  const diagnostics = useQuery({ queryKey: ['module-deletion-readiness', user?.id], queryFn: () => preview({ data: { modules: DATA_SCOPES.map(scope => scope.key) } }), enabled: access.isAdmin && !!user, staleTime: 0, refetchOnWindowFocus: false });
  if (!access.isAdmin) return <p className="text-sm text-muted-foreground">Administrator access is required. No deletion operation is available to this account.</p>;
  const current = diagnostics.data;
  return <div className="space-y-5"><div className="border-l-2 border-destructive bg-destructive/5 p-4"><div className="flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2 font-semibold text-destructive"><ShieldAlert className="h-5 w-5" />Deletion readiness</div><Button variant="outline" size="sm" disabled={diagnostics.isFetching || busy} onClick={() => { setResult(null); void diagnostics.refetch(); }}><RefreshCw className="h-4 w-4" />Refresh Verification</Button></div><p className="mt-2 text-sm text-muted-foreground">{diagnostics.isPending ? 'Checking current records and relationships…' : current ? `${current.modules.filter(module => module.executable).length} of ${current.modules.length} modules ready for deletion. Each module is checked independently.` : 'Verification unavailable. No module is authorized for deletion.'}</p></div>
    {diagnostics.isError && <p role="alert" className="text-sm text-destructive">Verification failed. {diagnostics.error.message} Refresh to retry; previous verification cannot authorize deletion.</p>}
    {current && <div className="space-y-2 border-b border-border pb-4 text-sm"><p><span className="font-medium">Last verified backup:</span> None recorded — {current.backup.status}</p><p className="text-xs text-muted-foreground">{current.backup.inventory}</p><p className="text-xs text-muted-foreground">{current.backup.resolution}</p><p><span className="font-medium">Relationship tests:</span> {current.relationshipTests}</p><p className="text-xs text-muted-foreground">Checked {new Date(current.checkedAt).toLocaleString()} · {current.files}</p></div>}
    <div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" disabled={!current} onClick={() => { setSelected(DATA_SCOPES.filter(scope => scope.key !== 'shop-management').map(scope => scope.key)); setResult(null); }}>Select all for review</Button><Button variant="outline" size="sm" disabled={!current?.modules.some(module => module.executable)} onClick={() => { setSelected(current?.modules.filter(module => module.executable).map(module => module.key) ?? []); setResult(null); }}>Select all eligible</Button><Button variant="ghost" size="sm" onClick={() => { setSelected([]); setResult(null); }}>Clear selection</Button></div>
    <div className="divide-y divide-border border-y border-border">{DATA_SCOPES.map(scope => {
      const module = current?.modules.find(item => item.key === scope.key);
      return <div key={scope.key} className="py-4"><label className="flex items-start gap-3"><Checkbox disabled={scope.key === 'shop-management' || !current} checked={selected.includes(scope.key)} onCheckedChange={checked => { setSelected(previous => checked ? [...previous, scope.key] : previous.filter(key => key !== scope.key)); setResult(null); }} aria-label={scope.label} /><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-sm font-medium">{scope.label}</span><Badge variant="secondary">{module?.status ?? 'Not checked'}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{module ? `${module.count} records · ${module.dependencies.length} relationships · ${module.triggers.length} business triggers` : scope.reason}</p></div></label>{module && <details className="mt-2 pl-7 text-xs"><summary className="cursor-pointer font-medium">Blocking reasons and dependencies</summary><ul className="mt-2 list-disc space-y-2 pl-4">{module.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul><p className="mt-3 font-medium">Current record counts</p>{module.records.map(row => <p key={row.source} className="mt-1 break-all">{row.source}: {row.count}</p>)}{module.dependencies.map(dependency => <p key={dependency.constraint} className="mt-2 break-words">{dependency.child} → {dependency.parent}: {dependency.referencingRows} linked records ({dependency.outsideScope ? 'outside scope' : 'within scope'}). {dependency.definition}</p>)}{module.triggers.length > 0 && <p className="mt-2">Business triggers requiring isolated tests: {module.triggers.map(trigger => `${trigger.table}.${trigger.name}`).join(', ')}</p>}</details>}</div>;
    })}</div>
    <Button disabled={!selected.length || busy} onClick={async () => { setBusy(true); try { setResult(await preview({ data: { modules: selected } })); } catch (error) { showActionError(error); } finally { setBusy(false); } }} variant="outline"><Eye className="h-4 w-4" />{busy ? 'Checking records…' : 'Preview selected data'}</Button>
    {result && <div className="space-y-3 border-t border-border pt-4"><h3 className="font-semibold">Combined selection: {result.combined.status}</h3><p className="text-sm">{result.combined.count} records across {result.modules.length} selected modules</p><ul className="list-disc space-y-2 pl-4 text-xs">{result.combined.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul><p className="text-xs text-muted-foreground">Combined relationships were checked again; unselected modules are not included. This is a read-only review, not permission to delete.</p></div>}
    <Button variant="destructive" disabled>Delete Selected Data</Button>
    <p className="text-xs text-muted-foreground">Deletion remains unavailable until recoverability, isolated scope tests and a secure execution workflow are genuinely verified. Refresh checks live records and relationships; it cannot certify a backup restore.</p>
    <p className="text-xs text-muted-foreground">Administrator accounts, permissions, settings, legal invoices, audit history and retired-module history are protected. Daily Report is read-only and has no separate deletion scope.</p>
  </div>;
}