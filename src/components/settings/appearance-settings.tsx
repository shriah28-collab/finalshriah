import { useEffect, useState } from 'react';
import { Save, RotateCcw, Sun, Moon, Monitor, Sparkles, LayoutTemplate } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { useTheme } from '@/components/theme-provider';
import { appearanceSchema, defaultUserPreferences } from '@/lib/global-preferences';
import { showActionError } from '@/lib/permission-warning';
import { PALETTES } from '@/lib/themes';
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
    <section className="space-y-3"><h3 className="text-base font-bold">Language</h3>
    <div className="grid grid-cols-3 gap-2">{([{ v: null, label: 'Default' }, { v: 'en', label: 'English' }, { v: 'bn', label: 'বাংলা' }, { v: 'ar', label: 'العربية' }] as const).map(({ v, label }) => <Button key={label} type="button" variant={(preferences.user.language ?? null) === v ? 'default' : 'outline'} className="h-12 rounded-2xl" onClick={async () => { try { await preferences.updateUser({ ...preferences.user, language: v }); toast.success('Language saved'); } catch (error) { showActionError(error); } }}>{label}</Button>)}</div>
    <p className="text-xs text-muted-foreground">Only for your login. Default follows the company language.</p>
    </section>
    <section className="space-y-3"><h3 className="text-base font-bold">Interface style</h3>
    <div className="grid grid-cols-2 gap-2">{([{ ui: 'classic', Icon: LayoutTemplate, label: 'Classic', hint: 'Current look' }, { ui: 'new', Icon: Sparkles, label: 'New UI', hint: 'Aurora · modern' }] as const).map(({ ui, Icon, label, hint }) => <Button key={ui} type="button" variant={draft.ui === ui ? 'default' : 'outline'} className="h-16 flex-col gap-0.5 rounded-2xl" onClick={async () => { change({ ui }); try { await preferences.updateUser({ ...preferences.user, appearance: appearanceSchema.parse({ ...preferences.user.appearance, ui }) }); } catch (error) { showActionError(error); } }}><span className="flex items-center gap-1.5"><Icon className="h-4 w-4" />{label}</span><span className="text-[10px] font-normal opacity-70">{hint}</span></Button>)}</div>
    <p className="text-xs text-muted-foreground">Switches the whole app instantly. Works in Light and Dark.</p>
    </section>
    <section className="space-y-3 pt-2"><h3 className="text-base font-bold">Colour palette</h3>
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{PALETTES.map(p => <button key={p.id} type="button" aria-pressed={draft.palette === p.id} className={`flex min-h-[56px] items-center gap-2 rounded-2xl border p-2 text-left text-xs font-medium ${draft.palette === p.id ? 'border-primary ring-2 ring-primary/40' : 'border-border'}`} onClick={async () => { change({ palette: p.id }); try { await preferences.updateUser({ ...preferences.user, appearance: appearanceSchema.parse({ ...preferences.user.appearance, palette: p.id }) }); } catch (error) { showActionError(error); } }}><span className="flex shrink-0 overflow-hidden rounded-full border border-border">{p.swatch.map((c, i) => <span key={i} className="h-6 w-4" style={{ background: c }} />)}</span><span className="min-w-0 break-words">{p.name}</span></button>)}</div>
    <p className="text-xs text-muted-foreground">Soft white backgrounds, saved for your login only. Applies in Light mode.</p>
    </section>
    <section className="space-y-3 pt-2"><h3 className="text-base font-bold">Theme</h3>
    <div className="grid grid-cols-3 gap-2">{([{ mode: 'light', Icon: Sun, label: 'Light' }, { mode: 'dark', Icon: Moon, label: 'Dark' }, { mode: 'system', Icon: Monitor, label: 'System' }] as const).map(({ mode, Icon, label }) => <Button key={mode} type="button" variant={draft.mode === mode ? 'default' : 'outline'} className="h-16 flex-col rounded-2xl" onClick={() => { change({ mode }); if (mode === 'system') theme.setThemeId(matchMedia('(prefers-color-scheme: dark)').matches ? 'emerald-dark' : 'soft-white'); else theme.setThemeId(mode === 'dark' ? 'emerald-dark' : 'soft-white'); }}><Icon className="h-4 w-4" />{label}</Button>)}</div>
    </section>
    <section className="space-y-1 pt-2"><h3 className="text-base font-bold">Layout</h3>
    <div><PreferenceSwitch label="Compact layout" checked={draft.compact} onChange={compact => { change({ compact }); theme.setOptions({ compact }); }} /><PreferenceSwitch label="Collapsed sidebar" checked={draft.sidebarCollapsed} onChange={sidebarCollapsed => change({ sidebarCollapsed })} /></div>
    </section>
    <section className="space-y-4 pt-2"><h3 className="text-base font-bold">Tables & text</h3>
    <div className="grid gap-5 sm:grid-cols-2">      <PreferenceSelect label="Font size" value={draft.fontSize} options={['small', 'standard', 'large'].map(value => ({ value, label: value }))} onChange={value => change({ fontSize: value as typeof draft.fontSize })} />
      <PreferenceSelect label="Animation" value={draft.motion} options={['off', 'subtle', 'full'].map(value => ({ value, label: value }))} onChange={value => { const motion = value as typeof draft.motion; change({ motion }); theme.setOptions({ motion }); }} />
    </div>
    </section>
    <p className="text-xs text-muted-foreground">Device reduced-motion settings always take priority.</p>
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5"><Button type="submit" disabled={!dirty || busy}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save preferences'}</Button><Button type="button" variant="outline" disabled={busy} onClick={() => { setDraft(defaultUserPreferences.appearance); theme.resetOptions(); }}><RotateCcw className="h-4 w-4" />Reset to default</Button>{dirty && <Button variant="ghost" type="button" onClick={() => { setDraft(preferences.user.appearance); theme.resetOptions(); }}>Cancel</Button>}</div>
  </form>;
}