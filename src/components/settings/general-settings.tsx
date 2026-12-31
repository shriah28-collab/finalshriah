import { useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Save, RotateCcw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useGlobalPreferences } from '@/components/global-preferences-provider';
import { defaultGeneral, generalSchema, formatPresentationDate, formatPresentationMoney } from '@/lib/global-preferences';
import { saveGeneralPreferences } from '@/lib/global-settings.functions';
import { ALL_PAGES } from '@/lib/page-access';
import { useUserAccess } from '@/hooks/use-user-access';
import { useAuth } from '@/hooks/use-auth';
import { supabase } from '@/integrations/supabase/client';
import { showActionError } from '@/lib/permission-warning';
import { PreferenceSelect } from './preference-controls';

export function GeneralSettings({ onDirty }: { onDirty: (dirty: boolean) => void }) {
  const preferences = useGlobalPreferences();
  const access = useUserAccess();
  const queryClient = useQueryClient();
  const save = useServerFn(saveGeneralPreferences);
  const [draft, setDraft] = useState(preferences.general);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(preferences.general);
  useEffect(() => { setDraft(preferences.general); }, [preferences.general]);
  useEffect(() => { onDirty(dirty); return () => onDirty(false); }, [dirty, onDirty]);
  const change = (field: keyof typeof draft, value: string) => setDraft(previous => ({ ...previous, [field]: value }));
  const disabled = !access.isAdmin || busy;
  const { user } = useAuth();
  const [savingMine, setSavingMine] = useState(false);
  const saveMine = async (value: string) => {
    if (!user) return;
    setSavingMine(true);
    try {
      const { error } = await supabase.from('profiles').update({ landing_page: value === 'default' ? null : value }).eq('id', user.id).select('id').single();
      if (error) throw error;
      await queryClient.invalidateQueries({ queryKey: ['my-access-basics'] });
      toast.success('My landing page saved');
    } catch (error) { showActionError(error); } finally { setSavingMine(false); }
  };
  return <form onSubmit={async event => {
    event.preventDefault(); setBusy(true);
    try { const saved = await save({ data: generalSchema.parse(draft) }); await queryClient.invalidateQueries({ queryKey: ['global-preferences'] }); setDraft(saved); toast.success('General settings saved'); }
    catch (error) { showActionError(error); } finally { setBusy(false); }
  }} className="space-y-6">
    {!access.isAdmin && <p className="rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">Global defaults are read-only. Administrator access is required to save changes.</p>}
    <section className="space-y-4"><h3 className="text-base font-bold">Workspace</h3>
    <div className="grid gap-5 sm:grid-cols-2">
      <div className="space-y-2 "><Label htmlFor="app-display-name">Application display name</Label><Input id="app-display-name" maxLength={60} required value={draft.displayName} disabled={disabled} onChange={event => change('displayName', event.target.value)} /></div>
      <div className=""><PreferenceSelect label="Default landing page for everyone" value={draft.landingPage} options={ALL_PAGES.map(page => ({ value: page.key, label: page.label }))} onChange={value => change('landingPage', value)} disabled={disabled} /></div>
      {access.isAdmin && <PreferenceSelect label="My landing page (only me)" value={access.myLandingPage ?? 'default'} options={[{ value: 'default', label: 'Same as everyone' }, ...ALL_PAGES.map(page => ({ value: page.key, label: page.label }))]} onChange={saveMine} disabled={savingMine} />}
    </div></section>
    <section className="space-y-4 pt-2"><div><h3 className="text-base font-bold">Regional format</h3><p className="mt-1 text-xs text-muted-foreground">How dates, times, numbers and money are shown across the app.</p></div>
    <div className="grid gap-5 sm:grid-cols-2">
      <PreferenceSelect label="Default language" value={draft.language} options={[{ value: 'en', label: 'English' }, { value: 'bn', label: 'বাংলা' }, { value: 'ar', label: 'العربية' }]} onChange={value => change('language', value)} disabled={disabled} />
      <PreferenceSelect label="Display timezone" value={draft.timezone} options={['Asia/Riyadh', 'Asia/Dhaka', 'UTC', 'Europe/London', 'America/New_York'].map(value => ({ value, label: value }))} onChange={value => change('timezone', value)} disabled={disabled} />
      <PreferenceSelect label="Number formatting" value={draft.numberLocale} options={['en-GB', 'en-US', 'ar-SA', 'bn-BD'].map(value => ({ value, label: value }))} onChange={value => change('numberLocale', value)} disabled={disabled} />
      <PreferenceSelect label="Currency display (SAR)" value={draft.currencyDisplay} options={[{ value: 'code', label: 'Currency code' }, { value: 'symbol', label: 'Currency symbol' }]} onChange={value => change('currencyDisplay', value)} disabled={disabled} />
    </div></section>
    <div className="rounded-xl border border-border bg-muted/40 p-4"><p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Preview</p><p className="mt-2 font-medium">{formatPresentationDate('2026-11-01T16:16:00Z', draft)}</p><p>{formatPresentationMoney(12345.67, draft)}</p><p className="mt-2 text-xs text-muted-foreground">Business dates, invoice values and stored currency remain unchanged. <span>My landing page takes precedence over the everyone default.</span></p></div>
    <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-5"><Button type="submit" disabled={disabled || !dirty}><Save className="h-4 w-4" />{busy ? 'Saving…' : 'Save changes'}</Button><Button type="button" variant="outline" disabled={disabled} onClick={() => setDraft(defaultGeneral)}><RotateCcw className="h-4 w-4" />Reset to default</Button>{dirty && <Button type="button" variant="ghost" disabled={busy} onClick={() => setDraft(preferences.general)}>Cancel</Button>}</div>
  </form>;
}