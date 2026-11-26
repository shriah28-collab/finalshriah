// Training question generator for Ask AI "Ops" (Push, Google Sheets, Deleted & Changed Log).
// Deterministic: the same ~10,000 questions every run, each with the answer the AI must give.
import type { OpsKind, OpsTopic } from "./ai-ops";

export type TrainQ = { q: string; topic: OpsTopic; kinds: OpsKind[]; module?: string; action?: string; lang: "en" | "bn" | "ar" | "typo" };

let seed = 20261126;
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const pick = <T,>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)];

const MODS: Array<{ label: string; en: string[]; bn: string[]; ar: string[] }> = [
  { label: "Shop Entry", en: ["shop entry", "shop entries", "sale entry", "shop sale"], bn: ["শপ এন্ট্রি", "শপের এন্ট্রি"], ar: ["إدخال المحل", "مبيعات المحل"] },
  { label: "Shop Delivery", en: ["shop delivery", "delivery", "deliveries"], bn: ["শপ ডেলিভারি", "ডেলিভারি"], ar: ["توصيل المحل"] },
  { label: "Purchase Tax", en: ["purchase tax", "vat entry", "supplier invoice"], bn: ["পারচেজ ট্যাক্স", "ভ্যাট"], ar: ["ضريبة الشراء"] },
  { label: "Daily Closing", en: ["daily closing", "closing"], bn: ["ডেইলি ক্লোজিং", "ক্লোজিং"], ar: ["الإغلاق اليومي"] },
  { label: "Employee", en: ["employee entry", "employee"], bn: ["এমপ্লয়ি এন্ট্রি", "কর্মচারী"], ar: ["موظف"] },
  { label: "My Wallet", en: ["my wallet", "wallet"], bn: ["মাই ওয়ালেট", "ওয়ালেট"], ar: ["محفظتي"] },
  { label: "Company Transaction", en: ["company transaction", "company txn", "company"], bn: ["কোম্পানি ট্রানজেকশন", "কোম্পানি"], ar: ["معاملة الشركة"] },
  { label: "Wholesale Invoice", en: ["wholesale invoice", "invoice", "wholesale sale"], bn: ["হোলসেল ইনভয়েস"], ar: ["فاتورة الجملة"] },
  { label: "Customer Payment", en: ["customer payment", "payment"], bn: ["কাস্টমার পেমেন্ট", "পেমেন্ট"], ar: ["دفعة العميل"] },
  { label: "Sales Return", en: ["sales return", "return"], bn: ["সেলস রিটার্ন", "রিটার্ন"], ar: ["مرتجع المبيعات"] },
  { label: "Wholesale Expense", en: ["wholesale expense"], bn: ["হোলসেল খরচ"], ar: ["مصروف الجملة"] },
];
const ACTS: Array<{ key: string; past: string[]; base: string[]; bn: string[]; ar: string[] }> = [
  { key: "Created", past: ["created", "added"], base: ["create", "add"], bn: ["নতুন"], ar: ["جديد"] },
  { key: "Edited", past: ["edited", "changed", "updated"], base: ["edit", "change", "update"], bn: ["এডিট"], ar: ["تعديل"] },
  { key: "Deleted", past: ["deleted", "removed"], base: ["delete", "remove"], bn: ["ডিলিট"], ar: ["حذف"] },
  { key: "Restored", past: ["restored"], base: ["restore"], bn: ["ফেরত", "রিস্টোর"], ar: ["استعادة"] },
];
const TIMES = ["", "", "", "today", "yesterday", "this month", "last week", "this week", "right now"];
const POLITE = ["", "", "", "", "please ", "pls ", "bro ", "tell me ", "can you tell ", "hey ", "ok so "];
const TAIL = ["", "", "", "?", " ?", " please", " now"];

