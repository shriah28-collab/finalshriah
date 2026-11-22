import { useEffect, useState } from 'react';
import { Save, RotateCcw, Sun, Moon, Monitor } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { useTheme } from '@/components/theme-provider';
import { appearanceSchema, defaultUserPreferences } from '@/lib/global-preferences';
import { showActionError } from '@/lib/permission-warning';
import { PreferenceSelect, PreferenceSwitch } from './preference-controls';

export function AppearanceSettings({ onDirty }: { onDirty: (value: boolean) => void }) {
  const preferences = useGlobalPreferences();
  const theme = useTheme();
  const [draft, setDraft] = useState(preferences.user.appearance);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(preferences.user.appearance);
  useEffect(() => { setDraft(preferences.user.appearance); }, [preferences.user.appearance]);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  useEffect(() => { return () => theme.resetOptions(); }, []);
  const change = (next: Partial<typeof draft>) => setDraft(previous => ({ ...previous, ...next }));
  return <form className="space-y-6" onSubmit={async event => { event.preventDefault(); setBusy(true); try { await preferences.updateUser({ ...preferences.user, appearance: appearanceSchema.parse(draft) }); toast.success('Display preferences saved'); } catch (error) { showActionError(error); } finally { setBusy(false); } }}>
    <section className="space-y-3"><h3 className="text-sm font-semibold">Theme</h3>
    <div className="grid grid-cols-3 gap-2">{([{ mode: 'light', Icon: Sun, label: 'Light' }, { mode: 'dark', Icon: Moon, label: 'Dark' }, { mode: 'system', Icon: Monitor, label: 'System' }] as const).map(({ mode, Icon, label }) => <Button key={mode} type="button" variant={draft.mode === mode ? 'default' : 'outline'} className="h-16 flex-col rounded-md" onClick={() => { change({ mode }); if (mode === 'system') theme.setThemeId(matchMedia('(prefers-color-scheme: dark)').matches ? 'emerald-dark' : 'soft-white'); else theme.setThemeId(mode === 'dark' ? 'emerald-dark' : 'soft-white'); }}><Icon className="h-4 w-4" />{label}</Button>)}</div>
    </section>
    <section className="space-y-1 border-t border-border pt-6"><h3 className="text-sm font-semibold">Layout</h3>
    <div><PreferenceSwitch label="Compact layout" checked={draft.compact} onChange={compact => { change({ compact }); theme.setOptions({ compact }); }} /><PreferenceSwitch label="Collapsed sidebar" checked={draft.sidebarCollapsed} onChange={sidebarCollapsed => change({ sidebarCollapsed })} /></div>
    </section>
    <section className="space-y-4 border-t border-border pt-6"><h3 className="text-sm font-semibold">Tables & text</h3>
    <div className="grid gap-5 sm:grid-cols-2"><PreferenceSelect label="Table density" value={draft.tableDensity} options={['compact', 'comfortable'].map(value => ({ value, label: value === 'compact' ? 'Compact' : 'Comfortable' }))} onChange={value => change({ tableDensity: value as typeof draft.tableDensity })} />
      <PreferenceSelect label="Default rows per page" value={String(draft.pageSize)} options={[10, 25, 50, 100].map(value => ({ value: String(value), label: String(value) }))} onChange={value => change({ pageSize: Number(value) as typeof draft.pageSize })} />
      <PreferenceSelect label="Font size" value={draft.fontSize} options={['small', 'standard', 'large'].map(value => ({ value, label: value }))} onChange={value => change({ fontSize: value as typeof draft.fontSize })} />
      <PreferenceSelect label="Animation" value={draft.motion} options={['off', 'subtle', 'full'].map(value => ({ value, label: value }))} onChange={value => { const motion = value as typeof draft.motion; change({ motion }); theme.setOptions({ motion }); }} />
    </div>
    </section>
    <p className="text-xs text-muted-foreground">Table density applies to shared tables. Rows per page applies to Settings operation history. Device reduced-motion settings always take priority.</p>
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5"><Button type="submit" disabled={!dirty || busy}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save preferences'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setDraft(defaultUserPreferences.appearance); theme.resetOptions(); }}><RotateCcw className="h-4 w-4" />Reset to default</Button>{dirty && <Button variant="ghost" type="button" onClick={() => { setDraft(preferences.user.appearance); theme.resetOptions(); }}>Cancel</Button>}</div>
  </form>;
}