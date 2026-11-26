// ERP Smart Dictionary + Query Normalizer.
// Pure functions. Local-first. Used by the AI Insights search box.
//
// Responsibilities:
//  1. Hold a curated dictionary of ERP terms (months, transaction types,
//     payment methods, shops, cashiers, employees, suppliers, commands).
//  2. Pre-normalize user input before it reaches parseSmartQuery / parseErpIntent:
//       - "20may" → "20 may"
//       - "azzouzsale" → "azzouz sale"
//       - "azzoz" → "azzouz", "wdraw" → "withdraw", "emplye" → "employee"
//  3. Provide typo-aware suggestions for unknown tokens.

const MONTHS = [
  "jan","feb","mar","apr","may","jun","jul","aug","sep","sept","oct","nov","dec",
  "january","february","march","april","june","july","august","september","october","november","december",
];

const TX_TYPES = [
  "sale","sales","purchase","purchases","buy","bought","expense","expenses",
  "withdraw","withdrawal","withdrawn","cost","spent",
  "salary","payroll","employee","staff","worker","supplier","ledger",
  "closing","close","ocr","scan",
];

const PAYMENTS = ["cash","bank","pos","card","credit","due","pending"];

const COMMANDS = [
  "open","go","show","view","report","reports","summary","compare","vs","versus",
  "top","highest","lowest","why","how","when","what","total","this","last","next",
  "today","yesterday","week","month","year","given","received","income","money",
  "position","difference","stability","health","score","payment","payments",
  "who","store","admin","owes","owe","me","wholesale","delivery","deliveries","stock","price","prices","customer","customers",
  "receivable","dashboard","profit","best","selling","product","products","out","low","page","of","invoice","invoices","vat",
  "balance","statement","outstanding","remaining","pending","list","by","from","to","and","the","my","all","shop","shops",
  "value","worth","money","amount","how","much","many","did","does","do","collect","collected","sell","sells","sold","items","item","which","most","count","number","name","details","hand","in","on","at","with","revenue","turnover","earn","earned","owe","rpt","seller","sellers","selling","bought","buy","took","out","add","pay","paid","give","gave","cashier","cashiers","entry","entries",
];

// Common supplier / brand / product words that must never be spell-corrected into another word.
const PROTECTED_NAMES = [
  "actual","expected","counted","tell","now","hey","bro","pls","give","show","dekhao","bolo","ache","koto","ago","taken","took","out","days","weeks","months","past","spending","spent","spend","earnings","withdrawn","bought","buying","drawer","counted","should","suppliers","paid","advance","advances","expenditure","bikri","kharcha","till","register","loss","profit","before","position","collected","collection","sell","sells","selling","revenue","turnover",
  "bin","nadec","savola","sadafco","jarir","indomie","lipton","basmati","tide","pepsi","cola","coca","almarai","nadec","danone","nestle","maggi","dettol","persil","ariel","fairy","rice","sugar","flour","oil","milk","tea","juice","water","tuna","tissue","noodles",
  "log","logs","vault","document","documents","docs","expiry","expiring","expired","license","licence","iqama","passport","inventory","count","activity","theme","reorder","finishing","staff","employees","backup","recycle","expensive","offer","deal","deals","tax","vat","zatca","ledger","company","companies","gross","net","paid","unpaid","verify","verified","reject","rejected","entries","entry","audit","history","tex","brand","category","barcode","offer","offers","market","record","records","export","excel","pdf","share","whatsapp","cheap","cheapest","before","after","settings","changes","change","changed","orders","order","recent","online","edited","deleted","added","updated","created","logins","login","users","user","roles","role","pages","page","items","units","unit","quantity","qty","discount","discounts","refund","refunds","returns","return","returned","damaged","expired","arrived","pending","approved","cancelled","canceled","completed","delivered","shipped","customers","suppliers","vendors","vendor","accounts","account","branch","branches","bills","bill","receipt","receipts","voucher","vouchers",
];

