// Lets people search in Bengali. Known Bengali words (and Bengali digits) are
// turned into the English words the parsers already understand. Unknown words
// (for example a customer's Bengali name) are left untouched.

const DIGITS: Record<string, string> = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };

// Two-word phrases first, then single words. Suffixes like "ের/র/টা/টি" are removed before matching.
const PHRASES: Array<[string, string]> = [
  ["এই মাস", "this month"], ["এই মাসে", "this month"], ["গত মাস", "last month"], ["গত মাসে", "last month"],
  ["এই সপ্তাহ", "this week"], ["এই সপ্তাহে", "this week"], ["গত সপ্তাহ", "last week"], ["গত সপ্তাহে", "last week"],
  ["ক্যাশ সেল", "cash sale"], ["নগদ বিক্রি", "cash sale"], ["মোট বিক্রি", "total sale"], ["মোট বিক্রয়", "total sale"],
  ["মোট কেনা", "total purchase"], ["মোট ক্রয়", "total purchase"],
];
const WORDS: Record<string, string> = {
  "আজ": "today", "আজকে": "today", "আজকের": "today", "গতকাল": "yesterday", "কাল": "yesterday",
  "বিক্রি": "sale", "বিক্রয়": "sale", "সেল": "sale",
  "কেনা": "purchase", "ক্রয়": "purchase", "কেনাকাটা": "purchase", "পারচেজ": "purchase",
  "খরচ": "expense", "ব্যয়": "expense", "এক্সপেন্স": "expense",
  "উত্তোলন": "withdraw", "উইথড্র": "withdraw",
  "বেতন": "salary", "কর্মী": "employee", "কর্মচারী": "employee", "স্টাফ": "employee",
  "গুদাম": "warehouse", "ওয়্যারহাউস": "warehouse", "হোলসেল": "warehouse",
  "নগদ": "cash", "ক্যাশ": "cash", "ব্যাংক": "bank", "ব্যাঙ্ক": "bank", "পস": "pos", "কার্ড": "pos",
  "বাকি": "due", "বকেয়া": "due", "ধার": "credit", "রিপোর্ট": "report", "হিসাব": "report", "সারাংশ": "summary",
  "তুলনা": "compare", "খুলো": "open", "খুলুন": "open",
  "জানুয়ারি": "jan", "ফেব্রুয়ারি": "feb", "মার্চ": "mar", "এপ্রিল": "apr", "মে": "may", "জুন": "jun",
  "জুলাই": "jul", "আগস্ট": "aug", "সেপ্টেম্বর": "sep", "অক্টোবর": "oct", "নভেম্বর": "nov", "ডিসেম্বর": "dec",
};
const hasBengali = (s: string) => /[ঀ-৿]/.test(s);

export function bnToEn(input: string): string {
  if (!input || !hasBengali(input)) return input;
  let text = input.replace(/[০-৯]/g, (d) => DIGITS[d]);
  for (const [bn, en] of PHRASES) text = text.split(bn).join(en);
  return text.split(/(\s+)/).map((tok) => {
    if (!tok.trim()) return tok;
    const core = tok.replace(/[.,;:!?]+$/g, "");
    const tail = tok.slice(core.length);
    return (WORDS[core] ?? core) + tail;
  }).join("");
}
