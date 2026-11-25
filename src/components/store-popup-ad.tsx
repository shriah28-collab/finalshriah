import { useEffect, useState } from "react";
import { SwipeClosePanel } from "@/components/swipe-close-panel";
import { useQuery } from "@tanstack/react-query";
import { X, Minus, Megaphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export type PopupAd = {
  id: string; title: string | null; subtitle: string | null; image_url: string | null;
  button_text: string | null; button_link: string | null; is_active: boolean;
  link_type?: "none" | "product" | "category" | "url" | null; link_value?: string | null;
  sort_order: number; auto_minimize_seconds: number;
};

export function PopupAdCard({ ad, onClose, onMinimize, onAction, countdown }: {
  ad: Partial<PopupAd>; onClose: () => void; onMinimize?: () => void; onAction: () => void; countdown?: number | null;
}) {
  return (
    <div className="relative w-full overflow-hidden rounded-[24px] border border-border/60 bg-card shadow-2xl">
      <div className="absolute end-2 top-2 z-10 flex gap-1.5">
        {onMinimize && (
          <button onClick={onMinimize} aria-label="Minimize" className="grid h-8 w-8 place-items-center rounded-full bg-background/85 backdrop-blur"><Minus className="h-4 w-4" /></button>
        )}
        <button onClick={onClose} aria-label="Close" className="grid h-8 w-8 place-items-center rounded-full bg-background/85 backdrop-blur"><X className="h-4 w-4" /></button>
      </div>
      {ad.image_url && <img src={ad.image_url} alt="" className="aspect-[4/3] w-full bg-muted object-cover" />}
      {(ad.title || ad.subtitle || ad.button_text) && (
        <div className="space-y-2 p-4">
          {ad.title && <p className="text-lg font-bold leading-tight">{ad.title}</p>}
          {ad.subtitle && <p className="whitespace-pre-wrap text-sm text-muted-foreground">{ad.subtitle}</p>}
          {ad.button_text && <Button className="mt-1 h-11 w-full rounded-full" onClick={onAction}>{ad.button_text}</Button>}
        </div>
      )}
      {countdown != null && countdown > 0 && (
        <div className="absolute bottom-0 start-0 h-1 bg-primary transition-all duration-1000 ease-linear" style={{ width: `${countdown}%` }} />
      )}
    </div>
  );
}

/** Customer-website popup: opens on visit, auto-minimizes to a floating badge. */
export function StorePopupAd({ onNavigate }: { onNavigate?: (ad: PopupAd) => void } = {}) {
  const { data } = useQuery({
    queryKey: ["store-popup-ads"],
    staleTime: 5 * 60_000,
    queryFn: async (): Promise<PopupAd[]> => {
      const { data, error } = await (supabase as any).from("shop_popup_ads").select("*").eq("is_active", true).order("sort_order").order("created_at", { ascending: false });
      if (error) return [];
      return data ?? [];
    },
  });
  const ad = data?.[0];
  const [state, setState] = useState<"hidden" | "open" | "mini" | "closed">("hidden");
  const [pct, setPct] = useState(100);

  useEffect(() => {
    if (!ad || state !== "hidden") return;
    const t = setTimeout(() => setState("open"), 800);
    return () => clearTimeout(t);
  }, [ad, state]);

  useEffect(() => {
    if (state !== "open" || !ad?.auto_minimize_seconds) return;
    const total = ad.auto_minimize_seconds * 1000;
    const start = Date.now();
    setPct(100);
    const iv = setInterval(() => {
      const left = Math.max(0, 100 - ((Date.now() - start) / total) * 100);
      setPct(left);
      if (left <= 0) { clearInterval(iv); setState("mini"); }
    }, 250);
    return () => clearInterval(iv);
  }, [state, ad?.id, ad?.auto_minimize_seconds]);

  if (!ad || state === "hidden" || state === "closed") return null;

  const act = () => {
    setState("mini");
    const type = ad.link_type ?? (ad.button_link ? "url" : "none");
    if (type === "product" || type === "category") { if (ad.link_value) onNavigate?.(ad); return; }
    if (type === "url") {
      const url = (ad.link_value || ad.button_link || "").trim();
      if (!url) return;
      if (/^https?:\/\//i.test(url) && !url.startsWith(window.location.origin)) window.open(url, "_blank", "noopener,noreferrer");
      else window.location.href = url;
    }
  };

  if (state === "mini") {
    return (
      <div className="fixed bottom-24 end-3 z-50 flex items-center gap-1 rounded-full border border-border/60 bg-card p-1 pe-1.5 shadow-xl animate-in fade-in-0 zoom-in-95">
        <button onClick={() => setState("open")} className="flex items-center gap-2 rounded-full ps-1 pe-2" aria-label="Open offer">
          <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full bg-primary/10 text-primary">
            {ad.image_url ? <img src={ad.image_url} alt="" className="h-full w-full object-cover" /> : <Megaphone className="h-4 w-4" />}
          </span>
          <span className="max-w-[9rem] truncate text-xs font-semibold">{ad.title || "Special offer"}</span>
        </button>
        <button onClick={() => setState("closed")} aria-label="Close" className="grid h-6 w-6 place-items-center rounded-full hover:bg-muted"><X className="h-3.5 w-3.5" /></button>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/50 p-5 backdrop-blur-sm animate-in fade-in-0" onClick={() => setState("mini")}>
      <SwipeClosePanel onClose={() => setState("mini")} className="w-full max-w-sm animate-in zoom-in-95" onClick={(e) => e.stopPropagation()}>
        <PopupAdCard ad={ad} onClose={() => setState("closed")} onMinimize={() => setState("mini")} onAction={act}
          countdown={ad.auto_minimize_seconds ? pct : null} />
      </SwipeClosePanel>
    </div>
  );
}
