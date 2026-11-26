// Lets people search in Bengali. Known Bengali words (and Bengali digits) are
// turned into the English words the parsers already understand. Unknown words
// (for example a customer's Bengali name) are left untouched.

const DIGITS: Record<string, string> = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };

// Two-word phrases first, then single words. Suffixes like "ের/র/টা/টি" are removed before matching.
export const PHRASES: Array<[string, string]> = [
  ["مبيعات بنك", "bank sale"], ["مبيعات pos", "pos sale"], ["مبيعات بوس", "pos sale"], ["مبيعات البنك", "bank sale"], ["مبيعات بنكية", "bank sale"], ["بيع بنك", "bank sale"], ["مبيعات الشبكة", "pos sale"], ["مبيعات آجلة", "credit sale"],
  ["গত 7 দিন", "last 7 days"], ["গত 30 দিন", "last 30 days"], ["গত 15 দিন", "last 15 days"], ["পরশু", "day before yesterday"], ["এই বছর", "this year"], ["গত বছর", "last year"],
  ["آخر 7 أيام", "last 7 days"], ["آخر 30 يوم", "last 30 days"], ["أول أمس", "day before yesterday"], ["هذه السنة", "this year"], ["هذا العام", "this year"], ["السنة الماضية", "last year"], ["نقدي مبيعات", "cash sale"],
  // Ops words: push notification, Google Sheet, deleted/changed log
  ["পুশ নোটিফিকেশন", "push notification"], ["পুশ নটিফিকেশন", "push notification"], ["গুগল শিট", "google sheet"], ["গুগল সিট", "google sheet"], ["ডিলিট লগ", "deleted log"], ["এডিট লগ", "changed log"],
  ["إشعارات الدفع", "push notification"], ["إشعارات", "notification"], ["إشعار", "notification"], ["جوجل شيت", "google sheet"], ["قوقل شيت", "google sheet"], ["جدول جوجل", "google sheet"], ["سجل الحذف", "deleted log"], ["سجل التغييرات", "changed log"], ["المزامنة", "sync"], ["مزامنة", "sync"],
  ["النسخ الاحتياطي", "settings backup"], ["ব্যাকআপ সেটিংস", "settings backup"], ["ব্যাকআপ", "backup"], ["রিসাইকেল বিন", "recycle bin"],
  ["এই মাসে", "this month"], ["গত মাসে", "last month"], ["এই সপ্তাহে", "this week"], ["গত সপ্তাহে", "last week"], ["মেয়াদ শেষ", "expired"], ["কে এডিট", "who edited"], ["কে ডিলিট", "who deleted"], ["রিসেন্ট পরিবর্তন", "recent changes"], ["আজকের পরিবর্তন", "recent changes"],
  ["آخر التغييرات", "recent changes"], ["من عدل", "who edited"], ["من حذف", "who deleted"], ["وثائق منتهية", "documents expired"], ["الوثائق التي تنتهي", "documents expiring"], ["وثائق تنتهي", "documents expiring"],
  ["التقرير اليومي", "daily report"], ["الإغلاق اليومي", "daily closing"], ["الاغلاق اليومي", "daily closing"], ["الإغلاق الشهري", "monthly closing"], ["الاغلاق الشهري", "monthly closing"], ["خزنة الشركة", "company vault"], ["معاملات الشركة", "company transactions"], ["جرد المخزون", "stock count"], ["مخزون منخفض", "low stock"], ["مرتجعات المبيعات", "sales return"], ["ملخص الأرباح", "profit summary"],
  ["মাল ফেরত", "sales return"], ["সাম্প্রতিক কার্যক্রম", "activity"], ["লাভ ক্ষতি", "profit summary"],
  ["এই মাসের", "this month"], ["গত মাসের", "last month"], ["এই সপ্তাহের", "this week"], ["গত সপ্তাহের", "last week"],
  ["কম দামে কে", "cheapest supplier"], ["সবচেয়ে কম দাম", "cheapest price"], ["সবচেয়ে সস্তা", "cheapest"], ["দামের তালিকা", "price list"], ["দাম তুলনা", "price compare"],
  ["মোট ভ্যাট", "total vat"], ["ভ্যাট রিপোর্ট", "vat report"], ["সাপ্লায়ার লিস্ট", "supplier list"], ["ইনভয়েস লিস্ট", "invoice list"], ["সাপ্লায়ারের লিস্ট", "supplier list"],
  ["ضريبة القيمة المضافة", "vat"], ["إجمالي الضريبة", "total vat"], ["قائمة الأسعار", "price list"], ["مقارنة الأسعار", "price compare"], ["فواتير الشراء", "purchase invoice"], ["ضريبة الشراء", "purchase tax"], ["أرخص سعر", "cheapest price"], ["سعر اليوم", "price today"],
  ["এই মাস", "this month"], ["এই মাসে", "this month"], ["গত মাস", "last month"], ["গত মাসে", "last month"],
  ["এই সপ্তাহ", "this week"], ["এই সপ্তাহে", "this week"], ["গত সপ্তাহ", "last week"], ["গত সপ্তাহে", "last week"],
  ["ক্যাশ সেল", "cash sale"], ["নগদ বিক্রি", "cash sale"], ["মোট বিক্রি", "total sale"], ["মোট বিক্রয়", "total sale"],
  ["মোট কেনা", "total purchase"], ["মোট ক্রয়", "total purchase"],
  ["هذا الشهر", "this month"], ["الشهر الماضي", "last month"], ["هذا الأسبوع", "this week"], ["الشهر الماضى", "last month"],
  ["إجمالي المبيعات", "total sale"], ["اجمالي المبيعات", "total sale"], ["مبيعات نقدية", "cash sale"], ["بيع نقدي", "cash sale"],
];
export const WORDS: Record<string, string> = {
  "নোটিফিকেশন": "notification", "নটিফিকেশন": "notification", "নোটিফিকেশনে": "notification", "পুশ": "push", "গুগল": "google", "শিট": "sheet", "সিট": "sheet", "সিঙ্ক": "sync", "সিংক": "sync",
  "কেন": "why", "কখন": "when", "কারা": "who", "ডিলিট": "deleted", "মুছে": "deleted", "মুছেছে": "deleted", "মুছেছেন": "deleted", "এডিট": "edited", "লগ": "log", "চালু": "on", "বন্ধ": "off", "অন": "on", "অফ": "off",
  "ফেল": "failed", "ব্যর্থ": "failed", "ডিভাইস": "device", "ইমেইল": "email", "মেইল": "email", "কিভাবে": "how to", "কীভাবে": "how to",
  "لماذا": "why", "ليش": "why", "متى": "when", "حذف": "deleted", "تعديل": "edited", "فشل": "failed", "جهاز": "device", "البريد": "email",
  "ইতিহাস": "history", "বাড়ল": "increased", "বেড়েছে": "increased", "বাড়িয়েছে": "increased", "বাড়ছে": "increased", "বাড়লো": "increased", "বৃদ্ধি": "increased",
  "কমল": "decreased", "কমেছে": "decreased", "কমিয়েছে": "decreased", "কমছে": "decreased", "কমলো": "decreased", "হ্রাস": "decreased",
  "বদলেছে": "changed", "বদল": "changed", "পরিবর্তন": "changed", "বদলাইছে": "changed",
  "আজ": "today", "আজকে": "today", "আজকের": "today", "গতকাল": "yesterday", "কাল": "yesterday",
  "বিক্রি": "sale", "বিক্রয়": "sale", "সেল": "sale",
  "কেনা": "purchase", "ক্রয়": "purchase", "কেনাকাটা": "purchase", "পারচেজ": "purchase",
  "খরচ": "expense", "ব্যয়": "expense", "এক্সপেন্স": "expense",
  "উত্তোলন": "withdraw", "উইথড্র": "withdraw",
  "বেতন": "salary", "কর্মী": "employee", "কর্মচারী": "employee", "স্টাফ": "employee",
  "গুদাম": "warehouse", "ওয়্যারহাউস": "warehouse", "হোলসেল": "wholesale", "পাইকারি": "wholesale",
  "ডেলিভারি": "delivery", "স্টক": "stock", "দাম": "price", "কত": "", "আছে": "", "আছেন": "", "কি": "", "কী": "", "কয়টা": "", "কয়টি": "", "কার": "", "কাছে": "", "দেখাও": "show", "দেখান": "show", "লিস্ট": "list", "তালিকা": "list", "হল": "", "হলো": "", "এর": "", "ও": "", "কাস্টমার": "customer", "গ্রাহক": "customer", "ব্যালেন্স": "balance", "মোট": "total", "পাওনা": "due", "পেপসি": "pepsi", "ইমরান": "imran", "আনোয়ার": "anwer", "সাইফুল": "saiful", "সাজিব": "sajib", "আজ্জুজ": "azzouz", "আযযুজ": "azzouz", "আজুজ": "azzouz", "আজ্জুজের": "azzouz", "নুজুম": "nujum", "খালেদ": "khaled", "আকলাস": "aklas", "করেছে": "", "করেছি": "", "করল": "", "প্রোডাক্ট": "product", "পণ্য": "product",
  "مبيعات": "sale", "بيع": "sale", "المبيعات": "sale", "مصروفات": "expense", "مصاريف": "expense", "مصروف": "expense", "مخزون": "stock", "المخزون": "stock", "تقرير": "report", "ملخص": "summary",
  "اليوم": "today", "امس": "yesterday", "أمس": "yesterday", "الجملة": "wholesale", "جملة": "wholesale", "ديون": "due", "دين": "due", "عملاء": "customer", "العملاء": "customer", "عميل": "customer", "مشتريات": "purchase", "المشتريات": "purchase", "شراء": "purchase", "سحب": "withdraw", "مسحوبات": "withdraw", "نقد": "cash", "نقدي": "cash", "كاش": "cash", "بنك": "bank", "شبكة": "pos", "توصيل": "delivery", "عزوز": "azzouz", "نجوم": "nujum", "خالد": "khaled", "سعر": "price", "اسعار": "price", "أسعار": "price", "موظف": "employee", "موظفين": "employee", "راتب": "salary", "رواتب": "salary", "مورد": "supplier", "موردين": "supplier", "ضريبة": "vat", "الموظفين": "employees", "موظفين": "employees", "النشاط": "activity", "الإعدادات": "settings", "الاعدادات": "settings", "فاتورة": "invoice", "فواتير": "invoice", "مستند": "document", "مستندات": "document", "كم": "", "هل": "", "يوجد": "", "ما": "", "هو": "", "كان": "", "لدي": "", "عندي": "", "إجمالي": "total", "اجمالي": "total", "مقارنة": "compare", "افتح": "open", "المستودع": "warehouse", "مستودع": "warehouse",
  "নগদ": "cash", "ক্যাশ": "cash", "ব্যাংক": "bank", "ব্যাঙ্ক": "bank", "পস": "pos", "কার্ড": "pos",
  "বাকি": "due", "বকেয়া": "due", "ধার": "credit", "রিপোর্ট": "report", "হিসাব": "report", "সারাংশ": "summary",
  "তুলনা": "compare", "ডকুমেন্ট": "documents", "ডকুমেন্টস": "documents", "কাগজপত্র": "documents", "কাগজ": "documents", "মেয়াদ": "expiring", "পরিবর্তন": "changes", "রিসেন্ট": "recent", "মرتجعات": "returns", "مرتجعات": "returns", "المرتجعات": "returns", "الربح": "profit", "ربح": "profit", "الأرباح": "profit", "المبيعات": "sales", "مبيعات": "sales", "الطلبات": "orders", "طلبات": "orders", "تقرير": "report", "التقرير": "report", "الإغلاق": "closing", "اغلاق": "closing", "إغلاق": "closing", "ترخيص": "license", "رخصة": "license", "اقامة": "iqama", "إقامة": "iqama", "অর্ডার": "orders", "দৈনিক": "daily", "ডেইলি": "daily", "মাসিক": "monthly", "মান্থলি": "monthly", "ক্লোজিং": "closing", "কোম্পানি": "company", "ভল্ট": "vault", "ট্রানজেকশন": "transactions", "ট্রানজেকশনস": "transactions", "কাউন্ট": "count", "ফেরত": "return", "রিটার্ন": "return", "সেলস": "sales", "প্রফিট": "profit", "লাভ": "profit", "ক্ষতি": "loss", "সামারি": "summary", "এক্টিভিটি": "activity", "অ্যাক্টিভিটি": "activity", "সেটিংস": "settings", "এডমিন": "admin", "অ্যাডমিন": "admin", "স্টোর": "store", "এমপ্লয়ি": "employees", "লো": "low", "মাল": "", "ভ্যাট": "vat", "ট্যাক্স": "tax", "সাপ্লায়ার": "supplier", "সাপ্লাইয়ার": "supplier", "সরবরাহকারী": "supplier", "ইনভয়েস": "invoice", "বিল": "invoice", "প্রাইস": "price", "কম্পেয়ার": "compare", "কম্পেয়ারিজন": "compare", "সস্তা": "cheapest", "সস্তায়": "cheapest", "কম": "lowest", "রেট": "rate", "তালিকা": "list", "লিস্ট": "list", "ট্যাক্সের": "tax", "ভ্যাটের": "vat", "ضريبة": "vat", "فواتير": "invoice", "فاتورة": "invoice", "مورد": "supplier", "الموردين": "supplier", "موردين": "supplier", "سعر": "price", "اسعار": "price", "أسعار": "price", "الأسعار": "price", "أرخص": "cheapest", "قارن": "compare", "খুলো": "open", "খুলুন": "open",
  "জানুয়ারি": "jan", "ফেব্রুয়ারি": "feb", "মার্চ": "mar", "এপ্রিল": "apr", "মে": "may", "জুন": "jun",
  "জুলাই": "jul", "আগস্ট": "aug", "সেপ্টেম্বর": "sep", "অক্টোবর": "oct", "নভেম্বর": "nov", "ডিসেম্বর": "dec",
};
const hasBengali = (s: string) => /[ঀ-৿؀-ۿ]/.test(s);

