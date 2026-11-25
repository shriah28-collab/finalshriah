import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Sparkles, History, BookOpen, Brain, Wallet, Trash2, X, ArrowRight, Home, LayoutGrid, Search, Send } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { GhostInput } from "@/components/ai-ghost-input";
import { AiUsagePanel } from "@/components/ai-usage-panel";
import { AI_GUIDE } from "@/lib/ai-guide";
import { AI_PAGES } from "@/lib/ai-pages";
import { pageKeyFromPath } from "@/lib/page-access";
import { loadRecent, removeRecent, clearRecent, type RecentQ } from "@/lib/ai-recent";
import { formatWhen } from "@/lib/ai-chat-history";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/ai-center")({ component: AiCenter });

type Tab = "home" | "guide" | "pages" | "memory" | "recent" | "credit";
const TABS: Array<[Tab, string, typeof History, boolean]> = [
  ["home", "Home", Home, false], ["guide", "What to ask", BookOpen, false], ["pages", "Pages", LayoutGrid, false],
  ["memory", "Teach", Brain, true], ["recent", "Recent", History, false], ["credit", "Credit", Wallet, true],
];
const QUICK = ["Today Azzouz Total Sale", "Today Nujum Total Sale", "Today Azzouz Expense", "Yesterday Azzouz Withdraw", "Who owes me", "Total Stock", "Documents expiring", "Recent changes"];

