import { describe, it, expect, beforeEach } from "vitest";
import { createMemoryStore, __setStore, flushQueue, type QueuedItem } from "./offline-queue";
const jwt = (sub: string) => "x." + btoa(JSON.stringify({ sub })) + ".x";
const item = (ownerId?: string): QueuedItem => ({ ownerId, createdAt: 0, kind: "rest", method: "POST", url: "https://example.test/rest/v1/shop_entries", headers: {}, body: "{}", label: "test", summary: "", status: "pending", attempts: 0 });
describe("offline queue isolation", () => {
  let store: ReturnType<typeof createMemoryStore>;
  beforeEach(() => { store = createMemoryStore(); __setStore(store); });
  it("retains conflicts rather than reporting success", async () => {
    await store.add(item("A"));
    const result = await flushQueue({ getToken: async () => jwt("A"), apiKey: "test", base: async () => new Response(JSON.stringify({message:"foreign key conflict"}), {status:409}) });
    expect(result).toEqual({sent:0,failed:1});
    expect((await store.all())[0].status).toBe("failed");
  });
  it("never sends another user's or legacy entries", async () => {
    await store.add(item("A")); await store.add(item()); await store.add(item("B"));
    let calls=0;
    const result = await flushQueue({getToken:async()=>jwt("B"), apiKey:"test", base:async()=>{calls++;return new Response(null,{status:204});}});
    expect(result.sent).toBe(1); expect(calls).toBe(1); expect((await store.all()).length).toBe(2);
  });
});
