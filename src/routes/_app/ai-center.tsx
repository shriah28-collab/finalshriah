import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Sparkles, History, BookOpen, Brain, Wallet, Trash2, X, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { AiUsagePanel } from "@/components/ai-usage-panel";
import { AI_GUIDE } from "@/lib/ai-guide";
import { loadRecent, removeRecent, clearRecent, type RecentQ } from "@/lib/ai-recent";
import { formatWhen } from "@/lib/ai-chat-history";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/ai-center")({ component: AiCenter });

type Tab = "recent" | "guide" | "memory" | "credit";
const TABS: Array<[Tab, string, typeof History]> = [["recent", "Recent", History], ["guide", "What to ask", BookOpen], ["memory", "Teach", Brain], ["credit", "Credit", Wallet]];

function AiCenter() {
  const navigate = useNavigate();
  const access = useUserAccess();
  const [tab, setTab] = useState<Tab>("recent");
  const [recent, setRecent] = useState<RecentQ[]>([]);
  const [notes, setNotes] = useState<Array<{ id: string; note: string }>>([]);
  const [draft, setDraft] = useState("");
  const [scA, setScA] = useState("");
  const [scB, setScB] = useState("");

  useEffect(() => { setRecent(loadRecent()); }, []);
  useEffect(() => {
    (async () => {
      const { data } = await (supabase as any).from("ai_memory").select("id,note").order("created_at");
      setNotes(data ?? []);
    })();
  }, []);

  const ask = (q: string) => navigate({ to: "/ai-insights", search: { q } as any });

  if (!access.loading && !access.isAdmin) return <div className="p-6 text-center text-sm text-muted-foreground">AI Center is for admins only.</div>;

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
        <div className="min-w-0 flex-1"><p className="text-[10px] font-semibold uppercase tracking-wider text-primary/80">ShRiAh AI</p><h1 className="text-lg font-bold leading-tight">AI Center</h1></div>
        <Button size="sm" onClick={() => navigate({ to: "/ai-insights" })}>Ask AI <ArrowRight className="ml-1 h-3.5 w-3.5" /></Button>
      </div>

      <div className="mb-3 grid grid-cols-4 gap-1.5 rounded-2xl bg-muted/50 p-1">
        {TABS.map(([k, l, Icon]) => (
          <button key={k} onClick={() => setTab(k)} className={cn("flex flex-col items-center gap-0.5 rounded-xl px-1 py-2 text-[11px] font-semibold", tab === k ? "bg-background text-primary shadow-sm" : "text-muted-foreground")}>
            <Icon className="h-4 w-4" />{l}
          </button>
        ))}
      </div>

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
          {AI_GUIDE.map((g) => (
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
