import { describe, it, expect, beforeEach } from "vitest";
import { createMemoryStore, __setStore, flushQueue, clearQueueForTables, setQueueOwner, type QueuedItem } from "./offline-queue";
import { tablesForGroups } from "./data-wipe";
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
describe("Delete Data keeps other modules' pending entries", () => {
  const at = (table: string, ownerId: string): QueuedItem => ({ ...item(ownerId), url: `https://example.test/rest/v1/${table}?select=*` });
  it("removes only items of the wiped tables", async () => {
    const store = createMemoryStore(); __setStore(store); setQueueOwner("A");
    await store.add(at("shop_sales", "A")); await store.add(at("shop_entries", "A")); await store.add(at("price_compare_records", "A")); await store.add(at("shop_sales", "B"));
    await clearQueueForTables(tablesForGroups(["wholesale"]).tables);
    const left = (await store.all()).map((i) => `${i.ownerId}:${i.url.split("/rest/v1/")[1].split("?")[0]}`).sort();
    expect(left).toEqual(["A:price_compare_records", "A:shop_entries", "B:shop_sales"]);
  });
});
describe("wipe group dependencies", () => {
  it("needs Price Compare when Purchase Tax suppliers are deleted", () => {
    expect(() => tablesForGroups(["purchase_tax"])).toThrow();
    expect(tablesForGroups(["purchase_tax", "price_compare"]).tables).toContain("price_compare_invoice_rules");
    expect(tablesForGroups(["price_compare"]).tables).toContain("price_compare_name_aliases");
  });
});