type Tpl = { t: string; kind: OpsKind | OpsKind[]; slot?: "M" | "A" | "MA" };
// {M}=module phrase, {Ap}=past action, {Ab}=base action, {T}=time word
const PUSH: Tpl[] = [
  { t: "is push notification on", kind: "status" }, { t: "is push on", kind: "status" }, { t: "are notifications enabled", kind: "status" }, { t: "push notification status", kind: "status" },
  { t: "is notification working", kind: "status" }, { t: "do I have push notification enabled", kind: "status" }, { t: "is my push turned on {T}", kind: "status" }, { t: "are push alerts off", kind: "status" },
  { t: "why didn't I get a notification for {M} {Ap}", kind: "why", slot: "MA" }, { t: "why no push when {M} is {Ap}", kind: "why", slot: "MA" }, { t: "why am I not getting push notifications", kind: "why" },
  { t: "why notification not coming for {M}", kind: "why", slot: "M" }, { t: "why did I not receive {M} {Ab} push", kind: "why", slot: "MA" }, { t: "push notification not working {T}", kind: "why" },
  { t: "notification not received for {M} {T}", kind: "why", slot: "M" }, { t: "why no notification for {Ab} {M}", kind: "why", slot: "MA" }, { t: "why push not reaching my phone", kind: "why" },
  { t: "who gets push notification for {M} {Ap}", kind: "who", slot: "MA" }, { t: "who receives {M} {Ab} notification", kind: "who", slot: "MA" }, { t: "who will be notified when {M} is {Ap}", kind: "who", slot: "MA" },
  { t: "which users get push for {M}", kind: "who", slot: "M" }, { t: "who has notification access", kind: "who" }, { t: "who gets notified {T}", kind: "who" }, { t: "who is getting push for {M} {Ap}", kind: "who", slot: "MA" },
  { t: "when was the last push notification sent", kind: "when" }, { t: "last push sent", kind: "when" }, { t: "when did the last notification go", kind: "when" }, { t: "latest push notification time", kind: "when" }, { t: "last notification time", kind: "when" },
  { t: "how to turn on push notification", kind: "howto" }, { t: "how do I turn off notifications", kind: "howto" }, { t: "how can I enable push on my phone", kind: "howto" }, { t: "how to stop notification for {M}", kind: "howto", slot: "M" },
  { t: "how to give a user notification access", kind: "howto" }, { t: "how to disable push for {M} {Ab}", kind: "howto", slot: "MA" }, { t: "where to enable push notification", kind: "howto" },
  { t: "which events send push notification", kind: "what" }, { t: "what notifications do I get", kind: "what" }, { t: "which entries notify me", kind: "what" }, { t: "list push events", kind: "what" }, { t: "which actions send notification for {M}", kind: "what", slot: "M" },
  { t: "how many devices have push enabled", kind: "count" }, { t: "how many devices registered for notification", kind: "count" }, { t: "number of push devices", kind: "count" },
];
const SHEET: Tpl[] = [
  { t: "is google sheet synced", kind: "status" }, { t: "google sheet sync result", kind: "status" }, { t: "is google sheet connected", kind: "status" }, { t: "sync status", kind: "status" },
  { t: "google sheets integration status", kind: "status" }, { t: "did the sheet sync {T}", kind: "status" }, { t: "is auto sync on", kind: "status" }, { t: "is the spreadsheet updating", kind: "status" }, { t: "google sheet sync working", kind: "status" },
  { t: "why google sheet not syncing", kind: "why" }, { t: "why did sheet sync fail", kind: "why" }, { t: "google sheet sync failed {T}", kind: "why" }, { t: "why is the sheet not updating", kind: "why" },
  { t: "why sync error", kind: "why" }, { t: "sheet sync problem", kind: "why" }, { t: "why are entries missing in google sheet", kind: "why" }, { t: "why sync stuck", kind: "why" }, { t: "google sheet not updated {T}", kind: "why" },
  { t: "which email should I share the google sheet with", kind: "who" }, { t: "who is the google sheet shared with", kind: "who" }, { t: "which account is connected to google sheet", kind: "who" },
  { t: "what is the service account email", kind: "who" }, { t: "who connected the google sheet", kind: "who" }, { t: "which gmail is used for sheet sync", kind: "who" },
  { t: "when did the google sheet last sync", kind: "when" }, { t: "last sync time", kind: "when" }, { t: "when was the sheet last updated", kind: "when" }, { t: "last google sheet sync", kind: "when" }, { t: "when is next sync", kind: "when" }, { t: "what time did sync run", kind: "when" },
  { t: "which reports go to google sheet", kind: "what" }, { t: "what reports are sent to the sheet", kind: "what" }, { t: "list reports in google sheet", kind: "what" }, { t: "which worksheets are in the spreadsheet", kind: "what" }, { t: "which month file is google sheet on", kind: "what" },
  { t: "how to connect google sheet", kind: "howto" }, { t: "how do I share my sheet", kind: "howto" }, { t: "how to turn on google sheet sync", kind: "howto" }, { t: "how to pause sync", kind: "howto" }, { t: "how can I link a spreadsheet", kind: "howto" }, { t: "where to paste the sheet link", kind: "howto" },
  { t: "how many sync jobs failed", kind: "count" }, { t: "how many jobs are pending in google sheet", kind: "count" }, { t: "number of failed sync jobs", kind: "count" }, { t: "how many google sheet syncs succeeded", kind: "count" },
];
const LOG: Tpl[] = [
  { t: "who deleted {M}", kind: "who", slot: "M" }, { t: "who deleted the entry", kind: "who" }, { t: "who edited {M} {T}", kind: "who", slot: "M" }, { t: "who changed {M}", kind: "who", slot: "M" }, { t: "who removed an entry {T}", kind: "who" }, { t: "who restored {M}", kind: "who", slot: "M" },
  { t: "when was {M} deleted", kind: "when", slot: "M" }, { t: "when was the entry deleted", kind: "when" }, { t: "when did someone edit {M}", kind: "when", slot: "M" }, { t: "when was it removed", kind: "when" },
  { t: "why was {M} deleted", kind: "why", slot: "M" }, { t: "why was the entry removed", kind: "why" }, { t: "why did someone delete {M}", kind: "why", slot: "M" },
  { t: "how many entries were deleted {T}", kind: "count" }, { t: "how many {M} deleted {T}", kind: "count", slot: "M" }, { t: "how many edits today", kind: "count" }, { t: "how many deletes", kind: "count" },
  { t: "show deleted entries", kind: ["status", "what"] }, { t: "deleted and changed log", kind: ["status", "what"] }, { t: "what was deleted {T}", kind: ["status", "what"] }, { t: "list deleted {M}", kind: ["status", "what"], slot: "M" }, { t: "what was changed {T}", kind: ["status", "what"] }, { t: "show delete log", kind: ["status", "what"] },
  { t: "deleted entry still in google sheet", kind: "why" }, { t: "why is deleted entry still showing in the sheet", kind: "why" },
];

