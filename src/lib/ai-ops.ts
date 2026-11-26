// Ask AI "Ops" knowledge: Push Notifications, Google Sheets sync, and the Deleted & Changed Log.
// Pure code (no database): opsIntent() understands the question, buildOpsCard() answers it from facts
// that the server function aiOpsFacts() collected. Exact answers come from the app's real settings, never a guess.
import { bnToEn } from "./bn-normalize";
import { PUSH_MODULES, PUSH_ACTIONS, pushRuleOn, type PushRules } from "./push-modules";

export type OpsTopic = "push" | "gsheet" | "changelog";
export type OpsKind = "status" | "why" | "who" | "when" | "what" | "howto" | "count";
export type OpsIntent = { topic: OpsTopic; kind: OpsKind; module?: string; action?: string; sheet?: boolean };

export type OpsFacts = {
  isAdmin: boolean;
  push?: {
    enabled: boolean | null; notifySelf: boolean | null; rules: PushRules | null; granted: PushRules; prefs: PushRules;
    myDevices: number; totalDevices: number | null;
    last: { module: string; action: string; at: string } | null;
    admins: string[]; users: Array<{ name: string; access: PushRules; prefs: PushRules }>;
  };
  gsheet?: {
    configured: boolean; enabled: boolean; paused: boolean; reconnectRequired: boolean; title: string | null; serviceEmail: string | null;
    accountEmail: string | null; monthFilter: string | null; lastSuccessAt: string | null; lastAttemptAt: string | null; nextAttemptAt: string | null;
    counts: { pending: number; processing: number; successful: number; failed: number };
    lastFailed: { module: string; error: string; at: string } | null; reports: string[];
  } | null;
  changelog?: { total: number; rows: Array<{ day: string; time: string; action: string; module: string; amount: number; who: string; details: string }> } | null;
};
export type OpsCard = {
  title: string; sub?: string;
  stats?: Array<{ label: string; value: string }>;
  rows?: Array<{ a: string; b?: string; c?: string }>;
  link?: { label: string; to: string; search?: Record<string, string> };
};

/* ---------------- understanding the question ---------------- */
const MODULE_WORDS: Array<[string, RegExp]> = [
  ["Shop Delivery", /\bdeliver(y|ies)\b/],
  ["Purchase Tax", /\b(purchase\s*tax|pt\s*entr\w*|vat|supplier\s*invoice\w*)\b/],
  ["Daily Closing", /\b(daily\s*)?clos(ing|ings)\b/],
  ["Wholesale Expense", /\bwholesale\s*expens\w*/],
  ["Wholesale Invoice", /\b(wholesale\s*(invoice|sale)\w*|invoices?)\b/],
  ["Customer Payment", /\b(customer\s*)?payments?\b/],
  ["Sales Return", /\b(sales?\s*)?returns?\b/],
  ["My Wallet", /\b(my\s*)?wallet\b/],
  ["Company Transaction", /\bcompany(\s*(transactions?|txns?))?\b/],
  ["Employee", /\bemployee(\s*entr\w*)?\b|\bsalary\b/],
  ["Shop Entry", /\b(shop\s*entr\w*|shop|entries|entry|sales?|cash\s*sale)\b/],
];
const ACTION_WORDS: Array<[string, RegExp]> = [
  ["Restored", /\b(restor\w*|recover\w*|undo\w*|undeleted?)\b/],
  ["Deleted", /\b(delet\w*|remov\w*|erase\w*|trash\w*)\b/],
  ["Edited", /\b(edit\w*|chang\w*|updat\w*|modif\w*|amend\w*)\b/],
  ["Created", /\b(creat\w*|new|add(ed|s)?|insert\w*)\b/],
];

