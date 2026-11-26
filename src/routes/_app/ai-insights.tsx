import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Send, Loader2, Compass, FileText, X, Calendar, ArrowRight, Search, History, Trash2, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { supabase } from "@/integrations/supabase/client";
import { parseSmartQuery } from "@/lib/smart-query";
import { useQueryClient } from "@tanstack/react-query";
import { SEARCH_ENTITIES_KEY, loadSearchEntities } from "@/lib/search-entities";
import { parseErpIntent, hasErpIntent } from "@/lib/erp-query";
import { riyadhToday } from "@/lib/riyadh-time";
import { runMetric, runReport, type MetricResult, type ReportResult } from "@/lib/erp-runner";
import { ErpMetricCard, ErpReportCard } from "@/components/erp-result-card";
import {
  detectNavigationIntent, detectEntryIntent, INSIGHT_SUGGESTIONS,
  resolveQuickRange, type DateQuickRange, type EntryDraft,
} from "@/lib/ai-insights-intent";
import { buildSuggestionPool, rankSuggestions } from "@/lib/search-suggestions";
import { GhostInput } from "@/components/ai-ghost-input";
import { AiHubPanel, type HubTab } from "@/components/ai-hub";
import { buildDictionary, normalizeQuery, suggestCorrection } from "@/lib/erp-dictionary";
import { detectCompareIntent, runCompare, type CompareResult } from "@/lib/ai-compare";
import { runMagicSearch, type MagicSearchResult } from "@/lib/magic-search";
import { MagicSearchCard } from "@/components/magic-search-card";
// Heavy panels — only mount when their data is present.
const AiCompareCard = lazy(() => import("@/components/ai-compare-card").then(m => ({ default: m.AiCompareCard })));
const AiQuickPanels = lazy(() => import("@/components/ai-quick-panels").then(m => ({ default: m.AiQuickPanels })));
const AiShareModal = lazy(() => import("@/components/ai-share-modal").then(m => ({ default: m.AiShareModal })));
import { renderCompareImage } from "@/lib/magic-share";
import { loadHistory, pushHistory, clearHistory, formatWhen, type ChatThread } from "@/lib/ai-chat-history";
import { SAR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { z } from "zod";
import { parseCashierEntry, findCashier, type CashierRef } from "@/lib/ai-cashier-entry";
import { AI_PAGES, exactPage, suggestPages } from "@/lib/ai-pages";
import { aiInterpretCommand } from "@/lib/ai.functions";
import { opsIntent, buildOpsCard } from "@/lib/ai-ops";
import { aiOpsFacts } from "@/lib/ai-ops.functions";
import { routeKeyword, routeEntity, didYouMean, type AnswerCard } from "@/lib/ai-answers";
import { extraRoute, splitQuestions, answerVatByMonth, answerOverdue, answerShopRank, answerWhy, pairIntent } from "@/lib/ai-extra";
import { AiEntryCard } from "@/components/ai-entry-card";
import { pushRecent } from "@/lib/ai-recent";
import { AiUsagePanel } from "@/components/ai-usage-panel";
import { AiAnalysisCard } from "@/components/ai-analysis-card";
import { VoiceMicButton, VoiceStatusPill } from "@/components/voice-mic-button";
import { useUserAccess } from "@/hooks/use-user-access";
import { pageKeyFromPath } from "@/lib/page-access";

export const Route = createFileRoute("/_app/ai-insights")({
  component: AiInsightsPage,
  validateSearch: (s: Record<string, unknown>) =>
    z.object({ q: z.string().optional(), tab: z.enum(["ask", "guide", "pages", "memory", "recent", "credit"]).optional() }).parse(s),
});

type Bubble =
  | { id: string; kind: "user"; text: string }
  | { id: string; kind: "metric"; query: string; result: MetricResult }
  | { id: string; kind: "report"; query: string; result: ReportResult }
  | { id: string; kind: "compare"; query: string; result: CompareResult }
  | { id: string; kind: "navigate"; query: string; to: string; label: string }
  | { id: string; kind: "entry"; query: string; draft: EntryDraft }
  | { id: string; kind: "magic"; query: string; result: MagicSearchResult; target: number | null }
  | { id: string; kind: "delivery"; query: string; title: string; total: number; count: number; amount: number; byShop: Array<{ name: string; count: number; amount: number }>; byMan: Array<{ name: string; count: number }> }
  | { id: string; kind: "answer"; query: string; card: AnswerCard }
  | { id: string; kind: "choose"; query: string; amount: number; date: string | null; name: string; shopId: string | null; shop: string | null; cashierId: string | null; cashier: string | null; employee: string | null }
  | { id: string; kind: "dym"; query: string; options: string[]; title?: string }
  | { id: string; kind: "empty"; query: string; reason: string };

const QUICK_RANGES: { id: DateQuickRange; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "this_week", label: "This Week" },
  { id: "this_month", label: "This Month" },
  { id: "last_month", label: "Last Month" },
  { id: "custom", label: "Custom" },
];

const ROTATING_PLACEHOLDERS = [
  "This Month Azzouz Total Sale",
  "Today Withdraw",
  "Why was cash short yesterday?",
  "Top suppliers this month",
  "Open Shop",
  "23 May Azzouz Purchase 5000",
  "Compare this month vs last month",
  "Business stability score",
];

