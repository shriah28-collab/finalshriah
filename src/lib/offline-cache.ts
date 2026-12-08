/**
 * Keeps a copy of the app's loaded data (shops, products, customers, lists ...) on the device so the
 * app can still be opened and used when the phone starts without internet. The copy is only read back
 * when the app starts offline; when online the live data always wins. It is removed on sign-out.
 */
import type { QueryClient } from "@tanstack/react-query";

const DB = "shriah-offline";
const MAX_ENTRY_BYTES = 600_000;
const MAX_TOTAL_BYTES = 4_000_000;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "seq", autoIncrement: true });
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
const req = <T,>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

type Saved = { savedAt: number; entries: { key: unknown[]; json: string }[] };

export async function saveQueryCache(qc: QueryClient, userId: string) {
  if (typeof indexedDB === "undefined") return;
  const entries: Saved["entries"] = [];
  let total = 0;
  for (const q of qc.getQueryCache().getAll()) {
    if (q.state.status !== "success" || q.state.data === undefined) continue;
    if (typeof q.queryKey[0] !== "string") continue;
    let json: string;
    try { json = JSON.stringify(q.state.data); } catch { continue; }
    if (json.length > MAX_ENTRY_BYTES || total + json.length > MAX_TOTAL_BYTES) continue;
    total += json.length;
    entries.push({ key: q.queryKey as unknown[], json });
  }
  const db = await open();
  await req(db.transaction("cache", "readwrite").objectStore("cache").put({ savedAt: Date.now(), entries } satisfies Saved, `qc:${userId}`));
}

export async function restoreQueryCache(qc: QueryClient, userId: string): Promise<number> {
  if (typeof indexedDB === "undefined") return 0;
  const db = await open();
  const saved = (await req(db.transaction("cache", "readonly").objectStore("cache").get(`qc:${userId}`))) as Saved | undefined;
  if (!saved) return 0;
  let n = 0;
  for (const e of saved.entries) {
    if (qc.getQueryData(e.key) !== undefined) continue;
    try { qc.setQueryData(e.key, JSON.parse(e.json)); } catch { continue; }
    n++;
  }
  return n;
}

export async function clearQueryCache() {
  if (typeof indexedDB === "undefined") return;
  const db = await open();
  await req(db.transaction("cache", "readwrite").objectStore("cache").clear());
}

/** Saves a fresh copy in the background, well after the data last changed (online only). Never while the app is busy. */
export function startQueryCachePersistence(qc: QueryClient, userId: string): () => void {
  let active = true;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const unsub = qc.getQueryCache().subscribe((event) => {
    // Only react when a request actually brought new data, not on every internal change.
    if (event.type !== "updated" || event.action.type !== "success") return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(() => {
      const run = () => { if (active) void saveQueryCache(qc, userId).catch(() => {}); };
      const ric = (window as any).requestIdleCallback as undefined | ((cb: () => void, o?: { timeout: number }) => void);
      if (ric) ric(run, { timeout: 10_000 }); else run();
    }, 30_000);
  });
  return () => { active = false; unsub(); if (timer) clearTimeout(timer); };
}
