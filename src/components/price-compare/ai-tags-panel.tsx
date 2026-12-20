// Matching Rules → "AI tags": background progress, pause / resume, retry, and view / edit / disable /
// regenerate the AI search tags of each product. 100+ tags per product stay collapsed until opened.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { ChevronDown, Loader2, Pause, Play, RefreshCw, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

import {
  addManualTag, deleteProductTag, isTagQueueRunning, kickTagQueue, loadProductTags, loadTagSummary,
  regenerateProductTags, retryFailedTags, setProductTagEnabled, stopTagQueue,
} from "@/lib/price-compare/tag-queue";
import { cn } from "@/lib/utils";

// The generated types do not know the newer Price Compare tables yet, so these calls are untyped.
const db = supabase as any;

const STATUS_STYLE: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400",
  pending: "bg-muted text-muted-foreground",
  processing: "bg-primary/15 text-primary",
  failed: "bg-red-500/15 text-red-700 dark:text-red-400",
};
const STATUS_LABEL: Record<string, string> = { completed: "Done", pending: "Waiting", processing: "Working", failed: "Failed" };

export function AiTagsPanel() {
  const qc = useQueryClient();
  const [running, setRunning] = useState(isTagQueueRunning());
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);

  const summary = useQuery({ queryKey: ["pc-tag-summary"], queryFn: loadTagSummary, refetchInterval: running ? 4000 : 20000 });
  const products = useQuery({
    queryKey: ["pc-tag-products", q],
    queryFn: async () => {
      let qb = db.from("price_compare_products").select("id,name,unit,tag_status,tag_error").order("name").limit(60);
      if (q.trim()) qb = qb.ilike("name", `%${q.trim()}%`);
      const { data, error } = await qb;
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; unit: string | null; tag_status: string; tag_error: string | null }[];
    },
    refetchInterval: running ? 6000 : false,
  });

  // While the job runs, keep the numbers fresh; the browser keeps the job going (pauses when closed).
  useEffect(() => {
    const t = setInterval(() => {
      setRunning(isTagQueueRunning());
      void qc.invalidateQueries({ queryKey: ["pc-tag-summary"] });
    }, 3000);
    return () => clearInterval(t);
  }, [qc]);

  function start() { setRunning(true); void kickTagQueue().finally(() => setRunning(isTagQueueRunning())); }
  function pause() { stopTagQueue(); setRunning(false); }
  async function retry() {
    try { await retryFailedTags(); toast.success("Failed products will be tried again"); start(); }
    catch (e: any) { toast.error(e?.message ?? "Could not retry"); }
  }

  const s = summary.data;
  const pct = s && s.total ? Math.round((s.completed / s.total) * 100) : 0;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border bg-card p-3 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-sm font-bold">AI search tags</div>
            <div className="text-[11px] text-muted-foreground">English, Arabic, Bangla, Banglish and voice variations, made in the background.</div>
          </div>
          {running
            ? <Button type="button" variant="outline" className="h-10 rounded-xl px-3 gap-1.5" onClick={pause}><Pause className="h-4 w-4" />Pause</Button>
            : <Button type="button" className="h-10 rounded-xl px-3 gap-1.5" onClick={start}><Play className="h-4 w-4" />{s && s.pending + s.failed ? "Resume" : "Run"}</Button>}
        </div>
        {!s ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : (
          <>
            <div className="h-2 rounded-full bg-muted overflow-hidden" aria-label="Progress">
              <div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} />
            </div>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              <Stat label="Total products" value={s.total} />
              <Stat label="Completed" value={s.completed} />
              <Stat label="Processing" value={s.processing} />
              <Stat label="Pending" value={s.pending} />
              <Stat label="Failed" value={s.failed} tone={s.failed ? "red" : undefined} />
              <Stat label="Total tags" value={s.tags.toLocaleString("en-US")} />
            </div>
            <div className="flex items-center justify-between text-[11px] text-muted-foreground">
              <span>AI cost so far: ${s.costUsd.toFixed(3)}</span>
              {s.failed > 0 && <button type="button" onClick={() => void retry()} className="font-bold text-primary">Retry failed</button>}
            </div>
          </>
        )}
      </div>

      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a product…" className="h-11 rounded-xl" />

      <div className="rounded-2xl border bg-card divide-y overflow-hidden">
        {products.isLoading && <div className="grid place-items-center py-6"><Loader2 className="h-5 w-5 animate-spin text-primary" /></div>}
        {(products.data ?? []).map((p) => (
          <div key={p.id}>
            <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} className="w-full flex items-center gap-2 px-3 py-2.5 text-left">
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-semibold">{p.name}{p.unit ? ` ${p.unit}` : ""}</span>
                {p.tag_error && <span className="block truncate text-[11px] text-red-600">{p.tag_error}</span>}
              </span>
              <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-bold", STATUS_STYLE[p.tag_status] ?? STATUS_STYLE.pending)}>
                {STATUS_LABEL[p.tag_status] ?? p.tag_status}
              </span>
              <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition", open === p.id && "rotate-180")} />
            </button>
            {open === p.id && <ProductTags productId={p.id} onChanged={() => void qc.invalidateQueries({ queryKey: ["pc-tag-summary"] })} />}
          </div>
        ))}
        {!products.isLoading && !(products.data ?? []).length && <div className="p-4 text-center text-sm text-muted-foreground">No products found</div>}
      </div>
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: number | string; tone?: "red" }) {
  return (
    <div className="rounded-xl bg-muted/50 px-2.5 py-2">
      <div className="text-[10.5px] text-muted-foreground">{label}</div>
      <div className={cn("text-sm font-bold tabular-nums", tone === "red" && "text-red-600")}>{value}</div>
    </div>
  );
}