// Words only the Ops questions need (kept local so other Ask AI answers are not affected).
const LOCAL: Array<[RegExp, string]> = [
  [/(^|\s)(عدل|عدّل)(?=\s|$)/g, " edited "], [/(^|\s)(حذف|حذفت)(?=\s|$)/g, " deleted "],
  [/(^|\s)كيف(?=\s)/g, " $1how to "], [/(^|\s)كم(?=\s)/g, " $1how many "], [/(أربط|اربط|ربط)/g, " connect "], [/(أوقف|اوقف|إيقاف|أطفئ)/g, " turn off "], [/(أشغل|اشغل|تشغيل)/g, " turn on "],
  [/রেজাল্ট|ফলাফল/g, " result "], [/কানেক্টেড|কানেক্ট|সংযুক্ত/g, " connected "], [/আপডেট/g, " update "], [/শেয়ার/g, " share "], [/জব/g, " jobs "],
  [/(^|\s)কে(?=\s|$|\?|,)/g, " $1who "], [/(^|\s)কোন(?=\s|$)/g, " $1which "], [/(কতগুলো|কয়টা|কতটি|কতজন|কয়টি)/g, " how many "],
  [/(^|\s)(কোথায়|কোথা)(?=\s|$|\?)/g, " $1where "], [/(^|\s)হয়নি(?=\s|$)/g, " $1not "], [/(আসেনি|আসছে না|পাচ্ছি না|পাইনি|যায়নি|যাচ্ছে না|হচ্ছে না|হয় না)/g, " not working "],
  [/(কিনা|কি না)/g, " ? "], [/(^|\s)(হয়েছে|হইছে)(?=\s|$)/g, " $1done "], [/(^|\s)আছে(?=\s|$)/g, " $1is "], [/(^|\s)শেষ(?=\s|$)/g, " $1last "],
  [/(^|\s)পায়(?=\s|$)/g, " $1gets "], [/(পাঠায়|পাঠাবে)/g, " sends "], [/(^|\s)(কোনটা|কোনগুলো)(?=\s|$)/g, " $1which "], [/রিপোর্ট/g, " reports "], [/(^|\s)হল(?=\s|$)/g, " $1is "],
  [/(^|\s)هل(?=\s)/g, " is "], [/(^|\s)(لا تصل|لا يصل|لم تصل|لم يصل)\S*/g, " not getting "], [/(^|\s)تعمل(?=\s|$)/g, " working "], [/(^|\s)(آخر|اخر)(?=\s)/g, " last "], [/(^|\s)(من)(?=\s)/g, " $1who "], [/(^|\s)(أي|اي)(?=\s)/g, " $1which "],
];

