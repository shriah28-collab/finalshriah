/**
 * Offline entry queue.
 *
 * When the phone has no internet, writes (insert / edit) to a fixed list of tables and uploads to the
 * "attachments" bucket are saved on the device (IndexedDB) and answered with a normal-looking success
 * response, so every existing form keeps working. When the internet returns the saved requests are sent
 * to the server in the original order. Online behaviour is unchanged: requests go straight through and are
 * only queued if the network call itself fails.
 *
 * Safety rules:
 *  - Only the tables in OFFLINE_TABLES (shop entries, wholesale sales/payments/expenses, employee expenses, Price Compare).
 *  - Inserts get a client generated `id` before the first attempt, so a replay can never create a duplicate
 *    (conflicts are retained for review, not treated as success).
 *  - Items the server rejects (permission, validation, stock rules) are kept as "failed" with the server
 *    message and shown to the user; nothing is silently dropped.
 */

export const OFFLINE_TABLES = new Set([
  "shop_entries",
  "entry_warning_log",
  "shop_sales",
  "pos_payments",
  "pos_customers",
  "wholesale_expenses",
  "employee_expenses",
  "employee_entries",
  "price_compare_products",
  "price_compare_records",
]);
export const OFFLINE_BUCKETS = new Set(["attachments", "shop-product-images"]);

const TABLE_LABEL: Record<string, string> = {
  shop_entries: "Shop entry",
  entry_warning_log: "Entry warning",
  shop_sales: "Wholesale sale",
  pos_payments: "Customer payment",
  pos_customers: "Customer",
  wholesale_expenses: "Wholesale expense",
  employee_expenses: "Employee expense",
  employee_entries: "Employee entry",
  price_compare_products: "Price Compare product",
  price_compare_records: "Price Compare price",
};

export type QueuedItem = {
  seq?: number;
  /** Owner derived from the original authenticated request, never the replay session. */
  ownerId?: string;
  createdAt: number;
  kind: "rest" | "storage";
  method: string;
  url: string;
  headers: Record<string, string>;
  /** JSON text for REST requests. */
  body?: string;
  /** Multipart fields for storage uploads (File/Blob values are kept as-is). */
  form?: [string, string | Blob][];
  /** Raw upload body for storage uploads that are not multipart. */
  raw?: Blob;
  label: string;
  summary: string;
  status: "pending" | "failed";
  error?: string;
  attempts: number;
};

export type Classified = { kind: "rest"; table: string } | { kind: "storage"; bucket: string } | null;

export function classify(rawUrl: string, method: string, supabaseUrl: string): Classified {
  let u: URL;
  try { u = new URL(rawUrl); } catch { return null; }
  let base: URL;
  try { base = new URL(supabaseUrl); } catch { return null; }
  if (u.origin !== base.origin) return null;
  const m = method.toUpperCase();
  const rest = /^\/rest\/v1\/([a-z0-9_]+)$/.exec(u.pathname);
  if (rest && OFFLINE_TABLES.has(rest[1]) && (m === "POST" || m === "PATCH")) return { kind: "rest", table: rest[1] };
  const st = /^\/storage\/v1\/object\/([a-z0-9_-]+)\/.+/.exec(u.pathname);
  if (st && OFFLINE_BUCKETS.has(st[1]) && (m === "POST" || m === "PUT")) return { kind: "storage", bucket: st[1] };
  return null;
}

export function isNetworkError(e: unknown): boolean {
  if (!e || typeof e !== "object") return false;
  const err = e as { name?: string; message?: string };
  if (err.name === "AbortError") return false;
  return err.name === "TypeError" || /failed to fetch|network|load failed|fetch failed/i.test(err.message ?? "");
}

/* ------------------------------------------------------------------ storage backends */

export interface QueueStore {
  add(item: QueuedItem): Promise<number>;
  all(): Promise<QueuedItem[]>;
  update(seq: number, patch: Partial<QueuedItem>): Promise<void>;
  remove(seq: number): Promise<void>;
}

export function createMemoryStore(): QueueStore {
  let n = 0;
  const m = new Map<number, QueuedItem>();
  return {
    async add(item) { const seq = ++n; m.set(seq, { ...item, seq }); return seq; },
    async all() { return [...m.values()].sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)); },
    async update(seq, patch) { const cur = m.get(seq); if (cur) m.set(seq, { ...cur, ...patch }); },
    async remove(seq) { m.delete(seq); },
  };
}

function idb<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => { req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error); });
}

