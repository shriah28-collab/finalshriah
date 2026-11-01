export function isOfflinePreview(hostname: string, framed: boolean, production: boolean, disabled: boolean) {
  const host = hostname.toLowerCase();
  if (!production || framed || disabled) return true;
  if (['lovableproject.com', 'lovableproject-dev.com', 'beta.lovable.dev'].some(domain => host === domain || host.endsWith(`.${domain}`))) return true;
  if (/\.(lovable\.app|gpt-eng\.com|gptengineer\.run)$/.test(host)) {
    const label = host.split('.')[0];
    return /^(?:id-preview|preview)(?:-[a-z0-9]+)?--.+$/.test(label) || /^project--.+-dev$/.test(label);
  }
  return false;
}

export async function configureOffline(enabled: boolean) {
  if (!('serviceWorker' in navigator)) return;
  const refused = isOfflinePreview(window.location.hostname, window.self !== window.top, import.meta.env.PROD, new URLSearchParams(location.search).get('sw') === 'off');
  const registrations = await navigator.serviceWorker.getRegistrations();
  const owned = registrations.filter(registration => [registration.active, registration.waiting, registration.installing].some(worker => worker && new URL(worker.scriptURL).pathname === '/sw.js'));
  if (!enabled || refused) {
    await Promise.all(owned.map(registration => registration.unregister()));
    if ('caches' in window) {
      const names = await caches.keys();
      await Promise.all(names.filter(name => name.startsWith('shriah-offline-') || (name.startsWith('shriah-offline') && name.endsWith(`${location.origin}/offline/`))).map(name => caches.delete(name)));
    }
    return;
  }
  // Messaging retains its existing root scope. Only the public, non-sensitive
  // offline workspace is controlled by this app-shell worker.
  await navigator.serviceWorker.register('/sw.js', { scope: '/offline/' });
}

export async function offlineStatus() {
  const estimate = await navigator.storage?.estimate();
  const registrations = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistrations() : [];
  const registration = registrations.find(reg => reg.active && new URL(reg.active.scriptURL).pathname === '/sw.js');
  return { online: navigator.onLine, installed: !!registration, usage: estimate?.usage ?? null, quota: estimate?.quota ?? null };
}