/** Spellings that sound alike are treated as the same letter (ী/ি, ণ/ন, শ/ষ/স …). */
function canon(w: string): string {
  return w
    .replace(/[\u200c\u200d]/g, "")
    .replace(/ী/g, "ি").replace(/ূ/g, "ু").replace(/ণ/g, "ন").replace(/[শষ]/g, "স")
    .replace(/য়/g, "য").replace(/ড়|ঢ়/g, "র").replace(/ৎ/g, "ত").replace(/ঁ/g, "").replace(/ঙ্গ/g, "ং").replace(/ঞ্চ/g, "ঞ")
    .replace(/্য/g, "").replace(/[ঃ]/g, "")
    .replace(/খ/g, "ক").replace(/ঘ/g, "গ").replace(/ছ/g, "চ").replace(/ঝ/g, "জ").replace(/ঠ/g, "ট").replace(/ঢ/g, "ড")
    .replace(/থ/g, "ত").replace(/ধ/g, "দ").replace(/ফ/g, "প").replace(/ভ/g, "ব").replace(/য/g, "জ");
}
/** Consonants only: catches a word typed without its vowel signs (বকি for বাকি). */
const skel = (w: string) => canon(w).replace(/[\u09BE-\u09CC\u09D7\u0981-\u0983]/g, "");
const SUFFIXES = ["গুলো", "গুলি", "টা", "টি", "ের", "কে", "রা", "েরা", "ে", "র", "য়", "ও"];

