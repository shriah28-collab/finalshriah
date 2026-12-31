// Employee Wallet outbox: Save closes the form at once and the entry is sent in the background.
// Waiting entries live in memory only: private wallet data must not get another copy on the device.
// Without internet the normal Supabase client hands the request to the app's existing offline queue.
import { supabase } from "@/integrations/supabase/client";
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
  /** What the server answered, kept whole so permission errors can be explained. */
  error?: unknown;
};

export type OutboxStore = {
  put(item: OutboxItem): Promise<void>;
  all(): Promise<OutboxItem[]>;
  remove(id: string): Promise<void>;
};

export type OutboxSender = {
  /** The account signed in right now; requests are sent with this account's token. */
  currentUser(): Promise<string | null>;
  /** Uploads the photo and returns its URL. An already uploaded photo counts as success. */
  upload(item: OutboxItem): Promise<string>;
  save(item: OutboxItem, attachmentUrl: string | null): Promise<void>;
};

export function createOutboxStore(): OutboxStore {
  const rows = new Map<string, OutboxItem>();
  // Closing the page would lose entries that are still waiting, so the browser asks first.
  const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
  const guard = () => {
    if (typeof window === "undefined") return;
    if (rows.size) window.addEventListener("beforeunload", warn);
    else window.removeEventListener("beforeunload", warn);
  };
  return {
    async put(item) { rows.set(item.id, item); guard(); },
    async all() { return [...rows.values()].sort((a, b) => a.createdAt - b.createdAt); },
    async remove(id) { rows.delete(id); guard(); },
  };
}

export const supabaseSender: OutboxSender = {
  async currentUser() {
    return (await supabase.auth.getSession()).data.session?.user.id ?? null;
  },
  async upload(item) {
    const path = `${item.ownerId}/employee-expenses/${item.id}.jpg`;
    const bucket = supabase.storage.from("attachments");
    const up = await bucket.upload(path, item.photo!, { contentType: "image/jpeg", upsert: false });
    if (up.error && !/already exists|duplicate/i.test(up.error.message)) throw up.error;
    return bucket.getPublicUrl(path).data.publicUrl;
  },
  async save(item, url) {
    const table = (supabase as any).from("employee_expenses");
    const payload = url ? { ...item.payload, attachment_url: url } : item.payload;
    if (item.editing) {
      const { data, error } = await table.update(payload).eq("id", item.rowId).select("id");
      if (error) throw error;
      // RLS hides a row instead of failing, so "no row changed" means the edit was refused.
      if (!data?.length) throw new Error("Permission denied: this entry could not be changed");
      return;
    }
    const { error } = await table.insert({ ...payload, id: item.id, created_by: item.ownerId, user_id: item.ownerId });
    // 23505 on a new row: an earlier try already reached the server.
    if (error && error.code !== "23505") throw error;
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
      // The account can change while the queue runs: check before every request.
      if (await sender.currentUser() !== ownerId) break;
      const url = item.photo ? await sender.upload(item) : null;
      if (url && await sender.currentUser() !== ownerId) break;
      await sender.save(item, url);
      await store.remove(item.id);
      result.sent.push(item);
    } catch (e: any) {
      if (isTemporary(e)) break;
      const failed: OutboxItem = { ...item, status: "failed", error: e };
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
  const all = id ? await getStore().all() : [];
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
      if (id === owner && (result.sent.length || result.failed.length)) onSent?.(result);
    } while (again);
  })().catch(() => {}).finally(() => { running = null; });
  return running;
}

/** Resolves at once; sending continues in the background while the app is open. */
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
