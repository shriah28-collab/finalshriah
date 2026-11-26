/**
 * Remembers the few things the app needs before it can show anything (my roles, page access, my
 * preferences) so the next start opens instantly. The saved copy is only a head start: the app
 * fetches the live copy right away and replaces it. The server still enforces every permission.
 */
const key = (name: string, uid: string) => `erp_boot_${name}:${uid}`;

export function readBoot<T>(name: string, uid: string | undefined): T | undefined {
  if (!uid || typeof window === 'undefined') return undefined;
  try { const raw = window.localStorage.getItem(key(name, uid)); return raw ? (JSON.parse(raw) as T) : undefined; } catch { return undefined; }
}

export function writeBoot(name: string, uid: string | undefined, value: unknown) {
  if (!uid || typeof window === 'undefined') return;
  try { window.localStorage.setItem(key(name, uid), JSON.stringify(value)); } catch { /* storage full or blocked: just skip */ }
}

export function clearBoot(uid: string | undefined) {
  if (!uid || typeof window === 'undefined') return;
  try { for (const n of ['access', 'rba', 'prefs']) window.localStorage.removeItem(key(n, uid)); } catch { /* ignore */ }
}
