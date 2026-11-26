import { describe, expect, test } from "vitest";
import { opsIntent } from "./ai-ops";
import { generateTraining } from "./ai-ops-training";

describe("Ask AI Ops training questions", () => {
  for (const sd of [20261126, 777, 424242]) test(`10,000 generated questions are understood (round seed ${sd})`, () => {
    const qs = generateTraining(10000, sd);
    const bad: string[] = [];
    const by: Record<string, { n: number; bad: number }> = {};
    for (const x of qs) {
      const r = opsIntent(x.q);
      const ok = !!r && r.topic === x.topic && x.kinds.includes(r.kind)
        && (x.lang === "bn" || x.lang === "ar" || !x.module || r.module === x.module)
        && (x.lang === "bn" || x.lang === "ar" || !x.action || r.action === x.action);
      const g = (by[x.lang] ??= { n: 0, bad: 0 }); g.n++;
      if (!ok) { g.bad++; if (bad.length < 40) bad.push(`[${x.lang}] "${x.q}" want ${x.topic}/${x.kinds.join("|")}/${x.module ?? "-"}/${x.action ?? "-"} got ${r ? `${r.topic}/${r.kind}/${r.module ?? "-"}/${r.action ?? "-"}` : "null"}`); }
    }
    console.log(JSON.stringify(by), "\n" + bad.join("\n"));
    expect(qs.length).toBe(10000);
    expect(Object.values(by).reduce((a, b) => a + b.bad, 0)).toBe(0);
  });
});

import { AI_GUIDE } from "./ai-guide";
import { buildOpsCard, pushRecipients, type OpsFacts } from "./ai-ops";

describe("Ask AI Ops does not steal other questions", () => {
  test("every existing guide example is left to the old answers", () => {
    const hijacked: string[] = [];
    for (const sec of AI_GUIDE.filter((x) => !/^(Push notifications|Google Sheet sync|Deleted & Changed Log)$/.test(x.page))) for (const ex of sec.examples) { const r = opsIntent(ex); if (r) hijacked.push(`${ex} -> ${r.topic}/${r.kind}`); }
    // "Who edited today" now gets the richer Deleted & Changed Log answer; nothing else may change.
    expect(hijacked.filter((h) => !/^Who edited today/.test(h))).toEqual([]);
  });
  test("normal money questions stay untouched", () => {
    const qs = ["Today Azzouz Total Sale", "Azzouz cash sale yesterday", "Pepsi stock", "who owes me", "total vat this month", "Why is sale low this month", "Why Azzouz expense is high", "price changes this month", "which supplier raised prices", "Khaled Dua statement", "open settings", "Notification Center", "notifications", "google sheets integration", "আজ azzouz এর বিক্রি কত", "মবিলাইল", "recent changes", "activity log", "employee salary", "pending orders", "documents expiring", "sales return this month", "how many returns"];
    for (const q of qs) expect({ q, r: opsIntent(q) }).toEqual({ q, r: null });
  });
});

describe("held-out natural questions (not in the generator)", () => {
  const T: Array<[string, string, string]> = [
    ["Did the Google sheet update after I added the sale?", "gsheet", "status"], ["Sheet is not getting new rows, what happened", "gsheet", "why"], ["Last time the sheet got data?", "gsheet", "when"],
    ["Is the sync paused?", "gsheet", "status"], ["Which email do I give the sheet to?", "gsheet", "who"], ["Show google sheet failures", "gsheet", "why"],
    ["push not coming on my phone", "push", "why"], ["Is notification turned off for deliveries?", "push", "status"], ["Who is receiving the alerts for deleted entries", "push", "who"],
    ["when did I last get a notification", "push", "when"], ["How do I stop push notifications for company transactions", "push", "howto"], ["notification devices count", "push", "count"],
    ["Who deleted the invoice yesterday?", "changelog", "who"], ["Who removed my wallet entry", "changelog", "who"], ["What got deleted this week?", "changelog", "status"], ["Show me everything that was edited today", "changelog", "status"],
    ["When did he delete that sale", "changelog", "when"], ["number of deletes this month", "changelog", "count"],
  ];
  for (const [q, topic, kind] of T) test(q, () => { const r = opsIntent(q); expect(r?.topic).toBe(topic); if (kind !== "status") expect(r?.kind).toBe(kind); });
});

const base = (): NonNullable<OpsFacts["push"]> => ({ enabled: true, notifySelf: false, rules: {}, granted: {}, prefs: {}, myDevices: 1, totalDevices: 3, last: { module: "Shop Entry", action: "Created", at: "2026-11-26T05:00:00Z" }, admins: ["Boss", "Anwer"], users: [{ name: "Arfat", access: { "Shop Entry": { Created: true } }, prefs: {} }, { name: "Rana", access: { "Shop Entry": { Created: true } }, prefs: { "Shop Entry": { Created: false } } }] });