const TIME_GLUE = ["today","yesterday","week","month","year","weekend"];

// Frequent typo / shorthand → canonical.
const TYPO_FIX: Record<string, string> = {
  azzoz: "azzouz", azouz: "azzouz", azouze: "azzouz", azzou: "azzouz",
  nojom: "nujum", nujm: "nujum", nujom: "nujum",
  aklass: "aklas", aklaas: "aklas",
  khald: "khaled", khalid: "khaled",
  warehous: "warehouse", wherehouse: "warehouse",
  emplye: "employee", emploee: "employee", employe: "employee", emplyee: "employee",
  wdraw: "withdraw", withraw: "withdraw", withdr: "withdraw", withdrawl: "withdrawal",
  exprnse: "expense", expence: "expense", expenes: "expense",
  prchase: "purchase", purchse: "purchase", perchase: "purchase",
  recived: "received", recieved: "received", recive: "receive",
  empoyee: "employee", suplier: "supplier", suppler: "supplier",
  ystrday: "yesterday", yesturday: "yesterday", yestrday: "yesterday",
  todayy: "today", tody: "today",
  rport: "report", reort: "report", reprt: "report",
  setings: "settings", setting: "settings",
  comapre: "compare", comp: "compare",
  delivry: "delivery", delivary: "delivery", deliveri: "delivery", delevery: "delivery", delivry: "delivery", deliverys: "deliveries",
  wholsale: "wholesale", wholesal: "wholesale", holesale: "wholesale", hoslesale: "wholesale", wholesle: "wholesale", whlesale: "wholesale", wholeseal: "wholesale",
  tex: "tax", cheepest: "cheapest", cheapes: "cheapest", chepest: "cheapest", cheapst: "cheapest", prise: "price", pirce: "price", prce: "price", pric: "price", invioces: "invoices", invoces: "invoices", invoise: "invoice", invoce: "invoice", suplier: "supplier", suplyer: "supplier", suppler: "supplier", supplyer: "supplier", sumary: "summary", summry: "summary", repot: "report", vatt: "vat",
  vualt: "vault", vaut: "vault", valut: "vault", reprot: "report", rport: "report", repot: "report", repotr: "report", sals: "sales", retrn: "return", retun: "return", retrun: "return", txn: "transactions", txns: "transactions", snapsot: "snapshot", snpshot: "snapshot", prfit: "profit", profti: "profit",
  witdow: "withdraw", witdrow: "withdraw", withdrow: "withdraw", widraw: "withdraw", widrow: "withdraw", witdraw: "withdraw", wthdraw: "withdraw", withdrw: "withdraw", withdrawl: "withdrawal", expens: "expense", expance: "expense", expanse: "expense", xpense: "expense", expese: "expense", cale: "sale", sael: "sale", sle: "sale", jul: "july",
  rpt: "report", dam: "price", dom: "price", stok: "stock", stck: "stock", stcok: "stock",
  recievable: "receivable", receiveable: "receivable", custmer: "customer", cutomer: "customer", costumer: "customer",
  // Bengali / Arabic-ish phonetic short forms
  almeray: "almarai", almerai: "almarai", almeraie: "almarai",
};

import { bnToEn } from "./bn-normalize";
import { AI_PAGES } from "./ai-pages";

let _dict: Set<string> | null = null;
let _dictArr: string[] = [];
let _prio: string[] = [];
let _display = new Map<string, string>();

// Words offered first when the user has typed only the beginning ("wi" → withdraw).
const COMPLETE_FIRST = [
  "withdraw","expense","purchase","sale","salary","report","summary","delivery","wholesale","yesterday","today","employee","supplier",
  "closing","stock","profit","balance","invoice","payment","customer","cashier","settings","vault","activity","compare","cheapest","price","tax",
  "month","week","received","given","cash","bank","opening","history","returns","orders","employees","products","documents","backup","daily","monthly","wallet","low","stock count","transactions","company","vat",
];