let _idx: { exact: Map<string, string>; list: Array<[string, string]>; phrases: Map<string, string>; skel: Map<string, { en: string; mc: number } | null> } | null = null;
function index() {
  if (_idx) return _idx;
  const exact = new Map<string, string>();
  const list: Array<[string, string]> = [];
  for (const [bn, en] of Object.entries(WORDS)) {
    if (!/[\u0980-\u09FF]/.test(bn) || en === "") continue;
    const c = canon(bn);
    if (!exact.has(c)) exact.set(c, en);
    list.push([c, en]);
  }
  const phrases = new Map<string, string>();
  for (const [bn, en] of PHRASES) if (/[\u0980-\u09FF]/.test(bn)) phrases.set(canon(bn), en);
  const mcount = (w: string) => (w.match(/[\u09BE-\u09CC]/g) ?? []).length;
  const sk = new Map<string, { en: string; mc: number } | null>();
  for (const [bn, en] of Object.entries(WORDS)) {
    if (!/[\u0980-\u09FF]/.test(bn) || en === "") continue;
    const k = skel(bn);
    if (Array.from(k).length < 2) continue;
    const prev = sk.get(k);
    sk.set(k, sk.has(k) && (prev === null || prev?.en !== en) ? null : { en, mc: mcount(bn) });
  }
  _idx = { exact, list, phrases, skel: sk };
  return _idx;
}

