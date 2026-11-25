// Lets people search in Bengali. Known Bengali words (and Bengali digits) are
// turned into the English words the parsers already understand. Unknown words
// (for example a customer's Bengali name) are left untouched.

const DIGITS: Record<string, string> = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };

// Two-word phrases first, then single words. Suffixes like "ের/র/টা/টি" are removed before matching.
const PHRASES: Array<[string, string]> = [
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
const WORDS: Record<string, string> = {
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

export function bnToEn(input: string): string {
  if (!input || !hasBengali(input)) return input;
  let text = input.replace(/[০-৯]/g, (d) => DIGITS[d]);
  for (const [bn, en] of PHRASES) text = text.split(bn).join(en);
  return text.split(/(\s+)/).map((tok) => {
    if (!tok.trim()) return tok;
    const core = tok.replace(/[.,;:!?]+$/g, "");
    const tail = tok.slice(core.length);
    return (WORDS[core] ?? (core.startsWith("ال") ? WORDS[core.slice(2)] : undefined) ?? core) + tail;
  }).join("");
}