// Spelling mistakes in the words Ops questions depend on ("notifcation", "sheeet", "dletes") are repaired first.
const VOCAB = ["notification", "notifications", "notify", "notified", "push", "google", "sheet", "sheets", "spreadsheet", "workbook", "sync", "synced", "syncing", "deleted", "delete", "deletes", "removed", "remove", "edited", "edit", "changed", "change", "changes", "restored", "restore", "updated", "updating", "update", "created", "working", "problem", "failed", "error", "which", "email", "gmail", "account", "users", "reports", "report", "device", "devices", "enabled", "entries", "entry", "delivery", "deliveries", "wholesale", "supplier", "invoice", "company", "transaction", "closing", "payment", "wallet", "employee", "return", "expense", "purchase", "receive", "received", "receiving", "getting", "service", "access", "number", "worksheets", "month", "connected", "connect", "share", "paste", "latest", "stuck", "missing"]
VOCAB.push("edits", "where", "still", "added", "create", "adding", "status", "result", "results", "integration", "failed", "failure", "reasons", "paused", "pending", "worksheet", "spreadsheets", "restored", "somebody", "someone", "deletes", "deleting", "wallet", "return", "returns", "customer", "daily", "wholesale", "closing");
const VSET = new Set(VOCAB);
/** Edit distance where swapping two neighbouring letters counts as one mistake. */
function osa(a: string, b: string): number {
  const m = a.length, n = b.length;
  const d: number[][] = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) d[0][j] = j;
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[m][n];
}
export function fixSpelling(text: string): string {
  return text.replace(/[a-z]{4,}/gi, (w) => {
    const lw = w.toLowerCase();
    if (VSET.has(lw)) return w;
    const max = lw.length >= 9 ? 2 : 1;
    let best: string | null = null, bd = 99;
    for (const v of VOCAB) {
      if (Math.abs(v.length - lw.length) > max || v.length < 4) continue;
      const d = osa(lw, v);
      if (d < bd) { bd = d; best = v; }
    }
    return best && bd <= max ? best : w;
  });
}
const norm = (raw: string) => {
  let pre = raw;
  for (const [re, to] of LOCAL) pre = pre.replace(re, to);
  let en = bnToEn(pre);
  for (const [re, to] of LOCAL) en = en.replace(re, to);
  return `${raw} ${fixSpelling(en.toLowerCase())}`.toLowerCase().replace(/[“”"']/g, " ").replace(/\s+/g, " ");
};
const WHO = /\bwho\b|\bwhom\b|\bwhose\b|\bwhich\s+(users?|staff|persons?|people|employees?|accounts?|emails?|e-?mail|mail|gmail|admins?)\b|\b(which|what)\b.*\b(e-?mail|gmail|mail|account)\b|(?:^|\s)(কে|কারা|কার|কাকে)(?=\s|$|\?)|\bمن\b/;
const WHY = /\bwhy\b|\bwhy\s*not\b|\bnot\s+(getting|receiving|received|working|syncing|synced|showing|coming|reaching|arriving|updat\w*)\b|\bdid\s*n'?t\s+(get|receive|come|sync|arrive|show|work)\b|\bdoes\s*n'?t\s+(work|sync|show|come|arrive)\b|\bnot\s+get\b|\bnever\s+(got|came|received|arrived)\b|\bfail(ed|s|ing|ure)?\b|\berror\b|\bproblem\b|\bissue\b|\bstuck\b|\bmissing\b|\bstill\s+(in|there|showing|visible)\b|\bno\s+notif\w*|\bwhat\s+went\s+wrong\b|\bnot\s+syncing\b|\bnot\s+deleted\b/;
const WHEN = /\bwhen\b|\bwhat\s+time\b|\bhow\s+long\s+ago\b|\blast\s+(time|sync\w*|push\w*|notif\w*|sent|success\w*|run|update\w*|attempt)\b|\b(last|latest|next)\s+(?!week|month|year|day)(\w+\s+){0,3}(sync\w*|push\w*|notif\w*|update\w*|sent|run|success\w*)\b|\blatest\b|\bmost\s+recent\b|\bat\s+what\s+time\b|\bwhich\s+(day|date)\b|\bمتى\b/;
const HOWTO = /\bhow\s+(to|do|can|should)\b|\bturn\s+(on|off)\b|\bswitch\s+(on|off)\b|\b(enable|disable|activate|deactivate|setup|set\s*up|configure|connect|share)\b|\bwhere\s+(to|do|can|is)\b/;
const COUNT = /\bhow\s+many\b|\bcount\b|\bnumber\s+of\b|\btotal\b/;
const WHAT = /\b(what|which)\b.*\b(reports?|events?|actions?|modules?|entr(y|ies)|sheets?|tabs?|worksheets?|files?|things|goes|sent|send|notify|notifies|alerts?|notif\w*|push\w*)\b|\blist\b|\bshow\s+all\b/;

export function opsIntent(raw: string): OpsIntent | null {
  const t = norm(raw);
  const isPush = (/\b(notifications?|notifs?|notify|notified|notifies)\b/.test(t) || (/\balerts?\b/.test(t) && /\b(get|gets|getting|receiv\w*|send|sends|sent)\b/.test(t)) || (/\bpush\b/.test(t) && !/\bsync\w*\b/.test(t))) && !/\bpush\s*(up|ups)\b/.test(t);
  const isSheet = (/\b(google\s*(sheets?|drive|integration|workbook)|g\s*-?\s*sheets?|gsheets?|spreadsheets?|workbooks?|service\s*account)\b/.test(t) || (/\bsheets?\b/.test(t) && !/\b(balance|time|price|cheat|work|data|rate)\s*sheets?\b/.test(t)) || /\bsync(ed|ing|s|hronis\w*|hroniz\w*)?\b/.test(t));
  const logWord = /\b(deleted|changed|delete|change|edit|edited|audit)\s*(&|and)?\s*(changed\s*|edited\s*|deleted\s*)?(log|logs|history)\b|\b(delete|edit|change)\s+log\b/.test(t);
  const DEL = "(delet\\w*|remov\\w*|eras\\w*)", EDT = "(edit\\w*|chang\\w*|restor\\w*)";
  const isLog = logWord || new RegExp(`\\blogs?\\b.*\\b${DEL}|\\bwho\\s+${DEL}|\\bwho\\s+${EDT}|\\b(when|why)\\b.*\\b${DEL}|\\bwhen\\b.*\\b${EDT}|\\b${DEL}\\s+(entries|entry|records?|items?|rows?|sales?|invoices?|transactions?)\\b|\\b(what|which|how\\s+many|list|show)\\b.*\\b${DEL}|\\b(how\\s+many|number\\s+of|count\\s+of|total)\\b.*\\b(edits?|changes|${DEL})`).test(t)
    || (/\b(what|which|list|show)\b.*\b(edit\w*|chang\w*)\b/.test(t) && /\b(today|yesterday|this\s+(week|month)|last\s+(week|month)|entr\w*|records?|log)\b/.test(t))
    || /\b(deletes?|edits?)\s+today\b/.test(t)
    || /\b(was|were|got|been)\s+(edit\w*|chang\w*)\b/.test(t) && /\b(what|which|show|list)\b/.test(t);

  let topic: OpsTopic | null = null;
  if (isPush) topic = "push";
  else if (isLog && !/\b(activity\s*log|recent\s+changes?)\b/.test(t)) topic = "changelog";
  else if (isSheet) topic = "gsheet";
  if (!topic) return null;

  const quest = isLog || logWord || WHO.test(t) || WHY.test(t) || WHEN.test(t) || HOWTO.test(t) || COUNT.test(t) || WHAT.test(t)
    || /\?|\b(is|are|was|were|do|does|did|have|has|status|result|results|working|enabled|disabled|synced|syncing|connected|success\w*|on|off|active|ok|okay|fine|done|complete\w*|ready|paused|sent|last|latest|next|which|what)\b/.test(t);
  if (!quest) return null;
  // A bare page name ("notifications settings", "google sheets integration") is a navigation command, not a question.
  if (/^\s*(open\s+|go\s+to\s+|show\s+)?(push\s+)?(notifications?(\s+(center|settings?|page))?|google\s*sheets?(\s+(integration|settings?|page))?)\s*$/.test(t.replace(/\s+/g, " ").trim())) return null;

  let kind: OpsKind = "status";
  if (/\bwhy\b/.test(t)) kind = "why";
  else if (COUNT.test(t) && /\b(how\s+many|number\s+of|count)\b/.test(t)) kind = "count";
  else if (WHY.test(t)) kind = "why";
  else if (WHO.test(t)) kind = "who";
  else if (HOWTO.test(t) && !WHEN.test(t)) kind = "howto";
  else if (COUNT.test(t)) kind = "count";
  else if (WHEN.test(t)) kind = "when";
  else if (WHAT.test(t)) kind = "what";

  let module: string | undefined;
  for (const [label, re] of MODULE_WORDS) if (re.test(t)) { module = label; break; }
  let action: string | undefined;
  for (const [label, re] of ACTION_WORDS) if (re.test(t)) { action = label; break; }
  // "deleted entry" in a log question is the action, not a module.
  const sheet = /\b(google|sheets?|spreadsheet|workbook|gsheet)\b/.test(t);
  return { topic, kind, module, action, sheet };
}

/* ---------------- helpers for answers ---------------- */
const yn = (v: boolean) => (v ? "On" : "Off");
const riyadh = (iso: string | null | undefined) => {
  if (!iso) return "never";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "unknown";
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Riyadh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false }).formatToParts(d);
  const g = (k: string) => p.find((x) => x.type === k)?.value ?? "";
  return `${g("year")}-${g("month")}-${g("day")} ${g("hour")}:${g("minute")}`;
};
const ago = (iso: string | null | undefined, now: number) => {
  if (!iso) return "";
  const m = Math.round((now - new Date(iso).getTime()) / 60000);
  if (!Number.isFinite(m) || m < 0) return "";
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.round(m / 60)} h ago`;
  return `${Math.round(m / 1440)} d ago`;
};
const modLabel = (m?: string) => m ?? "any entry type";
const actLabel = (a?: string) => (a ? a.toLowerCase() : "any action");
const PUSH_LINK = { label: "Open Notification Center", to: "/settings", search: { section: "notifications" } };
const SHEET_LINK = { label: "Open Google Sheets Integration", to: "/settings", search: { section: "google-sheets" } };

/** Who would receive a push for this module + action (names). */
export function pushRecipients(f: NonNullable<OpsFacts["push"]>, module: string, action: string): string[] {
  const names = [...f.admins];
  for (const u of f.users) if (u.access?.[module]?.[action] === true && u.prefs?.[module]?.[action] !== false) names.push(u.name);
  return [...new Set(names)];
}

/* ---------------- push answers ---------------- */
function pushCard(i: OpsIntent, f: OpsFacts, now: number): OpsCard {
  const p = f.push;
  if (!p) return { title: "Push notifications", sub: "Push information is not available right now.", link: PUSH_LINK };
  const mod = i.module, act = i.action;
  const gOn = (m: string, a: string) => (f.isAdmin ? pushRuleOn(p.rules ?? {}, m, a) : p.granted?.[m]?.[a] === true);
  if (i.kind === "why") {
    const m = mod ?? "Shop Entry", a = act ?? "Created";
    const checks: Array<{ ok: boolean; ok_t: string; bad_t: string }> = [
      { ok: p.enabled !== false, ok_t: "Entry push is switched on", bad_t: "Entry push is switched OFF by the admin (Notification Center → Entry push)" },
      { ok: p.myDevices > 0, ok_t: `This account has ${p.myDevices} device(s) registered`, bad_t: "No device is registered for this account. Open Notification Center on your phone and tap Enable on this device" },
      { ok: gOn(m, a), ok_t: `${m} · ${a} is allowed`, bad_t: f.isAdmin ? `${m} · ${a} is switched off in the global rules` : `Admin has not given you access to ${m} · ${a} (Notification Center → Users)` },
      { ok: p.prefs?.[m]?.[a] !== false, ok_t: "You have not muted this event for yourself", bad_t: `You muted ${m} · ${a} for yourself in Notification Center` },
    ];
    const bad = checks.filter((c) => !c.ok);
    return {
      title: `Why a "${m} · ${a}" push may not reach you`,
      sub: bad.length ? `${bad.length} reason${bad.length > 1 ? "s" : ""} found` : "All app settings are fine — also check the phone's notification permission and battery saver. Your own actions do not notify you unless 'Notify myself' is on.",
      stats: [{ label: "Entry push", value: yn(p.enabled !== false) }, { label: "My devices", value: String(p.myDevices) }, { label: "Notify myself", value: p.notifySelf == null ? "admin only" : yn(p.notifySelf) }],
      rows: checks.map((c) => ({ a: c.ok ? c.ok_t : c.bad_t, b: c.ok ? "OK" : "Problem" })),
      link: PUSH_LINK,
    };
  }
  if (i.kind === "who") {
    const m = mod ?? "Shop Entry", a = act ?? "Created";
    if (!f.isAdmin) return { title: "Who gets this push", sub: "Only an admin can see the list of people. You receive it only if the admin gave you access.", stats: [{ label: `${m} · ${a} for me`, value: gOn(m, a) && p.prefs?.[m]?.[a] !== false ? "Yes" : "No" }], link: PUSH_LINK };
    const names = pushRecipients(p, m, a);
    const on = pushRuleOn(p.rules ?? {}, m, a) && p.enabled !== false;
    return {
      title: `Who gets "${m} · ${a}" push`,
      sub: on ? `${names.length} people (admins always, other users only with access)` : "Nobody right now, because this event or the entry push is switched off",
      stats: [{ label: "Event", value: yn(on) }, { label: "People", value: on ? String(names.length) : "0" }],
      rows: on ? names.map((n) => ({ a: n, b: p.admins.includes(n) ? "admin" : "access" })) : [],
      link: PUSH_LINK,
    };
  }
  if (i.kind === "when") {
    return {
      title: "Last push notification",
      sub: p.last ? `${p.last.module} · ${p.last.action}` : "No push has been sent yet",
      stats: [{ label: "Sent at (Saudi time)", value: riyadh(p.last?.at) }, { label: "Ago", value: ago(p.last?.at, now) || "—" }],
      link: PUSH_LINK,
    };
  }
  if (i.kind === "howto") {
    return {
      title: "How to turn push on or off",
      sub: "Settings → Notification Center → Alerts. Use 'Entry push' for everything, the table for each entry type, and 'Enable on this device' for this phone. Admins choose who gets what in the Users tab.",
      stats: [{ label: "Entry push now", value: yn(p.enabled !== false) }, { label: "This device", value: p.myDevices > 0 ? "Registered" : "Not registered" }],
      link: PUSH_LINK,
    };
  }
  if (i.kind === "count") {
    return { title: "Push devices", stats: [{ label: "My devices", value: String(p.myDevices) }, ...(p.totalDevices != null ? [{ label: "All devices", value: String(p.totalDevices) }] : [])], link: PUSH_LINK };
  }
  if (i.kind === "what" || mod || act) {
    const mods = mod ? PUSH_MODULES.filter((x) => x.label === mod) : PUSH_MODULES;
    const rows = mods.map((x) => ({ a: x.label, b: PUSH_ACTIONS.filter((y) => (act ? y.key === act : true) && gOn(x.label, y.key)).map((y) => y.key).join(", ") || "none" }));
    return { title: mod || act ? `Push for ${modLabel(mod)} · ${actLabel(act)}` : "Which events send a push", sub: f.isAdmin ? "Global rules" : "Events you have access to", stats: [{ label: "Entry push", value: yn(p.enabled !== false) }], rows, link: PUSH_LINK };
  }
  return {
    title: "Push notifications", sub: p.enabled !== false ? "Entry push is ON" : "Entry push is OFF",
    stats: [{ label: "Entry push", value: yn(p.enabled !== false) }, { label: "My devices", value: String(p.myDevices) }, ...(p.totalDevices != null ? [{ label: "All devices", value: String(p.totalDevices) }] : []), { label: "Last push", value: p.last ? `${riyadh(p.last.at)}` : "none yet" }],
    link: PUSH_LINK,
  };
}

/* ---------------- Google Sheets answers ---------------- */
function sheetCard(i: OpsIntent, f: OpsFacts, now: number): OpsCard {
  const g = f.gsheet;
  if (!f.isAdmin) return { title: "Google Sheets", sub: "Only an admin can see Google Sheets sync information.", link: SHEET_LINK };
  if (!g) return { title: "Google Sheets", sub: "No Google Sheet is connected yet. Open Google Sheets Integration, share your sheet with the service-account email and paste the sheet link.", link: SHEET_LINK };
  const state = !g.configured ? "Google service account is not set up on the server" : g.reconnectRequired ? "Reconnect required" : g.paused ? "Paused" : g.enabled ? "Auto sync ON" : "Auto sync OFF";
  const c = g.counts;
  if (i.kind === "why") {
    const rows: Array<{ a: string; b?: string }> = [];
    if (!g.configured) rows.push({ a: "The Google service account is not configured on the server", b: "Problem" });
    if (!g.title) rows.push({ a: "No spreadsheet is linked. Share your sheet with the service-account email, then paste its link", b: "Problem" });
    if (!g.enabled) rows.push({ a: "Auto sync is switched off", b: "Problem" });
    if (g.paused) rows.push({ a: "Sync is paused", b: "Problem" });
    if (g.reconnectRequired) rows.push({ a: "Google access was lost — reconnect (share the sheet again as Editor)", b: "Problem" });
    if (c.failed > 0) rows.push({ a: `${c.failed} job(s) failed${g.lastFailed ? ` — last error: ${g.lastFailed.error.slice(0, 140)} (${g.lastFailed.module})` : ""}`, b: "Problem" });
    if (c.pending + c.processing > 0) rows.push({ a: `${c.pending + c.processing} job(s) are waiting in the queue; next try ${riyadh(g.nextAttemptAt)}`, b: "Waiting" });
    if (g.monthFilter) rows.push({ a: `Month file is ${g.monthFilter}: only that month's entries go to the sheet`, b: "Note" });
    if (i.sheet && i.action === "Deleted") rows.push({ a: "A deleted entry leaves the live report but stays in the 'Deleted and Changed Log' worksheet so it can still be found", b: "Note" });
    if (!rows.length) rows.push({ a: `Everything looks healthy. Last success ${riyadh(g.lastSuccessAt)}`, b: "OK" });
    return { title: "Why the Google Sheet may not be updating", sub: rows.some((r) => r.b === "Problem") ? `${rows.filter((r) => r.b === "Problem").length} problem(s) found` : rows.some((r) => r.b === "Waiting") ? "Working — jobs are waiting" : "No problem found", stats: [{ label: "State", value: state }, { label: "Failed", value: String(c.failed) }, { label: "Waiting", value: String(c.pending + c.processing) }], rows, link: SHEET_LINK };
  }
  if (i.kind === "who") {
    return {
      title: "Which account the Google Sheet uses", sub: "Share your Google Sheet with this email as Editor. Tap the email in Google Sheets Integration to copy it.",
      stats: [{ label: "Share with (service account)", value: g.serviceEmail ?? "not configured" }, { label: "Connected by", value: g.accountEmail ?? "—" }, { label: "Sheet", value: g.title ?? "none linked" }], link: SHEET_LINK,
    };
  }
  if (i.kind === "when") {
    return { title: "Last Google Sheet sync", sub: g.lastSuccessAt ? `Last success ${ago(g.lastSuccessAt, now)}` : "No successful sync yet", stats: [{ label: "Last success (Saudi time)", value: riyadh(g.lastSuccessAt) }, { label: "Last attempt", value: riyadh(g.lastAttemptAt) }, { label: "Next try", value: riyadh(g.nextAttemptAt) }], link: SHEET_LINK };
  }
  if (i.kind === "what") {
    return { title: "Reports sent to the Google Sheet", sub: `${g.reports.length} on`, rows: g.reports.map((r) => ({ a: r, b: "On" })), link: SHEET_LINK };
  }
  if (i.kind === "howto") {
    return { title: "How to connect the Google Sheet", sub: "1) Create a Google Sheet. 2) Share it with the service-account email as Editor. 3) Paste the sheet link in Google Sheets Integration and press Connect. 4) Choose which reports to send.", stats: [{ label: "State", value: state }, { label: "Share with", value: g.serviceEmail ?? "—" }], link: SHEET_LINK };
  }
  if (i.kind === "count") {
    return { title: "Google Sheet sync jobs", stats: [{ label: "Successful", value: String(c.successful) }, { label: "Failed", value: String(c.failed) }, { label: "Waiting", value: String(c.pending + c.processing) }], link: SHEET_LINK };
  }
  return {
    title: "Google Sheet sync result", sub: c.failed > 0 ? `${c.failed} job(s) failed` : c.pending + c.processing > 0 ? "Working — some jobs are waiting" : "All synced",
    stats: [{ label: "State", value: state }, { label: "Successful", value: String(c.successful) }, { label: "Failed", value: String(c.failed) }, { label: "Waiting", value: String(c.pending + c.processing) }, { label: "Last success", value: riyadh(g.lastSuccessAt) }, { label: "Month file", value: g.monthFilter ?? "all months" }],
    rows: g.lastFailed ? [{ a: `Last error · ${g.lastFailed.module}`, b: g.lastFailed.error.slice(0, 160), c: riyadh(g.lastFailed.at) }] : [],
    link: SHEET_LINK,
  };
}