function dist(a: string, b: string): number {
  const A = Array.from(a), B = Array.from(b);
  const d: number[][] = [];
  for (let i = 0; i <= A.length; i++) d[i] = [i];
  for (let j = 1; j <= B.length; j++) d[0][j] = j;
  for (let i = 1; i <= A.length; i++) for (let j = 1; j <= B.length; j++) {
    const c = A[i - 1] === B[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && A[i - 1] === B[j - 2] && A[i - 2] === B[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[A.length][B.length];
}

// Everyday Bengali words that are NOT commands and must never be "corrected" into one.
const KEEP = new Set(["দোকান", "দোকানদার", "কোম্পানি", "কোম্পানী", "ভাই", "সাহেব", "মিয়া", "মালিক", "ম্যানেজার", "ড্রাইভার", "কাস্টমার", "গ্রাহক", "বাজার", "শাখা", "মাল", "পণ্যের"].map((w) => w));

/** Bengali word with a spelling slip → the English word it means, or undefined. */
function fuzzyBn(core: string): string | undefined {
  if (!/[\u0980-\u09FF]/.test(core)) return undefined;
  const { exact, list } = index();
  for (const k of KEEP) if (core === k || (core.startsWith(k) && SUFFIXES.includes(core.slice(k.length)))) return undefined;
  const c = canon(core);
  const tryOne = (x: string): string | undefined => {
    const e = exact.get(x);
    if (e !== undefined) return e;
    const len = Array.from(x).length;
    if (len < 4) return undefined;
    let best: string | undefined, bd = 9, tie = false;
    for (const [k, en] of list) {
      if (Math.abs(Array.from(k).length - len) > 1) continue;
      const dd = dist(x, k);
      if (dd > 1) continue;
      if (len === 4 && skel(x) !== skel(k)) continue; // short words: only vowel-sign slips, so names stay untouched
      if (dd < bd) { bd = dd; best = en; tie = false; } else if (dd === bd && en !== best) tie = true;
    }
    return tie ? undefined : best;
  };
  const direct = tryOne(c);
  if (direct !== undefined) return direct;
  if (Array.from(core).length >= 3) {
    const k = index().skel.get(skel(core));
    // only when the word was typed with fewer vowel signs than the real word (বকি for বাকি)
    if (k && (core.match(/[\u09BE-\u09CC]/g) ?? []).length < k.mc) return k.en;
  }
  for (const suf of SUFFIXES) {
    const sc = canon(suf);
    if (c.endsWith(sc) && Array.from(c).length - Array.from(sc).length >= 2) {
      const r = tryOne(c.slice(0, c.length - sc.length));
      if (r !== undefined) return r;
    }
  }
  return undefined;
}

export function bnToEn(input: string): string {
  if (!input || !hasBengali(input)) return input;
  let text = input.replace(/[০-৯]/g, (d) => DIGITS[d]);
  for (const [bn, en] of PHRASES) text = text.split(bn).join(en);
  // second chance for two-word phrases written with a spelling slip
  if (/[\u0980-\u09FF]/.test(text)) {
    const toks = text.split(/(\s+)/);
    for (let i = 0; i + 2 < toks.length; i += 2) {
      const a = toks[i], b = toks[i + 2];
      if (!/[\u0980-\u09FF]/.test(a) || !/[\u0980-\u09FF]/.test(b)) continue;
      const en = index().phrases.get(canon(`${a} ${b}`));
      if (en) { toks.splice(i, 3, en); i -= 2; }
    }
    text = toks.join("");
  }
  return text.split(/(\s+)/).map((tok) => {
    if (!tok.trim()) return tok;
    const core = tok.replace(/[.,;:!?]+$/g, "");
    const tail = tok.slice(core.length);
    const hit = WORDS[core] ?? (core.startsWith("ال") ? WORDS[core.slice(2)] : undefined);
    if (hit !== undefined) return hit + tail;
    const fz = fuzzyBn(core);
    return (fz !== undefined ? fz : core) + tail;
  }).join("").replace(/\b(month|week|today|yesterday|sale|sales|expense|stock|price|purchase|report)(?:গুলো|গুলি|টা|টি|ের|কে|র|ে)(?=\s|$)/g, "$1");
}