export function createIndexedDbStore(dbName = "shriah-offline"): QueueStore {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = () => dbp ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => {
      const db = r.result;
      if (!db.objectStoreNames.contains("queue")) db.createObjectStore("queue", { keyPath: "seq", autoIncrement: true });
      if (!db.objectStoreNames.contains("cache")) db.createObjectStore("cache");
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const store = async (mode: IDBTransactionMode) => (await open()).transaction("queue", mode).objectStore("queue");
  return {
    async add(item) { const { seq: _s, ...rest } = item; return Number(await idb((await store("readwrite")).add(rest))); },
    async all() { return ((await idb((await store("readonly")).getAll())) as QueuedItem[]).sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0)); },
    async update(seq, patch) {
      const s = await store("readwrite");
      const cur = (await idb(s.get(seq))) as QueuedItem | undefined;
      if (cur) await idb(s.put({ ...cur, ...patch, seq }));
    },
    async remove(seq) { await idb((await store("readwrite")).delete(seq)); },
  };
}

/* ------------------------------------------------------------------ observable state */

export type QueueState = { pending: number; failed: number; flushing: boolean; items: QueuedItem[]; legacy?: number };
const EMPTY: QueueState = { pending: 0, failed: 0, flushing: false, items: [] };
let state: QueueState = EMPTY;
let activeOwner: string | null = null;
export function setQueueOwner(owner: string | null) {
  if (owner === activeOwner) return;
  activeOwner = owner;
  state = EMPTY;
  emit();
  void refreshState().catch(() => {});
}
let storeImpl: QueueStore | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function subscribeQueue(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function getQueueState(): QueueState { return state; }

function getStore(): QueueStore | null {
  if (storeImpl) return storeImpl;
  if (typeof indexedDB === "undefined") return null;
  storeImpl = createIndexedDbStore();
  return storeImpl;
}
/** For tests. */
export function __setStore(s: QueueStore | null) { storeImpl = s; state = EMPTY; }

export async function refreshState(flushing = state.flushing) {
  const s = getStore();
  if (!s) return;
  const owner = activeOwner;
  const all = await s.all();
  if (owner !== activeOwner) return;
  const items = owner ? all.filter(i => i.ownerId === owner) : [];
  state = { items, legacy: owner ? all.filter(i => !i.ownerId).length : 0, pending: items.filter((i) => i.status === "pending").length, failed: items.filter((i) => i.status === "failed").length, flushing };
  emit();
}

/* ------------------------------------------------------------------ building queued items */

function uuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    return (c === "x" ? r : (r & 0x3) | 0x8).toString(16);
  });
}

function pickHeaders(h: Headers): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ["content-type", "prefer", "accept", "accept-profile", "content-profile", "x-upsert", "cache-control"]) {
    const v = h.get(k);
    if (v) out[k] = v;
  }
  return out;
}

function summarize(table: string, body: any): string {
  const row = Array.isArray(body) ? body[0] : body;
  if (!row || typeof row !== "object") return "";
  const amount = row.pos_sale || row.cash_sale || row.purchase_amount || row.expense_amount || row.withdraw_amount || row.amount || row.total_amount || row.net_amount;
  const bits = [row.txn_date || row.entry_date || row.expense_date || row.date, row.entry_type, amount ? `SAR ${amount}` : null, row.notes && String(row.notes).slice(0, 40)].filter(Boolean);
  return bits.join(" · ");
}

export type Prepared = { init: RequestInit; cls: NonNullable<Classified>; table?: string };

/** Adds client ids to inserts so a retry can never create duplicates. */
export function prepareRequest(url: string, init: RequestInit | undefined, supabaseUrl: string): Prepared | null {
  const method = (init?.method ?? "GET").toUpperCase();
  const cls = classify(url, method, supabaseUrl);
  if (!cls) return null;
  if (cls.kind === "rest" && method === "POST" && typeof init?.body === "string") {
    try {
      const parsed = JSON.parse(init.body);
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      if (rows.every((r) => r && typeof r === "object")) {
        const withIds = rows.map((r) => (r.id ? r : { ...r, id: uuid() }));
        return { cls, init: { ...init, body: JSON.stringify(Array.isArray(parsed) ? withIds : withIds[0]) }, table: cls.table };
      }
    } catch { /* leave body untouched */ }
  }
  return { cls, init: init ?? {}, table: cls.kind === "rest" ? cls.table : undefined };
}

export function tokenOwner(token: string): string | null {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const claims = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/')));
    return typeof claims.sub === 'string' && claims.sub ? claims.sub : null;
  } catch { return null; }
}

