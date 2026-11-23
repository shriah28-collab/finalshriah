// After every deploy the hashed JS file names change. A tab that was opened before the deploy
// then asks for a file that no longer exists ("Failed to fetch dynamically imported module").
// Reloading once fetches the new version. The sessionStorage guard prevents a reload loop.
const KEY = "chunk-reload-at";

export function isChunkLoadError(err: unknown): boolean {
  const msg = String((err as any)?.message ?? err ?? "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Loading chunk [\w-]+ failed|Unable to preload CSS/i.test(msg);
}

/** Reloads the page once (per 30 s). Returns true if a reload was started. */
export function reloadOnceForNewVersion(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const last = Number(sessionStorage.getItem(KEY) ?? 0);
    if (Date.now() - last < 30_000) return false;
    sessionStorage.setItem(KEY, String(Date.now()));
  } catch { /* storage blocked: still try once */ }
  window.location.reload();
  return true;
}
