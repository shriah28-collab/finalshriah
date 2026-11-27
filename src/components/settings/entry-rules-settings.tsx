import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useUserAccess } from '@/hooks/use-user-access';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { PreferenceSwitch } from '@/components/settings/preference-controls';
import { DEFAULT_ENTRY_RULES, type EntryRules } from '@/lib/entry-rules';

const db = supabase as any;
const TYPES: [keyof EntryRules['types'], string][] = [['sale', 'Sale'], ['purchase', 'Purchase'], ['expense', 'Expense'], ['withdraw', 'Withdraw']];

function NumField({ label, hint, value, onChange, suffix }: { label: string; hint?: string; value: number | null; onChange: (v: number | null) => void; suffix?: string }) {
  return <div className="space-y-1.5 border-b border-border/60 py-4 last:border-0">
    <Label>{label}</Label>
    {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
    <div className="flex items-center gap-2">
      <Input type="number" inputMode="decimal" min={0} className="h-11 max-w-[11rem] rounded-xl" placeholder="No limit" value={value ?? ''}
        onChange={e => onChange(e.target.value === '' ? null : Math.max(0, Number(e.target.value)))} />
      {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
    </div>
  </div>;
}

export function EntryRulesSettings() {
  const { isAdmin } = useUserAccess();
  const qc = useQueryClient();
  const [scope, setScope] = useState<string>('default');
  const [rules, setRules] = useState<EntryRules>(DEFAULT_ENTRY_RULES);
  const [saving, setSaving] = useState(false);

  const users = useQuery({
    queryKey: ['er-users'], enabled: isAdmin,
    queryFn: async () => {
      const [{ data: profs }, { data: adm }] = await Promise.all([
        db.from('profiles').select('id,full_name,email,is_disabled').order('full_name'),
        db.from('user_roles').select('user_id,role').in('role', ['admin', 'super_admin']),
      ]);
      const admins = new Set((adm ?? []).map((r: any) => r.user_id));
      return ((profs ?? []) as any[]).filter(p => !admins.has(p.id) && !p.is_disabled);
    },
  });
  const rows = useQuery({
    queryKey: ['er-rows'], enabled: isAdmin,
    queryFn: async () => ((await db.from('entry_rules').select('user_id,rules')).data ?? []) as { user_id: string | null; rules: Partial<EntryRules> }[],
  });
  const pending = useQuery({
    queryKey: ['er-pending'], enabled: isAdmin, refetchInterval: 30000,
    queryFn: async () => ((await db.from('entry_approvals').select('*').eq('status', 'pending').order('created_at', { ascending: false })).data ?? []) as any[],
  });
  const nameOf = (id: string) => { const p = (users.data ?? []).find((u: any) => u.id === id); return p?.full_name || p?.email || id.slice(0, 8); };

  const defaults = useMemo(() => ({ ...DEFAULT_ENTRY_RULES, ...(rows.data?.find(r => r.user_id === null)?.rules ?? {}) }) as EntryRules, [rows.data]);
  const hasOverride = scope !== 'default' && !!rows.data?.some(r => r.user_id === scope);
  useEffect(() => {
    if (!rows.data) return;
    const own = scope === 'default' ? null : rows.data.find(r => r.user_id === scope)?.rules;
    setRules({ ...defaults, ...(own ?? {}), types: { ...defaults.types, ...((own as any)?.types ?? {}) } });
  }, [scope, rows.data, defaults]);

  if (!isAdmin) return <p className="text-sm text-muted-foreground">Only admins can change entry rules.</p>;
  const set = <K extends keyof EntryRules>(k: K, v: EntryRules[K]) => setRules(r => ({ ...r, [k]: v }));

  const save = async () => {
    setSaving(true);
    const { data: me } = await supabase.auth.getUser();
    const payload = { rules: rules as any, updated_by: me.user?.id ?? null, updated_at: new Date().toISOString() };
    const res = scope === 'default'
      ? await db.from('entry_rules').update(payload).is('user_id', null)
      : await db.from('entry_rules').upsert({ user_id: scope, ...payload }, { onConflict: 'user_id' });
    setSaving(false);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success('Saved');
    qc.invalidateQueries({ queryKey: ['er-rows'] });
  };
  const resetUser = async () => {
    const res = await db.from('entry_rules').delete().eq('user_id', scope);
    if (res.error) { toast.error(res.error.message); return; }
    toast.success('This user now follows the default rules');
    qc.invalidateQueries({ queryKey: ['er-rows'] });
  };
  const decide = async (id: string, ok: boolean) => {
    const { error } = await db.rpc('er_decide_approval', { _id: id, _approve: ok, _hours: 24 });
    if (error) { toast.error(error.message); return; }
    toast.success(ok ? 'Approved for 24 hours (one use)' : 'Rejected');
    qc.invalidateQueries({ queryKey: ['er-pending'] });
  };

  return <div className="space-y-6">
    <p className="text-sm text-muted-foreground">These rules apply to staff accounts only. Admins are never limited. Leave a number empty for no limit.</p>

    {(pending.data?.length ?? 0) > 0 && <section className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
      <h3 className="text-sm font-semibold">Waiting for your approval ({pending.data!.length})</h3>
      {pending.data!.map(a => <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5">
        <div className="min-w-0 text-sm"><p className="font-medium">{nameOf(a.requested_by)} · {a.action} {a.entry_type ?? ''}{a.amount ? ` · SAR ${Number(a.amount).toFixed(2)}` : ''}</p>
          {a.reason && <p className="text-muted-foreground">{a.reason}</p>}</div>
        <div className="flex gap-2"><Button size="sm" onClick={() => decide(a.id, true)}>Approve</Button><Button size="sm" variant="outline" onClick={() => decide(a.id, false)}>Reject</Button></div>
      </div>)}
    </section>}

    <div className="space-y-1.5">
      <Label>Rules for</Label>
      <Select value={scope} onValueChange={setScope}>
        <SelectTrigger className="h-12 w-full rounded-xl"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Everyone (default)</SelectItem>
          {(users.data ?? []).map((u: any) => <SelectItem key={u.id} value={u.id}>{u.full_name || u.email}{rows.data?.some(r => r.user_id === u.id) ? ' ★' : ''}</SelectItem>)}
        </SelectContent>
      </Select>
      {scope !== 'default' && <p className="text-xs text-muted-foreground">{hasOverride ? '★ This user has their own rules.' : 'This user follows the default rules. Saving creates their own rules.'}</p>}
    </div>

    <section>
      <h3 className="pb-1 text-sm font-semibold">Entry types allowed</h3>
      {TYPES.map(([k, l]) => <PreferenceSwitch key={k} label={l} checked={rules.types[k] !== false} onChange={v => set('types', { ...rules.types, [k]: v })} />)}
    </section>

    <section>
      <h3 className="pb-1 text-sm font-semibold">Edit & delete</h3>
      <NumField label="Can edit entries up to" hint="0 = only today's entries" suffix="days old" value={rules.edit_days} onChange={v => set('edit_days', v)} />
      <NumField label="Can delete entries up to" hint="0 = only today's entries" suffix="days old" value={rules.delete_days} onChange={v => set('delete_days', v)} />
      <PreferenceSwitch label="Own entries only" detail="Staff can change only entries they added" checked={rules.own_only} onChange={v => set('own_only', v)} />
      <PreferenceSwitch label="Reason required to delete" checked={rules.delete_reason} onChange={v => set('delete_reason', v)} />
      <PreferenceSwitch label="Lock a date after daily closing" detail="No add / edit / delete on a closed date" checked={rules.lock_after_closing} onChange={v => set('lock_after_closing', v)} />
    </section>

    <section>
      <h3 className="pb-1 text-sm font-semibold">Limits</h3>
      <NumField label="Max amount per entry" hint="Above this, staff must ask for admin approval" suffix="SAR" value={rules.max_amount} onChange={v => set('max_amount', v)} />
      <div className="grid grid-cols-2 gap-3 border-b border-border/60 py-4">
        <div className="space-y-1.5"><Label>Work hours from (Saudi time)</Label><Input type="time" className="h-11 rounded-xl" value={rules.work_from ?? ''} onChange={e => set('work_from', e.target.value || null)} /></div>
        <div className="space-y-1.5"><Label>to</Label><Input type="time" className="h-11 rounded-xl" value={rules.work_to ?? ''} onChange={e => set('work_to', e.target.value || null)} /></div>
        <p className="col-span-2 text-sm text-muted-foreground">Entries are blocked outside these hours. Leave empty for any time.</p>
      </div>
    </section>

    <section>
      <h3 className="pb-1 text-sm font-semibold">What staff can see</h3>
      <PreferenceSwitch label="Cash balance" checked={rules.view_cash} onChange={v => set('view_cash', v)} />
      <PreferenceSwitch label="Reports" checked={rules.can_view_reports} onChange={v => set('can_view_reports', v)} />
      <PreferenceSwitch label="Export / download" detail="PDF, Excel and backups" checked={rules.can_export} onChange={v => set('can_export', v)} />
      <NumField label="Show only the last" hint="Older entries are hidden from the shop page" suffix="days" value={rules.view_days} onChange={v => set('view_days', v)} />
    </section>

    <section>
      <h3 className="pb-1 text-sm font-semibold">App security</h3>
      <NumField label="Auto sign-out after being idle" suffix="minutes" value={rules.idle_logout_min} onChange={v => set('idle_logout_min', v)} />
      <PreferenceSwitch label="Ask for a PIN when the app opens" detail="Each staff member sets their own PIN on their phone" checked={rules.require_pin} onChange={v => set('require_pin', v)} />
    </section>

    <div className="sticky bottom-2 flex gap-2 rounded-xl border border-border bg-card/95 p-2 backdrop-blur">
      <Button className="h-11 flex-1 rounded-xl" onClick={save} disabled={saving}>{saving ? 'Saving…' : scope === 'default' ? 'Save default rules' : 'Save rules for this user'}</Button>
      {hasOverride && <Button variant="outline" className="h-11 rounded-xl" onClick={resetUser}>Use default</Button>}
    </div>
  </div>;
}
