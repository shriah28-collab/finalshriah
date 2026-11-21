import { createFileRoute, Link, useNavigate, useBlocker } from '@tanstack/react-router';
import React, { lazy, Suspense, useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/use-auth';
import { useConfirm } from '@/hooks/use-confirm';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { SARAmount } from '@/components/sar-amount';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import { Settings2, Palette, Bell, Download, Archive, Trash2, Activity as ActivityIcon, ShieldCheck, WifiOff, Search, X, LogOut, Plus, ChevronDown, FileSpreadsheet } from 'lucide-react';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { GeneralSettings } from '@/components/settings/general-settings';
import { AppearanceSettings } from '@/components/settings/appearance-settings';
import { NotificationSettings } from '@/components/settings/notification-settings';
import { BackupSettings } from '@/components/settings/backup-settings';
import { AuditSettings, SystemHealthSettings } from '@/components/settings/monitoring-settings';
import { OfflineSettings } from '@/components/settings/offline-settings';
import { DeleteDataSettings } from '@/components/settings/delete-data-settings';
import { GoogleSheetsSettings } from '@/components/settings/google-sheets-settings';
const RecycleBin = lazy(() => import('@/components/recycle-bin').then(module => ({ default: module.RecycleBin })));
const LazyFallback = () => <p role="status" className="py-8 text-sm text-muted-foreground">Loading…</p>;
export const Route = createFileRoute('/_app/settings')({
  head: () => ({ meta: [
    { title: 'Global Settings — ShRiAh ERP' }, { name: 'description', content: 'Manage application preferences, appearance, notifications, recovery and service health in ShRiAh ERP.' },
    { property: 'og:title', content: 'Global Settings — ShRiAh ERP' }, { property: 'og:description', content: 'Workspace preferences, protected data management and actual service diagnostics.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }), component: SettingsPage,
});
type SettingKey = 'general' | 'appearance' | 'notifications' | 'backup' | 'recycle' | 'delete' | 'audit' | 'health' | 'offline' | 'google-sheets';
const SETTINGS_GROUPS = [
  { label: 'Application', items: [{ key: 'general', label: 'General Settings', icon: Settings2 }, { key: 'appearance', label: 'Appearance & Display', icon: Palette }] },
  { label: 'Notifications', items: [{ key: 'notifications', label: 'Notification Center', icon: Bell }] },
  { label: 'Data Management', items: [{ key: 'backup', label: 'Backup & Restore', icon: Download }, { key: 'recycle', label: 'Recycle Bin', icon: Archive }, { key: 'delete', label: 'Delete All Data', icon: Trash2 }] },
  { label: 'Security & Monitoring', items: [{ key: 'audit', label: 'Activity & Audit Log', icon: ActivityIcon }, { key: 'health', label: 'System Health', icon: ShieldCheck }] },
  { label: 'Connectivity', items: [{ key: 'offline', label: 'Offline Mode', icon: WifiOff }, { key: 'google-sheets', label: 'Google Sheets Integration', icon: FileSpreadsheet }] },
] as const;

function SettingsPage() {
  const [active, setActive] = useState<SettingKey>('general');
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);
  const [navigationOpen, setNavigationOpen] = useState(false);
  const confirm = useConfirm();
  const preferences = useGlobalPreferences();
  const account = useAuth();
  const nav = useNavigate();
  useBlocker({ disabled: !dirty, enableBeforeUnload: dirty, shouldBlockFn: async () => !await confirm({ title: 'Discard unsaved changes?', description: 'Leaving Settings discards your unsaved preferences.', confirmText: 'Discard changes', tone: 'warning', icon: 'warning' }) });
  const filtered = SETTINGS_GROUPS.map(group => ({ ...group, items: group.items.filter(item => `${group.label} ${item.label}`.toLowerCase().includes(query.toLowerCase())) })).filter(group => group.items.length);
  const item = SETTINGS_GROUPS.flatMap(group => [...group.items]).find(item => item.key === active);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const select = async (key: SettingKey) => {
    if (key === active) return;
    if (dirty && !await confirm({ title: 'Discard unsaved changes?', description: 'Your unsaved preference changes will be lost.', confirmText: 'Discard changes', tone: 'warning', icon: 'warning' })) return;
    setDirty(false); setActive(key); setNavigationOpen(false);
  };
  return <div className="min-w-0 space-y-6">
    <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5"><div><p className="mb-2 text-xs font-medium uppercase text-muted-foreground">{preferences.general.displayName} / Workspace</p><h1 className="font-display text-3xl font-semibold">Settings</h1><p className="mt-2 text-sm text-muted-foreground">Global app control center</p></div><Badge variant="secondary">{dirty ? 'Unsaved changes' : 'Workspace preferences'}</Badge></header>
    <div className="grid min-w-0 gap-7 lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="min-w-0"><div className="relative mb-4"><Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search settings" placeholder="Search settings" className="rounded-md pl-9 pr-9" value={query} onChange={event => { setQuery(event.target.value); setNavigationOpen(true); }} />{query && <Button size="icon" variant="ghost" className="absolute right-0 top-0 h-9 w-9" aria-label="Clear settings search" title="Clear search" onClick={() => setQuery('')}><X className="h-4 w-4" /></Button>}</div>
        <Button variant="outline" className="mb-3 w-full justify-between lg:hidden" aria-expanded={navigationOpen} aria-label="Choose settings section" onClick={() => setNavigationOpen(!navigationOpen)}>{item?.label}<ChevronDown className="h-4 w-4" /></Button>
        <nav aria-label="Settings categories" className={cn('gap-4 sm:grid-cols-2 lg:grid lg:grid-cols-1', navigationOpen ? 'grid' : 'hidden')}>{filtered.map(group => <section key={group.label}><h2 className="mb-2 text-xs font-semibold uppercase text-muted-foreground">{group.label}</h2><div className="space-y-1">{group.items.map(item => <Button key={item.key} variant={active === item.key ? 'secondary' : 'ghost'} className={cn('h-auto min-h-10 w-full justify-start whitespace-normal rounded-md px-3 py-2 text-left', item.key === 'delete' && 'text-destructive')} aria-current={active === item.key ? 'page' : undefined} onClick={() => select(item.key)}><item.icon className="h-4 w-4 shrink-0" />{item.label}</Button>)}</div></section>)}</nav>{!filtered.length && <p className="py-4 text-sm text-muted-foreground">No matching settings.</p>}
        <div className={cn('mt-6 border-t border-border pt-4 lg:block', navigationOpen ? 'block' : 'hidden')}><p className="mb-2 text-xs font-semibold text-muted-foreground">Workspace & account</p><div className="flex flex-wrap gap-1"><Button asChild variant="ghost" size="sm"><Link to="/shop-management">Shops</Link></Button><Button asChild variant="ghost" size="sm"><Link to="/team">Team & Access</Link></Button><Button asChild variant="ghost" size="sm"><Link to="/rules-by-ahsan">Rules By Ahsan</Link></Button><Button variant="ghost" size="sm" onClick={async () => { if (dirty && !await confirm({ title: 'Discard unsaved changes?', description: 'Signing out discards your unsaved preferences.', confirmText: 'Sign out', tone: 'warning', icon: 'warning' })) return; await account.signOut(); nav({ to: '/login' }); }}><LogOut className="h-4 w-4" />Sign out</Button></div></div>
      </aside>
      <section className="min-w-0 lg:border-l lg:border-border lg:pl-7" aria-label={item?.label}><div className="mb-6 flex items-center gap-3">{item && <item.icon className={cn('h-5 w-5', active === 'delete' ? 'text-destructive' : 'text-primary')} />}<h2 className="font-display text-xl font-semibold">{item?.label}</h2></div>
        {preferences.loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved preferences…</p> : preferences.error ? <p role="alert" className="text-destructive">Preferences could not be loaded. Reload before changing settings.</p> : <Suspense fallback={<LazyFallback />}>
          {active === 'general' && <GeneralSettings onDirty={setDirty} />}
          {active === 'appearance' && <AppearanceSettings onDirty={setDirty} />}
          {active === 'notifications' && <NotificationSettings />}
          {active === 'backup' && <BackupSettings />}
          {active === 'recycle' && <RecycleBin />}
          {active === 'delete' && <DeleteDataSettings />}
          {active === 'audit' && <AuditSettings />}
          {active === 'health' && <SystemHealthSettings />}
          {active === 'offline' && <OfflineSettings />}
          {active === 'google-sheets' && <GoogleSheetsSettings />}
        </Suspense>}
      </section>
    </div>
  </div>;
}

function SectionShell({ children }: { children: React.ReactNode }) { return <div className="space-y-4">{children}</div>; }
export function ShopsSection() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [name, setName] = useState("");
  const [opening, setOpening] = useState("0");
  const [shopType, setShopType] = useState<"full_erp" | "simple_cash">("full_erp");
  const [busy, setBusy] = useState(false);

  const { data: shops = [] } = useQuery({
    queryKey: ["shops"],
    queryFn: async () => {
      const { data } = await supabase.from("shops").select("*").eq("is_deleted", false);
      const { sortShops } = await import("@/lib/shop-order");
      return sortShops((data ?? []) as any[]);
    },
  });

  const addShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    const { error } = await (supabase as any).from("shops").insert({
      name, opening_cash: Number(opening), shop_type: shopType, created_by: user.id,
    });
    setBusy(false);
    if (error) toast.error(error.message);
    else {
      toast.success("Shop added");
      setName(""); setOpening("0"); setShopType("full_erp");
      qc.invalidateQueries({ queryKey: ["shops"] });
    }
  };

  const setType = async (id: string, t: "full_erp" | "simple_cash") => {
    const { error } = await (supabase as any).from("shops").update({ shop_type: t }).eq("id", id);
    if (error) toast.error(error.message);
    else { toast.success("Type updated"); qc.invalidateQueries({ queryKey: ["shops"] }); }
  };

  const deleteShop = async (id: string) => {
    if (!(await confirm({ title: "Move shop to Recycle Bin?", description: "Entries linked to this shop stay archived. You can restore the shop from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" }))) return;
    const { softDelete } = await import("@/lib/soft-delete");
    const { error } = await softDelete("shops", id);
    if (error) toast.error(error.message);
    else { toast.success("Moved to Recycle Bin"); qc.invalidateQueries({ queryKey: ["shops"] }); }
  };

  return (
    <SectionShell>
      <form onSubmit={addShop} className="grid gap-3 sm:grid-cols-[1fr_140px_160px_auto]">
        <div><Label className="text-xs">Shop name</Label><Input required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main branch" className="mt-1.5" /></div>
        <div><Label className="text-xs">Opening cash</Label><Input type="number" step="0.01" value={opening} onChange={(e) => setOpening(e.target.value)} className="mt-1.5" /></div>
        <div>
          <Label className="text-xs">Type</Label>
          <select
            value={shopType}
            onChange={(e) => setShopType(e.target.value as any)}
            className="mt-1.5 block h-9 w-full rounded-md border border-input bg-transparent px-2 text-sm"
          >
            <option value="full_erp">Full ERP</option>
            <option value="simple_cash">Simple Cash</option>
          </select>
        </div>
        <Button type="submit" disabled={busy} className="sm:self-end"><Plus className="mr-1 h-4 w-4" /> Add</Button>
      </form>

      <ul className="divide-y divide-border/50 rounded-xl border border-border/40">
        {shops.length === 0 && <li className="py-6 text-center text-sm text-muted-foreground">No shops yet.</li>}
        {shops.map((s: any) => {
          const simple = s.shop_type === "simple_cash";
          return (
            <li key={s.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="text-sm font-medium truncate">{s.name}</p>
                  <span className={cn(
                    "shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider",
                    simple
                      ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                      : "bg-primary/15 text-primary",
                  )}>
                    {simple ? "Simple" : "ERP"}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground">Opening · <SARAmount value={s.opening_cash} size="sm" bold={false} /></p>
              </div>
              <select
                value={s.shop_type ?? "full_erp"}
                onChange={(e) => setType(s.id, e.target.value as any)}
                className="h-8 rounded-md border border-input bg-transparent px-1.5 text-xs"
                aria-label="Shop type"
              >
                <option value="full_erp">Full ERP</option>
                <option value="simple_cash">Simple Cash</option>
              </select>
              <button onClick={() => deleteShop(s.id)} className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive">
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          );
        })}
      </ul>
    </SectionShell>
  );
}