/** Inline completion (like a browser address bar): "azz" → "Azzouz", "wi" → "withdraw". */
export function completeWord(prefix: string): string | null {
  ensureDict();
  const low = (prefix || "").toLowerCase();
  if (low.length < 2 || !/^[a-z][a-z0-9]*$/.test(low)) return null;
  for (const w of _prio) if (w.length > low.length && w.startsWith(low)) return _display.get(w) ?? w;
  {
    let best: string | null = null;
    for (const w of _dictArr) if (w.length > low.length && w.startsWith(low) && /^[a-z]+$/.test(w) && (!best || w.length < best.length)) best = w;
    return best;
  }
  return null;
}

export function buildDictionary(extra: { shops?: string[]; cashiers?: string[]; employees?: string[]; parties?: string[]; words?: string[] } = {}) {
  const all = new Set<string>();
  const add = (w: string) => {
    const t = (w || "").trim().toLowerCase();
    if (t && /^[a-z][a-z0-9]*$/.test(t)) all.add(t);
    // also split multi-word names into single-word tokens
    if (t) for (const p of t.split(/\s+/)) if (/^[a-z][a-z0-9]*$/.test(p)) all.add(p);
  };
  [...MONTHS, ...TX_TYPES, ...PAYMENTS, ...COMMANDS, ...TIME_GLUE].forEach(add);
  // Default ERP entities used as fallbacks
  ["azzouz","nujum","aklas","khaled","warehouse","anwer","imran","sajib","saiful"].forEach(add);
  _prio = [];
  _display = new Map();
  const addPrio = (w: string) => {
    for (const part of (w || "").trim().split(/\s+/)) {
      const t = part.toLowerCase();
      if (/^[a-z][a-z0-9]*$/.test(t) && !_display.has(t)) { _display.set(t, part); _prio.push(t); }
    }
  };
  [...(extra.shops ?? []), ...(extra.cashiers ?? []), ...(extra.employees ?? []), ...(extra.parties ?? []), "azzouz", "nujum", "aklas", "khaled", ...COMPLETE_FIRST].forEach(addPrio);
  (extra.shops ?? []).forEach(add);
  (extra.cashiers ?? []).forEach(add);
  (extra.employees ?? []).forEach(add);
  (extra.parties ?? []).forEach(add);
  (extra.words ?? []).forEach(add);
  PROTECTED_NAMES.forEach(add);
  for (const pg of AI_PAGES) { add(pg.label); (pg.keywords || "").split(/\s+/).forEach(add); }
  _dict = all;
  _dictArr = Array.from(all);
}

/** All words the app knows (for tests and inline completion). */
export function dictionaryWords(): string[] { ensureDict(); return _dictArr.slice(); }