function localToday() { return riyadhToday(); }
/** Owner notes like "Jashim means Imran" / "Jashim = Imran" rename a word in what is typed. */
function applyAliases(text: string, notes: Array<{ note: string }>): string {
  if (/^\s*(remember|forget|what do you remember|ai memory|memory|ai notes|মনে রাখ|ভুলে যা|মনে আছে)/i.test(text)) return text;
  let out = text;
  for (const n of notes) {
    const m = n.note.match(/^\s*([^=]{2,40}?)\s*(?:=|means|মানে)\s*([^=]{2,40}?)\s*$/i);
    if (!m) continue;
    const from = m[1].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    out = out.replace(new RegExp(`(^|\\s)${from}(?=\\s|$)`, "gi"), `$1${m[2].trim()}`);
  }
  return out;
}
function typedBefore(bubbles: Array<{ id: string; kind: string; text?: string }>, id: string): string | null {
  const i = bubbles.findIndex((x) => x.id === id);
  for (let k = i - 1; k >= 0; k--) if (bubbles[k].kind === "user") return (bubbles[k] as any).text ?? null;
  return null;
}
/** Thumbs-down under an answer: say what you meant; it is saved as a memory note and asked again. */
function FixThis({ typed, onSave }: { typed: string; onSave: (meant: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [meant, setMeant] = useState("");
  const [busy, setBusy] = useState(false);
  if (!open) return <div className="mt-0.5 flex justify-end px-2"><button type="button" aria-label="Wrong answer? Fix it" onClick={() => setOpen(true)} className="flex min-h-9 items-center gap-1 rounded-full px-3 text-[11px] text-muted-foreground"><ThumbsDown className="h-3.5 w-3.5" />Wrong answer?</button></div>;
  return <div className="mx-2 mt-1 rounded-xl border border-border bg-muted/40 p-2.5">
    <p className="text-[12px] font-medium">You typed “{typed}”. What did you mean?</p>
    <div className="mt-1.5 flex gap-2">
      <input value={meant} onChange={(e) => setMeant(e.target.value)} placeholder="for example: Today Azzouz Sale" className="h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base" />
      <Button size="sm" className="h-10" disabled={busy || meant.trim().length < 2} onClick={async () => { setBusy(true); try { await onSave(meant.trim()); setOpen(false); setMeant(""); } finally { setBusy(false); } }}>Save</Button>
    </div>
  </div>;
}
function uid() { return Math.random().toString(36).slice(2, 9); }

function AiInsightsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const search = Route.useSearch();
  const [view, setView] = useState<"ask" | HubTab>((search.tab as any) ?? "ask");
  const access = useUserAccess();
  const [input, setInput] = useState("");
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [loading, setLoading] = useState(false);
  const [quick, setQuick] = useState<DateQuickRange>("this_month");
  const [from, setFrom] = useState<string>("");
  const [to, setTo] = useState<string>("");
  const [parties, setParties] = useState<string[]>([]);
  const [shops, setShops] = useState<string[]>([]);
  const [history, setHistory] = useState<ChatThread[]>([]);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareUrl, setShareUrl] = useState<string | null>(null);
  const [shareCaption, setShareCaption] = useState("");
  const [cashiers, setCashiers] = useState<string[]>([]);
  const [employees, setEmployees] = useState<string[]>([]);
  const [focused, setFocused] = useState(false);
  const [placeholderIdx, setPlaceholderIdx] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [voiceInterim, setVoiceInterim] = useState<string | null>(null);
  const [includeClosed, setIncludeClosed] = useState(false);
  const [openMonthStart, setOpenMonthStart] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Initialize range
  useEffect(() => {
    const r = resolveQuickRange("this_month");
    if (r) { setFrom(r.from); setTo(r.to); }
  }, []);

  // Rotate placeholder every 3.5s when input is empty + unfocused
  useEffect(() => {
    if (input || focused) return;
    const t = setInterval(() => {
      setPlaceholderIdx((i) => (i + 1) % ROTATING_PLACEHOLDERS.length);
    }, 3500);
    return () => clearInterval(t);
  }, [input, focused]);

  // Load entities for suggestions, dictionary, and entity matching
  useEffect(() => {
    let alive = true;
    (async () => {
      const ent = await queryClient.fetchQuery({ queryKey: SEARCH_ENTITIES_KEY, queryFn: loadSearchEntities, staleTime: 10 * 60_000 });
      if (!alive) return;
      const pn = ent.parties, cn = ent.cashiers, en = ent.employees, sn = ent.shops.map((x) => x.name);
      setParties(pn); setCashiers(cn); setEmployees(en); setShops(sn);
      buildDictionary({ shops: sn, cashiers: cn, employees: en, parties: pn, words: ent.words });
    })();
    buildDictionary();
    setHistory(loadHistory());
    // Determine the current open month start = day after the latest closed month end.
    (async () => {
      const { data } = await supabase
        .from("monthly_closings")
        .select("month")
        .eq("status", "closed")
        .order("month", { ascending: false })
        .limit(1);
      const last = data?.[0]?.month;
      if (last) {
        const d = new Date(last);
        // monthly_closings.month is the first day of the closed month; open month starts the following month.
        const next = new Date(d.getFullYear(), d.getMonth() + 1, 1);
        const y = next.getFullYear();
        const m = String(next.getMonth() + 1).padStart(2, "0");
        setOpenMonthStart(`${y}-${m}-01`);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [bubbles, loading]);

  // Debounced suggestions — rank against the NORMALIZED input so typos still surface results
  const [shopRefs, setShopRefs] = useState<Array<{ id: string; name: string }>>([]);
  const pool = useMemo(
    () => buildSuggestionPool(parties, cashiers, employees, shopRefs.map((s) => s.name)),
    [parties, cashiers, employees, shopRefs],
  );
  const [aiNotes, setAiNotes] = useState<Array<{ id: string; note: string }>>([]);
  const [byMap, setByMap] = useState<Record<string, "free" | "claude">>({});
  useEffect(() => {
    (async () => {
      const [sh, nt] = await Promise.all([
        supabase.from("shops").select("id,name").eq("is_deleted", false),
        (supabase as any).from("ai_memory").select("id,note").order("created_at"),
      ]);
      setShopRefs((sh.data ?? []) as any);
      setAiNotes((nt.data ?? []) as any);
    })();
  }, []);
  const [cashierRefs, setCashierRefs] = useState<CashierRef[]>([]);
  useEffect(() => {
    (async () => {
      const { data } = await supabase.from("cashiers").select("id,name,shop_id,shops(name)").eq("is_deleted", false).limit(500);
      setCashierRefs(((data ?? []) as any[]).map((c) => ({ id: c.id, name: c.name, shop_id: c.shop_id, shop_name: c.shops?.name ?? "" })));
    })();
  }, []);
  const [debouncedInput, setDebouncedInput] = useState("");
  useEffect(() => {
    const t = setTimeout(() => setDebouncedInput(input), 120);
    return () => clearTimeout(t);
  }, [input]);

  const autocompletes = useMemo(() => {
    const trimmed = debouncedInput.trim();
    if (trimmed.length < 1) return [];
    const norm = normalizeQuery(trimmed) || trimmed;
    const primary = rankSuggestions(norm, pool, 7);
    if (primary.length >= 3 || norm.toLowerCase() === trimmed.toLowerCase()) return primary;
    const fallback = rankSuggestions(trimmed, pool, 7);
    return Array.from(new Set([...primary, ...fallback])).slice(0, 7);
  }, [debouncedInput, pool]);

  const quickEntry = useMemo(() => (focused ? parseNameAmount(input) : null), [focused, input, shopRefs, cashierRefs, employees]);
  const pageSuggestions = useMemo(
    () => suggestPages(debouncedInput, 6).filter((p) => { const k = pageKeyFromPath(p.to); return !k || access.hasPage(k); }),
    [debouncedInput, access],
  );
  // (suggestions + scroll effects defined above)

  function pickQuick(r: DateQuickRange) {
    setQuick(r);
    if (r === "custom") return;
    const range = resolveQuickRange(r);
    if (range) { setFrom(range.from); setTo(range.to); }
  }

  /** "Azzouz 1000", "Imran 500", "1000 Azzouz", "azz 1000" → who + how much (no Enter needed to preview). */
  function parseNameAmount(txt: string) {
    const m = txt.match(/^\s*(?:(?:today|yesterday)\s+)?(.+?)\s+(\d+(?:\.\d+)?)\s*(?:sar|riyal|ريال)?\s*$/i) || txt.match(/^\s*(\d+(?:\.\d+)?)\s*(?:sar|riyal|ريال)?\s+(.+?)\s*$/i);
    if (!m) return null;
    const nameRaw = (/^\d/.test(m[1]) ? m[2] : m[1]).trim();
    const amount = Number(/^\d/.test(m[1]) ? m[1] : m[2]);
    if (!(amount > 0) || nameRaw.length < 2) return null;
    const low = nameRaw.toLowerCase();
    const shop = shopRefs.find((x) => x.name.toLowerCase() === low) ?? (low.length >= 3 ? shopRefs.find((x) => x.name.toLowerCase().startsWith(low)) : undefined);
    const csh = !shop ? findCashier(nameRaw, cashierRefs) : null;
    const c = csh && !Array.isArray(csh) ? csh : null;
    const emp = !shop && !c ? employees.find((x) => x.toLowerCase() === low) : null;
    if (!shop && !c && !emp) return null;
    return {
      amount, date: parseSmartQuery(txt).dateFrom ?? null,
      name: c?.name ?? shop?.name ?? emp ?? nameRaw,
      shopId: shop?.id ?? c?.shop_id ?? null, shop: shop?.name ?? c?.shop_name ?? null,
      cashierId: c?.id ?? null, cashier: c?.name ?? null, employee: emp ?? null,
    };
  }

  /** Start an entry from a suggestion: note box opens with a ready-made start. */
  function startEntry(info: NonNullable<ReturnType<typeof parseNameAmount>>, type: EntryDraft["type"]) {
    const who = (info.cashier ?? info.shop ?? info.employee ?? "").toLowerCase();
    const needs = type === "expense" || type === "withdraw" || type === "purchase";
    const label = type === "employee_given" ? "given" : type === "employee_received" ? "received" : type === "sale" ? "sale" : type;
    const noteAuto = needs ? `${who} ${label} ` : null;
    const draft: EntryDraft = { kind: "entry", type, amount: info.amount, date: info.date, shop: info.shop, party: null, employee: info.employee, note: noteAuto, noteAuto, cashier: info.cashier, cashierId: info.cashierId, shopId: info.shopId };
    pushRecent(`${info.name} ${info.amount} ${label}`);
    setInput("");
    setBubbles((b) => [...b, { id: uid(), kind: "user", text: `${info.name} ${info.amount} · ${label}` }, { id: uid(), kind: "entry", query: info.name, draft }]);
  }

  async function run(rawQ: string) {
    setView("ask");
    const original = applyAliases(rawQ.trim(), aiNotes);
    if (!original) return;
    pushRecent(rawQ.trim());

    // Several questions in one message ("Today Azzouz sale and Nujum expense") → answer each in order.
    {
      const parts = splitQuestions(original);
      if (parts.length > 1) {
        setInput("");
        for (const p of parts) await run(p);
        return;
      }
    }

    // ERP dictionary pass: insert missing spaces ("20mayazzouzsale"),
    // fix typos ("azzoz"→"azzouz", "wdraw"→"withdraw"), expand "20may"→"20 may".
    const normalized = normalizeQuery(original) || original;
    const text = normalized;
    const corrected = suggestCorrection(original);

    setInput("");
    setBubbles((b) => [...b, { id: uid(), kind: "user", text: original }]);
    if (corrected && corrected.toLowerCase() !== original.toLowerCase()) {
      toast.message("Auto-corrected", { description: `Interpreted as: ${corrected}` });
    }

    // --- AI memory: "remember: ...", "what do you remember", "forget 2" ---
    const memAdd = original.match(/^\s*(?:remember|মনে রাখ\S*)\s*[:\-]?\s+(.{2,300})$/i);
    if (memAdd) {
      const note = memAdd[1].trim();
      const { data, error } = await (supabase as any).from("ai_memory").insert({ note }).select("id,note").single();
      if (error) { setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not save to memory: " + error.message }]); return; }
      setAiNotes((n) => [...n, data]);
      setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: { title: "Remembered", sub: "AI memory", rows: [{ a: note }] } }]);
      return;
    }
    // A shop name on its own: ask what about it (a customer with the same name is offered too).
    const shopAlone = shops.find((n) => n.toLowerCase() === original.trim().toLowerCase());
    if (shopAlone) {
      const options = [`Today ${shopAlone} Sale`, `Today ${shopAlone} Expense`, `${shopAlone} Report`];
      if (parties.some((n) => n.toLowerCase() === shopAlone.toLowerCase())) options.push(`${shopAlone} statement`);
      setBubbles((b) => [...b, { id: uid(), kind: "dym", query: text, options, title: `What do you want for ${shopAlone}?` }]);
      return;
    }
    if (/^\s*(what do you remember|ai memory|memory|ai notes|মনে আছে.*)\s*\??$/i.test(original)) {
      setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: { title: "What I remember", sub: aiNotes.length ? "Say: forget 1  (or: forget all)" : "Nothing yet — say: remember: <something>", rows: aiNotes.map((n, i) => ({ a: `${i + 1}. ${n.note}` })) } }]);
      return;
    }
    const memDel = original.match(/^\s*(?:forget|ভুলে যা\S*)\s+(\d+|all)\s*$/i);
    if (memDel) {
      const targets = memDel[1].toLowerCase() === "all" ? aiNotes : aiNotes.slice(Number(memDel[1]) - 1, Number(memDel[1]));
      for (const t of targets) await (supabase as any).from("ai_memory").delete().eq("id", t.id);
      setAiNotes((n) => n.filter((x) => !targets.some((t) => t.id === x.id)));
      setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: { title: targets.length ? `Forgot ${targets.length} note(s)` : "Nothing to forget", sub: "AI memory" } }]);
      return;
    }

    // --- "Azzouz 1000" / "Imran 500" → ask what kind of entry ---
    {
      const info = parseNameAmount(original);
      if (info) {
        setBubbles((b) => [...b, { id: uid(), kind: "choose", query: text, amount: info.amount, date: info.date, name: info.name, shopId: info.shopId, shop: info.shop, cashierId: info.cashierId, cashier: info.cashier, employee: info.employee }]);
        return;
      }
    }

    const allowedPage = (to: string) => { const k = pageKeyFromPath(to); return !k || access.hasPage(k); };
    const goPage = (label: string, to: string, search?: Record<string, string>) => {
      if (!allowedPage(to)) {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `Access Restricted — you can't open ${label}.` }]);
        return;
      }
      setBubbles((b) => [...b, { id: uid(), kind: "navigate", query: text, to, label }]);
      setTimeout(() => navigate({ to: to as any, search: search as any }), 400);
    };

    const ex = exactPage(original);
    if (ex) { goPage(ex.label, ex.to, ex.search); return; }

    const ce = parseCashierEntry(original, cashierRefs);
    if (ce) {
      if (!ce.ok && "unknownCashier" in ce) {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `No cashier with that name. Cashiers: ${ce.unknownCashier.join(", ")}.` }]);
        return;
      }
      if (!ce.ok) {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `Multiple cashiers match: ${ce.ambiguous.join(", ")}. Please write the full name.` }]);
        return;
      }
      setBubbles((b) => [...b, { id: uid(), kind: "entry", query: text, draft: ce.draft }]);
      setHistory((h) => [pushHistory({ query: text, summary: `Draft: ${ce.draft.type} ${SAR(ce.draft.amount)} · ${ce.draft.cashier}` }), ...h]);
      return;
    }

    const opsQ = opsIntent(original);
    if (opsQ) {
      setLoading(true);
      try {
        const facts = await aiOpsFacts({ data: { topic: opsQ.topic } });
        const card = buildOpsCard(opsQ, facts) as AnswerCard;
        setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card }]);
        setHistory((h) => [pushHistory({ query: text, summary: card.title }), ...h]);
      } catch {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not read that information right now. Please try again." }]);
      } finally { setLoading(false); }
      return;
    }

    const nav = detectNavigationIntent(text);
    if (nav) {
      const key = pageKeyFromPath(nav.to);
      if (key && !access.hasPage(key)) {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `Access Restricted — you can't open ${nav.label}. Ask an admin to grant access.` }]);
        return;
      }
      setBubbles((b) => [...b, { id: uid(), kind: "navigate", query: text, to: nav.to, label: nav.label }]);
      setTimeout(() => navigate({ to: nav.to as any }), 400);
      return;
    }


    setLoading(true);
    try {
      const sq = parseSmartQuery(text);
      const erp = parseErpIntent(text, { shops, cashiers, employees, parties });

      const draft = detectEntryIntent(text, sq, erp);
      if (draft) {
        setBubbles((b) => [...b, { id: uid(), kind: "entry", query: text, draft }]);
        setHistory((h) => [pushHistory({ query: text, summary: `Draft: ${draft.type} ${SAR(draft.amount)}` }), ...h]);
        return;
      }

      const bounds = {
        from: sq.dateFrom ?? from ?? null,
        to: sq.dateTo ?? to ?? null,
      };

      // Delivery questions: "Today Azzouz Delivery", "Last month delivery"
      if (/\bdeliver(y|ies)\b/i.test(text)) {
        let q = (supabase as any).from("shop_deliveries").select("shop_id,entry_date,lines,total_count,total_amount,shops(name)").limit(2000);
        if (bounds.from) q = q.gte("entry_date", bounds.from);
        if (bounds.to) q = q.lte("entry_date", bounds.to);
        if (erp.scope !== "all" && erp.scope !== "warehouse") {
          const { data: sh } = await supabase.from("shops").select("id").ilike("name", erp.scope).limit(1);
          if (sh?.[0]?.id) q = q.eq("shop_id", sh[0].id);
        }
        const { data: rows, error } = await q;
        if (error) throw error;
        const shopMap = new Map<string, { name: string; count: number; amount: number }>();
        const manMap = new Map<string, number>();
        let count = 0, amount = 0;
        for (const r of (rows ?? []) as any[]) {
          count += Number(r.total_count) || 0; amount += Number(r.total_amount) || 0;
          const nm = r.shops?.name ?? "Shop";
          const e = shopMap.get(nm) ?? { name: nm, count: 0, amount: 0 };
          e.count += Number(r.total_count) || 0; e.amount += Number(r.total_amount) || 0; shopMap.set(nm, e);
          for (const l of (r.lines ?? []) as any[]) manMap.set(l.name, (manMap.get(l.name) ?? 0) + (Number(l.count) || 0));
        }
        const title = `Delivery · ${erp.scope !== "all" && erp.scope !== "warehouse" ? erp.scope : "All shops"} · ${bounds.from ?? "start"} → ${bounds.to ?? "today"}`;
        setBubbles((b) => [...b, { id: uid(), kind: "delivery", query: text, title, total: (rows ?? []).length, count, amount, byShop: [...shopMap.values()], byMan: [...manMap.entries()].map(([name, c]) => ({ name, count: c })).sort((a, b) => b.count - a.count) }]);
        setHistory((h) => [pushHistory({ query: text, summary: `Delivery · ${count} orders` }), ...h]);
        return;
      }

      // VAT by month · overdue invoices · "which shop …" · "A or B …" · "why …"
      try {
        const ex = extraRoute(text, shops);
        if (ex) {
          if (ex.kind === "pair") {
            const result = await runCompare(pairIntent(ex.a, ex.b, text), bounds);
            setBubbles((b) => [...b, { id: uid(), kind: "compare", query: text, result }]);
            setHistory((h) => [pushHistory({ query: text, summary: `Compare ${result.aLabel} vs ${result.bLabel}` }), ...h]);
            return;
          }
          const card = ex.kind === "vat-month" ? await answerVatByMonth(bounds)
            : ex.kind === "overdue" ? await answerOverdue(ex.days)
            : ex.kind === "shop-rank" ? await answerShopRank(ex.metric, ex.order, bounds, shops)
            : await answerWhy(ex.metric, ex.shop, bounds, !!ex.profit);
          setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card }]);
          setHistory((h) => [pushHistory({ query: text, summary: card.title }), ...h]);
          return;
        }
      } catch { /* fall through to the other answers */ }

      try {
        const kw = await routeKeyword(text, bounds);
        if (kw) {
          setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: kw }]);
          setHistory((h) => [pushHistory({ query: text, summary: kw.title }), ...h]);
          return;
        }
      } catch { /* fall through to the other answers */ }

      const cmp = detectCompareIntent(text, { shops, cashiers, employees, parties });
      if (cmp) {
        const result = await runCompare(cmp, bounds);
        setBubbles((b) => [...b, { id: uid(), kind: "compare", query: text, result }]);
        setHistory((h) => [pushHistory({ query: text, summary: `Compare ${result.aLabel} vs ${result.bLabel}` }), ...h]);
        return;
      }

      if (hasErpIntent(erp)) {
        if (erp.reportMode || !erp.metric) {
          const result = await runReport(erp, bounds);
          setBubbles((b) => [...b, { id: uid(), kind: "report", query: text, result }]);
          setHistory((h) => [pushHistory({ query: text, summary: `Report · ${result.scopeLabel}` }), ...h]);
        } else {
          const result = await runMetric(erp, bounds);
          if (result) {
            setBubbles((b) => [...b, { id: uid(), kind: "metric", query: text, result }]);
            setHistory((h) => [pushHistory({ query: text, summary: `${result.label}: ${SAR(result.value)}` }), ...h]);
          } else {
            setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "No matching data found." }]);
          }
        }
        return;
      }

      // Magic Search — number, free-text, or date lookup across the whole ERP.
      // Triggers when the query has a concrete value/text/date but no ERP
      // metric, no scope (shop/cashier/employee/party), and no report intent.
      const hasMagicSignal =
        sq.amount != null ||
        (sq.text && sq.text.trim().length >= 2) ||
        sq.dateFrom != null;
      if (hasMagicSignal) {
        // Default search scope: current open month only. Closed-month rows stay
        // inside Monthly Closing History. Toggle "Include Closed Months" to
        // search the full ERP history.
        let magicFrom = sq.dateFrom ?? bounds.from;
        if (!includeClosed && openMonthStart) {
          if (!magicFrom || magicFrom < openMonthStart) magicFrom = openMonthStart;
        }
        const magic = await runMagicSearch({
          amount: sq.amount,
          text: sq.text?.trim() || null,
          dateFrom: magicFrom,
          dateTo: sq.dateTo ?? bounds.to,
        });
        if (magic.exact.length > 0 || magic.nearby.length > 0) {
          const scopeNote = includeClosed ? "all history" : "current open month";
          setBubbles((b) => [...b, { id: uid(), kind: "magic", query: text, result: magic, target: sq.amount }]);
          setHistory((h) => [pushHistory({ query: text, summary: `Magic · ${magic.exact.length + magic.nearby.length} hits · ${scopeNote}` }), ...h]);
          return;
        }
      }

      try {
        const ent = await routeEntity(original, bounds);
        if (ent) {
          setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: ent }]);
          setHistory((h) => [pushHistory({ query: text, summary: ent.title }), ...h]);
          return;
        }
      } catch { /* fall through */ }

      // Nothing matched locally → ask the AI (free model first, Claude only if needed).
      try {
        const ai = await aiInterpretCommand({ data: {
          text: original,
          pages: AI_PAGES.filter((p) => allowedPage(p.to)).map((p) => ({ id: p.id, label: p.label })),
          cashiers: cashierRefs.map((c) => c.name), shops, notes: aiNotes.map((n) => n.note),
        } });
        const r: any = ai.result;
        if (r?.action === "navigate") {
          const pg = AI_PAGES.find((p) => p.id === r.pageId);
          if (pg) { goPage(pg.label, pg.to, pg.search); return; }
        } else if (r?.action === "entry" && ["expense", "purchase", "withdraw"].includes(r.type) && Number(r.amount) > 0) {
          const c = findCashier(String(r.cashier ?? ""), cashierRefs);
          if (c && !Array.isArray(c)) {
            const draft: EntryDraft = { kind: "entry", type: r.type, amount: Number(r.amount), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") ? r.date : null, shop: c.shop_name, party: null, employee: null, note: r.note ? String(r.note) : null, cashier: c.name, cashierId: c.id, shopId: c.shop_id };
            const nid = uid();
            setByMap((m) => ({ ...m, [nid]: ai.by }));
            setBubbles((b) => [...b, { id: nid, kind: "entry", query: text, draft }]);
            return;
          }
        }
      } catch { /* AI unavailable — fall through to the normal report */ }

      if (sq.amount != null && !(sq.text && sq.text.trim().length >= 2)) {
        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `No entry with ${SAR(sq.amount!)} or a nearby amount found ${includeClosed ? "in all history" : "in the current open month"}.${includeClosed ? "" : " Turn on “Include closed months” to search older months."}` }]);
        return;
      }

      if (erp.scope === "all" && sq.dateFrom == null && !erp.cashier && !erp.employee && !erp.party) {
        const options = await didYouMean(original, shops, cashiers, employees, parties);
        setBubbles((b) => [...b, { id: uid(), kind: "dym", query: text, options }]);
        return;
      }

      const result = await runReport(erp, bounds);
      setBubbles((b) => [...b, { id: uid(), kind: "report", query: text, result }]);
      setHistory((h) => [pushHistory({ query: text, summary: `Report · ${result.scopeLabel}` }), ...h]);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to run query");
      setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not understand. Try a different query." }]);
    } finally {
      setLoading(false);
    }
  }

  async function saveDraft(draft: EntryDraft) {
    try {
      const { data: userData } = await supabase.auth.getUser();
      const userId = userData?.user?.id;
      if (!userId) throw new Error("Not signed in");
      const date = draft.date ?? localToday();

      if ((draft.type === "expense" || draft.type === "withdraw" || draft.type === "purchase") && (draft.shopId || draft.shop) && !draft.note?.trim()) {
        toast.error("Note is required — tap Edit and write a note");
        return;
      }
      if (draft.noteAuto && draft.note?.trim() === draft.noteAuto.trim() && draft.type !== "sale") {
        toast.error("Write what it was for in the note");
        return;
      }
      if (draft.type === "sale") {
        if (!draft.shopId) { toast.error("Select a shop (tap Edit)"); return; }
        const { error } = await supabase.from("shop_entries").insert({
          txn_date: date, shop_id: draft.shopId, cashier_id: draft.cashierId ?? null, entry_type: "sale", created_by: userId,
          cash_sale: draft.amount, pos_sale: 0, bank_sale: 0, credit_sale: 0, due_receivable: 0, difference: 0,
          purchase_amount: 0, expense_amount: 0, withdraw_amount: 0, notes: draft.note,
        } as any);
        if (error) throw error;
        queryClient.invalidateQueries({ queryKey: ["shop_entries"] });
        toast.success("Sale saved");
        navigate({ to: "/shop" });
        return;
      }
      if (draft.type === "expense" || draft.type === "withdraw" || draft.type === "purchase") {
        let shopId: string | null = draft.shopId ?? null;
        if (!shopId && draft.shop) {
          const { data: s } = await supabase.from("shops").select("id").ilike("name", draft.shop).limit(1);
          shopId = s?.[0]?.id ?? null;
        }
        if (shopId) {
          const payload: any = {
            txn_date: date, shop_id: shopId, entry_type: draft.type, created_by: userId,
            notes: draft.note, cashier_id: draft.cashierId ?? null,
            purchase_amount: draft.type === "purchase" ? draft.amount : 0,
            expense_amount: draft.type === "expense" ? draft.amount : 0,
            withdraw_amount: draft.type === "withdraw" ? draft.amount : 0,
          };
          const { error } = await supabase.from("shop_entries").insert(payload);
          if (error) throw error;
          toast.success("Entry saved");
          navigate({ to: "/shop" });
          return;
        }
        const { error } = await supabase.from("transactions").insert({
          txn_date: date,
          type: draft.type === "purchase" ? "purchase" : draft.type,
          amount: draft.amount,
          notes: draft.note,
          created_by: userId,
          payment_method: "cash",
        } as any);
        if (error) throw error;
        toast.success("Transaction saved");
        navigate({ to: "/summary" });
        return;
      }

      if (draft.type === "employee_given" || draft.type === "employee_received") {
        if (!draft.employee) {
          toast.error("Employee not specified");
          return;
        }
        const { data: emp } = await supabase.from("employees").select("id").ilike("name", draft.employee).limit(1);
        const empId = emp?.[0]?.id;
        if (!empId) throw new Error("Employee not found");
        const { error } = await supabase.from("employee_entries").insert({
          txn_date: date,
          employee_id: empId,
          entry_type: draft.type === "employee_given" ? "given" : "received",
          amount: draft.amount,
          notes: draft.note,
          created_by: userId,
        } as any);
        if (error) throw error;
        toast.success("Employee entry saved");
        navigate({ to: "/employees" });
        return;
      }
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save");
    }
  }

  function clearAll() { setBubbles([]); }

  // Auto-run a query passed via ?q=… (used by the global floating AI button)
  const ranOnceRef = useRef<string | null>(null);
  useEffect(() => {
    const q = (search?.q ?? "").toString().trim();
    if (!q || ranOnceRef.current === q) return;
    // Wait for shop / customer names to load (up to 2.5 s) so names like "Azzouz" are recognised.
    const t = setTimeout(() => { ranOnceRef.current = q; void run(q); }, shops.length ? 150 : 2500);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search?.q, shops.length]);

  const currentPlaceholder = ROTATING_PLACEHOLDERS[placeholderIdx];

  const renderBubble = (b: Bubble): JSX.Element => {
          if (b.kind === "user") {
            return (
              <div key={b.id} className="flex justify-end animate-fade-in">
                <div className="max-w-[85%] rounded-2xl rounded-tr-md bg-gradient-to-br from-primary to-primary/85 px-3.5 py-2 text-sm text-primary-foreground shadow-md">
                  {b.text}
                </div>
              </div>
            );
          }
          if (b.kind === "metric") return <div key={b.id} className="animate-fade-in"><ErpMetricCard r={b.result} query={b.query} /></div>;
          if (b.kind === "report") return <div key={b.id} className="animate-fade-in"><ErpReportCard r={b.result} query={b.query} /></div>;
          if (b.kind === "navigate") {
            return (
              <Card key={b.id} className="m-2 flex items-center gap-3 border-primary/20 bg-gradient-to-br from-primary/10 via-background to-background p-3 animate-fade-in">
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
                  <Compass className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">Navigating</p>
                  <p className="truncate text-sm font-medium">Opening {b.label}…</p>
                </div>
                <ArrowRight className="h-4 w-4 text-muted-foreground" />
              </Card>
            );
          }
          if (b.kind === "entry") {
            return (
              <AiEntryCard key={b.id} draft={b.draft} cashiers={cashierRefs} shops={shopRefs}
                onChange={(nd) => setBubbles((bs) => bs.map((x) => (x.id === b.id && x.kind === "entry" ? { ...x, draft: nd } : x)))}
                onSave={(d) => saveDraft(d)}
                onCancel={() => setBubbles((bs) => bs.filter((x) => x.id !== b.id))} />
            );
          }
          if (b.kind === "choose") {
            const mk = (type: EntryDraft["type"]) => {
              const who = (b.cashier ?? b.shop ?? b.employee ?? "").toLowerCase();
              const needs = type === "expense" || type === "withdraw" || type === "purchase";
              const noteAuto = needs ? `${who} ${type} ` : null;
              const draft: EntryDraft = { kind: "entry", type, amount: b.amount, date: b.date, shop: b.shop, party: null, employee: b.employee, note: noteAuto, noteAuto, cashier: b.cashier, cashierId: b.cashierId, shopId: b.shopId };
              setBubbles((bs) => bs.map((x) => (x.id === b.id ? { id: b.id, kind: "entry", query: b.query, draft } : x)));
            };
            const opts: Array<[EntryDraft["type"], string]> = b.employee ? [["employee_given", "Given to employee"], ["employee_received", "Received from employee"]] : [["expense", "Expense"], ["withdraw", "Withdraw"], ["purchase", "Purchase"], ["sale", "Cash Sale"]];
            return (
              <Card key={b.id} className="m-2 p-3.5 animate-fade-in">
                <p className="text-sm font-semibold">{b.name} · {SAR(b.amount)}</p>
                <p className="text-[12px] text-muted-foreground">What is this amount?</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {opts.map(([k, l]) => <button key={k} type="button" onClick={() => mk(k)} className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary">{l}</button>)}
                  {b.shop && !b.employee && <button type="button" onClick={() => run(`Today ${b.shop} Delivery`)} className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary">Delivery</button>}
                  <button type="button" onClick={() => run(String(b.amount))} className="rounded-full border border-border px-3 py-1 text-[12px] font-medium">Search {b.amount}</button>
                </div>
              </Card>
            );
          }
          if (b.kind === "answer") {
            const c = b.card;
            return (
              <Card key={b.id} className="m-2 p-3.5 animate-fade-in">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">{c.sub ?? "Answer"}</p>
                <p className="mt-0.5 text-base font-semibold">{c.title}</p>
                {c.stats && c.stats.length > 0 && (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {c.stats.map((x) => <div key={x.label} className="rounded-xl bg-muted/50 p-2.5"><p className="text-[10px] text-muted-foreground">{x.label}</p><p className="text-sm font-bold tabular-nums">{x.value}</p></div>)}
                  </div>
                )}
                {c.rows && c.rows.length > 0 && (
                  <ul className="mt-2.5 divide-y divide-border/50 text-[12px]">
                    {c.rows.map((r, i) => <li key={i} className="flex items-start justify-between gap-3 py-1.5"><span className="font-medium">{r.a}</span><span className="text-right text-muted-foreground">{r.b}{r.c ? <><br />{r.c}</> : null}</span></li>)}
                  </ul>
                )}
                {c.link && <div className="mt-3 flex justify-end"><Button size="sm" variant="outline" onClick={() => navigate({ to: c.link!.to as any, search: c.link!.search as any })}>{c.link.label}</Button></div>}
              </Card>
            );
          }
          if (b.kind === "dym") {
            return (
              <Card key={b.id} className="m-2 p-3.5 animate-fade-in">
                {b.options.length ? (<>
                  <p className="text-sm font-semibold">{b.title ?? "Do you mean…?"}</p>
                  <p className="text-[12px] text-muted-foreground">{b.title ? "Tap one:" : "These look close to what you typed. Tap one:"}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {b.options.map((o) => <button key={o} type="button" onClick={() => run(o)} className="min-h-9 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary">{o}</button>)}
                  </div>
                </>) : (<>
                  <p className="text-sm font-semibold">I could not understand that</p>
                  <p className="text-[12px] text-muted-foreground">Nothing in the app looks close to “{b.query}”. Try a shop name with Sale or Expense (for example “Azzouz sale today”), or see examples of what you can ask.</p>
                </>)}
                <div className="mt-2.5 flex justify-end"><Button size="sm" variant="outline" onClick={() => setView("guide")}>What to ask</Button></div>
              </Card>
            );
          }
          if (b.kind === "delivery") {
            return (
              <Card key={b.id} className="m-2 p-3.5 animate-fade-in">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">{b.title}</p>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div className="rounded-xl bg-muted/50 p-2.5"><p className="text-[10px] text-muted-foreground">Deliveries</p><p className="text-xl font-bold tabular-nums">{b.count}</p></div>
                  <div className="rounded-xl bg-muted/50 p-2.5"><p className="text-[10px] text-muted-foreground">Amount</p><p className="text-xl font-bold tabular-nums">{SAR(b.amount)}</p></div>
                </div>
                {b.byShop.length > 0 && <ul className="mt-2.5 space-y-1 text-[12px]">{b.byShop.map((x) => <li key={x.name} className="flex justify-between"><span>{x.name}</span><span className="tabular-nums">{x.count} · {SAR(x.amount)}</span></li>)}</ul>}
                {b.byMan.length > 0 && <div className="mt-2.5 border-t border-border/50 pt-2"><p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">By delivery man</p><ul className="space-y-1 text-[12px]">{b.byMan.map((x) => <li key={x.name} className="flex justify-between"><span>{x.name}</span><span className="tabular-nums">{x.count}</span></li>)}</ul></div>}
                {b.total === 0 && <p className="mt-2 text-[12px] text-muted-foreground">No delivery entries in this period.</p>}
              </Card>
            );
          }
          if (b.kind === "compare") {
            return (
              <div key={b.id} className="animate-fade-in">
                <Suspense fallback={<Card className="m-2 p-4 text-xs text-muted-foreground">Loading comparison…</Card>}>
                  <AiCompareCard
                    r={b.result}
                    onShare={() => {
                      setShareUrl(renderCompareImage(b.result, b.query));
                      setShareCaption(`*AI Compare*\n${b.result.aLabel} vs ${b.result.bLabel}\n${b.result.dateLabel}\n— ShRiAh Group`);
                      setShareOpen(true);
                    }}
                  />
                </Suspense>
              </div>
            );
          }
          if (b.kind === "magic") {
            return (
              <div key={b.id} className="animate-fade-in">
                <MagicSearchCard result={b.result} query={b.query} target={b.target} />
              </div>
            );
          }
          return (
            <Card key={b.id} className="m-2 flex items-center gap-3 p-3 animate-fade-in">
              <FileText className="h-4 w-4 text-muted-foreground" />
              <p className="text-sm text-muted-foreground">{b.reason}</p>
            </Card>
          );
  };

  if (!access.loading && !access.isAdmin) {
    return <div className="p-6 text-center text-sm text-muted-foreground">ShRiAh AI is for admins only.</div>;
  }

  return (
    <div className="mobile-page-stack mx-auto max-w-3xl">
      {view === "ask" && <AiUsagePanel />}
      {view === "ask" && <AiAnalysisCard />}
      {/* === AI SEARCH BAR (normal document flow) === */}
      <div className="-mx-3 mb-4 px-3 pb-3 pt-2 md:-mx-6 md:px-6">

        {/* Header row — hidden when compact to free vertical space */}
        <div className={cn(
          "mb-2 flex items-center justify-between gap-2",
        )}>
          <div className="flex items-center gap-2">
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/60 text-primary-foreground shadow-sm">
              <Sparkles className="h-3.5 w-3.5" />
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80">Assistant</p>
              <h1 className="font-display text-base font-bold leading-none">ShRiAh AI</h1>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
          <button
            onClick={() => setFiltersOpen((v) => !v)}
             className="flex items-center gap-1 rounded-full border border-border/60 bg-background px-2.5 py-1 text-[10px] font-medium text-foreground/70 hover:bg-muted"
          >
            <Calendar className="h-3 w-3" />
            {QUICK_RANGES.find((r) => r.id === quick)?.label ?? "Range"}
          </button>
          </div>
        </div>

        <div className="-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1">
          {([["ask", "Ask"], ["guide", "What to ask"], ["pages", "Pages"], ["memory", "Teach"], ["recent", "Recent"], ["credit", "Credit"]] as Array<["ask" | HubTab, string]>).map(([k, l]) => (
            <button
              key={k}
              type="button"
              onClick={() => setView(k)}
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors",
                view === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground/80 hover:bg-muted",
              )}
            >
              {l}
            </button>
          ))}
        </div>

        <form
          onSubmit={(e) => { e.preventDefault(); run(input); }}
          className={cn(
            "group relative flex items-center gap-2 rounded-2xl border bg-background p-2 pl-3 shadow-sm transition-all",
            focused
              ? "border-primary/50 ring-2 ring-primary/20 shadow-[0_0_40px_-8px_hsl(var(--primary)/0.35)]"
              : "border-border/60",
          )}
        >
          <Search className={cn("h-4 w-4 shrink-0 transition-colors", focused ? "text-primary" : "text-muted-foreground")} />
          <GhostInput
            ref={inputRef}
            value={input}
            onChange={setInput}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 150)}
            placeholder={currentPlaceholder}
            className="h-12 px-3 text-base"
            deps={[shops, employees]}
          />
          {input && (
            <button
              type="button"
              onClick={() => { setInput(""); inputRef.current?.focus(); }}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              aria-label="Clear input"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
          <VoiceMicButton
            size="md"
            showLangToggle
            onInterim={(t) => setVoiceInterim(t)}
            onTranscript={(t) => {
              setVoiceInterim(null);
              toast.message("You said", { description: t });
              run(t);
            }}
          />
          <Button
            type="submit"
            size="icon"
            className="h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-primary/80 shadow-sm transition-all hover:from-primary hover:to-primary"
            disabled={loading || !input.trim()}
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </Button>

          {/* Live suggestion dropdown */}
          {focused && (quickEntry || autocompletes.length > 0 || pageSuggestions.length > 0) && (
            <div className="absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-border/60 bg-background shadow-md animate-fade-in">
              {quickEntry && (
                <div className="border-b border-border/50 px-3 pb-2.5 pt-2">
                  <div className="text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                    Add entry · {quickEntry.name} · {SAR(quickEntry.amount)}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {(quickEntry.employee
                      ? ([["employee_given", "Given"], ["employee_received", "Received"]] as Array<[EntryDraft["type"], string]>)
                      : ([["expense", "Expense"], ["withdraw", "Withdraw"], ["purchase", "Purchase"], ["sale", "Sale"]] as Array<[EntryDraft["type"], string]>)
                    ).map(([k, l]) => (
                      <button key={k} type="button" onMouseDown={(e) => { e.preventDefault(); startEntry(quickEntry, k); }}
                        className="rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-[12px] font-semibold text-primary active:scale-95">{l}</button>
                    ))}
                    {quickEntry.shop && !quickEntry.employee && (
                      <button type="button" onMouseDown={(e) => { e.preventDefault(); run(`Today ${quickEntry.shop} Delivery`); }}
                        className="rounded-full border border-border bg-background px-3 py-1.5 text-[12px] font-semibold">Delivery</button>
                    )}
                    <button type="button" onMouseDown={(e) => { e.preventDefault(); run(String(quickEntry.amount)); }}
                      className="rounded-full border border-border bg-background px-3 py-1.5 text-[12px] font-medium text-muted-foreground">Search {quickEntry.amount}</button>
                  </div>
                </div>
              )}
              <div className="px-3 pt-2 pb-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground">
                Smart Suggestions
              </div>
              <ul className="pb-1.5">
                {pageSuggestions.map((p) => (
                  <li key={`pg-${p.id}`}>
                    <button
                      type="button"
                      onMouseDown={(e) => { e.preventDefault(); setInput(""); setBubbles((b) => [...b, { id: uid(), kind: "navigate", query: p.label, to: p.to, label: p.label }]); setTimeout(() => navigate({ to: p.to as any, search: p.search as any }), 400); }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-muted/70"
                    >
                      <Compass className="h-3 w-3 shrink-0 text-primary/70" />
                      <span className="truncate">Go to {p.label}</span>
                      <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
                    </button>
                  </li>
                ))}
                {autocompletes.map((s) => (
                  <li key={s}>
                    <button
                      type="button"
                      onMouseDown={(e) => { e.preventDefault(); run(s); }}
                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-muted/70"
                    >
                      <Sparkles className="h-3 w-3 shrink-0 text-primary/70" />
                      <span className="truncate">{s}</span>
                      <ArrowRight className="ml-auto h-3 w-3 text-muted-foreground" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </form>

        <VoiceStatusPill listening={voiceInterim !== null && voiceInterim !== ""} processing={false} interim={voiceInterim} />



        {/* Collapsible date filters */}
        {filtersOpen && (
          <Card className="mt-2 border-border/60 bg-background p-2.5 animate-fade-in">
            <div className="flex flex-wrap gap-1.5">
              {QUICK_RANGES.map((r) => (
                <button
                  key={r.id}
                  onClick={() => pickQuick(r.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition-colors",
                    quick === r.id
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border/60 bg-background text-foreground/80 hover:bg-muted",
                  )}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Input
                type="date" value={from}
                onChange={(e) => { setFrom(e.target.value); setQuick("custom"); }}
                className="h-8 text-[12px]"
              />
              <Input
                type="date" value={to}
                onChange={(e) => { setTo(e.target.value); setQuick("custom"); }}
                className="h-8 text-[12px]"
              />
            </div>
            <button
              type="button"
              onClick={() => setIncludeClosed((v) => !v)}
              className={cn(
                "mt-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                includeClosed
                  ? "border-primary/50 bg-primary/10 text-primary"
                  : "border-border/60 bg-background text-foreground/80 hover:bg-muted",
              )}
            >
              <span className="flex flex-col items-start">
                <span>Magic Search Scope</span>
                <span className="text-[9.5px] font-normal text-muted-foreground">
                  {includeClosed ? "Searching all history" : "Current open month only"}
                </span>
              </span>
              <span className={cn(
                "rounded-full border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider",
                includeClosed ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-muted-foreground",
              )}>
                {includeClosed ? "Closed: ON" : "Closed: OFF"}
              </span>
            </button>
          </Card>
        )}
      </div>

      {view !== "ask" && <AiHubPanel tab={view} onAsk={(q) => run(q)} />}

      {/* === EMPTY-STATE SUGGESTION CHIPS === */}
      {view === "ask" && bubbles.length === 0 && (
        <div className="mb-4 space-y-4 animate-fade-in">
          <Card className="relative overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-background to-background p-4">
            <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/20 blur-3xl" />
            <div className="relative">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80">
                <Sparkles className="h-3 w-3" /> Welcome
              </div>
              <h2 className="mt-1 font-display text-lg font-bold leading-tight">
                Ask anything about your business
              </h2>
              <p className="mt-1 text-[12.5px] text-muted-foreground">
                Get instant reports, detect anomalies, create entries, or just navigate — all with natural language.
              </p>
            </div>
          </Card>

          <div>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Try asking</p>
            <div className="flex flex-wrap gap-1.5">
              {INSIGHT_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => run(s)}
                  className="rounded-full border border-border/60 bg-background/80 px-3 py-1.5 text-[11px] font-medium text-foreground/80 shadow-sm transition-all hover:scale-[1.02] hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* === BUBBLES === */}
      <div className={cn("space-y-3", view !== "ask" && "hidden")}>
        {bubbles.map((b) => {
          if (b.kind === "user") return renderBubble(b);
          const by = byMap[b.id] ?? "free";
          return (
            <div key={b.id}>
              <span className={cn("ml-2 inline-block rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider", by === "claude" ? "bg-amber-500/15 text-amber-700" : "bg-primary/10 text-primary")}>{by === "claude" ? "Claude" : "ShRiAh AI"}</span>
              {renderBubble(b)}
              {["metric", "report", "answer", "dym", "empty", "compare", "magic", "delivery"].includes(b.kind) && <FixThis typed={typedBefore(bubbles as any, b.id) ?? ("query" in b ? b.query : "")} onSave={async (meant) => {
                const typed = (typedBefore(bubbles as any, b.id) ?? ("query" in b ? b.query : "")).trim();
                const note = typed.length <= 40 && meant.length <= 40 && !/[=]/.test(typed + meant) ? `${typed} = ${meant}` : `Correction: when I type "${typed}" I mean "${meant}"`;
                const { data, error } = await (supabase as any).from("ai_memory").insert({ note }).select("id,note").single();
                if (error) { toast.error("Could not save: " + error.message); return; }
                setAiNotes((n) => [...n, data]);
                toast.success("Saved. I will remember this.");
                void run(meant);
              }} />}
            </div>
          );
        })}

        {loading && (
          <div className="flex items-center gap-2 rounded-2xl border border-border/40 bg-muted/30 px-3 py-2 text-sm text-muted-foreground animate-fade-in">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <span className="bg-gradient-to-r from-foreground/80 via-primary to-foreground/80 bg-[length:200%_auto] bg-clip-text text-transparent animate-pulse">
              Thinking…
            </span>
          </div>
        )}

        {bubbles.length > 0 && (
          <div className="flex justify-center pt-2">
            <button
              onClick={clearAll}
              className="rounded-full border border-border/60 bg-background/70 px-3 py-1 text-[10.5px] font-medium text-muted-foreground hover:bg-muted"
            >
              Clear conversation
            </button>
          </div>
        )}
        <div ref={endRef} />
      </div>
    </div>
  );
}

void Badge;
