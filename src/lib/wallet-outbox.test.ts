import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({ rows: [] as { id: string }[] }));
vi.mock("@/integrations/supabase/client", () => ({
  supabase: { from: () => ({ update: () => ({ eq: () => ({ select: async () => ({ data: db.rows, error: null }) }) }) }) },
}));
import { createOutboxStore, sendPending, supabaseSender, type OutboxItem, type OutboxSender, type OutboxStore } from "./wallet-outbox";

async function storeWith(...list: OutboxItem[]): Promise<OutboxStore> {
  const store = createOutboxStore();
  for (const i of list) await store.put(i);
  return store;
}
const item = (id: string, createdAt: number, ownerId = "u1"): OutboxItem => ({
  id, ownerId, createdAt, editing: false, status: "pending", photo: new Blob(["x"]),
  payload: { amount: 10, kind: "expense", txn_date: "2026-12-31" },
});
const sender = (over: Partial<OutboxSender> = {}): OutboxSender => ({
  currentUser: async () => "u1", upload: async () => "url", save: async () => {}, ...over,
});

describe("wallet outbox", () => {
  beforeEach(() => { db.rows = []; });

  it("removes an entry only after the server accepts it", async () => {
    const store = await storeWith(item("a", 1));
    const save = vi.fn(async () => {});
    const r = await sendPending(store, sender({ save }), "u1");
    expect(r.sent.map((i) => i.id)).toEqual(["a"]);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }), "url");
    expect(await store.all()).toEqual([]);
  });

  it("keeps everything pending, in order, when there is no internet", async () => {
    const store = await storeWith(item("a", 1), item("b", 2));
    const upload = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    await sendPending(store, sender({ upload }), "u1");
    expect(upload).toHaveBeenCalledTimes(1);
    expect((await store.all()).map((i) => i.status)).toEqual(["pending", "pending"]);
  });

  it("keeps a rejected entry as failed with its photo and error, and still sends the next one", async () => {
    const store = await storeWith(item("a", 1), item("b", 2));
    await sendPending(store, sender({
      save: async (i) => { if (i.id === "a") throw { code: "42501", message: "not allowed" }; },
    }), "u1");
    const left = await store.all();
    expect(left).toMatchObject([{ id: "a", status: "failed", error: { code: "42501", message: "not allowed" } }]);
    expect(left[0].photo).toBeInstanceOf(Blob);
  });

  it("never sends another user's entry", async () => {
    const store = await storeWith(item("a", 1, "u2"));
    const save = vi.fn(async () => {});
    await sendPending(store, sender({ save }), "u1");
    expect(save).not.toHaveBeenCalled();
  });

  it("stops before saving when another account signs in during the upload", async () => {
    const store = await storeWith(item("a", 1), item("b", 2));
    let user = "u1";
    const save = vi.fn(async () => {});
    const upload = vi.fn(async () => { user = "u2"; return "url"; });
    await sendPending(store, sender({ currentUser: async () => user, upload, save }), "u1");
    expect(upload).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect((await store.all()).map((i) => i.status)).toEqual(["pending", "pending"]);
  });

  it("treats an edit that changed no row as refused", async () => {
    const edit = { ...item("a", 1), editing: true, rowId: "r1" };
    await expect(supabaseSender.save(edit, null)).rejects.toThrow(/permission denied/i);
    db.rows = [{ id: "r1" }];
    await expect(supabaseSender.save(edit, null)).resolves.toBeUndefined();
  });
});