function ProductTags({ productId, onChanged }: { productId: string; onChanged: () => void }) {
  const qc = useQueryClient();
  const [filter, setFilter] = useState("");
  const [add, setAdd] = useState("");
  const tags = useQuery({ queryKey: ["pc-product-tags", productId], queryFn: () => loadProductTags(productId) });
  const shown = (tags.data ?? []).filter((t) => !filter.trim() || t.tag.toLowerCase().includes(filter.trim().toLowerCase()));
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["pc-product-tags", productId] }); onChanged(); };

  async function toggle(id: string, enabled: boolean) {
    try { await setProductTagEnabled(id, !enabled); refresh(); } catch (e: any) { toast.error(e?.message ?? "Could not change"); }
  }
  async function remove(id: string) {
    try { await deleteProductTag(id); refresh(); } catch (e: any) { toast.error(e?.message ?? "Could not delete"); }
  }
  async function addTag() {
    if (!add.trim()) return;
    try { await addManualTag(productId, add); setAdd(""); refresh(); } catch (e: any) { toast.error(e?.message ?? "Could not add"); }
  }
  async function regen() {
    try { await regenerateProductTags(productId); toast.success("Tags will be made again"); void kickTagQueue(); onChanged(); }
    catch (e: any) { toast.error(e?.message ?? "Could not regenerate"); }
  }

  return (
    <div className="px-3 pb-3 space-y-2.5 bg-muted/20">
      {tags.isLoading ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : (
        <>
          <div className="flex items-center gap-2">
            <Input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Search ${(tags.data ?? []).length} tags`} className="h-9 rounded-xl text-sm" />
            <Button type="button" variant="outline" className="h-9 rounded-xl px-2.5 gap-1" onClick={regen}><RefreshCw className="h-3.5 w-3.5" />Regenerate</Button>
          </div>
          <div className="max-h-64 overflow-y-auto flex flex-wrap gap-1.5 pr-1">
            {shown.map((t) => (
              <span key={t.id} className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold",
                t.source === "manual" ? "bg-primary/10 text-primary" : "bg-muted",
                !t.enabled && "opacity-50 line-through")}>
                <button type="button" onClick={() => void toggle(t.id, t.enabled)} title={t.enabled ? "Turn off" : "Turn on"} className="text-left">{t.tag}</button>
                <button type="button" aria-label="Delete tag" onClick={() => void remove(t.id)} className="opacity-60"><X className="h-3 w-3" /></button>
              </span>
            ))}
            {!shown.length && <span className="text-[11px] text-muted-foreground">No tags</span>}
          </div>
          <div className="flex items-center gap-2">
            <Input value={add} onChange={(e) => setAdd(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") void addTag(); }} placeholder="Add your own tag" className="h-9 rounded-xl text-sm" />
            <Button type="button" className="h-9 rounded-xl px-3" disabled={!add.trim()} onClick={() => void addTag()}>Add</Button>
          </div>
          <div className="text-[10.5px] text-muted-foreground">Blue = typed by you (kept on regenerate) · grey = AI · tap a tag to turn it off</div>
        </>
      )}
    </div>
  );
}
