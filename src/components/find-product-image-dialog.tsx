import { useEffect, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { Loader2, Search, Sparkles, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { searchProductImages, saveRemoteProductImage } from "@/lib/find-product-image.functions";

type Suggestion = { thumbnail: string; image: string; title: string; source: string; width?: number; height?: number };

/** Results kept for this session, per product (name/brand/barcode): opening Find again shows them without a new search. */
type Cached = { items: Suggestion[]; next: string | null; note: string };
const resultCache = new Map<string, Cached>();
export function imageCacheKey(name?: string | null, brand?: string | null, barcode?: string | null) {
  return [brand, name, barcode].map((x) => (x ?? "").trim().toLowerCase()).join("|");
}
/** Best first: big enough and close to square. */
function rank(list: Suggestion[]) {
  const score = (x: Suggestion) => {
    const w = x.width ?? 0, h = x.height ?? 0;
    if (!w || !h) return 1;
    return (Math.min(w, h) >= 400 ? 2 : 0) + (1 - Math.min(1, Math.abs(w / h - 1)));
  };
  return list.map((x, i) => ({ x, s: score(x) - i * 0.05 })).sort((a, b) => b.s - a.s).map((y) => y.x);
}

/**
 * Find + attach the best picture without opening the dialog.
 * Returns the saved URL (or null). The full list stays cached for the dialog.
 */
export async function autoFindProductImage(
  fns: { search: (a: any) => Promise<any>; save: (a: any) => Promise<any> },
  p: { name?: string | null; brand?: string | null; barcode?: string | null; itemCode?: string | null; limit?: number },
): Promise<string | null> {
  const key = imageCacheKey(p.name, p.brand, p.barcode);
  let cached = resultCache.get(key);
  if (!cached) {
    const res: any = await fns.search({ data: { name: p.name ?? undefined, barcode: p.barcode ?? undefined, brand: p.brand ?? undefined, itemCode: p.itemCode ?? undefined, ...(p.limit ? { limit: p.limit } : {}) } });
    cached = { items: res?.suggestions ?? [], next: res?.next ?? null, note: res?.from === "library" ? "Pictures you saved before — no credit used." : res?.from === "cache" ? "Saved earlier — no credit used." : (res?.note ?? "") };
    resultCache.set(key, cached);
  }
  const query = [p.brand, p.name].filter(Boolean).join(" ").trim();
  for (const s of rank(cached.items).slice(0, 3)) {
    try {
      const r: any = await fns.save({ data: { url: s.image, fallbackUrl: s.thumbnail && s.thumbnail !== s.image && /^https?:/i.test(s.thumbnail) ? s.thumbnail : undefined, queryText: query || undefined, title: s.title || undefined } });
      if (r?.url) return r.url as string;
    } catch { /* try the next one */ }
  }
  return null;
}

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  name?: string | null;
  barcode?: string | null;
  brand?: string | null;
  itemCode?: string | null;
  onPicked: (url: string) => void;
};

export function FindProductImageDialog({ open, onOpenChange, name, barcode, brand, itemCode, onPicked }: Props) {
  const search = useServerFn(searchProductImages);
  const save = useServerFn(saveRemoteProductImage);
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [loading, setLoading] = useState(false);
  const [picking, setPicking] = useState<string | null>(null);
  const [broken, setBroken] = useState<Set<string>>(() => new Set());
  const [shown, setShown] = useState(6);
  const [next, setNext] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [allOff, setAllOff] = useState(false);
  const [bigOnly, setBigOnly] = useState(false);

  // One search at a time; the same request is never sent twice while one is running.
  const runSearch = async (q?: string, provider?: string) => {
    if (loading) return;
    setLoading(true);
    if (!provider) { setItems([]); setShown(6); }
    try {
      const res: any = await search({
        data: {
          query: q?.trim() || undefined,
          name: name ?? undefined,
          barcode: barcode ?? undefined,
          brand: brand ?? undefined,
          itemCode: itemCode ?? undefined,
          provider: provider as any,
        },
      });
      const list: Suggestion[] = res?.suggestions ?? [];
      setItems(list);
      setNext(res?.next ?? null);
      setAllOff(!!res?.allOff);
      const nt = res?.from === "library" ? "Pictures you saved before — no credit used." : res?.from === "cache" ? "Saved earlier — no credit used." : (res?.note ?? "");
      setNote(nt);
      if (!q?.trim() && !provider && list.length) resultCache.set(imageCacheKey(name, brand, barcode), { items: list, next: res?.next ?? null, note: nt });
      if (!list.length && !res?.allOff) toast.message(`No images found. Try a different keyword.${res?.note ? ` (${res.note})` : ""}`);
    } catch (e: any) {
      toast.error(e?.message ?? "Search failed");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      const seed = [brand, name].filter(Boolean).join(" ").trim() || barcode || itemCode || "";
      setQuery(seed);
      // Same product as last time → show the earlier pictures, no new search
      const hit = resultCache.get(imageCacheKey(name, brand, barcode));
      if (hit && hit.items.length) { setItems(hit.items); setNext(hit.next); setNote(hit.note); setShown(6); }
      else runSearch();
    } else {
      setItems([]);
      setPicking(null);
      setNext(null);
      setNote("");
      setAllOff(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const handlePick = async (s: Suggestion) => {
    setPicking(s.image);
    try {
      const res: any = await save({ data: { url: s.image, fallbackUrl: s.thumbnail && s.thumbnail !== s.image && /^https?:/i.test(s.thumbnail) ? s.thumbnail : undefined, queryText: query.trim() || undefined, title: s.title || undefined } });
      onPicked(res.url);
      toast.success("Image attached");
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save image");
    } finally {
      setPicking(null);
    }
  };

  const visible = bigOnly ? items.filter((x) => (x.width ?? 0) >= 500 || !x.width) : items;
  const nextLabel: Record<string, string> = { serper: "Serper (Google)", serpapi: "SerpApi (Google)", brave: "Brave", duckduckgo: "DuckDuckGo", bing: "Bing" };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="max-h-[92dvh] max-w-md overflow-y-auto p-4"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Sparkles className="h-4 w-4 text-primary" /> Find product image
          </DialogTitle>
        </DialogHeader>

        <div className="flex gap-2">
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Name, barcode or brand"
            autoFocus={false}
            onKeyDown={(e) => { if (e.key === "Enter") runSearch(query); }}
          />
          <Button size="sm" variant="outline" onClick={() => runSearch(query)} disabled={loading} className="gap-1.5">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          </Button>
        </div>

        {loading && (
          <div className="grid grid-cols-2 gap-2 pt-3">
            {[0,1,2,3].map(i => <div key={i} className="aspect-square animate-pulse rounded-lg bg-muted" />)}
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="grid grid-cols-2 gap-2 pt-3">
            {visible.filter((s) => !broken.has(s.image)).slice(0, shown).map((s) => (
              <button
                key={s.image}
                type="button"
                onClick={() => handlePick(s)}
                disabled={!!picking}
                className="group relative aspect-square overflow-hidden rounded-lg border border-border bg-muted/30 transition-all active:scale-[0.97] hover:border-primary disabled:opacity-60"
              >
                <img src={s.thumbnail} alt="" loading="lazy" className="h-full w-full object-cover" onError={() => setBroken((prev) => new Set(prev).add(s.image))} />
                {picking === s.image && (
                  <div className="absolute inset-0 flex items-center justify-center bg-background/70 backdrop-blur-sm">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                  </div>
                )}
                <div className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent p-1 text-[10px] text-white">
                  {s.source.replace(/^https?:\/\/(www\.)?/, "").split("/")[0]}
                </div>
              </button>
            ))}
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="space-y-2 pt-3">
            {visible.length > shown && <Button variant="outline" size="sm" className="w-full" onClick={() => setShown((n) => n + 6)}>Show more ({visible.length - shown})</Button>}
            <div className="flex items-center justify-between gap-2">
              <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground"><input type="checkbox" checked={bigOnly} onChange={(e) => { setBigOnly(e.target.checked); setShown(6); }} />Large pictures only</label>
              {note && <span className="truncate text-[10px] text-muted-foreground">{note}</span>}
            </div>
          </div>
        )}

        {!loading && next && (
          <Button variant="outline" size="sm" className="mt-2 w-full" onClick={() => runSearch(query, next)}>
            Not right? Try {nextLabel[next] ?? next} <span className="ml-1 text-[10px] text-muted-foreground">(uses 1 more search)</span>
          </Button>
        )}

        {!loading && items.length === 0 && (
          <div className="flex flex-col items-center gap-2 pt-6 pb-2 text-center text-muted-foreground">
            <X className="h-6 w-6 opacity-50" />
            {allOff
              ? <p className="text-sm font-medium text-foreground">All APIs are off, so no results.<span className="mt-1 block text-xs font-normal text-muted-foreground">Turn one on in Settings → Find Image.</span></p>
              : <p className="text-xs">Type a keyword and tap search.</p>}
          </div>
        )}

        <p className="pt-2 text-[10px] text-muted-foreground">
          Tap an image to attach it. Image is cached on your shop storage.
        </p>
      </DialogContent>
    </Dialog>
  );
}
