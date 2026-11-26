// Pure keyword routing for Ask AI (no database), so it can be tested offline.
const FILLER = /\b(total|today|yesterday|this|last|month|week|year|show|me|the|of|my|all|how|much|many|what|is|are|in|for|a|an|please|stock|price|prices|lowest|cheapest|cheap|rate|list|wholesale|expense|expenses|sale|sales|statement|due|balance|supplier|suppliers|document|documents|doc|docs|employee|employees|vault|find|search|details|info|customer|customers|money|receivable|receivables|who|owe|owes|with|outstanding|remaining|best|top|selling|sold|products|product|items|sellers|seller|dam|কত|আছে|দাম|স্টক|বাকি|tell|hey|now|pls|bro|can|you|ok|so|give|did|does|do|i|we|me|spend|spent|spending|koto|ache|dekhao|dao|bolo)\b/gi;
export const subject = (t: string) => t.replace(FILLER, " ").replace(/[^\p{L}\p{N} ]+/gu, " ").replace(/\s+/g, " ").trim();
/** Keyword routes (run BEFORE the shop ERP flow). */
export type KeywordRoute = "wh-expense" | "wh-sale" | "top" | "recv" | "stock" | "price" | "vault" | "supplier" | "party" | "employee" | "returns" | "orders" | "emps" | "company" | "activity" | null;

/** Pure: which keyword answer a question belongs to (tested offline). */
export function keywordRoute(text: string): KeywordRoute {
  const t = text.toLowerCase();
  const noWh = t.replace(/\bwholesale\b/g, " ");
  if (/\bwholesale\b/.test(t)) {
    if (/\b(expenses?|spend|spent|spending|expenditure)\b/.test(noWh)) return "wh-expense";
    if (/\b(sales?|sold|turnover)\b/.test(noWh)) return "wh-sale";
    if (/\b(best|top)\b.*\b(selling|sold|products?|items?)\b|\bbest\s*sellers?\b/.test(noWh)) return "top";
    if (/\b(customers?|due|baki|statement|receivable|outstanding|owes?)\b/.test(noWh) && !subject(noWh)) return "recv";
  }
  if (/\b(best|top)\b.*\b(selling|sold)\b|\bbest\s*sellers?\b/.test(t)) return "top";
  if (/\b(receivable|receivables|who\s+owes?|owe\s+money|customers?\s+who\s+owes?|customers?\s+(with\s+)?(due|baki|outstanding|balance)|total\s+(due|baki))\b/.test(t) && !subject(t)) return "recv";
  if (/\b(sales?\s+returns?|returns?|refunds?|returned)\b/.test(t) && !/\bstock\s*count\b/.test(t) && !/\b(vat|tax|zatca)\b/.test(t)) return "returns";
  if (/\b(orders?)\b/.test(t) && !/\b(deliver\w*|purchase|payment)\b/.test(t)) return "orders";
  if (/\b(how\s+many|total|count|list|all|number\s+of)\s+(employees?|staff)\b|\b(employees?|staff)\s+(count|list|total)\b|\bwho\s+(works|are\s+the\s+staff)\b/.test(t)) return "emps";
  if (/\bcompany\s+(transactions?|balance|cash|money)\b/.test(t)) return "company";
  if (/\b(recent\s+changes?|last\s+changes?|who\s+(edited|deleted|changed|added)|activity\s*log|audit\s*log|what\s+changed|activity\s+(today|yesterday|now|recent))\b/.test(t)) return "activity";
  if (/\b(stock|inventory|reorder|স্টক)\b/.test(t) && !/\b(shop|azzouz|nujum)\b/.test(t)) return "stock";
  const taxy = /\b(vat|tax|zatca|gross(?!\s+profit)|invoices?|purchase\s*tax|verif\w*|rejected|before\s*tax|after\s*tax|audit(?!\s*log)|(cash|bank)\s*paid|cash\s*remaining)\b/;
  if (taxy.test(t) && !/\bsupplier\s*payments?\b/.test(t)) return "supplier";
  if (/\b(lowest|cheapest|cheap|price|prices|rate|dam|দাম|offers?|deals?|expensive)\b/.test(t)) return "price";
  if (/\bhow\s+much\s+(is|are|does|do)\b/.test(t) && !/\b(sale|sales|sold|expense|expenses|purchase|cash|bank|pos|profit|balance|due|salary|credit|withdraw|stock|vault|document)\b/.test(t)) return "price";
  if (/\b(document|documents|docs?|vault|licen[cs]e|expiring|expired|expiry|ruqsa|baladiya|iqama\s+expiry)\b/.test(t)) return "vault";
  if (/\b(supplier|suppliers|vat|invoice|invoices|purchase tax)\b/.test(t) && !/\bsupplier\s*payments?\b/.test(t)) return "supplier";
  if (/\b(statement|outstanding|baki|due|বাকি|পাওনা)\b/.test(t) && !/\bdue\s*payments?\b/.test(t)) return !subject(t) ? "recv" : "party";
  if (/\b(salary|iqama|mobile|phone)\b/.test(t)) return "employee";
  return null;
}

