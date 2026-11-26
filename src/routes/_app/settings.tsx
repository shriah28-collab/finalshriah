import { useBackClose } from '@/hooks/use-back-close';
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
import { ChevronRight, ChevronLeft, Store, BookOpen, Settings2, Palette, Bell, Download, Archive, Trash2, Activity as ActivityIcon, ShieldCheck, HardDrive, WifiOff, Search, X, LogOut, Plus, ChevronDown, FileSpreadsheet, ImageIcon } from 'lucide-react';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { GeneralSettings } from '@/components/settings/general-settings';
import { AppearanceSettings } from '@/components/settings/appearance-settings';
import { NotificationSettings } from '@/components/settings/notification-settings';
import { BackupSettings } from '@/components/settings/backup-settings';
import { AuditSettings } from '@/components/settings/monitoring-settings';
import { OfflineSettings } from '@/components/settings/offline-settings';
import { DeleteDataSettings } from '@/components/settings/delete-data-settings';
import { StorageSettings } from '@/components/settings/storage-settings';
import { LoginSecuritySettings } from '@/components/settings/login-security-settings';
import { GoogleSheetsSettings } from '@/components/settings/google-sheets-settings';
import { FindImageSettings } from '@/components/settings/find-image-settings';
const RecycleBin = lazy(() => import('@/components/recycle-bin').then(module => ({ default: module.RecycleBin })));
const LazyFallback = () => <p role="status" className="py-8 text-sm text-muted-foreground">Loading…</p>;
export const Route = createFileRoute('/_app/settings')({
  validateSearch: (s: Record<string, unknown>): { section?: string } => ({ section: typeof s.section === 'string' ? s.section : undefined }),
  head: () => ({ meta: [
    { title: 'Global Settings — ShRiAh ERP' }, { name: 'description', content: 'Manage application preferences, appearance, notifications, recovery and service health in ShRiAh ERP.' },
    { property: 'og:title', content: 'Global Settings — ShRiAh ERP' }, { property: 'og:description', content: 'Workspace preferences, protected data management and actual service diagnostics.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary' },
  ] }), component: SettingsPage,
});
type SettingKey = 'general' | 'appearance' | 'notifications' | 'backup' | 'recycle' | 'delete' | 'audit' | 'security' | 'storage' | 'offline' | 'google-sheets' | 'find-image';
const SETTINGS_GROUPS = [
  { label: 'Application', items: [{ key: 'general', label: 'General Settings', icon: Settings2 }, { key: 'appearance', label: 'Appearance & Display', icon: Palette }] },
  { label: 'Notifications', items: [{ key: 'notifications', label: 'Notification Center', icon: Bell }] },
  { label: 'Data Management', items: [{ key: 'storage', label: 'Storage Usage', icon: HardDrive }, { key: 'backup', label: 'Backup', icon: Download }, { key: 'recycle', label: 'Recycle Bin', icon: Archive }, { key: 'delete', label: 'Delete All Data', icon: Trash2 }] },
  { label: 'Security & Monitoring', items: [{ key: 'audit', label: 'Activity & Audit Log', icon: ActivityIcon }, { key: 'security', label: 'Login Security', icon: ShieldCheck }] },
  { label: 'Connectivity', items: [{ key: 'offline', label: 'Offline Mode', icon: WifiOff }, { key: 'google-sheets', label: 'Google Sheets Integration', icon: FileSpreadsheet }, { key: 'find-image', label: 'Find Image', icon: ImageIcon }] },
] as const;
const SETTINGS_DESCRIPTIONS: Record<SettingKey, string> = {
  general: 'Application name, language, number and currency format, and the page shown after login.',
  appearance: 'Theme, layout density, font size and animation for your own account.',
  notifications: 'Choose how and where you receive alerts and email notices.',
  storage: 'See how much space the database and uploaded files use.',
  backup: 'Make a backup of all records and download it.',
  recycle: 'Restore items that were deleted by mistake.',
  delete: 'Permanently remove business data. Handle with care.',
  audit: 'See who changed what and when.',
  security: 'See who signed in, on which device, and sign a user out.',
  offline: 'Control what stays available when the connection drops.',
  'google-sheets': 'Send records to Google Sheets automatically.',
  'find-image': 'Choose which image search sources Find Image uses, their order and credit.',
};

const TONES: Record<string, string> = {
  violet: 'bg-violet-500/15 text-violet-600 dark:text-violet-300', sky: 'bg-sky-500/15 text-sky-600 dark:text-sky-300',
  amber: 'bg-amber-500/15 text-amber-600 dark:text-amber-300', emerald: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
  rose: 'bg-rose-500/15 text-rose-600 dark:text-rose-300',
};
const SETTING_TONE: Record<string, string> = {'general': 'violet', 'appearance': 'sky', 'notifications': 'amber', 'storage': 'emerald', 'backup': 'sky', 'recycle': 'violet', 'delete': 'rose', 'audit': 'violet', 'security': 'emerald', 'offline': 'amber', 'google-sheets': 'emerald', 'find-image': 'sky'};

