import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useUserAccess } from '@/hooks/use-user-access';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { SalesDeliveryPermissionsPanel } from '@/components/sales-delivery-permissions-panel';
import { PreferenceSwitch } from '@/components/settings/preference-controls';
import { cn } from '@/lib/utils';
import { DEFAULT_ENTRY_RULES, DEFAULT_MODULE_RULES, type EntryRules, type ModuleRules } from '@/lib/entry-rules';

const db = supabase as any;
type PageTab = 'shop' | 'price-compare' | 'purchase-tax' | 'company-vault' | 'wholesale';
const TABS: { key: PageTab; label: string; mod?: keyof ModuleRules }[] = [
  { key: 'shop', label: 'Shop' },
  { key: 'price-compare', label: 'Price Compare', mod: 'price_compare' },
  { key: 'purchase-tax', label: 'Purchase Tax', mod: 'purchase_tax' },
  { key: 'company-vault', label: 'Company Vault', mod: 'company_vault' },
  { key: 'wholesale', label: 'Wholesale' },
];
const TYPES: [keyof EntryRules['types'], string][] = [['sale', 'Sale'], ['purchase', 'Purchase'], ['expense', 'Expense'], ['withdraw', 'Withdraw']];
const SHOP_KEYS = Object.keys(DEFAULT_ENTRY_RULES).filter(k => k !== 'modules');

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
  const [tab, setTab] = useState<PageTab>('shop');
  const [scope, setScope] = useState<string>('default');
  const [rules, setRules] = useState<EntryRules>(DEFAULT_ENTRY_RULES);
  const [saving, setSaving] = useState(false);

  const users = useQuery({
    queryKey: ['er-users', tab], enabled: isAdmin && tab !== 'wholesale',
    queryFn: async () => ((await db.rpc('er_page_users', { _page: tab })).data ?? []) as { id: string; full_name: string | null; email: string | null }[],
  });
  const rows = useQuery({
    queryKey: ['er-rows'], enabled: isAdmin,
    queryFn: async () => ((await db.from('entry_rules').select('user_id,rules')).data ?? []) as { user_id: string | null; rules: Partial<EntryRules> }[],
  });
  const cats = useQuery({
    queryKey: ['er-vault-cats'], enabled: isAdmin && tab === 'company-vault',
    queryFn: async () => ((await db.from('vault_categories').select('id,name,kind').eq('is_active', true).order('sort_order')).data ?? []) as { id: string; name: string }[],
  });
  const pending = useQuery({
    queryKey: ['er-pending'], enabled: isAdmin, refetchInterval: 30000,
    queryFn: async () => {
      const [{ data: a }, { data: p }] = await Promise.all([
        db.from('entry_approvals').select('*').eq('status', 'pending').order('created_at', { ascending: false }),
        db.from('profiles').select('id,full_name,email'),
      ]);
      const names = new Map<string, string>(((p ?? []) as any[]).map(x => [x.id, x.full_name || x.email || x.id.slice(0, 8)]));
      return ((a ?? []) as any[]).map(x => ({ ...x, who: names.get(x.requested_by) ?? x.requested_by.slice(0, 8) }));
    },
  });

  // Merge defaults + this user's own rules (module rules are merged per module).
  const merged = useMemo(() => {
    const def = rows.data?.find(r => r.user_id === null)?.rules ?? {};
    const own = scope === 'default' ? {} : rows.data?.find(r => r.user_id === scope)?.rules ?? {};
    const all: any = { ...DEFAULT_ENTRY_RULES, ...def, ...own };
    all.types = { ...DEFAULT_ENTRY_RULES.types, ...((def as any).types ?? {}), ...((own as any).types ?? {}) };
    all.modules = { ...DEFAULT_MODULE_RULES, ...((def as any).modules ?? {}), ...((own as any).modules ?? {}) };
    return all as EntryRules;
  }, [rows.data, scope]);
  useEffect(() => { setRules(merged); }, [merged]);
  useEffect(() => { setScope('default'); }, [tab]);

  const hasOverride = scope !== 'default' && !!rows.data?.some(r => r.user_id === scope);
  if (!isAdmin) return <p className="text-sm text-muted-foreground">Only admins can change entry rules.</p>;
  const set = <K extends keyof EntryRules>(k: K, v: EntryRules[K]) => setRules(r => ({ ...r, [k]: v }));
  const mod = TABS.find(t => t.key === tab)?.mod;
  const setMod = (patch: Record<string, unknown>) => mod && setRules(r => ({ ...r, modules: { ...r.modules, [mod]: { ...(r.modules as any)[mod], ...patch } } }));
  const m: any = mod ? (rules.modules as any)[mod] : null;

  const save = async () => {
    setSaving(true);
    const patch: any = mod ? { modules: { [mod]: m } } : Object.fromEntries(SHOP_KEYS.map(k => [k, (rules as any)[k]]));
    const { error } = await db.rpc('er_save_rules', { _user: scope === 'default' ? null : scope, _patch: patch });
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success('Saved');
    qc.invalidateQueries({ queryKey: ['er-rows'] });
  };
  const resetUser = async () => {
    const { error } = await db.from('entry_rules').delete().eq('user_id', scope);
    if (error) { toast.error(error.message); return; }
    toast.success('This user now follows the default rules');
    qc.invalidateQueries({ queryKey: ['er-rows'] });
  };
  const decide = async (id: string, ok: boolean) => {
    const { error } = await db.rpc('er_decide_approval', { _id: id, _approve: ok, _hours: 24 });
    if (error) { toast.error(error.message); return; }
    toast.success(ok ? 'Approved for 24 hours (one use)' : 'Rejected');
    qc.invalidateQueries({ queryKey: ['er-pending'] });
  };
  const pickedCats: string[] = m?.visible_categories ?? [];

  return <div className="space-y-4">
    <p className="text-sm text-muted-foreground">Limits for staff. Admins are never limited. Empty number = no limit.</p>

    {(pending.data?.length ?? 0) > 0 && <section className="space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3">
      <h3 className="text-sm font-semibold">Waiting for your approval ({pending.data!.length})</h3>
      {pending.data!.map((a: any) => <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card p-2.5">
        <div className="min-w-0 text-sm"><p className="font-medium">{a.who} · {a.action} {a.entry_type === 'suppliers' ? 'supplier' : String(a.entry_type ?? '').replace('_', ' ')}{a.amount ? ` · SAR ${Number(a.amount).toFixed(2)}` : ''}</p>
          {a.reason && <p className="text-muted-foreground">{a.reason}</p>}</div>
        <div className="flex gap-2"><Button size="sm" onClick={() => decide(a.id, true)}>Approve</Button><Button size="sm" variant="outline" onClick={() => decide(a.id, false)}>Reject</Button></div>
      </div>)}
    </section>}

    <div className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label>Page</Label>
        <Select value={tab} onValueChange={v => setTab(v as PageTab)}>
          <SelectTrigger className="h-12 w-full rounded-xl"><SelectValue /></SelectTrigger>
          <SelectContent>{TABS.map(t => <SelectItem key={t.key} value={t.key}>{t.label}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {tab !== 'wholesale' && <div className="space-y-1.5">
      <Label>Rules for</Label>
      <Select value={scope} onValueChange={setScope}>
        <SelectTrigger className="h-12 w-full rounded-xl"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="default">Everyone (default)</SelectItem>
          {(users.data ?? []).map(u => <SelectItem key={u.id} value={u.id}>{u.full_name || u.email}{rows.data?.some(r => r.user_id === u.id) ? ' ★' : ''}</SelectItem>)}
        </SelectContent>
      </Select>
      </div>}
    </div>
    {tab === 'wholesale' && <section className="rounded-2xl border border-border bg-card p-4"><SalesDeliveryPermissionsPanel /></section>}
    {scope !== 'default' && <p className="-mt-3 text-xs text-muted-foreground">{hasOverride ? 'This user has their own rules (★).' : 'This user follows the default rules. Saving creates their own.'}</p>}

    {tab === 'shop' && <>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Entry types allowed</h3>
        {TYPES.map(([k, l]) => <PreferenceSwitch key={k} label={l} checked={rules.types[k] !== false} onChange={v => set('types', { ...rules.types, [k]: v })} />)}
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Edit & delete</h3>
        <NumField label="Can edit entries up to" hint="0 = only today's entries" suffix="days old" value={rules.edit_days} onChange={v => set('edit_days', v)} />
        <NumField label="Can delete entries up to" hint="0 = only today's entries" suffix="days old" value={rules.delete_days} onChange={v => set('delete_days', v)} />
        <PreferenceSwitch label="Own entries only" detail="Staff can change only entries they added" checked={rules.own_only} onChange={v => set('own_only', v)} />
        <PreferenceSwitch label="Reason required to delete" checked={rules.delete_reason} onChange={v => set('delete_reason', v)} />
        <PreferenceSwitch label="Lock a date after daily closing" detail="No add / edit / delete on a closed date" checked={rules.lock_after_closing} onChange={v => set('lock_after_closing', v)} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Limits</h3>
        <NumField label="Max amount per entry" hint="Above this, staff must ask for admin approval" suffix="SAR" value={rules.max_amount} onChange={v => set('max_amount', v)} />
        <div className="grid grid-cols-2 gap-3 py-4">
          <div className="space-y-1.5"><Label>Work hours from (Saudi time)</Label><Input type="time" className="h-11 rounded-xl" value={rules.work_from ?? ''} onChange={e => set('work_from', e.target.value || null)} /></div>
          <div className="space-y-1.5"><Label>to</Label><Input type="time" className="h-11 rounded-xl" value={rules.work_to ?? ''} onChange={e => set('work_to', e.target.value || null)} /></div>
          <p className="col-span-2 text-sm text-muted-foreground">Entries are blocked outside these hours. Leave empty for any time.</p>
        </div>
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What staff can see</h3>
        <PreferenceSwitch label="Cash balance" checked={rules.view_cash} onChange={v => set('view_cash', v)} />
        <PreferenceSwitch label="Reports" checked={rules.can_view_reports} onChange={v => set('can_view_reports', v)} />
        <PreferenceSwitch label="Export / download" detail="PDF, Excel and share on the Shop page" checked={rules.can_export} onChange={v => set('can_export', v)} />
        <NumField label="Show only the last" hint="Older entries are hidden from the shop page" suffix="days" value={rules.view_days} onChange={v => set('view_days', v)} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">App security</h3>
        <NumField label="Auto sign-out after being idle" suffix="minutes" value={rules.idle_logout_min} onChange={v => set('idle_logout_min', v)} />
        <PreferenceSwitch label="Ask for a PIN when the app opens" detail="Each staff member sets their own PIN on their phone" checked={rules.require_pin} onChange={v => set('require_pin', v)} />
      </section>
    </>}

    {tab === 'price-compare' && <section className="rounded-2xl border border-border bg-card px-4 py-3">
      <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What they can do</h3>
      <PreferenceSwitch label="Can add" detail="Products and price records. Off hides the Add buttons" checked={m.can_add !== false} onChange={v => setMod({ can_add: v })} />
      <PreferenceSwitch label="Can edit" detail="Off hides the Edit buttons" checked={m.can_edit !== false} onChange={v => setMod({ can_edit: v })} />
      <PreferenceSwitch label="Can delete" detail="Off hides the Delete buttons" checked={m.can_delete !== false} onChange={v => setMod({ can_delete: v })} />
      {(m.can_edit !== false || m.can_delete !== false) && <h3 className="pb-1 pt-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Admin approval</h3>}
      {m.can_edit !== false && <PreferenceSwitch label="Admin approval needed to edit" detail="Products and price records. Not changed until you approve" checked={!!m.edit_needs_approval} onChange={v => setMod({ edit_needs_approval: v })} />}
      {m.can_delete !== false && <><PreferenceSwitch label="Admin approval needed to delete" detail="Products and price records. Not deleted until you approve" checked={!!m.delete_needs_approval} onChange={v => setMod({ delete_needs_approval: v })} />
      <PreferenceSwitch label="Reason required to delete" checked={!!m.delete_reason} onChange={v => setMod({ delete_reason: v })} /></>}
    </section>}

    {tab === 'purchase-tax' && <>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Edit & delete</h3>
        <NumField label="Can edit entries up to" hint="0 = only today's entries. Older ones need admin approval" suffix="days old" value={m.edit_days} onChange={v => setMod({ edit_days: v })} />
        <NumField label="Can delete entries up to" hint="0 = only today's entries. Older ones need admin approval" suffix="days old" value={m.delete_days} onChange={v => setMod({ delete_days: v })} />
        <NumField label="Max amount per entry" hint="Above this, staff must ask for admin approval" suffix="SAR" value={m.max_amount} onChange={v => setMod({ max_amount: v })} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Reports & export</h3>
        <PreferenceSwitch label="Cash Received entry" detail="Off = Purchase entries only. No cash needed in hand, and Cash Received / Cash Remaining are hidden in the summary" checked={m.can_cash_in !== false} onChange={v => setMod({ can_cash_in: v })} />
        <PreferenceSwitch label="Their entries need verification" detail="Off = their entries count as verified straight away, and they can still edit or delete their own" checked={m.needs_verify !== false} onChange={v => setMod({ needs_verify: v })} />
        <PreferenceSwitch label="Tax Ledger (report) tab" checked={!!m.can_report} onChange={v => setMod({ can_report: v })} />
        <PreferenceSwitch label="Export" detail="Supplier list download" checked={!!m.can_export} onChange={v => setMod({ can_export: v })} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Suppliers tab</h3>
        <PreferenceSwitch label="Can see the Suppliers tab" checked={!!m.sup_view} onChange={v => setMod({ sup_view: v })} />
        {m.sup_view && <>
          <PreferenceSwitch label="Add supplier" checked={!!m.sup_add} onChange={v => setMod({ sup_add: v })} />
          <PreferenceSwitch label="Edit supplier" checked={!!m.sup_edit} onChange={v => setMod({ sup_edit: v })} />
          <PreferenceSwitch label="Delete (deactivate) supplier" checked={!!m.sup_delete} onChange={v => setMod({ sup_delete: v })} />
          {(m.sup_add || m.sup_edit || m.sup_delete) && <PreferenceSwitch label="Admin review needed" detail="Add / edit saves at once, but entries cannot be added to that supplier until you approve it on the Review page" checked={!!m.sup_needs_approval} onChange={v => setMod({ sup_needs_approval: v })} />}
        </>}
      </section>
    </>}

    {tab === 'company-vault' && <>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Which shops they can see</h3>
        <Select value={m.shop_scope === 'own' ? 'own' : 'all'} onValueChange={v => setMod({ shop_scope: v })}>
          <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shops</SelectItem>
            <SelectItem value="own">Only their own shop</SelectItem>
          </SelectContent>
        </Select>
        <p className="pt-2 text-xs text-muted-foreground">"Own shop" hides other shops' papers and also stops adding, editing or deleting them. Papers with no shop are hidden too.</p>
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">What they can do</h3>
        <PreferenceSwitch label="Add" checked={m.can_add !== false} onChange={v => setMod({ can_add: v })} />
        <PreferenceSwitch label="Edit" checked={m.can_edit !== false} onChange={v => setMod({ can_edit: v })} />
        <PreferenceSwitch label="Delete" checked={m.can_delete !== false} onChange={v => setMod({ can_delete: v })} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Delete</h3>
        <PreferenceSwitch label="Reason required to delete a document" checked={!!m.delete_reason} onChange={v => setMod({ delete_reason: v })} />
        <PreferenceSwitch label="Admin approval needed to delete" checked={!!m.delete_needs_approval} onChange={v => setMod({ delete_needs_approval: v })} />
      </section>
      <section className="rounded-2xl border border-border bg-card px-4 py-3">
        <h3 className="pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Document types they can see</h3>
        <p className="pb-2 text-sm text-muted-foreground">Leave all unticked to show every type.</p>
        <div className="grid gap-1">
          {(cats.data ?? []).map(c => <label key={c.id} className="flex items-center gap-3 rounded-lg border border-border bg-card px-3 py-2.5 text-sm">
            <input type="checkbox" className="h-4 w-4" checked={pickedCats.includes(c.id)}
              onChange={e => setMod({ visible_categories: (e.target.checked ? [...pickedCats, c.id] : pickedCats.filter(x => x !== c.id)).length ? (e.target.checked ? [...pickedCats, c.id] : pickedCats.filter(x => x !== c.id)) : null })} />
            <span className="min-w-0 truncate">{c.name}</span>
          </label>)}
          {cats.isFetched && !(cats.data ?? []).length && <p className="text-sm text-muted-foreground">No document types yet.</p>}
        </div>
      </section>
    </>}

    {tab !== 'wholesale' && <div className="fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom,0px)+var(--mobile-bottom-nav-height))] z-30 flex gap-2 rounded-xl border border-border bg-card p-2 shadow-lg md:sticky md:inset-x-auto md:bottom-2 md:shadow-none">
      <Button className="h-11 flex-1 rounded-xl" onClick={save} disabled={saving}>{saving ? 'Saving…' : scope === 'default' ? 'Save default rules' : 'Save rules for this user'}</Button>
      {hasOverride && <Button variant="outline" className="h-11 rounded-xl" onClick={resetUser}>Use default</Button>}
    </div>}
  </div>;
}
