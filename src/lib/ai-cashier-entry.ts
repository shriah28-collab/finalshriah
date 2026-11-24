// "Today Jashim Expense 100 SAR Note Fuel" -> expense entry in Jashim's shop, under Jashim.
import type { SmartQuery } from "./smart-query";
import { parseSmartQuery } from "./smart-query";
import type { EntryDraft } from "./ai-insights-intent";

export type CashierRef = { id: string; name: string; shop_id: string; shop_name: string };

export type CashierEntryResult =
  | { ok: true; draft: EntryDraft }
  | { ok: false; ambiguous: string[] }
  | { ok: false; unknownCashier: string[] };

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9ঀ-৿؀-ۿ ]+/g, " ").replace(/\s+/g, " ").trim();

export function findCashier(text: string, list: CashierRef[]): CashierRef | CashierRef[] | null {
  const t = ` ${norm(text)} `;
  let best = 0; let hits: CashierRef[] = [];
  for (const c of list) {
    const n = norm(c.name); if (!n) continue;
    let score = 0;
    if (t.includes(` ${n} `)) score = 2;
    else { const first = n.split(" ")[0]; if (first.length >= 3 && t.includes(` ${first} `)) score = 1; }
    if (score > best) { best = score; hits = [c]; } else if (score === best && score > 0) hits.push(c);
  }
  if (!hits.length) return null;
  return hits.length === 1 ? hits[0] : hits;
}

export function parseCashierEntry(raw: string, list: CashierRef[]): CashierEntryResult | null {
  const low = raw.toLowerCase();
  const type: EntryDraft["type"] | null = /\bwithdraw(al)?\b/.test(low) ? "withdraw" : /\bpurchase\b/.test(low) ? "purchase" : /\bexpenses?\b/.test(low) ? "expense" : null;
  if (!type) return null;
  const m = raw.match(/\bnote\b\s*[:\-]?\s*(.+)$/i);
  const before = m ? raw.slice(0, m.index) : raw;
  const note = m ? m[1].trim() : null;
  const found = findCashier(before, list);
  if (!found) {
    // Looks like "<name> expense 100 note ..." but the name is not a cashier -> tell the user instead of guessing.
    if (note && /\b(expenses?|purchase|withdraw(al)?)\b/i.test(before) && /\d/.test(before) && /^\s*(today|yesterday)?\s*[a-z\u0980-\u09ff]+\s+(expenses?|purchase|withdraw(al)?)\b/i.test(before.replace(/^\s*(today|yesterday)\s+/i, "today "))) {
      return { ok: false, unknownCashier: list.map((c) => `${c.name} (${c.shop_name})`) };
    }
    return null;
  }
  if (Array.isArray(found)) return { ok: false, ambiguous: found.map((c) => `${c.name} (${c.shop_name})`) };
  const sq: SmartQuery = parseSmartQuery(before);
  if (sq.amount == null || sq.amount <= 0) return null;
  return {
    ok: true,
    draft: {
      kind: "entry", type, amount: sq.amount, date: sq.dateFrom ?? sq.dateTo ?? null,
      shop: found.shop_name, party: null, employee: null, note,
      cashier: found.name, cashierId: found.id, shopId: found.shop_id,
    },
  };
}
