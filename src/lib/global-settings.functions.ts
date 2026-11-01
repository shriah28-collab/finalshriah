import { createServerFn } from '@tanstack/react-start';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { generalSchema, userPreferenceSchema } from './global-preferences';
import { ALL_PAGES } from './page-access';

export const getGlobalPreferences = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const [global, own] = await Promise.all([
    context.supabase.from('app_settings').select('presentation_preferences').eq('id', 1).maybeSingle(),
    context.supabase.from('app_user_preferences').select('preferences').eq('user_id', context.userId).maybeSingle(),
  ]);
  if (global.error || own.error) throw new Error('Preferences could not be loaded');
  return { general: generalSchema.parse(global.data?.presentation_preferences ?? {}), user: userPreferenceSchema.parse(own.data?.preferences ?? {}) };
});

export const saveGeneralPreferences = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => generalSchema.parse(input)).handler(async ({ context, data }) => {
    if (!ALL_PAGES.some(page => page.key === data.landingPage)) throw new Error('Unknown landing page');
    const { data: admin, error } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'admin' });
    const { data: superAdmin, error: superError } = await context.supabase.rpc('has_role', { _user_id: context.userId, _role: 'super_admin' });
    if (error || superError || (!admin && !superAdmin)) throw new Error('Only administrators can change global settings');
    const ensured = await context.supabase.rpc('ensure_app_settings');
    if (ensured.error) throw new Error('Settings could not be initialized');
    const saved = await context.supabase.from('app_settings').update({ presentation_preferences: data }).eq('id', 1).select('presentation_preferences').single();
    if (saved.error || !saved.data) throw new Error('Settings were not saved');
    return generalSchema.parse(saved.data.presentation_preferences);
  });

export const saveUserPreferences = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth])
  .inputValidator((input: unknown) => userPreferenceSchema.parse(input)).handler(async ({ context, data }) => {
    const saved = await context.supabase.from('app_user_preferences').upsert({ user_id: context.userId, preferences: data }, { onConflict: 'user_id' }).select('preferences').single();
    if (saved.error || !saved.data) throw new Error('Preferences were not saved');
    return userPreferenceSchema.parse(saved.data.preferences);
  });

export const getSystemDiagnostics = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const checkedAt = new Date().toISOString();
  const auth = await context.supabase.auth.getUser();
  const database = await context.supabase.from('app_settings').select('id').eq('id', 1).maybeSingle();
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  const admin = !roles.error && roles.data?.some(r => r.role === 'admin' || r.role === 'super_admin');
  const tokens = await context.supabase.from('notification_tokens').select('id', { count: 'exact', head: true }).eq('user_id', context.userId);
  const email = admin ? await context.supabase.from('notification_email_log').select('status,sent_at').order('sent_at', { ascending: false }).limit(5) : null;
  return {
    checkedAt,
    database: { status: database.error || !database.data ? 'critical' : 'healthy', detail: database.error ? 'Settings read failed' : 'Settings read confirmed' },
    authentication: { status: auth.error || auth.data.user?.id !== context.userId ? 'critical' : 'healthy', detail: 'Current session validation' },
    push: { status: tokens.error ? 'unavailable' : tokens.count ? 'healthy' : 'warning', detail: tokens.error ? 'Device registration could not be read' : `${tokens.count ?? 0} registered devices; delivery not verified` },
    email: { status: !admin || email?.error ? 'unavailable' : email?.data?.some(r => r.status === 'failed') ? 'warning' : email?.data?.length ? 'healthy' : 'unavailable', detail: !admin ? 'Administrator access required' : email?.data?.length ? 'Recent delivery log checked' : 'No recent delivery evidence' },
    storage: { status: 'unavailable', detail: 'Total storage usage is available in Lovable Cloud, not this diagnostic' },
    backup: { status: 'unavailable', detail: 'Daily snapshot inventory is platform-managed; not verified here' },
    jobs: { status: 'unavailable', detail: 'No supported background-job diagnostic connected' },
  };
});

export const getSettingsAudit = createServerFn({ method: 'POST' }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const roles = await context.supabase.from('user_roles').select('role').eq('user_id', context.userId);
  if (roles.error || !roles.data?.some(role => role.role === 'admin' || role.role === 'super_admin')) throw new Error('Administrator access required to read operation history');
  const { data, error } = await context.supabase.from('app_operation_audit').select('id,module,action,status,created_at,user_id,details').order('created_at', { ascending: false }).limit(100);
  if (error) throw new Error('Operation history could not be read');
  const profiles = await context.supabase.from('profiles').select('id,full_name').in('id', [...new Set((data ?? []).map(row => row.user_id))]);
  const names = new Map((profiles.data ?? []).map(profile => [profile.id, profile.full_name]));
  return (data ?? []).map(row => ({ ...row, userName: names.get(row.user_id) || row.user_id }));
});