// Bengali / Arabic templates: [text, topic, kind]
const BN: Array<[string, OpsTopic, OpsKind | OpsKind[], ("M" | "A" | "MA")?]> = [
  ["পুশ নোটিফিকেশন চালু আছে কি", "push", "status"], ["নোটিফিকেশন অন আছে", "push", "status"], ["পুশ নোটিফিকেশন বন্ধ নাকি চালু", "push", "status"],
  ["{M} {A} এর নোটিফিকেশন কেন আসেনি", "push", "why", "MA"], ["নোটিফিকেশন কেন পাচ্ছি না", "push", "why"], ["পুশ নোটিফিকেশন কেন আসছে না", "push", "why"], ["{M} এর পুশ কেন যায়নি", "push", "why", "M"],
  ["{M} {A} হলে কারা নোটিফিকেশন পায়", "push", "who", "MA"], ["{M} এর নোটিফিকেশন কে পাবে", "push", "who", "M"], ["কারা নোটিফিকেশন পায়", "push", "who"],
  ["শেষ পুশ নোটিফিকেশন কখন গেছে", "push", "when"], ["নোটিফিকেশন শেষ কখন এসেছে", "push", "when"],
  ["কিভাবে নোটিফিকেশন বন্ধ করব", "push", "howto"], ["কীভাবে পুশ নোটিফিকেশন চালু করব", "push", "howto"], ["{M} এর নোটিফিকেশন কিভাবে বন্ধ করব", "push", "howto", "M"],
  ["কতগুলো ডিভাইসে নোটিফিকেশন চালু", "push", "count"],
  ["গুগল শিট সিঙ্ক হয়েছে কি", "gsheet", "status"], ["গুগল শিট সিঙ্ক রেজাল্ট", "gsheet", "status"], ["গুগল শিট কানেক্টেড আছে", "gsheet", "status"],
  ["গুগল শিট কেন আপডেট হচ্ছে না", "gsheet", "why"], ["সিঙ্ক কেন ফেল করেছে গুগল শিট", "gsheet", "why"], ["গুগল শিট সিঙ্ক ব্যর্থ", "gsheet", "why"],
  ["কোন ইমেইলে গুগল শিট শেয়ার করব", "gsheet", "who"], ["গুগল শিট কে কানেক্ট করেছে", "gsheet", "who"],
  ["গুগল শিট শেষ কখন সিঙ্ক হয়েছে", "gsheet", "when"], ["শেষ সিঙ্ক কখন", "gsheet", "when"],
  ["কোন কোন রিপোর্ট গুগল শিটে যায়", "gsheet", "what"], ["কিভাবে গুগল শিট কানেক্ট করব", "gsheet", "howto"], ["কতগুলো সিঙ্ক জব ফেল", "gsheet", "count"],
  ["{M} কে ডিলিট করেছে", "changelog", "who", "M"], ["কে এডিট করেছে {M}", "changelog", "who", "M"], ["{M} কখন ডিলিট হয়েছে", "changelog", "when", "M"], ["কেন {M} ডিলিট হলো", "changelog", "why", "M"],
  ["কতগুলো এন্ট্রি ডিলিট হয়েছে", "changelog", "count"], ["ডিলিট লগ দেখাও", "changelog", ["status", "what"]],
];
const AR: Array<[string, OpsTopic, OpsKind | OpsKind[], ("M" | "A" | "MA")?]> = [
  ["هل إشعارات الدفع تعمل", "push", "status"], ["لماذا لا تصلني إشعارات", "push", "why"], ["لماذا لا يصل إشعار {M}", "push", "why", "M"], ["من يستلم إشعارات {M}", "push", "who", "M"], ["متى آخر إشعار تم إرساله", "push", "when"], ["كيف أوقف الإشعارات", "push", "howto"], ["كم جهاز مسجل للإشعارات", "push", "count"],
  ["هل مزامنة جوجل شيت تعمل", "gsheet", "status"], ["لماذا فشلت المزامنة مع جوجل شيت", "gsheet", "why"], ["متى آخر مزامنة لجوجل شيت", "gsheet", "when"], ["كيف أربط جوجل شيت", "gsheet", "howto"], ["أي تقارير تذهب إلى جوجل شيت", "gsheet", "what"],
  ["من حذف {M}", "changelog", "who", "M"], ["متى تم حذف {M}", "changelog", "when", "M"], ["من عدل {M}", "changelog", "who", "M"], ["سجل الحذف", "changelog", ["status", "what"]],
];

