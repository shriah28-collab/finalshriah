import { useRef, useSyncExternalStore } from "react";
import { HelpCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FEATURE_HINTS, type FeatureHintContent } from "@/lib/feature-hints";
import { findGuideEntry } from "@/lib/page-guides";
import { cn } from "@/lib/utils";

/**
 * Feature Hint system — documentation layer only.
 * <FeatureHint id="..." /> renders a tiny "?" icon. Tapping it opens one shared
 * sheet (mounted once via <FeatureHintHost />) so hints work even inside
 * dropdown menus and dialogs that unmount on close. Never changes behavior.
 */
let current: FeatureHintContent | null = null;
const listeners = new Set<() => void>();
function setHint(h: FeatureHintContent | null) { current = h; listeners.forEach(l => l()); }
function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

/** Resolve a hint: a FEATURE_HINTS id, or "g:/route|Entry name" to reuse a Page Guide entry (same source). */
function resolveHint(id: string): FeatureHintContent | undefined {
  if (!id.startsWith("g:")) return FEATURE_HINTS[id];
  const f = findGuideEntry(id.slice(2));
  if (!f) return undefined;
  const e = f.entry;
  const base = e.hint ? FEATURE_HINTS[e.hint] : undefined;
  const body = base ? base.body : e.text ? [e.text] : [];
  const after = [e.how, e.data, e.special, e.warnings && `Important: ${e.warnings}`, e.path && `Where: ${e.path}`].filter(Boolean) as string[];
  return { title: e.name, body, bullets: base?.bullets ?? e.steps, after: [...(base?.after ?? []), ...after], note: e.perm ?? base?.note };
}
export function openFeatureHint(id: string) { const h = resolveHint(id); if (h) setHint(h); }

type Props = { id: string; className?: string };

export function FeatureHint({ id, className }: Props) {
  // Hint "?" buttons are switched off app-wide (removed from the UI by request).
  return null;
  // eslint-disable-next-line no-unreachable
  const data = resolveHint(id);
  if (!data) return null;
  const stop = (e: React.SyntheticEvent) => { e.stopPropagation(); };
  return (
    <span
      role="button"
      tabIndex={0}
      aria-label={`Hint: ${data.title}`}
      onPointerDown={stop}
      onPointerUp={stop}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); setHint(data); } }}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); setHint(data); }}
      className={cn(
        "relative inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full align-middle text-muted-foreground/50 transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-primary after:absolute after:-inset-1 after:content-['']",
        className,
      )}
    >
      <HelpCircle className="h-3 w-3" />
    </span>
  );
}

export function FeatureHintHost() {
  const hint = useSyncExternalStore(subscribe, () => current, () => null);
  const dismissRef = useRef<HTMLButtonElement>(null);
  return (
    <Dialog open={!!hint} onOpenChange={(v) => { if (!v) setHint(null); }}>
      <DialogContent onOpenAutoFocus={(e) => { e.preventDefault(); dismissRef.current?.focus({ preventScroll: true }); }} className="z-[100] max-w-sm max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[85dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none">
        {hint && <>
          <DialogHeader>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Feature Hint</p>
            <DialogTitle className="text-base">{hint.title}</DialogTitle>
            <DialogDescription className="sr-only">{hint.body[0]}</DialogDescription>
          </DialogHeader>
          <div className="max-h-[55dvh] space-y-2 overflow-y-auto text-sm leading-relaxed text-foreground/85">
            {hint.body.map((p, i) => <p key={i}>{p}</p>)}
            {hint.bullets && <ul className="list-disc space-y-0.5 pl-5">{hint.bullets.map(b => <li key={b}>{b}</li>)}</ul>}
            {hint.after?.map((p, i) => <p key={`a${i}`}>{p}</p>)}
            {hint.note && <p className="rounded-lg bg-muted/60 px-3 py-2 text-xs text-muted-foreground">{hint.note}</p>}
          </div>
          <Button ref={dismissRef} className="w-full" onClick={() => setHint(null)}>Got it</Button>
        </>}
      </DialogContent>
    </Dialog>
  );
}
