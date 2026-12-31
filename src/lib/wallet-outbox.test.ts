import { describe, expect, it, vi } from "vitest";
vi.mock("@/integrations/supabase/client", () => ({ createDirectClient: () => ({}) }));
import { sendPending, type OutboxItem, type OutboxSender, type OutboxStore } from "./wallet-outbox";

function memory(...list: OutboxItem[]): OutboxStore {
  const m = new Map(list.map((i) => [i.id, i]));
  return {
    put: async (i) => { m.set(i.id, i); },
    all: async () => [...m.values()].sort((a, b) => a.createdAt - b.createdAt),
    remove: async (id) => { m.delete(id); },
  };
}
const item = (id: string, createdAt: number, ownerId = "u1"): OutboxItem => ({
  id, ownerId, createdAt, editing: false, status: "pending", photo: new Blob(["x"]),
  payload: { amount: 10, kind: "expense", txn_date: "2026-12-31" },
});

describe("wallet outbox", () => {
  it("removes an entry only after the server accepts it", async () => {
    const store = memory(item("a", 1));
    const save = vi.fn(async () => {});
    const r = await sendPending(store, { upload: async () => "url", save }, "u1");
    expect(r.sent.map((i) => i.id)).toEqual(["a"]);
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ id: "a" }), "url");
    expect(await store.all()).toEqual([]);
  });

  it("keeps everything pending, in order, when there is no internet", async () => {
    const store = memory(item("a", 1), item("b", 2));
    const upload = vi.fn(async () => { throw new TypeError("Failed to fetch"); });
    await sendPending(store, { upload, save: async () => {} }, "u1");
    expect(upload).toHaveBeenCalledTimes(1);
    expect((await store.all()).map((i) => i.status)).toEqual(["pending", "pending"]);
  });

  it("keeps a rejected entry as failed with its photo, and still sends the next one", async () => {
    const store = memory(item("a", 1), item("b", 2));
    const sender: OutboxSender = {
      upload: async () => "url",
      save: async (i) => { if (i.id === "a") throw { code: "42501", message: "not allowed" }; },
    };
    await sendPending(store, sender, "u1");
    const left = await store.all();
    expect(left).toMatchObject([{ id: "a", status: "failed", error: "not allowed" }]);
    expect(left[0].photo).toBeInstanceOf(Blob);
  });

  it("never sends another user's entry", async () => {
    const store = memory(item("a", 1, "u2"));
    const save = vi.fn(async () => {});
    await sendPending(store, { upload: async () => "url", save }, "u1");
    expect(save).not.toHaveBeenCalled();
  });
});
