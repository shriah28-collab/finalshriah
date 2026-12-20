import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2, Mic, Package, Plus, Search, X } from "lucide-react";
import { smartSearch, resetSearchIndex } from "@/lib/price-compare/smart-search";
import { cachedLocalName } from "@/lib/local-names";
import { deleteVoiceAlias, loadVoiceMemory, teachVoice, nativeSpeechAvailable, nativeListen, nativeStop, startCleanRecording } from "@/lib/price-compare/voice";
import { aiTranscribe } from "@/lib/ai.functions";
import { saveProductPrices, type PCProduct } from "@/lib/price-compare/queries";
import { AiTagsPanel } from "@/components/price-compare/ai-tags-panel";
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
  const [tab, setTab] = useState<"voice" | "names" | "tags" | "readings">("voice");

  async function add(kind: PCMatchRule["kind"]) {
    const raw = (text[kind] ?? "").trim();
    if (!raw) return;
    setBusy(kind);
    try {
      if (kind === "same") await addMatchRule(kind, raw.split(/[,=\n]+/));
      else for (const w of raw.split(/[,\n]+/)) if (w.trim()) await addMatchRule(kind, [w]);
      resetSearchIndex();
      setText((t) => ({ ...t, [kind]: "" }));
      await qc.invalidateQueries({ queryKey: ["pc-match-rules"] });
    } catch (e: any) { toast.error(e?.message ?? "Could not save"); }
    finally { setBusy(null); }
  }
  async function remove(id: string) {
    try { await deleteMatchRule(id); resetSearchIndex(); await qc.invalidateQueries({ queryKey: ["pc-match-rules"] }); }
    catch (e: any) { toast.error(e?.message ?? "Could not remove"); }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-no-swipe className="max-w-lg max-h-[92dvh] overflow-y-auto p-4 gap-3" onOpenAutoFocus={(e) => e.preventDefault()}>
        <div>
          <DialogTitle className="text-lg font-bold">Matching Rules</DialogTitle>
          <p className="text-xs text-muted-foreground">Voice names: what people SAY → which product. Invoice name rules: used by Import from Invoice (“Looks like: …”).</p>
        </div>
        <div className="flex rounded-xl bg-muted p-1">
          {([["voice", "🎤 Voice names"], ["readings", "Arabic reading"], ["names", "Invoice name rules"], ["tags", "AI tags"]] as const).map(([k, l]) => (
            <button key={k} type="button" onClick={() => setTab(k)}
              className={"flex-1 rounded-[9px] py-2 text-[13px] font-bold " + (tab === k ? "bg-background shadow-sm" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
        {tab === "voice" && <VoiceNames open={open} />}
        {tab === "readings" && <ArabicReadings open={open} />}
        {tab === "tags" && <AiTagsPanel />}
        {tab === "names" && q.isLoading && <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {tab === "names" && KINDS.map(({ kind, title, help, ph }) => {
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

/** Owner teaches voice search: pick a product, then add the ways people say it ("kudrat", "বেটি কুকার"…). */
function VoiceNames({ open }: { open: boolean }) {
  const qc = useQueryClient();
  const mem = useQuery({ queryKey: ["pc-voice-mem"], enabled: open, queryFn: () => loadVoiceMemory() });
  const [find, setFind] = useState("");
  const found = useQuery({ queryKey: ["pc-voice-find", find], enabled: open && find.trim().length > 0, queryFn: () => smartSearch(find, { limit: 8 }) });
  const [prod, setProd] = useState<PCProduct | null>(null);
  const [say, setSay] = useState("");
  const [busy, setBusy] = useState(false);
  const [mic, setMic] = useState<"idle" | "rec" | "busy">("idle");
  const [level, setLevel] = useState(0);
  const recRef = useRef<{ stop: () => void } | null>(null);

  /** Say it the way people say it → the phone's own text for it is what will be matched later. */
  async function listen() {
    if (mic === "rec") { if (recRef.current) recRef.current.stop(); else nativeStop(); return; }
    const addHeard = (list: string[]) => {
      const uniq = [...new Set(list.map((x) => x.trim()).filter(Boolean))];
      if (!uniq.length) { toast.message("Didn't hear anything — try again"); return; }
      setSay((cur) => [...new Set([...cur.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean), ...uniq])].join(", "));
    };
    try {
      if (nativeSpeechAvailable()) {
        setMic("rec");
        addHeard(await nativeListen(setLevel));
        return;
      }
      const rec = startCleanRecording(setLevel);
      recRef.current = rec; setMic("rec");
      const blob = await rec.done; recRef.current = null;
      if (!blob) { toast.message("Didn't hear anything — try again"); return; }
      setMic("busy");
      const b64 = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] ?? ""); fr.onerror = rej; fr.readAsDataURL(blob); });
      const r = await aiTranscribe({ data: { audio: b64 } });
      addHeard([r.heard || r.text]);
    } catch (e: any) { toast.error(e?.message ?? "Microphone not available"); }
    finally { recRef.current = null; setMic("idle"); setLevel(0); }
  }

  const groups = new Map<string, { name: string; items: { id?: string; heard: string; manual: boolean; hits: number }[] }>();
  for (const m of mem.data ?? []) {
    const g = groups.get(m.productId) ?? groups.set(m.productId, { name: m.name, items: [] }).get(m.productId)!;
    g.items.push({ id: m.id, heard: m.heard, manual: m.manual, hits: m.hits });
  }

  async function add() {
    if (!prod || !say.trim()) return;
    setBusy(true);
    try {
      await teachVoice(prod.id, say.split(/[,\n]+/).map((x) => x.trim()).filter(Boolean));
      setSay("");
      resetSearchIndex();
      await qc.invalidateQueries({ queryKey: ["pc-voice-mem"] });
      toast.success("Saved");
    } catch (e: any) { toast.error(e?.message ?? "Could not save"); }
    finally { setBusy(false); }
  }
  async function remove(id?: string) {
    if (!id) return;
    try { await deleteVoiceAlias(id); resetSearchIndex(); await qc.invalidateQueries({ queryKey: ["pc-voice-mem"] }); }
    catch (e: any) { toast.error(e?.message ?? "Could not remove"); }
  }

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border bg-card p-3 space-y-2">
        <div className="text-sm font-bold">1 · Pick a product</div>
        {prod ? (
          <div className="flex items-center gap-2 rounded-xl bg-primary/5 border border-primary/20 p-2">
            {prod.image_url ? <img src={prod.image_url} alt="" className="h-9 w-9 rounded-lg object-cover" /> : <span className="h-9 w-9 grid place-items-center rounded-lg bg-muted"><Package className="h-4 w-4" /></span>}
            <span className="min-w-0 flex-1 text-[13px] font-bold leading-tight break-words">{prod.name}</span>
            <button type="button" onClick={() => setProd(null)} className="text-xs font-bold text-primary">Change</button>
          </div>
        ) : (
          <>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search product…" className="h-10 rounded-xl pl-9" />
            </div>
            <div className="space-y-1">
              {(found.data ?? []).map((p) => (
                <button key={p.id} type="button" onClick={() => { setProd(p); setFind(""); }}
                  className="w-full flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left active:bg-muted">
                  {p.image_url ? <img src={p.image_url} alt="" className="h-8 w-8 rounded-md object-cover" /> : <span className="h-8 w-8 grid place-items-center rounded-md bg-muted"><Package className="h-4 w-4" /></span>}
                  <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-tight break-words">{p.name}</span>
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {prod && (
        <div className="rounded-2xl border bg-card p-3 space-y-2">
          <div className="text-sm font-bold">2 · How do people say it?</div>
          <div className="text-[11px] text-muted-foreground">Tap 🎤 and say it the way people say it (best) — or type. Several with commas, e.g. <b>kudrat, কুদরত</b>. Then tap +.</div>
          <div className="flex flex-wrap gap-1.5">
            {(groups.get(prod.id)?.items ?? []).map((i) => (
              <span key={i.id ?? i.heard} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold">
                <Mic className="h-3 w-3 text-muted-foreground" />{i.heard}
                <button type="button" aria-label="Remove" onClick={() => void remove(i.id)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={say} onChange={(e) => setSay(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder={mic === "rec" ? "Listening… say it" : "What people say…"} className="h-10 rounded-xl" />
            <Button type="button" variant={mic === "rec" ? "destructive" : "secondary"} className="h-10 w-10 shrink-0 rounded-xl p-0" disabled={mic === "busy"} onClick={() => void listen()} aria-label="Say it">
              {mic === "busy" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mic className="h-4 w-4" style={mic === "rec" ? { transform: `scale(${1 + level * 0.6})` } : undefined} />}
            </Button>
            <Button type="button" className="h-10 rounded-xl px-3" disabled={busy || !say.trim()} onClick={() => void add()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      )}

      <div className="rounded-2xl border bg-card p-3 space-y-2">
        <div className="text-sm font-bold">Taught & learned</div>
        {mem.isLoading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
        {!mem.isLoading && !groups.size && <div className="text-[11px] text-muted-foreground">Nothing yet</div>}
        {[...groups.entries()].map(([pid, g]) => (
          <div key={pid} className="border-t pt-2 first:border-t-0 first:pt-0">
            <div className="text-[12.5px] font-bold leading-tight">{g.name}</div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {g.items.map((i) => (
                <span key={i.id ?? i.heard} className={"inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold " + (i.manual ? "bg-primary/10 text-primary" : "bg-muted")}>
                  {i.heard}{!i.manual && i.hits > 1 ? ` ×${i.hits}` : ""}
                  <button type="button" aria-label="Remove" onClick={() => void remove(i.id)} className="opacity-70"><X className="h-3 w-3" /></button>
                </span>
              ))}
            </div>
          </div>
        ))}
        <div className="text-[10.5px] text-muted-foreground">Blue = taught here · grey = learned from “Wrong? Pick” / searches</div>
      </div>
    </div>
  );
}

/** Arabic-sound reading in Bangla letters: AI suggestion per product, owner can edit or reset. */
function ArabicReadings({ open }: { open: boolean }) {
  const qc = useQueryClient();
  const [find, setFind] = useState("");
  const found = useQuery({ queryKey: ["pc-reading-find", find], enabled: open && find.trim().length > 0, queryFn: () => smartSearch(find, { limit: 8 }) });
  const [prod, setProd] = useState<PCProduct | null>(null);
  const suggestion = prod ? cachedLocalName(prod.name) : "";
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (prod) setVal(prod.ar_reading ?? suggestion ?? ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [prod?.id]);

  async function save(v: string | null) {
    if (!prod) return;
    setBusy(true);
    try {
      const saved = await saveProductPrices(crypto.randomUUID(), prod.id, { ar_reading: v } as Partial<PCProduct>, []);
      setProd(saved);
      resetSearchIndex();
      void qc.invalidateQueries({ predicate: (q) => /^(pc-landing-|pc-quick$|price-compare|pc-reading-)/.test(String(q.queryKey[0])) });
      toast.success("Saved");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally { setBusy(false); }
  }

  return (
    <div className="space-y-3">
      {!prod ? (
        <>
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search product…" className="h-10 rounded-xl pl-9" />
          </div>
          <div className="space-y-1">
            {(found.data ?? []).map((p) => (
              <button key={p.id} type="button" onClick={() => { setProd(p); setFind(""); }}
                className="w-full flex items-center gap-2 rounded-xl border px-2 py-1.5 text-left active:bg-muted">
                <span className="min-w-0 flex-1 text-[12.5px] font-semibold leading-tight break-words">{p.name}</span>
                {p.ar_reading && <span className="text-[12px] text-muted-foreground">{p.ar_reading}</span>}
              </button>
            ))}
          </div>
        </>
      ) : (
        <div className="rounded-2xl border bg-card p-3 space-y-2">
          <div className="flex items-center justify-between">
            <div className="text-sm font-bold">Product</div>
            <button type="button" onClick={() => setProd(null)} className="text-xs font-bold text-primary">Change</button>
          </div>
          <div className="text-[13px] font-semibold break-words">{prod.name}</div>
          <div className="text-[11px] text-muted-foreground">AI suggestion</div>
          <div className="text-[13px]">{suggestion || "—"}</div>
          <div className="text-[11px] text-muted-foreground">Reading shown in Bangla mode and used in search</div>
          <textarea value={val} onChange={(e) => setVal(e.target.value)} rows={2}
            className="w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-10 rounded-xl" disabled={busy || !suggestion} onClick={() => void save(null)}>Use AI suggestion</Button>
            <Button className="h-10 rounded-xl" disabled={busy || !val.trim()} onClick={() => void save(val.trim())}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
