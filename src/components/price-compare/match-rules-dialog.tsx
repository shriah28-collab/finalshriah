import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { loadProductTags, setProductTagEnabled, deleteProductTag, addManualTag, regenerateProductTags } from "@/lib/price-compare/tag-queue";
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
  const [find, setFind] = useState("");
  const found = useQuery({ queryKey: ["pc-voice-find", find], enabled: open && find.trim().length > 0, queryFn: () => smartSearch(find, { limit: 8 }) });
  const [prod, setProd] = useState<PCProduct | null>(null);
  const suggestion = prod ? cachedLocalName(prod.name) : "";
  const [val, setVal] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (prod) setVal(prod.ar_reading ?? suggestion ?? ""); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [prod?.id]);

  async function saveAll() {
    if (!prod) return;
    const next = val.trim() || null;
    if ((next ?? "") === (prod.ar_reading ?? "")) { toast.success("Nothing to change"); return; }
    setSaving(true);
    try {
      const saved = await saveProductPrices(crypto.randomUUID(), prod.id, { ar_reading: next } as Partial<PCProduct>, []);
      setProd(saved);
      resetSearchIndex();
      void qc.invalidateQueries({ predicate: (x) => /^(pc-landing-|pc-quick$|price-compare|pc-reading-)/.test(String(x.queryKey[0])) });
      toast.success("Saved");
    } catch (e: any) { toast.error(e?.message ?? "Could not save"); }
    finally { setSaving(false); }
  }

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
        <DialogTitle className="text-lg font-bold">Matching Rules</DialogTitle>

        {!prod ? (
          <div className="space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input value={find} onChange={(e) => setFind(e.target.value)} placeholder="Search product…" className="h-11 rounded-xl pl-9" />
            </div>
            <div className="space-y-1">
              {(found.data ?? []).map((p) => (
                <button key={p.id} type="button" onClick={() => { setProd(p); setFind(""); }}
                  className="w-full flex items-center gap-2 rounded-xl border px-2 py-2 text-left active:bg-muted">
                  <span className="min-w-0 flex-1 text-[13px] font-semibold leading-tight break-words">{p.name}</span>
                </button>
              ))}
              {find.trim() && !found.isFetching && !(found.data ?? []).length && <div className="text-xs text-muted-foreground px-1">No products found</div>}
            </div>
          </div>
        ) : (
          <>
            <div className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-primary/5 p-3">
              {prod.image_url ? <img src={prod.image_url} alt="" className="h-12 w-12 rounded-xl object-cover" /> : <span className="h-12 w-12 grid place-items-center rounded-xl bg-muted"><Package className="h-5 w-5" /></span>}
              <div className="min-w-0 flex-1">
                <div className="text-[14px] font-bold leading-tight break-words">{prod.name}</div>
                <div className="text-[11px] text-muted-foreground">Selected once · used for all sections below</div>
              </div>
              <button type="button" onClick={() => setProd(null)} className="h-9 rounded-xl bg-background px-3 text-xs font-bold">Change</button>
            </div>

            <VoiceNames open={open} prod={prod} />

            <div className="rounded-2xl border bg-card p-3 space-y-2">
              <div className="text-sm font-bold">2 · Arabic reading (Bangla)</div>
              <div className="text-[11px] text-muted-foreground">AI suggestion · edit if needed · shown as main name in Bangla mode and used in search</div>
              <textarea value={val} onChange={(e) => setVal(e.target.value)} rows={2}
                className="w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40" />
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] text-muted-foreground truncate">AI suggestion: {suggestion || "—"}</div>
                <button type="button" disabled={!suggestion} onClick={() => setVal(suggestion)} className="h-9 shrink-0 rounded-xl bg-muted px-3 text-xs font-bold disabled:opacity-50">Use AI</button>
              </div>
            </div>

            <ProductAliases prod={prod} />
            <ProductTags prod={prod} />

            <Button className="sticky bottom-0 h-12 rounded-xl" disabled={saving} onClick={() => void saveAll()}>
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save all changes"}
            </Button>
          </>
        )}

        <details className="rounded-2xl border bg-card p-3">
          <summary className="cursor-pointer text-sm font-bold">Global word rules (all products)</summary>
          <div className="mt-3 space-y-3">
            <p className="text-xs text-muted-foreground">Used by Import from Invoice (“Looks like: …”).</p>
            {q.isLoading && <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
            {KINDS.map(({ kind, title, help, ph }) => {
              const list = (q.data ?? []).filter((r) => r.kind === kind);
              return (
                <div key={kind} className="rounded-xl border p-3 space-y-2">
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
          </div>
        </details>

        <details className="rounded-2xl border bg-card p-3">
          <summary className="cursor-pointer text-sm font-bold">AI tag queue (all products)</summary>
          <div className="mt-3"><AiTagsPanel /></div>
        </details>
      </DialogContent>
    </Dialog>
  );
}

/** Invoice names this product is linked to (made by Import from Invoice). */
function ProductAliases({ prod }: { prod: PCProduct }) {
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: ["pc-reading-aliases", prod.id],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("price_compare_name_aliases").select("invoice_name").eq("product_id", prod.id);
      if (error) throw error;
      return [...new Set((data ?? []).map((r: any) => String(r.invoice_name)))] as string[];
    },
  });
  async function remove(name: string) {
    const { error } = await (supabase as any).from("price_compare_name_aliases").delete().eq("product_id", prod.id).eq("invoice_name", name);
    if (error) { toast.error("Could not remove"); return; }
    resetSearchIndex();
    void qc.invalidateQueries({ queryKey: ["pc-reading-aliases", prod.id] });
  }
  return (
    <div className="rounded-2xl border bg-card p-3 space-y-2">
      <div className="text-sm font-bold">3 · Invoice names</div>
      <div className="text-[11px] text-muted-foreground">How invoices write this product · made when you link a name during Import</div>
      <div className="flex flex-wrap gap-1.5">
        {(q.data ?? []).map((n) => (
          <span key={n} className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[12px] font-semibold">
            {n}
            <button type="button" aria-label="Remove" onClick={() => void remove(n)} className="text-muted-foreground"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
        {!q.isLoading && !(q.data ?? []).length && <span className="text-[11px] text-muted-foreground">None yet</span>}
      </div>
    </div>
  );
}

/** AI search tags for this product: turn on/off, delete, add own, make again. */
function ProductTags({ prod }: { prod: PCProduct }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["pc-reading-tags", prod.id], queryFn: () => loadProductTags(prod.id) });
  const [text, setText] = useState("");
  const refresh = () => void qc.invalidateQueries({ queryKey: ["pc-reading-tags", prod.id] });
  async function toggle(id: string, on: boolean) {
    try { await setProductTagEnabled(id, !on); resetSearchIndex(); refresh(); } catch { toast.error("Could not save"); }
  }
  async function drop(id: string) {
    try { await deleteProductTag(id); resetSearchIndex(); refresh(); } catch { toast.error("Could not remove"); }
  }
  async function add() {
    if (!text.trim()) return;
    try { await addManualTag(prod.id, text.trim()); setText(""); resetSearchIndex(); refresh(); } catch (e: any) { toast.error(e?.message ?? "Could not add"); }
  }
  async function again() {
    try { await regenerateProductTags(prod.id); resetSearchIndex(); refresh(); toast.success("Tags will be made again"); } catch { toast.error("Could not start"); }
  }
  return (
    <div className="rounded-2xl border bg-card p-3 space-y-2">
      <div className="flex items-center justify-between">
        <div className="text-sm font-bold">4 · AI search tags</div>
        <button type="button" onClick={() => void again()} className="h-8 rounded-lg bg-muted px-2.5 text-xs font-bold">Regenerate</button>
      </div>
      <div className="text-[11px] text-muted-foreground">Blue = typed by you · grey = AI · tap a tag to turn it off</div>
      <div className="flex flex-wrap gap-1.5">
        {(q.data ?? []).map((t) => (
          <span key={t.id} className={"inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[12px] font-semibold " + (t.enabled ? (t.source === "manual" ? "bg-primary/10 text-primary" : "bg-muted") : "bg-muted/40 text-muted-foreground line-through")}>
            <button type="button" onClick={() => void toggle(t.id, t.enabled)}>{t.tag}</button>
            <button type="button" aria-label="Delete tag" onClick={() => void drop(t.id)} className="opacity-70"><X className="h-3 w-3" /></button>
          </span>
        ))}
        {!q.isLoading && !(q.data ?? []).length && <span className="text-[11px] text-muted-foreground">No tags yet</span>}
      </div>
      <div className="flex gap-2">
        <Input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void add(); }} placeholder="Add your own tag…" className="h-10 rounded-xl" />
        <Button type="button" className="h-10 rounded-xl px-3" onClick={() => void add()}><Plus className="h-4 w-4" /></Button>
      </div>
    </div>
  );
}

/** Owner teaches voice search: pick a product, then add the ways people say it ("kudrat", "বেটি কুকার"…). */
function VoiceNames({ open, prod }: { open: boolean; prod: PCProduct | null }) {
  const qc = useQueryClient();
  const mem = useQuery({ queryKey: ["pc-voice-mem"], enabled: open, queryFn: () => loadVoiceMemory() });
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
      {prod && (
        <div className="rounded-2xl border bg-card p-3 space-y-2">
          <div className="text-sm font-bold">1 · Voice names</div>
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
        {[...groups.entries()].filter(([pid]) => !prod || pid === prod.id).map(([pid, g]) => (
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