function SettingsPage() {
  const search = Route.useSearch();
  const validKeys = SETTINGS_GROUPS.flatMap(g => g.items.map(i => i.key as string));
  const initial = (search?.section && validKeys.includes(search.section) ? search.section : 'general') as SettingKey;
  const [active, setActive] = useState<SettingKey>(initial);
  const [query, setQuery] = useState('');
  const [dirty, setDirty] = useState(false);
  const [mobileDetail, setMobileDetail] = useState(!!(search?.section && validKeys.includes(search.section)));
  const confirm = useConfirm();
  const preferences = useGlobalPreferences();
  const account = useAuth();
  const nav = useNavigate();
  useBlocker({ disabled: !dirty, enableBeforeUnload: dirty, shouldBlockFn: async ({ current, next }) => current.pathname === next.pathname ? false : !await confirm({ title: 'Discard unsaved changes?', description: 'Leaving Settings discards your unsaved preferences.', confirmText: 'Discard changes', tone: 'warning', icon: 'warning' }) });
  const filtered = SETTINGS_GROUPS.map(group => ({ ...group, items: group.items.filter(item => `${group.label} ${item.label}`.toLowerCase().includes(query.toLowerCase())) })).filter(group => group.items.length);
  const item = SETTINGS_GROUPS.flatMap(group => [...group.items]).find(item => item.key === active);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  const select = async (key: SettingKey) => {
    if (key === active) { setMobileDetail(true); return; }
    if (dirty && !await confirm({ title: 'Discard unsaved changes?', description: 'Your unsaved preference changes will be lost.', confirmText: 'Discard changes', tone: 'warning', icon: 'warning' })) return;
    setDirty(false); setActive(key); setMobileDetail(true);
  };
  const goBack = async () => {
    if (dirty && !await confirm({ title: 'Discard unsaved changes?', description: 'Your unsaved preference changes will be lost.', confirmText: 'Discard changes', tone: 'warning', icon: 'warning' })) return;
    setDirty(false); setMobileDetail(false);
  };
  const isMobileView = typeof window !== 'undefined' && window.matchMedia('(max-width: 1023px)').matches;
  useBackClose(mobileDetail && isMobileView, o => { if (!o) void goBack(); });
  const signOut = async () => {
    if (dirty && !await confirm({ title: 'Discard unsaved changes?', description: 'Signing out discards your unsaved preferences.', confirmText: 'Sign out', tone: 'warning', icon: 'warning' })) return;
    await account.signOut(); nav({ to: '/login' });
  };
  const accountBlock = (
    <div className="rounded-xl border border-border bg-card p-3">
      <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Workspace & account</p>
      <div className="grid gap-1">
        <Button asChild variant="ghost" size="sm" className="justify-start"><Link to="/shop-management">Shop Management</Link></Button>
        <Button asChild variant="ghost" size="sm" className="justify-start"><Link to="/rules-by-ahsan">Rules By Ahsan</Link></Button>
        <Button variant="ghost" size="sm" className="justify-start text-muted-foreground" onClick={signOut}><LogOut className="h-4 w-4" />Sign out</Button>
      </div>
    </div>
  );
  const sidebarNav = (
    <div className="space-y-4">
        <div className="relative">
        <Search className="absolute left-3 top-3 h-4 w-4 text-muted-foreground" />
        <Input aria-label="Search settings" placeholder="Search settings" className="rounded-lg pl-9 pr-9" value={query} onChange={event => setQuery(event.target.value)} />
        {query && <Button size="icon" variant="ghost" className="absolute right-0 top-0 h-10 w-10" aria-label="Clear settings search" title="Clear search" onClick={() => setQuery('')}><X className="h-4 w-4" /></Button>}
      </div>
      <nav aria-label="Settings categories" className="space-y-5 rounded-xl border border-border bg-card p-3">
        {filtered.map(group => <section key={group.label}>
          <h2 className="px-2 pb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.label}</h2>
          <div className="space-y-0.5">{group.items.map(entry => <button key={entry.key} type="button" aria-current={active === entry.key ? 'page' : undefined} onClick={() => select(entry.key)}
            className={cn('flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors',
              active === entry.key ? 'bg-primary/10 font-medium text-primary' : 'text-foreground/80 hover:bg-muted hover:text-foreground', entry.key === 'delete' && 'text-destructive')}>
            <entry.icon className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1 truncate">{entry.label}</span></button>)}</div>
        </section>)}
        {!filtered.length && <p className="px-2 py-3 text-sm text-muted-foreground">No matching settings.</p>}
      </nav>
      {accountBlock}
    </div>
  );
  return <div className="mx-auto w-full min-w-0 max-w-6xl space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3 max-lg:hidden">
      <div>
        <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">Manage your workspace, data and connections.</p>
      </div>
      {dirty && <Badge variant="secondary" className="rounded-full px-3 py-1">Unsaved changes</Badge>}
    </header>

    {/* Mobile: grouped settings list; tapping a row opens that setting */}
    <div className={cn('settings-mobile-list space-y-4 lg:hidden', mobileDetail && 'hidden')}>
      <div className="relative">
        <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
        <Input aria-label="Search settings" placeholder="Search settings" className="h-12 rounded-2xl bg-card pl-10 pr-10" value={query} onChange={event => setQuery(event.target.value)} />
        {query && <Button size="icon" variant="ghost" className="absolute right-0 top-1 h-10 w-10" aria-label="Clear settings search" title="Clear search" onClick={() => setQuery('')}><X className="h-4 w-4" /></Button>}
      </div>
      {filtered.map(group => <section key={group.label}>
        <h2 className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">{group.label}</h2>
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">{group.items.map(entry => <button key={entry.key} type="button" onClick={() => select(entry.key)}
          className="flex w-full items-center gap-3 border-b border-border/60 px-3.5 py-3 text-left last:border-b-0 active:bg-muted/60">
          <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-xl', TONES[SETTING_TONE[entry.key]])}><entry.icon className="h-[18px] w-[18px]" /></span>
          <span className="min-w-0 flex-1"><span className={cn('block truncate text-[15px] font-semibold', entry.key === 'delete' && 'text-destructive')}>{entry.label}</span>
            <span className="block truncate text-xs text-muted-foreground">{SETTINGS_DESCRIPTIONS[entry.key]}</span></span>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground/60" /></button>)}</div>
      </section>)}
      {!filtered.length && <p className="px-2 py-3 text-sm text-muted-foreground">No matching settings.</p>}
      <section>
        <h2 className="px-2 pb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-muted-foreground">Workspace & account</h2>
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <Link to="/shop-management" className="flex items-center gap-3 border-b border-border/60 px-3.5 py-3 active:bg-muted/60"><span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', TONES.violet)}><Store className="h-[18px] w-[18px]" /></span><span className="flex-1 text-[15px] font-semibold">Shop Management</span><ChevronRight className="h-4 w-4 text-muted-foreground/60" /></Link>
          <Link to="/rules-by-ahsan" className="flex items-center gap-3 border-b border-border/60 px-3.5 py-3 active:bg-muted/60"><span className={cn('flex h-9 w-9 items-center justify-center rounded-xl', TONES.sky)}><BookOpen className="h-[18px] w-[18px]" /></span><span className="flex-1 text-[15px] font-semibold">Rules By Ahsan</span><ChevronRight className="h-4 w-4 text-muted-foreground/60" /></Link>
          <button type="button" onClick={signOut} className="flex w-full items-center gap-3 px-3.5 py-3 text-left active:bg-muted/60"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-muted-foreground"><LogOut className="h-[18px] w-[18px]" /></span><span className="flex-1 text-[15px] font-semibold text-muted-foreground">Sign out</span></button>
        </div>
      </section>
    </div>

    <div className={cn('grid min-w-0 items-start gap-6 lg:grid-cols-[260px_minmax(0,1fr)]', !mobileDetail && 'max-lg:hidden')}>
      {/* Desktop sidebar */}
      <aside className="hidden min-w-0 space-y-4 lg:sticky lg:top-20 lg:block">
        {sidebarNav}
      </aside>

      {/* Content card */}
      <div className="min-w-0 space-y-6">
        <section aria-label={item?.label} className="min-w-0 overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          {(active === 'notifications' || active === 'google-sheets' || active === 'find-image') ? <div className="px-5 pt-5 sm:px-6">
            <h2 className="font-display text-2xl font-bold tracking-tight">{item?.label}</h2>
          </div> : <div className="flex items-start gap-4 border-b border-border px-5 py-5 sm:px-6">
            <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-xl lg:hidden" aria-label="Back to settings" onClick={goBack}><ChevronLeft className="h-5 w-5" /></Button>
            {item && <span className={cn('flex h-10 w-10 shrink-0 items-center justify-center rounded-xl', active === 'delete' ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary')}><item.icon className="h-5 w-5" /></span>}
            <div className="min-w-0"><h2 className="font-display text-lg font-semibold leading-tight">{item?.label}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{SETTINGS_DESCRIPTIONS[active]}</p></div>
          </div>}
          <div className="px-5 py-5 sm:px-6 sm:py-6">
            {preferences.loading ? <p role="status" className="text-sm text-muted-foreground">Loading saved preferences…</p> : preferences.error ? <p role="alert" className="text-destructive">Preferences could not be loaded. Reload before changing settings.</p> : <Suspense fallback={<LazyFallback />}>
              {active === 'general' && <GeneralSettings onDirty={setDirty} />}
              {active === 'appearance' && <AppearanceSettings onDirty={setDirty} />}
              {active === 'notifications' && <NotificationSettings />}
              {active === 'backup' && <BackupSettings />}
              {active === 'recycle' && <RecycleBin />}
              {active === 'delete' && <DeleteDataSettings />}
              {active === 'audit' && <AuditSettings />}
              {active === 'security' && <LoginSecuritySettings />}
              {active === 'storage' && <StorageSettings />}
              {active === 'offline' && <OfflineSettings />}
              {active === 'google-sheets' && <GoogleSheetsSettings />}
              {active === 'find-image' && <FindImageSettings />}
            </Suspense>}
          </div>
        </section>
      </div>
    </div>
  </div>;
}

