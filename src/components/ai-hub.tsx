import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Trash2, X, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { AiUsagePanel } from "@/components/ai-usage-panel";
import { AI_GUIDE } from "@/lib/ai-guide";
import { AI_PAGES } from "@/lib/ai-pages";
import { pageKeyFromPath } from "@/lib/page-access";
import { loadRecent, removeRecent, clearRecent, type RecentQ } from "@/lib/ai-recent";
import { formatWhen } from "@/lib/ai-chat-history";
import { toast } from "sonner";

export type HubTab = "guide" | "pages" | "memory" | "recent" | "credit";

/** The "What to ask / Pages / Teach / Recent / Credit" tabs of the single ShRiAh AI page. */
export function AiHubPanel({ tab, onAsk }: { tab: HubTab; onAsk: (q: string) => void }) {
  const navigate = useNavigate();
  const access = useUserAccess();
  const [recent, setRecent] = useState<RecentQ[]>([]);
  const [notes, setNotes] = useState<Array<{ id: string; note: string }>>([]);
  const [draft, setDraft] = useState("");
  const [scA, setScA] = useState("");
  const [scB, setScB] = useState("");
  const [find, setFind] = useState("");

  useEffect(() => { setRecent(loadRecent()); }, [tab]);
  useEffect(() => {
    (async () => {
      const { data } = await (supabase as any).from("ai_memory").select("id,note").order("created_at");
      setNotes(data ?? []);
    })();
  }, []);
  useEffect(() => { setFind(""); }, [tab]);

  const pagesOpen = useMemo(() => AI_PAGES.filter((p) => { const k = pageKeyFromPath(p.to); return access.isAdmin || !k || access.hasPage(k); }), [access.isAdmin, access.hasPage]);
  const f = find.trim().toLowerCase();
  const guide = useMemo(() => AI_GUIDE.map((g) => ({ ...g, examples: f ? g.examples.filter((e) => e.toLowerCase().includes(f) || g.page.toLowerCase().includes(f)) : g.examples })).filter((g) => g.examples.length), [f]);
  const pageList = useMemo(() => pagesOpen.filter((p) => !f || p.label.toLowerCase().includes(f) || p.keywords.toLowerCase().includes(f)), [pagesOpen, f]);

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
    const { error } = await (supabase as any).from("ai_memory").delete().eq("id", id);
    if (error) return toast.error(error.message);
    setNotes((n) => n.filter((x) => x.id !== id));
  }

  const searchBox = (
    <div className="mb-3 flex items-center gap-2 rounded-xl border border-input bg-background px-3">
      <Search className="h-4 w-4 text-muted-foreground" />
      <input value={find} onChange={(e) => setFind(e.target.value)} placeholder={tab === "guide" ? "Search examples…" : "Search pages…"} className="h-11 min-w-0 flex-1 bg-transparent text-base outline-none" />
      {find && <button onClick={() => setFind("")} aria-label="Clear"><X className="h-4 w-4 text-muted-foreground" /></button>}
    </div>
  );

  return (
    <div className="mb-6 animate-fade-in">
      {tab === "guide" && (
        <div className="space-y-3">
          {searchBox}
          {guide.length === 0 && <Card className="p-4 text-sm text-muted-foreground">Nothing found.</Card>}
          {guide.map((g) => (
            <Card key={g.page} className="p-3.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-primary/80">{g.page}</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {g.examples.map((e) => <button key={e} onClick={() => onAsk(e)} className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[12px] font-medium text-primary">{e}</button>)}
              </div>
            </Card>
          ))}
        </div>
      )}

      {tab === "pages" && (
        <>
          {searchBox}
          <div className="grid grid-cols-2 gap-2">
            {pageList.length === 0 && <Card className="col-span-2 p-4 text-sm text-muted-foreground">No page found.</Card>}
            {pageList.map((p) => (
              <button key={p.id} onClick={() => navigate({ to: p.to as any, search: (p.search ?? {}) as any })} className="rounded-xl border border-border bg-background px-3 py-3 text-left text-[13px] font-medium active:scale-[0.98]">
                {p.label}
              </button>
            ))}
          </div>
        </>
      )}

      {tab === "recent" && (
        <div className="space-y-2">
          <p className="text-[11px] text-muted-foreground">Saved only on this phone/browser. Not in the app database.</p>
          {recent.length === 0 && <Card className="p-4 text-sm text-muted-foreground">No questions yet. Ask something above.</Card>}
          {recent.map((r) => (
            <Card key={r.id} className="flex items-center gap-2 px-3 py-2.5">
              <button className="min-w-0 flex-1 text-left" onClick={() => onAsk(r.text)}>
                <p className="truncate text-sm font-medium">{r.text}</p>
                <p className="text-[10.5px] text-muted-foreground">{formatWhen(r.at)} · tap to ask again</p>
              </button>
              <button aria-label="Remove" onClick={() => { removeRecent(r.id); setRecent(loadRecent()); }} className="rounded-full p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
            </Card>
          ))}
          {recent.length > 0 && <div className="flex justify-center pt-1"><Button size="sm" variant="outline" onClick={() => { clearRecent(); setRecent([]); }}><Trash2 className="mr-1 h-3.5 w-3.5" />Clear all</Button></div>}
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
            <p className="text-[11px] text-muted-foreground">Tip: tap “Wrong answer?” under any answer and the correction is saved here.</p>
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
