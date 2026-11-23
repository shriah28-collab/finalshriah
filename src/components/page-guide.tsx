import { useMemo, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { ChevronDown, Info, Search, ListChecks, Database, ShieldCheck, AlertTriangle, Sparkles, CheckCircle2, MapPin, Settings2, Cog } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { PAGE_GUIDES } from "@/lib/page-guides";
import { FEATURE_HINTS } from "@/lib/feature-hints";
import type { GuideEntry } from "@/lib/page-guides/types";
import { cn } from "@/lib/utils";

function shortText(e: GuideEntry) {
  if (e.text) return e.text;
  const h = e.hint ? FEATURE_HINTS[e.hint] : undefined;
  return h?.body[0] ?? "";
}
function fullText(e: GuideEntry) {
  const h = e.hint ? FEATURE_HINTS[e.hint] : undefined;
  if (!h) return [] as string[];
  return [...h.body.slice(1), ...(h.bullets ?? []).map(b => `• ${b}`), ...(h.after ?? [])];
}
function entryPerm(e: GuideEntry) {
  return e.perm ?? (e.hint ? FEATURE_HINTS[e.hint]?.note : undefined);
}
function searchable(e: GuideEntry) {
  return [e.name, e.path, e.perm, e.keywords, shortText(e), ...fullText(e), e.how, e.data, e.conditions, e.special, e.warnings, e.result, ...(e.steps ?? [])].join(" ").toLowerCase();
}
function hasMore(e: GuideEntry) {
  return !!(fullText(e).length || e.steps?.length || e.how || e.data || e.conditions || e.special || e.warnings || e.result || e.path || entryPerm(e));
}

function Detail({ icon: Icon, label, children, tone }: { icon: typeof Info; label: string; children: React.ReactNode; tone?: string }) {
  return (
    <div className="flex gap-2">
      <Icon className={cn("mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground", tone)} />
      <div className="min-w-0"><p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p><div className="text-[13px] leading-relaxed text-foreground/85">{children}</div></div>
    </div>
  );
}

function EntryCard({ e, defaultOpen }: { e: GuideEntry; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(!!defaultOpen);
  const more = hasMore(e);
  const perm = entryPerm(e);
  const extra = fullText(e);
  return (
    <div className="rounded-xl border border-border/60">
      <button type="button" disabled={!more} onClick={() => setOpen(o => !o)} aria-expanded={open} className="flex w-full items-start gap-2.5 p-3 text-left">
        <Settings2 className="mt-0.5 h-4 w-4 shrink-0 text-primary/70" />
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium">{e.name}</span>
          <span className={cn("mt-0.5 block text-[12.5px] leading-relaxed text-muted-foreground", !open && "line-clamp-2")}>{shortText(e)}</span>
        </span>
        {more && <ChevronDown className={cn("mt-0.5 h-4 w-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />}
      </button>
      {open && more && (
        <div className="space-y-3 border-t border-border/60 px-3 py-3">
          {extra.length > 0 && <div className="space-y-1 text-[13px] leading-relaxed text-foreground/85">{extra.map((t, i) => <p key={i}>{t}</p>)}</div>}
          {e.how && <Detail icon={Cog} label="How it works">{e.how}</Detail>}
          {e.steps?.length ? <Detail icon={ListChecks} label="How to use"><ol className="list-decimal space-y-0.5 pl-4">{e.steps.map(s => <li key={s}>{s}</li>)}</ol></Detail> : null}
          {e.data && <Detail icon={Database} label="Data impact">{e.data}</Detail>}
          {e.conditions && <Detail icon={CheckCircle2} label="Conditions">{e.conditions}</Detail>}
          {e.special && <Detail icon={Sparkles} label="Special behavior">{e.special}</Detail>}
          {e.warnings && <Detail icon={AlertTriangle} label="Limitations & warnings" tone="text-warning">{e.warnings}</Detail>}
          {e.result && <Detail icon={CheckCircle2} label="Expected result" tone="text-success">{e.result}</Detail>}
          {perm && <Detail icon={ShieldCheck} label="Permissions">{perm}</Detail>}
          {e.path && <Detail icon={MapPin} label="Where to find it"><span className="text-primary/90">{e.path}</span></Detail>}
        </div>
      )}
    </div>
  );
}

/** Header ⓘ button: opens the Feature Guide for the current page. Hidden when the page has no guide. */
export function PageGuideButton({ className }: { className?: string }) {
  const routeId = useRouterState({ select: s => s.matches[s.matches.length - 1]?.routeId ?? "" });
  const key = routeId.replace(/^\/_app/, "") || "/";
  const guide = PAGE_GUIDES[key];
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);

  const sections = useMemo(() => {
    if (!guide) return [];
    const n = q.trim().toLowerCase();
    if (!n) return guide.sections;
    return guide.sections
      .map(s => ({ ...s, entries: s.entries.filter(e => searchable(e).includes(n)) }))
      .filter(s => s.entries.length);
  }, [guide, q]);

  // Header Feature Guide button is switched off app-wide (removed from the UI by request).
  return null;
  // eslint-disable-next-line no-unreachable
  if (!guide) return null;
  const searching = !!q.trim();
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
        <DialogContent
          onOpenAutoFocus={(ev) => { ev.preventDefault(); titleRef.current?.focus(); }}
          className="flex max-h-[85dvh] max-w-lg flex-col max-sm:top-auto max-sm:bottom-0 max-sm:h-[92dvh] max-sm:max-h-[92dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none"
        >
          <DialogHeader>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Feature Guide</p>
            <DialogTitle ref={titleRef} tabIndex={-1} className="outline-none">{guide.title}</DialogTitle>
            <DialogDescription className="text-xs">{guide.overview}</DialogDescription>
          </DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input value={q} onChange={e => setQ(e.target.value)} placeholder="Search features, buttons, menus…" aria-label="Search this guide" className="h-9 pl-9" maxLength={60} />
          </div>
          <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
            {!sections.length ? (
              <div className="py-10 text-center"><Search className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" /><p className="text-sm">No features match “{q}”.</p><p className="mt-1 text-xs text-muted-foreground">Try a button name, menu item or keyword.</p></div>
            ) : searching ? (
              <div className="space-y-2 py-2">
                <p className="text-xs text-muted-foreground">{sections.reduce((n, s) => n + s.entries.length, 0)} matching features</p>
                {sections.flatMap(s => s.entries.map(e => <EntryCard key={s.title + e.name} e={e} />))}
              </div>
            ) : (
              <Accordion type="multiple" defaultValue={[sections[0].title]}>
                {sections.map(s => (
                  <AccordionItem key={s.title} value={s.title}>
                    <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">{s.title} <span className="ml-auto mr-2 text-xs font-normal text-muted-foreground">{s.entries.length}</span></AccordionTrigger>
                    <AccordionContent className="space-y-2 pb-4">
                      {s.entries.map(e => <EntryCard key={e.name + (e.path ?? "")} e={e} />)}
                    </AccordionContent>
                  </AccordionItem>
                ))}
              </Accordion>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