const topicOf = (list: Tpl[]): OpsTopic => (list === PUSH ? "push" : list === SHEET ? "gsheet" : "changelog");
const kindsOf = (k: OpsKind | OpsKind[]) => (Array.isArray(k) ? k : [k]);
// A deleted-entry-in-sheet question is a log question that mentions the sheet.
const topicFix = (t: string, base: OpsTopic): OpsTopic => (/deleted entry/.test(t) ? "changelog" : base);

function fill(t: string, mod?: (typeof MODS)[number], act?: (typeof ACTS)[number]) {
  return t
    .replace("{M}", mod ? pick(mod.en) : "").replace("{Ap}", act ? pick(act.past) : "").replace("{Ab}", act ? pick(act.base) : "")
    .replace("{T}", pick(TIMES)).replace(/\s+/g, " ").trim();
}
const typo = (s: string): string => {
  const w = s.split(" ");
  const idx = w.map((x, i) => (x.length >= 5 && /^[a-z]+$/.test(x) ? i : -1)).filter((i) => i >= 0);
  if (!idx.length) return s;
  const i = pick(idx); const x = w[i]; const p = 1 + Math.floor(rnd() * (x.length - 2));
  const mode = Math.floor(rnd() * 3);
  w[i] = mode === 0 ? x.slice(0, p) + x.slice(p + 1) : mode === 1 ? x.slice(0, p) + x[p] + x.slice(p) : x.slice(0, p) + x[p + 1] + x[p] + x.slice(p + 2);
  return w.join(" ");
};
const decorate = (s: string) => {
  let o = pick(POLITE) + s + pick(TAIL);
  if (rnd() < 0.25) o = o.toUpperCase();
  else if (rnd() < 0.2) o = o[0].toUpperCase() + o.slice(1);
  return o.trim();
};

export function generateTraining(total = 10000, seedStart = 20261126): TrainQ[] {
  seed = seedStart;
  const out: TrainQ[] = [];
  const tpls: Array<{ list: Tpl[]; tpl: Tpl }> = [];
  for (const list of [PUSH, SHEET, LOG]) for (const tpl of list) tpls.push({ list, tpl });
  const nEn = Math.round(total * 0.62), nBn = Math.round(total * 0.14), nAr = Math.round(total * 0.06), nTy = total - nEn - nBn - nAr;
  const makeEn = (typos: boolean): TrainQ => {
    const { list, tpl } = pick(tpls);
    const mod = tpl.slot ? pick(MODS) : undefined;
    const act = tpl.slot === "MA" ? pick(ACTS) : undefined;
    let q = fill(tpl.t, mod, act);
    if (typos) q = typo(q);
    q = decorate(q);
    const topic = topicFix(tpl.t, topicOf(list));
    return { q, topic, kinds: kindsOf(tpl.kind), module: mod?.label, action: act?.key, lang: typos ? "typo" : "en" };
  };
  for (let i = 0; i < nEn; i++) out.push(makeEn(false));
  for (let i = 0; i < nTy; i++) out.push(makeEn(true));
  const makeX = (src: typeof BN, lang: "bn" | "ar") => {
    const [t, topic, kind, slot] = pick(src);
    const mod = slot ? pick(MODS) : undefined; const act = slot === "MA" ? pick(ACTS) : undefined;
    const q = t.replace("{M}", mod ? pick(lang === "bn" ? mod.bn : mod.ar) : "").replace("{A}", act ? pick(lang === "bn" ? act.bn : act.ar) : "").replace(/\s+/g, " ").trim();
    return { q, topic, kinds: kindsOf(kind), module: mod?.label, action: act?.key, lang } as TrainQ;
  };
  for (let i = 0; i < nBn; i++) out.push(makeX(BN, "bn"));
  for (let i = 0; i < nAr; i++) out.push(makeX(AR, "ar"));
  return out;
}
