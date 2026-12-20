import { useRef, useSyncExternalStore } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { FEATURE_HINTS, type FeatureHintContent } from "@/lib/feature-hints";
import { findGuideEntry } from "@/lib/page-guides";

// Menus and page guides open the shared sheet through openFeatureHint.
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

// Inline help buttons are disabled app-wide. Keep the existing props for callers.
export function FeatureHint(_props: Props) {
  return null;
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
