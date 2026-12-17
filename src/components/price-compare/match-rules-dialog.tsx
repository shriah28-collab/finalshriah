import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Plus, X } from "lucide-react";
import { addMatchRule, deleteMatchRule, loadMatchRules, type PCMatchRule } from "@/lib/price-compare/queries";

const KINDS: { kind: PCMatchRule["kind"]; title: string; help: string; ph: string }[] = [
  { kind: "same", title: "Same meaning", help: "These words mean the same product word.", ph: "e.g. THOWEEL, TOWEL" },
  { kind: "must", title: "Must match", help: "If one name has this word and the other not, they are different products.", ph: "e.g. ZERO" },
  { kind: "ignore", title: "Ignore", help: "Not counted when names are compared.", ph: "e.g. NEW" },
];

/** Owner's rules for "Looks like" suggestions in Import from Invoice. Size and pack (245ml, *30) must always match. */
export function MatchRulesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pc-match-rules"], enabled: open, queryFn: () => loadMatchRules() });
  const [text, setText] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);

  async function add(kind: PCMatchRule["kind"]) {
    const raw = (text[kind] ?? "").trim();
    if (!raw) return;
    setBusy(kind);
    try {
      if (kind === "same") await addMatchRule(kind, raw.split(/[,=\n]+/));
      else for (const w of raw.split(/[,\n]+/)) if (w.trim()) await addMatchRule(kind, [w]);
      setText((t) => ({ ...t, [kind]: "" }));
      await qc.invalidateQueries({ queryKey: ["pc-match-rules"] });
    } catch (e: any) { toast.error(e?.message ?? "Could not save"); }
    finally { setBusy(null); }
  }
  async function remove(id: string) {
    try { await deleteMatchRule(id); await qc.invalidateQueries({ queryKey: ["pc-match-rules"] }); }
    catch (e: any) { toast.error(e?.message ?? "Could not remove"); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-no-swipe className="max-w-lg max-h-[92dvh] overflow-y-auto p-4 gap-3" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div>
          <DialogTitle className="text-lg font-bold">Matching Rules</DialogTitle>
          <p className="text-xs text-muted-foreground">Import from Invoice uses these to say “Looks like: …”. Size and pack (245ml, *30) must always match.</p>
        </div>
        {q.isLoading && <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {KINDS.map(({ kind, title, help, ph }) => {
          const list = (q.data ?? []).filter((r) => r.kind === kind);
          return (
            <div key={kind} className="rounded-2xl border bg-card p-3 space-y-2">
              <div>
                <div className="text-sm font-bold">{title}</div>
                <div className="text-[11px] text-muted-foreground">{help}</div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {list.map((r) => (
                  <span key={r.id} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold">
                    {r.words.join(" = ")}
                    <button type="button" aria-label="Remove" onClick={() => void remove(r.id)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
                  </span>
                ))}
                {!list.length && !q.isLoading && <span className="text-[11px] text-muted-foreground">None yet</span>}
              </div>
              <div className="flex gap-2">
                <Input value={text[kind] ?? ""} placeholder={ph} className="h-10 rounded-xl"
                  onChange={(e) => setText((t) => ({ ...t, [kind]: e.target.value }))}
                  onKeyDown={(e) => { if (e.key === "Enter") void add(kind); }} />
                <Button type="button" className="h-10 rounded-xl px-3" disabled={busy === kind} onClick={() => void add(kind)}>
                  {busy === kind ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                </Button>
              </div>
            </div>
          );
        })}
      </DialogContent>
    </Dialog>
  );
}