describe("answers come from the real settings", () => {
  test("why-no-push finds each cause", () => {
    const run = (mut: (p: NonNullable<OpsFacts["push"]>) => void, admin = true) => { const p = base(); mut(p); return buildOpsCard({ topic: "push", kind: "why", module: "Shop Entry", action: "Created" }, { isAdmin: admin, push: p }); };
    expect(run(() => {}).rows?.every((r) => r.b === "OK")).toBe(true);
    expect(run((p) => { p.enabled = false; }).rows?.[0].b).toBe("Problem");
    expect(run((p) => { p.myDevices = 0; }).rows?.[1].b).toBe("Problem");
    expect(run((p) => { p.rules = { "Shop Entry": { Created: false } }; }).rows?.[2].b).toBe("Problem");
    expect(run((p) => { p.prefs = { "Shop Entry": { Created: false } }; }).rows?.[3].b).toBe("Problem");
    expect(run(() => {}, false).rows?.[2].b).toBe("Problem"); // non-admin without access
    expect(run((p) => { p.granted = { "Shop Entry": { Created: true } }; }, false).rows?.[2].b).toBe("OK");
  });
  test("who gets the push", () => {
    const p = base();
    expect(pushRecipients(p, "Shop Entry", "Created")).toEqual(["Boss", "Anwer", "Arfat"]); // Rana muted it
    expect(pushRecipients(p, "Shop Entry", "Deleted")).toEqual(["Boss", "Anwer"]);
    const c = buildOpsCard({ topic: "push", kind: "who", module: "Shop Entry", action: "Created" }, { isAdmin: true, push: p });
    expect(c.rows?.map((r) => r.a)).toEqual(["Boss", "Anwer", "Arfat"]);
    const staff = buildOpsCard({ topic: "push", kind: "who", module: "Shop Entry", action: "Created" }, { isAdmin: false, push: { ...p, granted: {}, rules: null, admins: [], users: [] } });
    expect(staff.rows).toBeUndefined();
  });
  test("when was the last push", () => {
    const c = buildOpsCard({ topic: "push", kind: "when" }, { isAdmin: true, push: base() }, Date.parse("2026-11-26T05:30:00Z"));
    expect(c.stats?.[0].value).toBe("2026-11-26 08:00"); // Saudi time
    expect(c.stats?.[1].value).toBe("30 min ago");
  });
  const sheet = (o: Partial<NonNullable<OpsFacts["gsheet"]>> = {}): OpsFacts => ({ isAdmin: true, gsheet: { configured: true, enabled: true, paused: false, reconnectRequired: false, title: "Nov", serviceEmail: "shriah-erp@erp-gsheet.iam.gserviceaccount.com", accountEmail: "sh.ri.ah28@gmail.com", monthFilter: null, lastSuccessAt: "2026-11-26T04:00:00Z", lastAttemptAt: "2026-11-26T04:00:00Z", nextAttemptAt: null, counts: { pending: 0, processing: 0, successful: 40, failed: 0 }, lastFailed: null, reports: ["purchase tax"], ...o } });
  test("google sheet why", () => {
    const why = (o: Partial<NonNullable<OpsFacts["gsheet"]>>) => buildOpsCard({ topic: "gsheet", kind: "why" }, sheet(o));
    expect(why({}).rows?.[0].b).toBe("OK");
    expect(why({ paused: true }).rows?.some((r) => /paused/i.test(r.a))).toBe(true);
    expect(why({ enabled: false }).rows?.some((r) => /switched off/i.test(r.a))).toBe(true);
    expect(why({ reconnectRequired: true }).rows?.some((r) => /Google access was lost/.test(r.a))).toBe(true);
    expect(why({ counts: { pending: 0, processing: 0, successful: 1, failed: 2 }, lastFailed: { module: "shop_entries", error: "quota", at: "x" } }).rows?.[0].a).toContain("quota");
    expect(why({ monthFilter: "2026-11" }).rows?.some((r) => /2026-11/.test(r.a))).toBe(true);
    expect(buildOpsCard({ topic: "gsheet", kind: "who" }, sheet()).stats?.[0].value).toContain("iam.gserviceaccount.com");
    expect(buildOpsCard({ topic: "gsheet", kind: "status" }, { isAdmin: false }).sub).toMatch(/admin/);
  });
  test("change log answers", () => {
    const rows = [{ day: "2026-11-26", time: "07:10:00", action: "Deleted", module: "Shop Entry", amount: 100, who: "Arfat", details: "" }, { day: "2026-11-25", time: "09:00:00", action: "Edited", module: "My Wallet", amount: 5, who: "Anwer", details: "" }];
    const f: OpsFacts = { isAdmin: true, changelog: { total: 2, rows } };
    expect(buildOpsCard({ topic: "changelog", kind: "who", module: "Shop Entry", action: "Deleted" }, f).sub).toContain("Arfat");
    expect(buildOpsCard({ topic: "changelog", kind: "who", action: "Edited" }, f).sub).toContain("Anwer");
    expect(buildOpsCard({ topic: "changelog", kind: "when", module: "Shop Entry" }, f).stats?.[0].value).toBe("2026-11-26 07:10:00");
    expect(buildOpsCard({ topic: "changelog", kind: "count", action: "Deleted" }, f).stats?.[1].value).toBe("1");
    expect(buildOpsCard({ topic: "changelog", kind: "why" }, f).sub).toMatch(/reason is not recorded/);
  });
});
