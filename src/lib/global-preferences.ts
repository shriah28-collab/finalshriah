import { z } from 'zod';

export const generalSchema = z.object({
  displayName: z.string().trim().min(1).max(60).default('ShRiAh'),
  language: z.enum(['en', 'bn', 'ar']).default('en'),
  timezone: z.string().refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } }, 'Invalid timezone').default('Asia/Riyadh'),
  dateFormat: z.enum(['dd/MM/yyyy', 'MM/dd/yyyy', 'yyyy-MM-dd']).default('dd/MM/yyyy'),
  timeFormat: z.enum(['12', '24']).default('12'),
  numberLocale: z.enum(['en-GB', 'en-US', 'ar-SA', 'bn-BD']).default('en-GB'),
  currencyDisplay: z.enum(['code', 'symbol']).default('code'),
  landingPage: z.string().regex(/^[a-z][a-z-]*$/).default('summary'),
});
export const appearanceSchema = z.object({
  mode: z.enum(['light', 'dark', 'system']).default('light'),
  compact: z.boolean().default(false),
  sidebarCollapsed: z.boolean().default(false),
  tableDensity: z.enum(['compact', 'comfortable']).default('comfortable'),
  pageSize: z.union([z.literal(10), z.literal(25), z.literal(50), z.literal(100)]).default(25),
  fontSize: z.enum(['small', 'standard', 'large']).default('standard'),
  motion: z.enum(['off', 'subtle', 'full']).default('full'),
  ui: z.enum(['classic', 'new']).default('classic'),
  palette: z.enum(['default', 'plum', 'sage', 'ocean', 'terracotta', 'slate', 'rose']).default('default'),
});
export const notificationSchema = z.object({
  enabled: z.boolean().default(true), push: z.boolean().default(true),
  transaction: z.boolean().default(true), security: z.boolean().default(true),
  backup: z.boolean().default(true), system: z.boolean().default(true),
});
export const userPreferenceSchema = z.object({
  appearance: appearanceSchema.default(() => appearanceSchema.parse({})),
  notifications: notificationSchema.default(() => notificationSchema.parse({})),
  offline: z.boolean().default(false),
  language: z.enum(['en', 'bn', 'ar']).nullable().default(null),
});
export type GeneralPreferences = z.infer<typeof generalSchema>;
export type AppearancePreferences = z.infer<typeof appearanceSchema>;
export type UserPreferences = z.infer<typeof userPreferenceSchema>;
export const defaultGeneral = generalSchema.parse({});
export const defaultUserPreferences = userPreferenceSchema.parse({});

export function permittedLanding(userPage: string | null, globalPage: string, allowed: readonly string[]): string | null {
  if (userPage && allowed.includes(userPage)) return `/${userPage}`;
  return allowed.includes(globalPage) ? `/${globalPage}` : null;
}

export function formatPresentationDate(value: string, preferences: GeneralPreferences): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '—';
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: preferences.timezone, day: '2-digit', month: '2-digit', year: 'numeric' }).formatToParts(date);
  const part = (key: string) => parts.find(p => p.type === key)?.value ?? '';
  const d = part('day'), m = part('month'), y = part('year');
  const formatted = preferences.dateFormat === 'yyyy-MM-dd' ? `${y}-${m}-${d}` : preferences.dateFormat === 'MM/dd/yyyy' ? `${m}/${d}/${y}` : `${d}/${m}/${y}`;
  return `${formatted}, ${new Intl.DateTimeFormat(preferences.numberLocale, { timeZone: preferences.timezone, hour: '2-digit', minute: '2-digit', hour12: preferences.timeFormat === '12' }).format(date)}`;
}

export function formatPresentationMoney(value: number, preferences: GeneralPreferences) {
  return new Intl.NumberFormat(preferences.numberLocale, { style: 'currency', currency: 'SAR', currencyDisplay: preferences.currencyDisplay, minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value);
}