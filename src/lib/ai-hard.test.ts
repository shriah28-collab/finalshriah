// Hard questions for the whole Ask AI: shop money metrics x dates x languages x typos, plus the keyword routes.
import { describe, expect, test } from "vitest";
import { normalizeQuery, buildDictionary } from "./erp-dictionary";
import { parseSmartQuery } from "./smart-query";
import { parseErpIntent, type ErpMetric } from "./erp-query";
import { keywordRoute, type KeywordRoute } from "./ai-route";
import { opsIntent } from "./ai-ops";

const shops = ["Azzouz", "Nujum", "Rawabi"];
buildDictionary({ shops });
let seed = 99;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];

const M: Array<[ErpMetric, string[]]> = [
  ["total_sale", ["total sale", "sales", "how much did {S} sell", "{S} revenue", "{S} turnover", "how much sold", "{S} earnings", "sale of {S}", "what was the sale", "বিক্রি কত", "مبيعات"]],
  ["cash_sale", ["cash sale", "cash sales", "how much cash {S} collected", "cash sold", "نقدي مبيعات"]],
  ["pos_sale", ["pos sale", "pos sales", "pos sell"]], ["bank_sale", ["bank sale", "bank sales"]], ["credit_sale", ["credit sale", "credit sales"]],
  ["expense", ["expense", "expenses", "how much expense", "total spending", "money spent", "spent", "কত খরচ", "مصروفات"]],
  ["withdraw", ["withdraw", "withdrawal", "how much withdrawn", "amount withdrawn", "taken out"]],
  ["total_purchase", ["purchase", "total purchase", "how much we bought", "buying", "bought items"]],
  ["cash_buy", ["cash buy", "cash purchase"]], ["due_payment", ["due payment", "supplier payment", "paid suppliers"]],
  ["employee_given", ["employee given", "salary given", "given to employees", "advance to staff"]],
  ["daily_closing", ["daily closing", "closing"]], ["expected_cash", ["expected cash", "cash should be"]], ["actual_cash", ["actual cash", "counted cash", "cash counted"]],
  ["cash_position", ["cash position", "cash in drawer"]],
];
const D: Array<[string, string | null]> = [["today", "today"], ["yesterday", "yesterday"], ["this week", "this_week"], ["last week", "last_week"], ["this month", "this_month"], ["last month", "last_month"],
  ["day before yesterday", "*"], ["last 7 days", "*"], ["last 30 days", "*"], ["this year", "*"], ["20 may", "*"], ["15 november 2026", "*"], ["past week", "*"], ["2 days ago", "*"], ["আজ", "today"], ["গতকাল", "yesterday"], ["এই মাসে", "this_month"], ["اليوم", "today"], ["الشهر الماضي", "last_month"], ["পরশু", "*"], ["গত 7 দিন", "*"]];
const SH_TYPO: Record<string, string[]> = { Azzouz: ["Azzouz", "azzouz", "AZZOUZ", "azzoz", "azouz"], Nujum: ["Nujum", "nujum", "nujm"], Rawabi: ["Rawabi", "rawabi", "rawabee"] };
const QOK = (q: string, m: ErpMetric, shop: string, r: string | null) => {
  const n = normalizeQuery(q) || q; const sq = parseSmartQuery(n); const e = parseErpIntent(n, { shops });
  return e.metric === m && e.scope === shop && (r === "*" ? !!(sq.dateFrom && sq.dateTo) : sq.range === r || !!sq.dateFrom);
};

describe("hard shop questions", () => {
  test("every metric phrase x every date phrase x shop (with shop typos)", () => {
    const bad: string[] = []; let n = 0;
    for (const [m, ps] of M) for (const p of ps) for (const [d, r] of D) for (const shop of shops) {
      const S = pick(SH_TYPO[shop]); const q = pick([`${d} ${S} ${p.replace("{S}", S)}`, `${S} ${p.replace("{S}", S)} ${d}`]);
      n++; if (!QOK(q, m, shop, r)) bad.push(q + " => " + m);
    }
    console.log("questions:", n, "bad:", bad.length, bad.slice(0, 15).join(" | "));
    expect(bad.length).toBe(0);
  });
});