function ensureDict() {
  if (!_dict) buildDictionary();
  return _dict!;
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  const d: number[][] = [];
  for (let i = 0; i <= a.length; i++) { d[i] = [i]; }
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** Best dictionary correction for a single token. Returns original if no good match. */
export function correctToken(tok: string): string {
  const low = tok.toLowerCase();
  if (!low || low.length < 2) return tok;
  if (/^\d+(\.\d+)?$/.test(low)) return low;
  if (TYPO_FIX[low]) return TYPO_FIX[low];
  const dict = ensureDict();
  if (dict.has(low)) return low;
  // Only attempt fuzzy correction for 3+ char alphabetic tokens
  if (!/^[a-z]{3,}$/.test(low)) return tok;
  let best: { word: string; d: number } | null = null;
  let tie = false;
  for (const w of _dictArr) {
    if (Math.abs(w.length - low.length) > 2) continue;
    const d = lev(low, w);
    const okD = d <= 1 || (low.length >= 7 && d === 2 && w[0] === low[0]);
    if (!okD) continue;
    if (!best || d < best.d) { best = { word: w, d }; tie = false; }
    else if (d === best.d) {
      tie = true;
      if (w.length > best.word.length) best = { word: w, d };
    }
  }
  // distance-2 guesses are only accepted when exactly one word fits
  if (best && best.d === 2 && tie) return tok;
  return best ? best.word : tok;
}

/** Split a glued token using longest-prefix matches against the dictionary. */
function splitGlued(tok: string): string[] {
  const low = tok.toLowerCase();
  if (!low || low.length < 4) return [tok];
  if (/^\d+$/.test(low)) return [low];
  if (low.includes(" ")) return [low];
  const dict = ensureDict();
  if (dict.has(low)) return [low]; // already a known word
  // Also handle leading-digit + word, e.g. "20may", "5jan"
  const m = low.match(/^(\d{1,2})([a-z]+)$/);
  if (m) {
    const rest = splitGlued(m[2]);
    return [m[1], ...rest];
  }
  // Greedy longest-prefix split
  const out: string[] = [];
  let i = 0;
  while (i < low.length) {
    let matched = "";
    for (let j = Math.min(low.length, i + 14); j > i + 1; j--) {
      const sub = low.slice(i, j);
      if (dict.has(sub) || TYPO_FIX[sub]) { matched = sub; break; }
    }
    if (!matched) {
      // attempt fuzzy on a 4-8 char chunk
      for (let j = Math.min(low.length, i + 8); j >= i + 4; j--) {
        const sub = low.slice(i, j);
        const fix = correctToken(sub);
        if (fix !== sub) { matched = fix; i = j; break; }
      }
      if (!matched) return [low]; // give up – keep original
    } else {
      i += matched.length;
    }
    out.push(TYPO_FIX[matched] ?? matched);
  }
  return out.length > 1 ? out : [low];
}

/**
 * Normalize a raw user query: insert missing spaces, fix typos, expand month
 * shorthand like "20may" → "20 may". Returns the cleaned query (lowercased
 * for parser stability; downstream parsers are already case-insensitive).
 */
export function normalizeQuery(raw: string): string {
  if (!raw) return "";
  let s = bnToEn(raw.toString());
  s = s.replace(/\bhole\s+sale\b/gi, "wholesale").replace(/\bwhole\s+sale\b/gi, "wholesale");

  // 1. Insert spaces between digit↔letter boundaries: "20may" → "20 may"
  s = s.replace(/(\d)([a-zA-Z])/g, "$1 $2").replace(/([a-zA-Z])(\d)/g, "$1 $2");
  // 2. Collapse repeated whitespace
  s = s.replace(/\s+/g, " ").trim();

  const tokens = s.split(" ");
  const out: string[] = [];
  for (const tok of tokens) {
    if (!tok) continue;
    // If pure number, keep
    if (/^\d+(\.\d+)?$/.test(tok)) { out.push(tok); continue; }
    // A single slip ("withdarw", "paymnet") is repaired before the word is treated as glued words.
    if (tok.length >= 6 && /^[a-zA-Z]+$/.test(tok) && !ensureDict().has(tok.toLowerCase())) {
      const fixed = correctToken(tok);
      if (fixed !== tok && fixed !== tok.toLowerCase() && ensureDict().has(fixed.toLowerCase()) && lev(tok.toLowerCase(), fixed.toLowerCase()) <= 1) { out.push(fixed); continue; }
    }
    // Try dictionary split for glued words first
    const parts = splitGlued(tok);
    for (const p of parts) out.push(correctToken(p));
  }
  return out.join(" ");
}

/** Suggest a corrected version when something changed. Otherwise null. */
export function suggestCorrection(raw: string): string | null {
  const n = normalizeQuery(raw);
  if (!n || n.toLowerCase() === raw.toLowerCase().replace(/\s+/g, " ").trim()) return null;
  return n;
}