/* ---------------- Deleted & Changed Log answers ---------------- */
function logCard(i: OpsIntent, f: OpsFacts, now: number): OpsCard {
  void now;
  const link = { label: "Open Deleted & Changed Log", to: "/settings", search: { section: "google-sheets" } };
  if (!f.isAdmin) return { title: "Deleted & Changed Log", sub: "Only an admin can see who deleted or changed entries.", link };
  const l = f.changelog;
  if (!l) return { title: "Deleted & Changed Log", sub: "The log is not available right now.", link };
  let rows = l.rows;
  if (i.action) rows = rows.filter((r) => r.action.toLowerCase().startsWith(i.action!.toLowerCase().slice(0, 4)) || (i.action === "Edited" && /edit|chang/i.test(r.action)));
  if (i.module) rows = rows.filter((r) => r.module === i.module);
  const noMatch = rows.length === 0 && l.rows.length > 0 && !!(i.action || i.module);
  if (noMatch) rows = l.rows;
  const list = rows.slice(0, 8).map((r) => ({ a: `${r.action} · ${r.module}`, b: `${r.who || "unknown"}${r.amount ? ` · SAR ${r.amount}` : ""}`, c: `${r.day} ${r.time}` }));
  if (i.kind === "why") {
    if (i.sheet) return { title: "Why a deleted entry may still show in the Google Sheet", sub: "The live report sheet changes only when the next sync runs, and the 'Deleted and Changed Log' tab always keeps the deleted copy so it can be found. Check the sync result, and note the log keeps who/when but not the reason.", stats: [{ label: "Entries in log", value: String(l.total) }], rows: list, link };
    return { title: "Why was it deleted or changed?", sub: "The log keeps what changed, who did it and when — the reason is not recorded. Ask the person shown below.", stats: [{ label: "Entries in log", value: String(l.total) }], rows: list, link };
  }
  if (i.kind === "count") return { title: "Deleted & Changed Log count", sub: i.action || i.module ? `Among the latest ${l.rows.length}` : undefined, stats: [{ label: "All entries in log", value: String(l.total) }, { label: `${modLabel(i.module)} · ${actLabel(i.action)}`, value: String(rows.length) }], link };
  if (i.kind === "when") return { title: "When it happened", sub: rows[0] ? `Latest: ${rows[0].action} · ${rows[0].module}` : "Nothing found in the log", stats: [{ label: "Latest (Saudi time)", value: rows[0] ? `${rows[0].day} ${rows[0].time}` : "—" }], rows: list, link };
  if (noMatch && i.kind !== "count") return { title: "Nothing matches that in the log", sub: `No ${modLabel(i.module)} · ${actLabel(i.action)} in the latest log entries. Showing the latest entries instead.`, stats: [{ label: "Entries in log", value: String(l.total) }], rows: list, link };
  if (i.kind === "who") return { title: "Who did it", sub: rows[0] ? `Latest: ${rows[0].who || "unknown"} — ${rows[0].action} ${rows[0].module}` : "Nothing found in the log", stats: [{ label: "Entries in log", value: String(l.total) }], rows: list, link };
  return { title: "Deleted & Changed Log", sub: i.sheet ? "The same list is in the Google Sheet tab 'Deleted and Changed Log'" : "Latest deletes and edits", stats: [{ label: "Entries in log", value: String(l.total) }, { label: "Shown", value: String(list.length) }], rows: list, link };
}

export function buildOpsCard(i: OpsIntent, facts: OpsFacts, now = Date.now()): OpsCard {
  if (i.topic === "push") return pushCard(i, facts, now);
  if (i.topic === "gsheet") return sheetCard(i, facts, now);
  return logCard(i, facts, now);
}