function AiCenter() {
  const navigate = useNavigate();
  const access = useUserAccess();
  const [tab, setTab] = useState<Tab>("home");
  const [recent, setRecent] = useState<RecentQ[]>([]);
  const [notes, setNotes] = useState<Array<{ id: string; note: string }>>([]);
  const [draft, setDraft] = useState("");
  const [scA, setScA] = useState("");
  const [scB, setScB] = useState("");
  const [q, setQ] = useState("");
  const [find, setFind] = useState("");

  useEffect(() => { setRecent(loadRecent()); }, []);
  useEffect(() => {
    (async () => {
      const { data } = await (supabase as any).from("ai_memory").select("id,note").order("created_at");
      setNotes(data ?? []);
    })();
  }, []);

  const ask = (q: string) => navigate({ to: "/ai-insights", search: { q } as any });

  const canUse = access.isAdmin || access.hasPage("ai-insights");
  const tabs = TABS.filter(([, , , adminOnly]) => !adminOnly || access.isAdmin);
  const shortcuts = notes.filter((n) => / = /.test(n.note));
  const pagesOpen = useMemo(() => AI_PAGES.filter((p) => { const k = pageKeyFromPath(p.to); return access.isAdmin || !k || access.hasPage(k); }), [access.isAdmin, access.hasPage]);
  const hints = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2) return [];
    const all = [...QUICK, ...AI_GUIDE.flatMap((g) => g.examples)];
    return Array.from(new Set(all.filter((e) => e.toLowerCase().includes(t)))).slice(0, 5);
  }, [q]);
  const f = find.trim().toLowerCase();
  const guide = useMemo(() => AI_GUIDE.map((g) => ({ ...g, examples: f ? g.examples.filter((e) => e.toLowerCase().includes(f) || g.page.toLowerCase().includes(f)) : g.examples })).filter((g) => g.examples.length), [f]);
  const pageList = useMemo(() => pagesOpen.filter((p) => !f || p.label.toLowerCase().includes(f) || p.keywords.toLowerCase().includes(f)), [pagesOpen, f]);

  if (!access.loading && !canUse) return <div className="p-6 text-center text-sm text-muted-foreground">ShRiAh AI is not enabled for your account.</div>;

  async function addNote() {
    const note = draft.trim(); if (note.length < 2) return;
    const { data, error } = await (supabase as any).from("ai_memory").insert({ note }).select("id,note").single();
    if (error) return toast.error(error.message);
    setNotes((n) => [...n, data]); setDraft("");
  }
  async function addShortcut() {
    const a = scA.trim(), b = scB.trim();
    if (a.length < 2 || b.length < 2) return toast.error("Fill both boxes");
    if (a.length > 40 || b.length > 40 || /=/.test(a + b)) return toast.error("Keep each box under 40 letters, without =");
    const { data, error } = await (supabase as any).from("ai_memory").insert({ note: `${a} = ${b}` }).select("id,note").single();
    if (error) return toast.error(error.message);
    setNotes((n) => [...n, data]); setScA(""); setScB(""); toast.success("Shortcut saved");
  }
  async function delNote(id: string) {
    await (supabase as any).from("ai_memory").delete().eq("id", id);
    setNotes((n) => n.filter((x) => x.id !== id));
  }

  return (
    <div className="mx-auto w-full max-w-2xl px-4 pb-24 pt-4">
      <div className="mb-3 flex items-center gap-2">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/15 text-primary"><Sparkles className="h-5 w-5" /></div>
        <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">Assistant · Training · Pages</p><h1 className="text-lg font-bold leading-tight">ShRiAh AI</h1></div>
        <Button size="sm" onClick={() => navigate({ to: "/ai-insights" })}>Ask AI <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
      </div>

      <div className="mb-3 flex gap-1.5 overflow-x-auto rounded-2xl bg-muted/50 p-1">
        {tabs.map(([k, l, Icon]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex min-w-[72px] flex-1 shrink-0 flex-col items-center gap-0.5 whitespace-nowrap rounded-xl px-2 py-2 text-[11px] font-semibold", tab === k ? "bg-background text-primary shadow-sm" : "text-muted-foreground")}>
            <Icon className="h-4 w-4" />{l}
          </button>
        ))}
      </div>

      {tab === "home" && (
        <div className="space-y-3">
          <Card className="space-y-2 p-3.5">
            <p className="text-sm font-semibold">Ask anything</p>
            <form onSubmit={(e) => { e.preventDefault(); if (q.trim()) ask(q.trim()); }} className="flex items-center gap-2 rounded-2xl border border-input bg-background p-1.5 pl-3 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/20">
              <Search className="h-5 w-5 shrink-0 text-muted-foreground" />
              <GhostInput value={q} onChange={setQ} placeholder="Today Azzouz Total Sale" className="h-14 px-1 text-lg" />
              {q && <button type="button" onClick={() => setQ("")} aria-label="Clear" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground"><X className="h-4 w-4" /></button>}
              <Button type="submit" className="h-12 w-12 shrink-0 rounded-xl p-0" disabled={!q.trim()} aria-label="Ask"><Send className="h-5 w-5" /></Button>
            </form>
            {hints.length > 0 && (
              <div className="space-y-1">
                {hints.map((h) => (
                  <button key={h} type="button" onClick={() => ask(h)} className="flex w-full items-center gap-2 rounded-xl border border-border bg-background px-3 py-2.5 text-left text-[14px] active:bg-muted">
                    <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /><span className="min-w-0 flex-1 truncate">{h}</span><ArrowRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  </button>
                ))}
              </div>
            )}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {QUICK.map((e) => <button key={e} onClick={() => ask(e)} className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary">{e}</button>)}
            </div>
          </Card>
          <div className="grid grid-cols-3 gap-2">
            <Card className="p-3 text-center"><p className="text-xl font-bold text-primary">{AI_GUIDE.reduce((a, g) => a + g.examples.length, 0)}</p><p className="text-[10.5px] text-muted-foreground">things to try</p></Card>
            <Card className="p-3 text-center"><p className="text-xl font-bold text-primary">{pagesOpen.length}</p><p className="text-[10.5px] text-muted-foreground">pages it can open</p></Card>
            <Card className="p-3 text-center"><p className="text-xl font-bold text-primary">{access.isAdmin ? shortcuts.length : recent.length}</p><p className="text-[10.5px] text-muted-foreground">{access.isAdmin ? "your shortcuts" : "recent asks"}</p></Card>
          </div>
          <Card className="space-y-2 p-3.5 text-[12.5px] text-muted-foreground">
            <p className="text-sm font-semibold text-foreground">How it works</p>
            <p>• Type in English, Bengali or Arabic. Spelling mistakes are fixed automatically.</p>
            <p>• Start a word and <b>tap the grey word</b> to finish it (on a keyboard: Tab or →): Azz → Azzouz, Wi → Withdraw.</p>
            <p>• Type a page name to open it: “Settings Backup”, “Daily Closing”.</p>
            <p>• Wrong answer? Tap “Wrong answer?” under it and teach the AI.</p>
          </Card>
          <Button className="h-11 w-full" onClick={() => navigate({ to: "/ai-insights" })}>Open Ask AI <ArrowRight className="ml-1 h-4 w-4" /></Button>
        </div>
      )}

      {(tab === "guide" || tab === "pages") && (
        <div className="mb-3 flex items-center gap-2 rounded-xl border border-input bg-background px-3">
          <Search className="h-4 w-4 text-muted-foreground" />
          <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={tab === "guide" ? "Search examples…" : "Search pages…"} className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none" />
          {find && <button onClick={() => setFind("")} aria-label="Clear"><X className="h-4 w-4 text-muted-foreground" /></button>}
        </div>
      )}

      {tab === "pages" && (
        <div className="grid grid-cols-2 gap-2">
          {pageList.length === 0 && <Card className="col-span-2 p-4 text-sm text-muted-foreground">No page found.</Card>}
          {pageList.map((p) => (
            <button key={p.id} onClick={() => navigate({ to: p.to as any, search: (p.search ?? {}) as any })} className="rounded-xl border border-border bg-background px-3 py-3 text-left text-[13px] font-medium active:scale-[0.98]">
              {p.label}
            </button>
          ))}
        </div>
      )}

      {tab === "recent" && (
        <div className="space-y-2">
          <p className="text-[11px] text-muted-foreground">Saved only on this phone/browser. Not in the app database.</p>
          {recent.length === 0 && <Card className="p-4 text-sm text-muted-foreground">No questions yet. Ask something in Ask AI.</Card>}
          {recent.map((r) => (
            <Card key={r.id} className="flex items-center gap-2 px-3 py-2.5">
              <button className="min-w-0 flex-1 text-left" onClick={() => ask(r.text)}>
                <p className="truncate text-sm font-medium">{r.text}</p>
                <p className="text-[10.5px] text-muted-foreground">{formatWhen(r.at)} · tap to ask again</p>
              </button>
              <button aria-label="Remove" onClick={() => { removeRecent(r.id); setRecent(loadRecent()); }} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
            </Card>
          ))}
          {recent.length > 0 && <div className="flex justify-center pt-1"><Button size="sm" variant="outline" onClick={() => { clearRecent(); setRecent([]); }}><Trash2 className="mr-1 h-3.5 w-3.5" />Clear all</Button></div>}
        </div>
      )}

      {tab === "guide" && (
        <div className="space-y-3">
          {guide.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nothing found.</Card>}
          {guide.map((g) => (
            <Card key={g.page} className="p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary/80">{g.page}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {g.examples.map((e) => <button key={e} onClick={() => ask(e)} className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary">{e}</button>)}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "memory" && (
        <div className="space-y-2">
          <Card className="space-y-2 p-3">
            <p className="text-sm font-semibold">New shortcut</p>
            <label className="block text-[11px] font-medium text-muted-foreground">When I type
              <input value={scA} onChange={(e) => setScA(e.target.value)} placeholder="today sale" className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base text-foreground" />
            </label>
            <label className="block text-[11px] font-medium text-muted-foreground">It means
              <input value={scB} onChange={(e) => setScB(e.target.value)} placeholder="Today Azzouz Total Sale" className="mt-1 h-11 w-full rounded-xl border border-input bg-background px-3 text-base text-foreground" />
            </label>
            <Button className="h-11 w-full" onClick={addShortcut}>Save shortcut</Button>
            <p className="text-[11px] text-muted-foreground">Tip: tap “Wrong answer?” under any answer in Ask AI and the correction is saved here.</p>
          </Card>
          <p className="text-[11px] text-muted-foreground">Other things the AI should always know. Example: “Azzouz fuel is always Expense”.</p>
          <div className="flex gap-2">
            <input value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Jashim means Imran" className="h-11 min-w-0 flex-1 rounded-xl border border-input bg-background px-3 text-base" />
            <Button onClick={addNote}>Add</Button>
          </div>
          {notes.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nothing remembered yet.</Card>}
          {notes.map((n) => (
            <Card key={n.id} className="flex items-center gap-2 px-3 py-2.5"><p className="min-w-0 flex-1 text-sm">{n.note}</p><button aria-label="Forget" onClick={() => delNote(n.id)} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><Trash2 className="h-4 w-4" /></button></Card>
          ))}
        </div>
      )}

      {tab === "credit" && <AiUsagePanel />}
    </div>
  );
}
