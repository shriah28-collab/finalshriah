import { useMemo, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { Info, Search } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { PAGE_GUIDES } from "@/lib/page-guides";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import type { GuideEntry } from "@/lib/page-guides/types";
import { cn } from "@/lib/utils";

function entryText(e: GuideEntry) {
  if (e.text) return [e.text];
  const h = e.hint ? FEATURE_HINTS[e.hint] : undefined;
  if (!h) return [];
  return [...h.body, ...(h.bullets ?? []).map(b => `• ${b}`), ...(h.after ?? [])];
}
function entryPerm(e: GuideEntry) {
  return e.perm ?? (e.hint ? FEATURE_HINTS[e.hint]?.note : undefined);
}

/** Header ⓘ button: opens the Feature Guide for the current page. Hidden when the page has no guide. */
export function PageGuideButton({ className }: { className?: string }) {
  const routeId = useRouterState({ select: s => s.matches[s.matches.length - 1]?.routeId ?? "" });
  const key = routeId.replace(/^\/_app/, "") || "/";
  const guide = PAGE_GUIDES[key];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");

  const sections = useMemo(() => {
    if (!guide) return [];
    const n = q.trim().toLowerCase();
    if (!n) return guide.sections;
    return guide.sections
      .map(s => ({ ...s, entries: s.entries.filter(e => [e.name, e.path, e.perm, ...entryText(e)].join(" ").toLowerCase().includes(n)) }))
      .filter(s => s.entries.length);
  }, [guide, q]);

  if (!guide) return null;
  return (
    <>
      <button
        type="button"
        onClick={() => { setQ(""); setOpen(true); }}
        aria-label={`Feature Guide: ${guide.title}`}
        title="Feature Guide"
        className={cn("flex h-9 w-9 items-center justify-center rounded-xl text-muted-foreground transition-colors hover:bg-muted hover:text-primary", className)}
      >
        <Info className="h-4 w-4" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[85dvh] max-w-lg flex-col max-sm:top-auto max-sm:bottom-0 max-sm:h-[92dvh] max-sm:max-h-[92dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none">
          <DialogHeader>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Feature Guide</p>
            <DialogTitle>{guide.title}</DialogTitle>
            <DialogDescription className="text-xs">{guide.overview}</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search features…" className="h-9 pl-9" maxLength={60} />
          </div>
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {!sections.length ? <p className="py-8 text-center text-sm text-muted-foreground">No features match “{q}”.</p> :
              <Accordion type="multiple" defaultValue={q ? sections.map(s => s.title) : [sections[0].title]} key={q ? "s" : "d"}>
                {sections.map(s => (
                  <AccordionItem key={s.title} value={s.title}>
                    <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">{s.title} <span className="ml-auto mr-2 text-xs font-normal text-muted-foreground">{s.entries.length}</span></AccordionTrigger>
                    <AccordionContent className="space-y-3 pb-4">
                      {s.entries.map(e => {
                        const perm = entryPerm(e);
                        return (
                          <div key={e.name + (e.path ?? "")} className="rounded-xl border border-border/60 p-3">
                            <p className="text-sm font-medium">{e.name}</p>
                            {e.path && <p className="mt-0.5 text-[11px] text-primary/80">{e.path}</p>}
                            <div className="mt-1 space-y-1 text-[13px] leading-relaxed text-foreground/80">{entryText(e).map((t, i) => <p key={i}>{t}</p>)}</div>
                            {perm && <p className="mt-2 rounded-md bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">{perm}</p>}
                          </div>
                        );
                      })}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
