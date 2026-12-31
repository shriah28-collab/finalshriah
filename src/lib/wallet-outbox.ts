// Employee Wallet outbox: an entry and its receipt photo are saved on this phone first,
// then sent in the background. It is removed from the phone only after the server accepts it.
import { createDirectClient } from "@/integrations/supabase/client";
import { isNetworkError } from "@/lib/offline-queue";

export type OutboxItem = {
  /** Also the id of a new wallet row, so sending twice can never create two entries. */
  id: string;
  ownerId: string;
  createdAt: number;
  editing: boolean;
  /** Row id being edited (editing only). */
  rowId?: string;
  payload: Record<string, unknown> & { amount: number; kind: string; txn_date: string };
  photo?: Blob;
  status: "pending" | "failed";
  error?: string;
};

export type OutboxStore = {
  put(item: OutboxItem): Promise<void>;
  all(): Promise<OutboxItem[]>;
  remove(id: string): Promise<void>;
};

export type OutboxSender = {
  /** Uploads the photo and returns its URL. An already uploaded photo counts as success. */
  upload(item: OutboxItem): Promise<string>;
  save(item: OutboxItem, attachmentUrl: string | null): Promise<void>;
};

const req = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });

export function createOutboxStore(): OutboxStore {
  let db: Promise<IDBDatabase> | null = null;
  const open = () => db ??= new Promise<IDBDatabase>((ok, no) => {
    const r = indexedDB.open("shriah-wallet-outbox", 1);
    r.onupgradeneeded = () => { r.result.createObjectStore("items", { keyPath: "id" }); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => { db = null; no(r.error); };
  });
  // Writes resolve on commit, so "saved on this phone" is true before the form closes.
  const write = async (fn: (s: IDBObjectStore) => void) => {
    const tx = (await open()).transaction("items", "readwrite");
    fn(tx.objectStore("items"));
    await new Promise<void>((ok, no) => { tx.oncomplete = () => ok(); tx.onerror = tx.onabort = () => no(tx.error); });
  };
  return {
    put: (item) => write((s) => { s.put(item); }),
    async all() {
      const rows = await req((await open()).transaction("items").objectStore("items").getAll()) as OutboxItem[];
      return rows.sort((a, b) => a.createdAt - b.createdAt);
    },
    remove: (id) => write((s) => { s.delete(id); }),
  };
}

let direct: ReturnType<typeof createDirectClient> | null = null;
const server = () => (direct ??= createDirectClient());

export const supabaseSender: OutboxSender = {
  async upload(item) {
    const path = `${item.ownerId}/employee-expenses/${item.id}.jpg`;
    const bucket = server().storage.from("attachments");
    const up = await bucket.upload(path, item.photo!, { contentType: "image/jpeg", upsert: false });
    if (up.error && !/already exists|duplicate/i.test(up.error.message)) throw up.error;
    return bucket.getPublicUrl(path).data.publicUrl;
  },
  async save(item, url) {
    const table = (server() as any).from("employee_expenses");
    const payload = url ? { ...item.payload, attachment_url: url } : item.payload;
    const { error } = item.editing
      ? await table.update(payload).eq("id", item.rowId)
      : await table.insert({ ...payload, id: item.id, created_by: item.ownerId, user_id: item.ownerId });
    // 23505 on a new row: an earlier try already reached the server.
    if (error && !(!item.editing && error.code === "23505")) throw error;
  },
};

/** True for failures that will go away by themselves (no internet, server busy, expired login). */
export function isTemporary(e: any): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (isNetworkError(e) || isNetworkError(e?.originalError)) return true;
  if (/failed to fetch|networkerror|load failed|fetch failed|timeout|jwt expired/i.test(String(e?.message ?? ""))) return true;
  const status = Number(e?.status ?? e?.statusCode);
  return status >= 500 || status === 429 || status === 401;
}

export type OutboxResult = { sent: OutboxItem[]; failed: OutboxItem[] };

/** Sends this user's entries oldest first. A temporary failure stops the run, so order is kept. */
export async function sendPending(store: OutboxStore, sender: OutboxSender, ownerId: string): Promise<OutboxResult> {
  const result: OutboxResult = { sent: [], failed: [] };
  for (const item of await store.all()) {
    if (item.ownerId !== ownerId || item.status !== "pending") continue;
    try {
      const url = item.photo ? await sender.upload(item) : null;
      await sender.save(item, url);
      await store.remove(item.id);
      result.sent.push(item);
    } catch (e: any) {
      if (isTemporary(e)) break;
      const failed: OutboxItem = { ...item, status: "failed", error: e?.message ?? "Failed to save" };
      await store.put(failed);
      result.failed.push(failed);
    }
  }
  return result;
}

/* ---------------- app state ---------------- */

let store: OutboxStore | null = null;
const getStore = () => (store ??= createOutboxStore());
let items: OutboxItem[] = [];
let owner: string | null = null;
let running: Promise<void> | null = null;
let again = false;
const listeners = new Set<() => void>();
let onSent: ((r: OutboxResult) => void) | null = null;

export const subscribeOutbox = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getOutbox = () => items;
export const setOnSent = (fn: typeof onSent) => { onSent = fn; };

async function refresh() {
  const id = owner;
  const all = id && typeof indexedDB !== "undefined" ? await getStore().all() : [];
  if (id !== owner) return;
  items = all.filter((i) => i.ownerId === id);
  listeners.forEach((l) => l());
}

export function setOutboxOwner(id: string | null) {
  owner = id;
  items = [];
  listeners.forEach((l) => l());
  if (id) void flushOutbox();
}

/** Safe to call at any time; only one run at a time. */
export function flushOutbox(): Promise<void> {
  if (running) { again = true; return running; }
  running = (async () => {
    do {
      again = false;
      await refresh();
      const id = owner;
      if (!id || !items.some((i) => i.status === "pending")) continue;
      const result = await sendPending(getStore(), supabaseSender, id);
      await refresh();
      if (result.sent.length || result.failed.length) onSent?.(result);
    } while (again);
  })().catch(() => {}).finally(() => { running = null; });
  return running;
}

/** Resolves once the entry is stored on the phone; sending continues in the background. */
export async function addToOutbox(item: OutboxItem): Promise<void> {
  await getStore().put(item);
  await refresh().catch(() => {});
  void flushOutbox();
}

export async function retryOutbox(id: string) {
  const item = items.find((i) => i.id === id);
  if (!item) return;
  await getStore().put({ ...item, status: "pending", error: undefined });
  await flushOutbox();
}

export async function discardOutbox(id: string) {
  await getStore().remove(id);
  await refresh();
}