async function toItem(url: string, p: Prepared): Promise<QueuedItem> {
  const requestHeaders = new Headers(p.init.headers);
  const ownerId = tokenOwner((requestHeaders.get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
  if (!ownerId) throw new Error('Cannot save an offline entry without a signed-in account.');
  const headers = pickHeaders(requestHeaders);
  const base = { ownerId, createdAt: Date.now(), url, headers, method: (p.init.method ?? "POST").toUpperCase(), status: "pending" as const, attempts: 0 };
  if (p.cls.kind === "rest") {
    let body: any = null;
    try { body = JSON.parse(String(p.init.body ?? "null")); } catch { /* ignore */ }
    const verb = base.method === "POST" ? "New" : "Edit";
    return { ...base, kind: "rest", body: typeof p.init.body === "string" ? p.init.body : undefined, label: `${verb} · ${TABLE_LABEL[p.cls.table] ?? p.cls.table}`, summary: summarize(p.cls.table, body) };
  }
  const name = decodeURIComponent(new URL(url).pathname.split("/").pop() ?? "file");
  const item: QueuedItem = { ...base, kind: "storage", label: "Attachment upload", summary: name };
  const b = p.init.body;
  if (typeof FormData !== "undefined" && b instanceof FormData) {
    const entries: [string, string | Blob][] = [];
    b.forEach((v, k) => entries.push([k, v as string | Blob]));
    item.form = entries;
  } else if (typeof Blob !== "undefined" && b instanceof Blob) {
    item.raw = b;
  } else if (b instanceof ArrayBuffer || ArrayBuffer.isView(b as any)) {
    item.raw = new Blob([b as BlobPart], { type: headers["content-type"] });
  }
  return item;
}

/** A normal-looking success answer for a request that was only saved on the device. */
export function syntheticResponse(item: QueuedItem): Response {
  const common = { "x-offline-queued": "1" };
  if (item.kind === "storage") {
    const path = new URL(item.url).pathname.replace(/^\/storage\/v1\/object\//, "");
    return new Response(JSON.stringify({ Id: uuid(), Key: decodeURIComponent(path) }), { status: 200, headers: { "content-type": "application/json", ...common } });
  }
  const wantsRows = /return=representation/i.test(item.headers.prefer ?? "");
  const single = /vnd\.pgrst\.object/i.test(item.headers.accept ?? "");
  const now = new Date().toISOString();
  let parsed: any = null;
  try { parsed = JSON.parse(item.body ?? "null"); } catch { /* ignore */ }
  if (item.method === "POST") {
    if (!wantsRows) return new Response(null, { status: 201, headers: common });
    const rows = (Array.isArray(parsed) ? parsed : [parsed]).map((r) => ({ created_at: now, updated_at: now, is_deleted: false, ...r }));
    return new Response(JSON.stringify(single ? rows[0] : rows), { status: 201, headers: { "content-type": "application/json", ...common } });
  }
  // PATCH
  if (!wantsRows) return new Response(null, { status: 204, headers: common });
  const idMatch = /^eq\.(.+)$/.exec(new URL(item.url).searchParams.get("id") ?? "");
  const row = { ...(idMatch ? { id: idMatch[1] } : {}), ...(parsed ?? {}), updated_at: now };
  return new Response(JSON.stringify(single ? row : [row]), { status: 200, headers: { "content-type": "application/json", ...common } });
}

/* ------------------------------------------------------------------ fetch wrapper */

let queuedHandler: ((item: QueuedItem) => void) | null = null;
/** The app registers one handler that tells the user an entry was saved on the device. */
export function setOnQueued(fn: ((item: QueuedItem) => void) | null) { queuedHandler = fn; }

export type QueueingFetchOptions = {
  supabaseUrl: string;
  onQueued?: (item: QueuedItem) => void;
  isOffline?: () => boolean;
};

export function createQueueingFetch(base: typeof fetch, opts: QueueingFetchOptions): typeof fetch {
  const offlineNow = opts.isOffline ?? (() => typeof navigator !== "undefined" && navigator.onLine === false);
  return async (input, init) => {
    if (typeof window === "undefined" || typeof input === "object" && !(input instanceof URL) && "method" in input) return base(input, init);
    const url = typeof input === "string" ? input : input.toString();
    const prepared = prepareRequest(url, init, opts.supabaseUrl);
    const store = prepared ? getStore() : null;
    if (!prepared || !store) return base(input, init);

    const queue = async () => {
      const item = await toItem(url, prepared);
      item.seq = await store.add(item);
      void refreshState();
      opts.onQueued?.(item);
      queuedHandler?.(item);
      return syntheticResponse(item);
    };

    // While older entries are still waiting, new ones join the line so the order (insert before edit) is kept.
    const owner = tokenOwner((new Headers(prepared.init.headers).get('authorization') ?? '').replace(/^Bearer\s+/i, ''));
    if (offlineNow() || (owner && (await store.all()).some(i => i.ownerId === owner && i.status === 'pending'))) return queue();
    try {
      return await base(input, prepared.init);
    } catch (e) {
      if (isNetworkError(e)) return queue();
      throw e;
    }
  };
}

/* ------------------------------------------------------------------ replay */

export type FlushDeps = {
  base: typeof fetch;
  getToken: () => Promise<string | null>;
  apiKey: string;
  onSynced?: (sent: number) => void;
};

let flushing = false;

function rebuild(item: QueuedItem, token: string, apiKey: string): RequestInit {
  const headers: Record<string, string> = { ...item.headers, apikey: apiKey, Authorization: `Bearer ${token}` };
  if (item.kind === "rest") {
    // keep "resolution=…" so a queued upsert stays an upsert
    headers.prefer = [...(item.headers.prefer ?? "").split(",").map((s) => s.trim()).filter((s) => s && !s.startsWith("return=")), "return=minimal"].join(",");
    return { method: item.method, headers, body: item.body };
  }
  if (item.form) {
    const fd = new FormData();
    for (const [k, v] of item.form) fd.append(k, v as any);
    delete headers["content-type"];
    return { method: item.method, headers, body: fd };
  }
  return { method: item.method, headers, body: item.raw };
}

async function errorText(res: Response): Promise<string> {
  try {
    const j = await res.json();
    return [j.message ?? j.error ?? j.msg, j.hint, j.details].filter(Boolean).join(" — ") || `HTTP ${res.status}`;
  } catch { return `HTTP ${res.status}`; }
}

export async function flushQueue(deps: FlushDeps): Promise<{ sent: number; failed: number }> {
  const store = getStore();
  if (!store || flushing) return { sent: 0, failed: 0 };
  flushing = true;
  let sent = 0, failed = 0;
  try {
    await refreshState(true);
    const token = await deps.getToken();
    const owner = token ? tokenOwner(token) : null;
    if (!token || !owner) return { sent, failed };
    const items = (await store.all()).filter((i) => i.status === 'pending' && i.ownerId === owner);
    for (const item of items) {
      const currentToken = await deps.getToken();
      if (!currentToken || tokenOwner(currentToken) !== owner) break;
      let res: Response;
      try {
        res = await deps.base(item.url, rebuild(item, currentToken, deps.apiKey));
      } catch {
        break; // still no connection: keep everything, try again later
      }
      if (res.ok) {
        await store.remove(item.seq!);
        sent++;
        continue;
      }
      // A request the server keeps crashing on is set aside after 5 tries so it cannot block the ones behind it.
      if (res.status === 401 || res.status === 408 || res.status === 429 || (res.status >= 500 && item.attempts < 4)) {
        await store.update(item.seq!, { attempts: item.attempts + 1 });
        break; // sign-in refresh or server hiccup: retry on the next round
      }
      await store.update(item.seq!, { status: "failed", error: await errorText(res), attempts: item.attempts + 1 });
      failed++;
    }
  } finally {
    flushing = false;
    await refreshState(false);
  }
  if (sent) deps.onSynced?.(sent);
  return { sent, failed };
}

export async function retryItem(seq: number) {
  const s = getStore(); if (!s) return;
  if (!activeOwner || !(await s.all()).some(i => i.seq === seq && i.ownerId === activeOwner)) return;
  await s.update(seq, { status: "pending", error: undefined });
  await refreshState();
}
export async function discardItem(seq: number) {
  const s = getStore(); if (!s) return;
  if (!activeOwner || !(await s.all()).some(i => i.seq === seq && i.ownerId === activeOwner)) return;
  await s.remove(seq);
  await refreshState();
}
export async function clearQueue() {
  const s = getStore(); if (!s) return;
  for (const i of await s.all()) if (activeOwner && i.ownerId === activeOwner) await s.remove(i.seq!);
  await refreshState();
}

/** Table name of a queued REST item (`/rest/v1/<table>?...`), or null for storage/unknown items. */
export function queuedTable(item: Pick<QueuedItem, "kind" | "url">): string | null {
  if (item.kind !== "rest") return null;
  const m = /\/rest\/v1\/([^/?#]+)/.exec(item.url);
  return m ? decodeURIComponent(m[1]) : null;
}

/** Remove only this user's queued items that belong to the given tables (used by Delete Data so other modules keep their pending entries). */
export async function clearQueueForTables(tables: string[], includeStorage = false) {
  const s = getStore(); if (!s) return;
  const set = new Set(tables);
  for (const i of await s.all()) {
    if (!activeOwner || i.ownerId !== activeOwner) continue;
    const t = queuedTable(i);
    if ((t && set.has(t)) || (includeStorage && i.kind === "storage")) await s.remove(i.seq!);
  }
  await refreshState();
}
