import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Send, Loader2, Compass, FileText, X, Calendar, ArrowRight, Search, ThumbsDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { parseSmartQuery } from "@/lib/smart-query";
import { useQueryClient } from "@tanstack/react-query";
import { SEARCH_ENTITIES_KEY, loadSearchEntities } from "@/lib/search-entities";
import { parseErpIntent, hasErpIntent } from "@/lib/erp-query";
import { riyadhToday } from "@/lib/riyadh-time";
import { runMetric, runReport } from "@/lib/erp-runner";
import { ErpMetricCard, ErpReportCard } from "@/components/erp-result-card";
import { detectNavigationIntent, detectEntryIntent, INSIGHT_SUGGESTIONS, resolveQuickRange, } from "@/lib/ai-insights-intent";
import { buildSuggestionPool, rankSuggestions } from "@/lib/search-suggestions";
import { GhostInput } from "@/components/ai-ghost-input";
import { AiHubPanel } from "@/components/ai-hub";
import { buildDictionary, normalizeQuery, suggestCorrection } from "@/lib/erp-dictionary";
import { detectCompareIntent, runCompare } from "@/lib/ai-compare";
import { runMagicSearch } from "@/lib/magic-search";
import { MagicSearchCard } from "@/components/magic-search-card";
// Heavy panels — only mount when their data is present.
const AiCompareCard = lazy(() => import("@/components/ai-compare-card").then(m => ({ default: m.AiCompareCard })));
const AiQuickPanels = lazy(() => import("@/components/ai-quick-panels").then(m => ({ default: m.AiQuickPanels })));
const AiShareModal = lazy(() => import("@/components/ai-share-modal").then(m => ({ default: m.AiShareModal })));
import { renderCompareImage } from "@/lib/magic-share";
import { loadHistory, pushHistory } from "@/lib/ai-chat-history";
import { SAR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { z } from "zod";
import { parseCashierEntry, findCashier } from "@/lib/ai-cashier-entry";
import { AI_PAGES, exactPage, suggestPages } from "@/lib/ai-pages";
import { aiInterpretCommand } from "@/lib/ai.functions";
import { opsIntent, buildOpsCard } from "@/lib/ai-ops";
import { aiOpsFacts } from "@/lib/ai-ops.functions";
import { routeKeyword, routeEntity, didYouMean } from "@/lib/ai-answers";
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
    validateSearch: (s) => z.object({ q: z.string().optional(), tab: z.enum(["ask", "guide", "pages", "memory", "recent", "credit"]).optional() }).parse(s),
});
const QUICK_RANGES = [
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
function applyAliases(text, notes) {
    if (/^\s*(remember|forget|what do you remember|ai memory|memory|ai notes|মনে রাখ|ভুলে যা|মনে আছে)/i.test(text))
        return text;
    let out = text;
    for (const n of notes) {
        const m = n.note.match(/^\s*([^=]{2,40}?)\s*(?:=|means|মানে)\s*([^=]{2,40}?)\s*$/i);
        if (!m)
            continue;
        const from = m[1].trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        out = out.replace(new RegExp(`(^|\\s)${from}(?=\\s|$)`, "gi"), `$1${m[2].trim()}`);
    }
    return out;
}
function typedBefore(bubbles, id) {
    const i = bubbles.findIndex((x) => x.id === id);
    for (let k = i - 1; k >= 0; k--)
        if (bubbles[k].kind === "user")
            return bubbles[k].text ?? null;
    return null;
}
/** Thumbs-down under an answer: say what you meant; it is saved as a memory note and asked again. */
function FixThis({ typed, onSave }) {
    const [open, setOpen] = useState(false);
    const [meant, setMeant] = useState("");
    const [busy, setBusy] = useState(false);
    if (!open)
        return _jsx("div", { className: "mt-0.5 flex justify-end px-2", children: _jsxs("button", { type: "button", "aria-label": "Wrong answer? Fix it", onClick: () => setOpen(true), className: "flex min-h-9 items-center gap-1 rounded-full px-3 text-[11px] text-muted-foreground", children: [_jsx(ThumbsDown, { className: "h-3.5 w-3.5" }), "Wrong answer?"] }) });
    return _jsxs("div", { className: "mx-2 mt-1 rounded-xl border border-border bg-muted/40 p-2.5", children: [_jsxs("p", { className: "text-[12px] font-medium", children: ["You typed \u201C", typed, "\u201D. What did you mean?"] }), _jsxs("div", { className: "mt-1.5 flex gap-2", children: [_jsx("input", { value: meant, onChange: (e) => setMeant(e.target.value), placeholder: "for example: Today Azzouz Sale", className: "h-10 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-base" }), _jsx(Button, { size: "sm", className: "h-10", disabled: busy || meant.trim().length < 2, onClick: async () => { setBusy(true); try {
                            await onSave(meant.trim());
                            setOpen(false);
                            setMeant("");
                        }
                        finally {
                            setBusy(false);
                        } }, children: "Save" })] })] });
}
function uid() { return Math.random().toString(36).slice(2, 9); }
function AiInsightsPage() {
    const navigate = useNavigate();
    const queryClient = useQueryClient();
    const search = Route.useSearch();
    const [view, setView] = useState(search.tab ?? "ask");
    const access = useUserAccess();
    const [input, setInput] = useState("");
    const [bubbles, setBubbles] = useState([]);
    const [loading, setLoading] = useState(false);
    const [quick, setQuick] = useState("this_month");
    const [from, setFrom] = useState("");
    const [to, setTo] = useState("");
    const [parties, setParties] = useState([]);
    const [shops, setShops] = useState([]);
    const [history, setHistory] = useState([]);
    const [historyOpen, setHistoryOpen] = useState(false);
    const [shareOpen, setShareOpen] = useState(false);
    const [shareUrl, setShareUrl] = useState(null);
    const [shareCaption, setShareCaption] = useState("");
    const [cashiers, setCashiers] = useState([]);
    const [employees, setEmployees] = useState([]);
    const [focused, setFocused] = useState(false);
    const [placeholderIdx, setPlaceholderIdx] = useState(0);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [voiceInterim, setVoiceInterim] = useState(null);
    const [includeClosed, setIncludeClosed] = useState(false);
    const [openMonthStart, setOpenMonthStart] = useState(null);
    const endRef = useRef(null);
    const inputRef = useRef(null);
    // Initialize range
    useEffect(() => {
        const r = resolveQuickRange("this_month");
        if (r) {
            setFrom(r.from);
            setTo(r.to);
        }
    }, []);
    // Rotate placeholder every 3.5s when input is empty + unfocused
    useEffect(() => {
        if (input || focused)
            return;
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
            if (!alive)
                return;
            const pn = ent.parties, cn = ent.cashiers, en = ent.employees, sn = ent.shops.map((x) => x.name);
            setParties(pn);
            setCashiers(cn);
            setEmployees(en);
            setShops(sn);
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
    const [shopRefs, setShopRefs] = useState([]);
    const pool = useMemo(() => buildSuggestionPool(parties, cashiers, employees, shopRefs.map((s) => s.name)), [parties, cashiers, employees, shopRefs]);
    const [aiNotes, setAiNotes] = useState([]);
    const [byMap, setByMap] = useState({});
    useEffect(() => {
        (async () => {
            const [sh, nt] = await Promise.all([
                supabase.from("shops").select("id,name").eq("is_deleted", false),
                supabase.from("ai_memory").select("id,note").order("created_at"),
            ]);
            setShopRefs((sh.data ?? []));
            setAiNotes((nt.data ?? []));
        })();
    }, []);
    const [cashierRefs, setCashierRefs] = useState([]);
    useEffect(() => {
        (async () => {
            const { data } = await supabase.from("cashiers").select("id,name,shop_id,shops(name)").eq("is_deleted", false).limit(500);
            setCashierRefs((data ?? []).map((c) => ({ id: c.id, name: c.name, shop_id: c.shop_id, shop_name: c.shops?.name ?? "" })));
        })();
    }, []);
    const [debouncedInput, setDebouncedInput] = useState("");
    useEffect(() => {
        const t = setTimeout(() => setDebouncedInput(input), 120);
        return () => clearTimeout(t);
    }, [input]);
    const autocompletes = useMemo(() => {
        const trimmed = debouncedInput.trim();
        if (trimmed.length < 1)
            return [];
        const norm = normalizeQuery(trimmed) || trimmed;
        const primary = rankSuggestions(norm, pool, 7);
        if (primary.length >= 3 || norm.toLowerCase() === trimmed.toLowerCase())
            return primary;
        const fallback = rankSuggestions(trimmed, pool, 7);
        return Array.from(new Set([...primary, ...fallback])).slice(0, 7);
    }, [debouncedInput, pool]);
    const quickEntry = useMemo(() => (focused ? parseNameAmount(input) : null), [focused, input, shopRefs, cashierRefs, employees]);
    const pageSuggestions = useMemo(() => suggestPages(debouncedInput, 6).filter((p) => { const k = pageKeyFromPath(p.to); return !k || access.hasPage(k); }), [debouncedInput, access]);
    // (suggestions + scroll effects defined above)
    function pickQuick(r) {
        setQuick(r);
        if (r === "custom")
            return;
        const range = resolveQuickRange(r);
        if (range) {
            setFrom(range.from);
            setTo(range.to);
        }
    }
    /** "Azzouz 1000", "Imran 500", "1000 Azzouz", "azz 1000" → who + how much (no Enter needed to preview). */
    function parseNameAmount(txt) {
        const m = txt.match(/^\s*(?:(?:today|yesterday)\s+)?(.+?)\s+(\d+(?:\.\d+)?)\s*(?:sar|riyal|ريال)?\s*$/i) || txt.match(/^\s*(\d+(?:\.\d+)?)\s*(?:sar|riyal|ريال)?\s+(.+?)\s*$/i);
        if (!m)
            return null;
        const nameRaw = (/^\d/.test(m[1]) ? m[2] : m[1]).trim();
        const amount = Number(/^\d/.test(m[1]) ? m[1] : m[2]);
        if (!(amount > 0) || nameRaw.length < 2)
            return null;
        const low = nameRaw.toLowerCase();
        const shop = shopRefs.find((x) => x.name.toLowerCase() === low) ?? (low.length >= 3 ? shopRefs.find((x) => x.name.toLowerCase().startsWith(low)) : undefined);
        const csh = !shop ? findCashier(nameRaw, cashierRefs) : null;
        const c = csh && !Array.isArray(csh) ? csh : null;
        const emp = !shop && !c ? employees.find((x) => x.toLowerCase() === low) : null;
        if (!shop && !c && !emp)
            return null;
        return {
            amount, date: parseSmartQuery(txt).dateFrom ?? null,
            name: c?.name ?? shop?.name ?? emp ?? nameRaw,
            shopId: shop?.id ?? c?.shop_id ?? null, shop: shop?.name ?? c?.shop_name ?? null,
            cashierId: c?.id ?? null, cashier: c?.name ?? null, employee: emp ?? null,
        };
    }
    /** Start an entry from a suggestion: note box opens with a ready-made start. */
    function startEntry(info, type) {
        const who = (info.cashier ?? info.shop ?? info.employee ?? "").toLowerCase();
        const needs = type === "expense" || type === "withdraw" || type === "purchase";
        const label = type === "employee_given" ? "given" : type === "employee_received" ? "received" : type === "sale" ? "sale" : type;
        const noteAuto = needs ? `${who} ${label} ` : null;
        const draft = { kind: "entry", type, amount: info.amount, date: info.date, shop: info.shop, party: null, employee: info.employee, note: noteAuto, noteAuto, cashier: info.cashier, cashierId: info.cashierId, shopId: info.shopId };
        pushRecent(`${info.name} ${info.amount} ${label}`);
        setInput("");
        setBubbles((b) => [...b, { id: uid(), kind: "user", text: `${info.name} ${info.amount} · ${label}` }, { id: uid(), kind: "entry", query: info.name, draft }]);
    }
    async function run(rawQ) {
        setView("ask");
        const original = applyAliases(rawQ.trim(), aiNotes);
        if (!original)
            return;
        pushRecent(rawQ.trim());
        // Several questions in one message ("Today Azzouz sale and Nujum expense") → answer each in order.
        {
            const parts = splitQuestions(original);
            if (parts.length > 1) {
                setInput("");
                for (const p of parts)
                    await run(p);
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
            const { data, error } = await supabase.from("ai_memory").insert({ note }).select("id,note").single();
            if (error) {
                setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not save to memory: " + error.message }]);
                return;
            }
            setAiNotes((n) => [...n, data]);
            setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: { title: "Remembered", sub: "AI memory", rows: [{ a: note }] } }]);
            return;
        }
        // A shop name on its own: ask what about it (a customer with the same name is offered too).
        const shopAlone = shops.find((n) => n.toLowerCase() === original.trim().toLowerCase());
        if (shopAlone) {
            const options = [`Today ${shopAlone} Sale`, `Today ${shopAlone} Expense`, `${shopAlone} Report`];
            if (parties.some((n) => n.toLowerCase() === shopAlone.toLowerCase()))
                options.push(`${shopAlone} statement`);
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
            for (const t of targets)
                await supabase.from("ai_memory").delete().eq("id", t.id);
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
        const allowedPage = (to) => { const k = pageKeyFromPath(to); return !k || access.hasPage(k); };
        const goPage = (label, to, search) => {
            if (!allowedPage(to)) {
                setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `Access Restricted — you can't open ${label}.` }]);
                return;
            }
            setBubbles((b) => [...b, { id: uid(), kind: "navigate", query: text, to, label }]);
            setTimeout(() => navigate({ to: to, search: search }), 400);
        };
        const ex = exactPage(original);
        if (ex) {
            goPage(ex.label, ex.to, ex.search);
            return;
        }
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
                const card = buildOpsCard(opsQ, facts);
                setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card }]);
                setHistory((h) => [pushHistory({ query: text, summary: card.title }), ...h]);
            }
            catch {
                setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not read that information right now. Please try again." }]);
            }
            finally {
                setLoading(false);
            }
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
            setTimeout(() => navigate({ to: nav.to }), 400);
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
                let q = supabase.from("shop_deliveries").select("shop_id,entry_date,lines,total_count,total_amount,shops(name)").limit(2000);
                if (bounds.from)
                    q = q.gte("entry_date", bounds.from);
                if (bounds.to)
                    q = q.lte("entry_date", bounds.to);
                if (erp.scope !== "all" && erp.scope !== "warehouse") {
                    const { data: sh } = await supabase.from("shops").select("id").ilike("name", erp.scope).limit(1);
                    if (sh?.[0]?.id)
                        q = q.eq("shop_id", sh[0].id);
                }
                const { data: rows, error } = await q;
                if (error)
                    throw error;
                const shopMap = new Map();
                const manMap = new Map();
                let count = 0, amount = 0;
                for (const r of (rows ?? [])) {
                    count += Number(r.total_count) || 0;
                    amount += Number(r.total_amount) || 0;
                    const nm = r.shops?.name ?? "Shop";
                    const e = shopMap.get(nm) ?? { name: nm, count: 0, amount: 0 };
                    e.count += Number(r.total_count) || 0;
                    e.amount += Number(r.total_amount) || 0;
                    shopMap.set(nm, e);
                    for (const l of (r.lines ?? []))
                        manMap.set(l.name, (manMap.get(l.name) ?? 0) + (Number(l.count) || 0));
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
            }
            catch { /* fall through to the other answers */ }
            try {
                const kw = await routeKeyword(text, bounds);
                if (kw) {
                    setBubbles((b) => [...b, { id: uid(), kind: "answer", query: text, card: kw }]);
                    setHistory((h) => [pushHistory({ query: text, summary: kw.title }), ...h]);
                    return;
                }
            }
            catch { /* fall through to the other answers */ }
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
                }
                else {
                    const result = await runMetric(erp, bounds);
                    if (result) {
                        setBubbles((b) => [...b, { id: uid(), kind: "metric", query: text, result }]);
                        setHistory((h) => [pushHistory({ query: text, summary: `${result.label}: ${SAR(result.value)}` }), ...h]);
                    }
                    else {
                        setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "No matching data found." }]);
                    }
                }
                return;
            }
            // Magic Search — number, free-text, or date lookup across the whole ERP.
            // Triggers when the query has a concrete value/text/date but no ERP
            // metric, no scope (shop/cashier/employee/party), and no report intent.
            const hasMagicSignal = sq.amount != null ||
                (sq.text && sq.text.trim().length >= 2) ||
                sq.dateFrom != null;
            if (hasMagicSignal) {
                // Default search scope: current open month only. Closed-month rows stay
                // inside Monthly Closing History. Toggle "Include Closed Months" to
                // search the full ERP history.
                let magicFrom = sq.dateFrom ?? bounds.from;
                if (!includeClosed && openMonthStart) {
                    if (!magicFrom || magicFrom < openMonthStart)
                        magicFrom = openMonthStart;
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
            }
            catch { /* fall through */ }
            // Nothing matched locally → ask the AI (free model first, Claude only if needed).
            try {
                const ai = await aiInterpretCommand({ data: {
                        text: original,
                        pages: AI_PAGES.filter((p) => allowedPage(p.to)).map((p) => ({ id: p.id, label: p.label })),
                        cashiers: cashierRefs.map((c) => c.name), shops, notes: aiNotes.map((n) => n.note),
                    } });
                const r = ai.result;
                if (r?.action === "navigate") {
                    const pg = AI_PAGES.find((p) => p.id === r.pageId);
                    if (pg) {
                        goPage(pg.label, pg.to, pg.search);
                        return;
                    }
                }
                else if (r?.action === "entry" && ["expense", "purchase", "withdraw"].includes(r.type) && Number(r.amount) > 0) {
                    const c = findCashier(String(r.cashier ?? ""), cashierRefs);
                    if (c && !Array.isArray(c)) {
                        const draft = { kind: "entry", type: r.type, amount: Number(r.amount), date: /^\d{4}-\d{2}-\d{2}$/.test(r.date ?? "") ? r.date : null, shop: c.shop_name, party: null, employee: null, note: r.note ? String(r.note) : null, cashier: c.name, cashierId: c.id, shopId: c.shop_id };
                        const nid = uid();
                        setByMap((m) => ({ ...m, [nid]: ai.by }));
                        setBubbles((b) => [...b, { id: nid, kind: "entry", query: text, draft }]);
                        return;
                    }
                }
            }
            catch { /* AI unavailable — fall through to the normal report */ }
            if (sq.amount != null && !(sq.text && sq.text.trim().length >= 2)) {
                setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: `No entry with ${SAR(sq.amount)} or a nearby amount found ${includeClosed ? "in all history" : "in the current open month"}.${includeClosed ? "" : " Turn on “Include closed months” to search older months."}` }]);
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
        }
        catch (e) {
            toast.error(e?.message ?? "Failed to run query");
            setBubbles((b) => [...b, { id: uid(), kind: "empty", query: text, reason: "Could not understand. Try a different query." }]);
        }
        finally {
            setLoading(false);
        }
    }
    async function saveDraft(draft) {
        try {
            const { data: userData } = await supabase.auth.getUser();
            const userId = userData?.user?.id;
            if (!userId)
                throw new Error("Not signed in");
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
                if (!draft.shopId) {
                    toast.error("Select a shop (tap Edit)");
                    return;
                }
                const { error } = await supabase.from("shop_entries").insert({
                    txn_date: date, shop_id: draft.shopId, cashier_id: draft.cashierId ?? null, entry_type: "sale", created_by: userId,
                    cash_sale: draft.amount, pos_sale: 0, bank_sale: 0, credit_sale: 0, due_receivable: 0, difference: 0,
                    purchase_amount: 0, expense_amount: 0, withdraw_amount: 0, notes: draft.note,
                });
                if (error)
                    throw error;
                queryClient.invalidateQueries({ queryKey: ["shop_entries"] });
                toast.success("Sale saved");
                navigate({ to: "/shop" });
                return;
            }
            if (draft.type === "expense" || draft.type === "withdraw" || draft.type === "purchase") {
                let shopId = draft.shopId ?? null;
                if (!shopId && draft.shop) {
                    const { data: s } = await supabase.from("shops").select("id").ilike("name", draft.shop).limit(1);
                    shopId = s?.[0]?.id ?? null;
                }
                if (shopId) {
                    const payload = {
                        txn_date: date, shop_id: shopId, entry_type: draft.type, created_by: userId,
                        notes: draft.note, cashier_id: draft.cashierId ?? null,
                        purchase_amount: draft.type === "purchase" ? draft.amount : 0,
                        expense_amount: draft.type === "expense" ? draft.amount : 0,
                        withdraw_amount: draft.type === "withdraw" ? draft.amount : 0,
                    };
                    const { error } = await supabase.from("shop_entries").insert(payload);
                    if (error)
                        throw error;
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
                });
                if (error)
                    throw error;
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
                if (!empId)
                    throw new Error("Employee not found");
                const { error } = await supabase.from("employee_entries").insert({
                    txn_date: date,
                    employee_id: empId,
                    entry_type: draft.type === "employee_given" ? "given" : "received",
                    amount: draft.amount,
                    notes: draft.note,
                    created_by: userId,
                });
                if (error)
                    throw error;
                toast.success("Employee entry saved");
                navigate({ to: "/employees" });
                return;
            }
        }
        catch (e) {
            toast.error(e?.message ?? "Failed to save");
        }
    }
    function clearAll() { setBubbles([]); }
    // Auto-run a query passed via ?q=… (used by the global floating AI button)
    const ranOnceRef = useRef(null);
    useEffect(() => {
        const q = (search?.q ?? "").toString().trim();
        if (!q || ranOnceRef.current === q)
            return;
        // Wait for shop / customer names to load (up to 2.5 s) so names like "Azzouz" are recognised.
        const t = setTimeout(() => { ranOnceRef.current = q; void run(q); }, shops.length ? 150 : 2500);
        return () => clearTimeout(t);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [search?.q, shops.length]);
    const currentPlaceholder = ROTATING_PLACEHOLDERS[placeholderIdx];
    const renderBubble = (b) => {
        if (b.kind === "user") {
            return (_jsx("div", { className: "flex justify-end animate-fade-in", children: _jsx("div", { className: "max-w-[85%] rounded-2xl rounded-tr-md bg-gradient-to-br from-primary to-primary/85 px-3.5 py-2 text-sm text-primary-foreground shadow-md", children: b.text }) }, b.id));
        }
        if (b.kind === "metric")
            return _jsx("div", { className: "animate-fade-in", children: _jsx(ErpMetricCard, { r: b.result, query: b.query }) }, b.id);
        if (b.kind === "report")
            return _jsx("div", { className: "animate-fade-in", children: _jsx(ErpReportCard, { r: b.result, query: b.query }) }, b.id);
        if (b.kind === "navigate") {
            return (_jsxs(Card, { className: "m-2 flex items-center gap-3 border-primary/20 bg-gradient-to-br from-primary/10 via-background to-background p-3 animate-fade-in", children: [_jsx("div", { className: "flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary", children: _jsx(Compass, { className: "h-5 w-5" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-wider text-primary/80", children: "Navigating" }), _jsxs("p", { className: "truncate text-sm font-medium", children: ["Opening ", b.label, "\u2026"] })] }), _jsx(ArrowRight, { className: "h-4 w-4 text-muted-foreground" })] }, b.id));
        }
        if (b.kind === "entry") {
            return (_jsx(AiEntryCard, { draft: b.draft, cashiers: cashierRefs, shops: shopRefs, onChange: (nd) => setBubbles((bs) => bs.map((x) => (x.id === b.id && x.kind === "entry" ? { ...x, draft: nd } : x))), onSave: (d) => saveDraft(d), onCancel: () => setBubbles((bs) => bs.filter((x) => x.id !== b.id)) }, b.id));
        }
        if (b.kind === "choose") {
            const mk = (type) => {
                const who = (b.cashier ?? b.shop ?? b.employee ?? "").toLowerCase();
                const needs = type === "expense" || type === "withdraw" || type === "purchase";
                const noteAuto = needs ? `${who} ${type} ` : null;
                const draft = { kind: "entry", type, amount: b.amount, date: b.date, shop: b.shop, party: null, employee: b.employee, note: noteAuto, noteAuto, cashier: b.cashier, cashierId: b.cashierId, shopId: b.shopId };
                setBubbles((bs) => bs.map((x) => (x.id === b.id ? { id: b.id, kind: "entry", query: b.query, draft } : x)));
            };
            const opts = b.employee ? [["employee_given", "Given to employee"], ["employee_received", "Received from employee"]] : [["expense", "Expense"], ["withdraw", "Withdraw"], ["purchase", "Purchase"], ["sale", "Cash Sale"]];
            return (_jsxs(Card, { className: "m-2 p-3.5 animate-fade-in", children: [_jsxs("p", { className: "text-sm font-semibold", children: [b.name, " \u00B7 ", SAR(b.amount)] }), _jsx("p", { className: "text-[12px] text-muted-foreground", children: "What is this amount?" }), _jsxs("div", { className: "mt-2 flex flex-wrap gap-2", children: [opts.map(([k, l]) => _jsx("button", { type: "button", onClick: () => mk(k), className: "rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary", children: l }, k)), b.shop && !b.employee && _jsx("button", { type: "button", onClick: () => run(`Today ${b.shop} Delivery`), className: "rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary", children: "Delivery" }), _jsxs("button", { type: "button", onClick: () => run(String(b.amount)), className: "rounded-full border border-border px-3 py-1 text-[12px] font-medium", children: ["Search ", b.amount] })] })] }, b.id));
        }
        if (b.kind === "answer") {
            const c = b.card;
            return (_jsxs(Card, { className: "m-2 p-3.5 animate-fade-in", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-wider text-primary/80", children: c.sub ?? "Answer" }), _jsx("p", { className: "mt-0.5 text-base font-semibold", children: c.title }), c.stats && c.stats.length > 0 && (_jsx("div", { className: "mt-2 grid grid-cols-2 gap-2", children: c.stats.map((x) => _jsxs("div", { className: "rounded-xl bg-muted/50 p-2.5", children: [_jsx("p", { className: "text-[10px] text-muted-foreground", children: x.label }), _jsx("p", { className: "text-sm font-bold tabular-nums", children: x.value })] }, x.label)) })), c.rows && c.rows.length > 0 && (_jsx("ul", { className: "mt-2.5 divide-y divide-border/50 text-[12px]", children: c.rows.map((r, i) => _jsxs("li", { className: "flex items-start justify-between gap-3 py-1.5", children: [_jsx("span", { className: "font-medium", children: r.a }), _jsxs("span", { className: "text-right text-muted-foreground", children: [r.b, r.c ? _jsxs(_Fragment, { children: [_jsx("br", {}), r.c] }) : null] })] }, i)) })), c.link && _jsx("div", { className: "mt-3 flex justify-end", children: _jsx(Button, { size: "sm", variant: "outline", onClick: () => navigate({ to: c.link.to, search: c.link.search }), children: c.link.label }) })] }, b.id));
        }
        if (b.kind === "dym") {
            return (_jsxs(Card, { className: "m-2 p-3.5 animate-fade-in", children: [b.options.length ? (_jsxs(_Fragment, { children: [_jsx("p", { className: "text-sm font-semibold", children: b.title ?? "Do you mean…?" }), _jsx("p", { className: "text-[12px] text-muted-foreground", children: b.title ? "Tap one:" : "These look close to what you typed. Tap one:" }), _jsx("div", { className: "mt-2 flex flex-wrap gap-2", children: b.options.map((o) => _jsx("button", { type: "button", onClick: () => run(o), className: "min-h-9 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-[12px] font-medium text-primary", children: o }, o)) })] })) : (_jsxs(_Fragment, { children: [_jsx("p", { className: "text-sm font-semibold", children: "I could not understand that" }), _jsxs("p", { className: "text-[12px] text-muted-foreground", children: ["Nothing in the app looks close to \u201C", b.query, "\u201D. Try a shop name with Sale or Expense (for example \u201CAzzouz sale today\u201D), or see examples of what you can ask."] })] })), _jsx("div", { className: "mt-2.5 flex justify-end", children: _jsx(Button, { size: "sm", variant: "outline", onClick: () => setView("guide"), children: "What to ask" }) })] }, b.id));
        }
        if (b.kind === "delivery") {
            return (_jsxs(Card, { className: "m-2 p-3.5 animate-fade-in", children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-wider text-primary/80", children: b.title }), _jsxs("div", { className: "mt-2 grid grid-cols-2 gap-2", children: [_jsxs("div", { className: "rounded-xl bg-muted/50 p-2.5", children: [_jsx("p", { className: "text-[10px] text-muted-foreground", children: "Deliveries" }), _jsx("p", { className: "text-xl font-bold tabular-nums", children: b.count })] }), _jsxs("div", { className: "rounded-xl bg-muted/50 p-2.5", children: [_jsx("p", { className: "text-[10px] text-muted-foreground", children: "Amount" }), _jsx("p", { className: "text-xl font-bold tabular-nums", children: SAR(b.amount) })] })] }), b.byShop.length > 0 && _jsx("ul", { className: "mt-2.5 space-y-1 text-[12px]", children: b.byShop.map((x) => _jsxs("li", { className: "flex justify-between", children: [_jsx("span", { children: x.name }), _jsxs("span", { className: "tabular-nums", children: [x.count, " \u00B7 ", SAR(x.amount)] })] }, x.name)) }), b.byMan.length > 0 && _jsxs("div", { className: "mt-2.5 border-t border-border/50 pt-2", children: [_jsx("p", { className: "mb-1 text-[10px] font-semibold uppercase text-muted-foreground", children: "By delivery man" }), _jsx("ul", { className: "space-y-1 text-[12px]", children: b.byMan.map((x) => _jsxs("li", { className: "flex justify-between", children: [_jsx("span", { children: x.name }), _jsx("span", { className: "tabular-nums", children: x.count })] }, x.name)) })] }), b.total === 0 && _jsx("p", { className: "mt-2 text-[12px] text-muted-foreground", children: "No delivery entries in this period." })] }, b.id));
        }
        if (b.kind === "compare") {
            return (_jsx("div", { className: "animate-fade-in", children: _jsx(Suspense, { fallback: _jsx(Card, { className: "m-2 p-4 text-xs text-muted-foreground", children: "Loading comparison\u2026" }), children: _jsx(AiCompareCard, { r: b.result, onShare: () => {
                            setShareUrl(renderCompareImage(b.result, b.query));
                            setShareCaption(`*AI Compare*\n${b.result.aLabel} vs ${b.result.bLabel}\n${b.result.dateLabel}\n— ShRiAh Group`);
                            setShareOpen(true);
                        } }) }) }, b.id));
        }
        if (b.kind === "magic") {
            return (_jsx("div", { className: "animate-fade-in", children: _jsx(MagicSearchCard, { result: b.result, query: b.query, target: b.target }) }, b.id));
        }
        return (_jsxs(Card, { className: "m-2 flex items-center gap-3 p-3 animate-fade-in", children: [_jsx(FileText, { className: "h-4 w-4 text-muted-foreground" }), _jsx("p", { className: "text-sm text-muted-foreground", children: b.reason })] }, b.id));
    };
    if (!access.loading && !access.isAdmin) {
        return _jsx("div", { className: "p-6 text-center text-sm text-muted-foreground", children: "ShRiAh AI is for admins only." });
    }
    return (_jsxs("div", { className: "mobile-page-stack mx-auto max-w-3xl", children: [view === "ask" && _jsx(AiUsagePanel, {}), view === "ask" && _jsx(AiAnalysisCard, {}), _jsxs("div", { className: "-mx-3 mb-4 px-3 pb-3 pt-2 md:-mx-6 md:px-6", children: [_jsxs("div", { className: cn("mb-2 flex items-center justify-between gap-2"), children: [_jsxs("div", { className: "flex items-center gap-2", children: [_jsx("div", { className: "flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-primary/60 text-primary-foreground shadow-sm", children: _jsx(Sparkles, { className: "h-3.5 w-3.5" }) }), _jsxs("div", { children: [_jsx("p", { className: "text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80", children: "Assistant" }), _jsx("h1", { className: "font-display text-base font-bold leading-none", children: "ShRiAh AI" })] })] }), _jsx("div", { className: "flex items-center gap-1.5", children: _jsxs("button", { onClick: () => setFiltersOpen((v) => !v), className: "flex items-center gap-1 rounded-full border border-border/60 bg-background px-2.5 py-1 text-[10px] font-medium text-foreground/70 hover:bg-muted", children: [_jsx(Calendar, { className: "h-3 w-3" }), QUICK_RANGES.find((r) => r.id === quick)?.label ?? "Range"] }) })] }), _jsx("div", { className: "-mx-1 mb-2 flex gap-1.5 overflow-x-auto px-1 pb-1", children: [["ask", "Ask"], ["guide", "What to ask"], ["pages", "Pages"], ["memory", "Teach"], ["recent", "Recent"], ["credit", "Credit"]].map(([k, l]) => (_jsx("button", { type: "button", onClick: () => setView(k), className: cn("shrink-0 whitespace-nowrap rounded-full border px-3.5 py-1.5 text-[12.5px] font-semibold transition-colors", view === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-foreground/80 hover:bg-muted"), children: l }, k))) }), _jsxs("form", { onSubmit: (e) => { e.preventDefault(); run(input); }, className: cn("group relative flex items-center gap-2 rounded-2xl border bg-background p-2 pl-3 shadow-sm transition-all", focused
                            ? "border-primary/50 ring-2 ring-primary/20 shadow-[0_0_40px_-8px_hsl(var(--primary)/0.35)]"
                            : "border-border/60"), children: [_jsx(Search, { className: cn("h-4 w-4 shrink-0 transition-colors", focused ? "text-primary" : "text-muted-foreground") }), _jsx(GhostInput, { ref: inputRef, value: input, onChange: setInput, onFocus: () => setFocused(true), onBlur: () => setTimeout(() => setFocused(false), 150), placeholder: currentPlaceholder, className: "h-12 px-3 text-base", deps: [shops, employees] }), input && (_jsx("button", { type: "button", onClick: () => { setInput(""); inputRef.current?.focus(); }, className: "flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted", "aria-label": "Clear input", children: _jsx(X, { className: "h-3.5 w-3.5" }) })), _jsx(VoiceMicButton, { size: "md", showLangToggle: true, onInterim: (t) => setVoiceInterim(t), onTranscript: (t) => {
                                    setVoiceInterim(null);
                                    toast.message("You said", { description: t });
                                    run(t);
                                } }), _jsx(Button, { type: "submit", size: "icon", className: "h-9 w-9 rounded-xl bg-gradient-to-br from-primary to-primary/80 shadow-sm transition-all hover:from-primary hover:to-primary", disabled: loading || !input.trim(), children: loading ? _jsx(Loader2, { className: "h-4 w-4 animate-spin" }) : _jsx(Send, { className: "h-4 w-4" }) }), focused && (quickEntry || autocompletes.length > 0 || pageSuggestions.length > 0) && (_jsxs("div", { className: "absolute left-0 right-0 top-full z-40 mt-2 rounded-2xl border border-border/60 bg-background shadow-md animate-fade-in", children: [quickEntry && (_jsxs("div", { className: "border-b border-border/50 px-3 pb-2.5 pt-2", children: [_jsxs("div", { className: "text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground", children: ["Add entry \u00B7 ", quickEntry.name, " \u00B7 ", SAR(quickEntry.amount)] }), _jsxs("div", { className: "mt-1.5 flex flex-wrap gap-1.5", children: [(quickEntry.employee
                                                        ? [["employee_given", "Given"], ["employee_received", "Received"]]
                                                        : [["expense", "Expense"], ["withdraw", "Withdraw"], ["purchase", "Purchase"], ["sale", "Sale"]]).map(([k, l]) => (_jsx("button", { type: "button", onMouseDown: (e) => { e.preventDefault(); startEntry(quickEntry, k); }, className: "rounded-full border border-primary/30 bg-primary/10 px-3 py-1.5 text-[12px] font-semibold text-primary active:scale-95", children: l }, k))), quickEntry.shop && !quickEntry.employee && (_jsx("button", { type: "button", onMouseDown: (e) => { e.preventDefault(); run(`Today ${quickEntry.shop} Delivery`); }, className: "rounded-full border border-border bg-background px-3 py-1.5 text-[12px] font-semibold", children: "Delivery" })), _jsxs("button", { type: "button", onMouseDown: (e) => { e.preventDefault(); run(String(quickEntry.amount)); }, className: "rounded-full border border-border bg-background px-3 py-1.5 text-[12px] font-medium text-muted-foreground", children: ["Search ", quickEntry.amount] })] })] })), _jsx("div", { className: "px-3 pt-2 pb-1 text-[9.5px] font-semibold uppercase tracking-wider text-muted-foreground", children: "Smart Suggestions" }), _jsxs("ul", { className: "pb-1.5", children: [pageSuggestions.map((p) => (_jsx("li", { children: _jsxs("button", { type: "button", onMouseDown: (e) => { e.preventDefault(); setInput(""); setBubbles((b) => [...b, { id: uid(), kind: "navigate", query: p.label, to: p.to, label: p.label }]); setTimeout(() => navigate({ to: p.to, search: p.search }), 400); }, className: "flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-muted/70", children: [_jsx(Compass, { className: "h-3 w-3 shrink-0 text-primary/70" }), _jsxs("span", { className: "truncate", children: ["Go to ", p.label] }), _jsx(ArrowRight, { className: "ml-auto h-3 w-3 text-muted-foreground" })] }) }, `pg-${p.id}`))), autocompletes.map((s) => (_jsx("li", { children: _jsxs("button", { type: "button", onMouseDown: (e) => { e.preventDefault(); run(s); }, className: "flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] hover:bg-muted/70", children: [_jsx(Sparkles, { className: "h-3 w-3 shrink-0 text-primary/70" }), _jsx("span", { className: "truncate", children: s }), _jsx(ArrowRight, { className: "ml-auto h-3 w-3 text-muted-foreground" })] }) }, s)))] })] }))] }), _jsx(VoiceStatusPill, { listening: voiceInterim !== null && voiceInterim !== "", processing: false, interim: voiceInterim }), filtersOpen && (_jsxs(Card, { className: "mt-2 border-border/60 bg-background p-2.5 animate-fade-in", children: [_jsx("div", { className: "flex flex-wrap gap-1.5", children: QUICK_RANGES.map((r) => (_jsx("button", { onClick: () => pickQuick(r.id), className: cn("rounded-full border px-2.5 py-1 text-[10.5px] font-medium transition-colors", quick === r.id
                                        ? "border-primary bg-primary text-primary-foreground"
                                        : "border-border/60 bg-background text-foreground/80 hover:bg-muted"), children: r.label }, r.id))) }), _jsxs("div", { className: "mt-2 grid grid-cols-2 gap-2", children: [_jsx(Input, { type: "date", value: from, onChange: (e) => { setFrom(e.target.value); setQuick("custom"); }, className: "h-8 text-[12px]" }), _jsx(Input, { type: "date", value: to, onChange: (e) => { setTo(e.target.value); setQuick("custom"); }, className: "h-8 text-[12px]" })] }), _jsxs("button", { type: "button", onClick: () => setIncludeClosed((v) => !v), className: cn("mt-2 flex w-full items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors", includeClosed
                                    ? "border-primary/50 bg-primary/10 text-primary"
                                    : "border-border/60 bg-background text-foreground/80 hover:bg-muted"), children: [_jsxs("span", { className: "flex flex-col items-start", children: [_jsx("span", { children: "Magic Search Scope" }), _jsx("span", { className: "text-[9.5px] font-normal text-muted-foreground", children: includeClosed ? "Searching all history" : "Current open month only" })] }), _jsx("span", { className: cn("rounded-full border px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider", includeClosed ? "border-primary bg-primary text-primary-foreground" : "border-border bg-muted text-muted-foreground"), children: includeClosed ? "Closed: ON" : "Closed: OFF" })] })] }))] }), view !== "ask" && _jsx(AiHubPanel, { tab: view, onAsk: (q) => run(q) }), view === "ask" && bubbles.length === 0 && (_jsxs("div", { className: "mb-4 space-y-4 animate-fade-in", children: [_jsxs(Card, { className: "relative overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-background to-background p-4", children: [_jsx("div", { className: "pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-primary/20 blur-3xl" }), _jsxs("div", { className: "relative", children: [_jsxs("div", { className: "flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/80", children: [_jsx(Sparkles, { className: "h-3 w-3" }), " Welcome"] }), _jsx("h2", { className: "mt-1 font-display text-lg font-bold leading-tight", children: "Ask anything about your business" }), _jsx("p", { className: "mt-1 text-[12.5px] text-muted-foreground", children: "Get instant reports, detect anomalies, create entries, or just navigate \u2014 all with natural language." })] })] }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground", children: "Try asking" }), _jsx("div", { className: "flex flex-wrap gap-1.5", children: INSIGHT_SUGGESTIONS.map((s) => (_jsx("button", { onClick: () => run(s), className: "rounded-full border border-border/60 bg-background/80 px-3 py-1.5 text-[11px] font-medium text-foreground/80 shadow-sm transition-all hover:scale-[1.02] hover:border-primary/40 hover:bg-primary/5 active:scale-[0.98]", children: s }, s))) })] })] })), _jsxs("div", { className: cn("space-y-3", view !== "ask" && "hidden"), children: [bubbles.map((b) => {
                        if (b.kind === "user")
                            return renderBubble(b);
                        const by = byMap[b.id] ?? "free";
                        return (_jsxs("div", { children: [_jsx("span", { className: cn("ml-2 inline-block rounded-full px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider", by === "claude" ? "bg-amber-500/15 text-amber-700" : "bg-primary/10 text-primary"), children: by === "claude" ? "Claude" : "ShRiAh AI" }), renderBubble(b), ["metric", "report", "answer", "dym", "empty", "compare", "magic", "delivery"].includes(b.kind) && _jsx(FixThis, { typed: typedBefore(bubbles, b.id) ?? ("query" in b ? b.query : ""), onSave: async (meant) => {
                                        const typed = (typedBefore(bubbles, b.id) ?? ("query" in b ? b.query : "")).trim();
                                        const note = typed.length <= 40 && meant.length <= 40 && !/[=]/.test(typed + meant) ? `${typed} = ${meant}` : `Correction: when I type "${typed}" I mean "${meant}"`;
                                        const { data, error } = await supabase.from("ai_memory").insert({ note }).select("id,note").single();
                                        if (error) {
                                            toast.error("Could not save: " + error.message);
                                            return;
                                        }
                                        setAiNotes((n) => [...n, data]);
                                        toast.success("Saved. I will remember this.");
                                        void run(meant);
                                    } })] }, b.id));
                    }), loading && (_jsxs("div", { className: "flex items-center gap-2 rounded-2xl border border-border/40 bg-muted/30 px-3 py-2 text-sm text-muted-foreground animate-fade-in", children: [_jsx(Loader2, { className: "h-4 w-4 animate-spin text-primary" }), _jsx("span", { className: "bg-gradient-to-r from-foreground/80 via-primary to-foreground/80 bg-[length:200%_auto] bg-clip-text text-transparent animate-pulse", children: "Thinking\u2026" })] })), bubbles.length > 0 && (_jsx("div", { className: "flex justify-center pt-2", children: _jsx("button", { onClick: clearAll, className: "rounded-full border border-border/60 bg-background/70 px-3 py-1 text-[10.5px] font-medium text-muted-foreground hover:bg-muted", children: "Clear conversation" }) })), _jsx("div", { ref: endRef })] })] }));
}
void Badge;