const KW: Array<[string, KeywordRoute]> = [
  ["wholesale expense this month", "wh-expense"], ["how much did wholesale spend", "wh-expense"], ["wholesale sale last month", "wh-sale"], ["wholesale turnover today", "wh-sale"],
  ["best selling products", "top"], ["top selling items wholesale", "top"], ["who owes me money", "recv"], ["total receivable", "recv"], ["customers with due", "recv"],
  ["stock of pepsi", "stock"], ["out of stock items", "stock"], ["items to reorder", "stock"], ["lowest price pepsi", "price"], ["cheapest supplier for milk", "price"], ["pepsi dam koto", "price"],
  ["documents expiring soon", "vault"], ["ruqsa expiry", "vault"], ["baladiya license", "vault"], ["al noor trading vat", "supplier"], ["total vat this month", "supplier"], ["overdue invoices", "supplier"],
  ["sales return this month", "returns"], ["how many returns today", "returns"], ["pending orders", "orders"], ["how many orders this month", "orders"], ["how many employees", "emps"], ["employees list", "emps"],
  ["company transactions this month", "company"], ["company balance", "company"], ["recent changes", "activity"], ["activity log", "activity"], ["saiful mobile", "employee"], ["employee salary", "employee"],
];
describe("hard keyword routes", () => {
  test("each route is recognised in several spellings", () => {
    const bad: string[] = []; let n = 0;
    for (const [q, want] of KW) for (const v of [q, q.toUpperCase(), "please " + q, q + " ?", "tell me " + q, "hey " + q + " now"]) {
      n++; const got = keywordRoute(normalizeQuery(v) || v); if (got !== want) bad.push(`${v} want ${want} got ${got}`);
    }
    console.log("keyword questions:", n, "bad:", bad.length, bad.slice(0, 20).join(" | "));
    expect(bad.length).toBe(0);
  });
  test("Ops and keyword routes never both claim a question", () => {
    const both: string[] = [];
    for (const [q] of KW) if (opsIntent(q) && keywordRoute(q)) both.push(q);
    expect(both).toEqual([]);
  });
});

const typoWord = (q: string) => {
  const w = q.split(" "); const idx = w.map((x, i) => (x.length >= 6 && /^[a-z]+$/i.test(x) && !shops.some((s) => s.toLowerCase() === x.toLowerCase()) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return q; const i = pick(idx); const x = w[i]; const p = 1 + Math.floor(rnd() * (x.length - 2)); const k = Math.floor(rnd() * 3);
  w[i] = k === 0 ? x.slice(0, p) + x.slice(p + 1) : k === 1 ? x.slice(0, p) + x[p] + x.slice(p) : x.slice(0, p) + x[p + 1] + x[p] + x.slice(p + 2);
  return w.join(" ");
};
describe("typos in the shop questions", () => {
  test("6,000 questions each with one spelling mistake", () => {
    const bad: string[] = []; let n = 0;
    for (let i = 0; i < 6000; i++) {
      const [m, ps] = pick(M); const p = pick(ps); const [d, r] = pick(D.slice(0, 14)); const shop = pick(shops);
      if (!/^[\x00-\x7f]+$/.test(p)) continue;
      const q = typoWord(`${d} ${shop} ${p.replace("{S}", shop)}`); n++;
      if (!QOK(q, m, shop, r)) bad.push(`${q} => ${m}`);
    }
    console.log("typo questions:", n, "bad:", bad.length, bad.slice(0, 25).join(" | "));
    expect(bad.length).toBe(0);
  });
});

// Round 2: Bengali and Arabic wording, mixed with English shop names.
const MX: Array<[ErpMetric, string[]]> = [
  ["total_sale", ["মোট বিক্রি", "বিক্রি কত", "বিক্রয় কত হয়েছে", "মোট বিক্রয়", "إجمالي المبيعات", "كم المبيعات"]],
  ["cash_sale", ["ক্যাশ বিক্রি", "নগদ বিক্রি", "ক্যাশ সেল", "مبيعات نقدية", "بيع نقدي"]],
  ["bank_sale", ["ব্যাংক বিক্রি", "ব্যাংক সেল", "مبيعات بنك"]], ["pos_sale", ["পস বিক্রি", "পস সেল", "مبيعات pos"]],
  ["expense", ["খরচ", "মোট খরচ", "কত খরচ হয়েছে", "এক্সপেন্স", "مصروفات", "المصاريف"]],
  ["withdraw", ["উত্তোলন", "উইথড্র", "মালিকের উত্তোলন", "سحب"]],
  ["total_purchase", ["মোট ক্রয়", "মোট কেনা", "কেনাকাটা", "ক্রয়", "مشتريات", "إجمالي المشتريات"]],
  ["daily_closing", ["ডেইলি ক্লোজিং", "الإغلاق اليومي"]],
];
const DX: Array<[string, string | null]> = [["আজ", "today"], ["আজকে", "today"], ["গতকাল", "yesterday"], ["এই সপ্তাহে", "this_week"], ["গত সপ্তাহে", "last_week"], ["এই মাসে", "this_month"], ["গত মাসে", "last_month"], ["গত 7 দিন", "*"], ["পরশু", "*"], ["اليوم", "today"], ["أمس", "yesterday"], ["هذا الأسبوع", "this_week"], ["الشهر الماضي", "last_month"], ["هذا الشهر", "this_month"]];
describe("Bengali and Arabic shop questions", () => {
  test("every phrase x date x shop", () => {
    const bad: string[] = []; let n = 0;
    for (const [m, ps] of MX) for (const p of ps) for (const [d, r] of DX) for (const shop of shops) {
      const q = pick([`${d} ${shop} ${p}`, `${shop} ${p} ${d}`, `${shop} ${d} ${p}`]); n++;
      if (!QOK(q, m, shop, r)) bad.push(`${q} => ${m}`);
    }
    console.log("bn/ar questions:", n, "bad:", bad.length, bad.slice(0, 25).join(" | "));
    expect(bad.length).toBe(0);
  });
});
