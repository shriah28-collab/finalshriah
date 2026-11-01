import { useEffect, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useIsMobile } from "@/hooks/use-mobile";
import { cn } from "@/lib/utils";

export function LedgerFilterPopup({ title, trigger, children, open, onOpenChange }: {
  title: string; trigger: ReactNode; children: ReactNode; open: boolean; onOpenChange: (open: boolean) => void;
}) {
  const mobile = useIsMobile();
  const close = <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Close ${title}`} onClick={() => onOpenChange(false)}><X className="h-4 w-4" /></Button>;
  if (mobile) return <Drawer open={open} onOpenChange={onOpenChange} autoFocus={false} shouldScaleBackground={false}>
    <DrawerTrigger asChild>{trigger}</DrawerTrigger>
    <DrawerContent aria-describedby={undefined} onOpenAutoFocus={(event) => event.preventDefault()} className="max-h-[85dvh] overflow-hidden pb-[max(12px,env(safe-area-inset-bottom))]">
      <DrawerHeader className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3 text-left"><DrawerTitle className="text-base">{title}</DrawerTitle>{close}</DrawerHeader>
      {children}
    </DrawerContent>
  </Drawer>;
  return <Popover open={open} onOpenChange={onOpenChange}>
    <PopoverTrigger asChild>{trigger}</PopoverTrigger>
    <PopoverContent align="start" collisionPadding={12} onOpenAutoFocus={(event) => event.preventDefault()} className="flex max-h-[min(540px,var(--radix-popover-content-available-height))] w-[340px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-xl p-0">
      <div className="flex shrink-0 items-center justify-between border-b border-border px-4 py-3"><h2 className="text-sm font-semibold">{title}</h2>{close}</div>
      {children}
    </PopoverContent>
  </Popover>;
}

export type LedgerFilterOption = { value: string; label: string; secondary?: string | null; search?: string | null };

export function LedgerFilterSelect({ label, title, value, options, onChange, searchable = true }: {
  label: string; title: string; value: string; options: LedgerFilterOption[]; onChange: (value: string) => void; searchable?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const current = options.find((option) => option.value === value);
  const [retained, setRetained] = useState<LedgerFilterOption | undefined>(current);
  useEffect(() => { if (current) setRetained(current); }, [current?.value, current?.label, current?.secondary, current?.search]);
  const selected = current ?? (retained?.value === value ? retained : undefined);
  // Date changes can temporarily remove a choice from the returned rows, not from filter state.
  const available = !current && selected ? [...options, selected] : options;
  const search = query.trim().toLocaleLowerCase();
  const shown = available.filter((option) => !option.value || !search || [option.label, option.secondary, option.search].some((text) => text?.toLocaleLowerCase().includes(search)));
  return <LedgerFilterPopup title={title} open={open} onOpenChange={(next) => { setOpen(next); if (next) setQuery(""); }} trigger={
    <Button variant="outline" aria-label={label} title={selected?.label} className={cn("h-8 w-full min-w-0 justify-between gap-1 rounded-full border-border bg-card px-2.5 text-xs font-semibold", value && "border-primary/40 text-primary")}>
      <span className="min-w-0 truncate">{selected?.label ?? options[0]?.label}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
    </Button>
  }>
    {searchable && <div className="relative shrink-0 px-4 py-3"><Search className="pointer-events-none absolute left-7 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label={`Search ${label.toLowerCase()}`} placeholder={`Search ${label.toLowerCase()}…`} value={query} onChange={(event) => setQuery(event.target.value)} className="h-11 rounded-lg pl-9 text-sm" /></div>}
    <div role="listbox" aria-label={title} className="min-h-0 overflow-y-auto overscroll-contain p-2" data-vaul-no-drag>
      {shown.map((option) => <Button key={option.value} role="option" aria-selected={value === option.value} variant="ghost" onClick={() => { onChange(option.value); setOpen(false); }} className={cn("h-auto min-h-12 w-full justify-start gap-3 whitespace-normal rounded-lg px-3 py-3 text-left", value === option.value && "bg-primary/10 text-primary hover:bg-primary/15")}>
        <span className="min-w-0 flex-1"><span className="block break-words text-sm font-semibold">{option.label}</span>{option.secondary && <span className="mt-0.5 block break-words text-xs font-normal text-muted-foreground">{option.secondary}</span>}</span>
        {value === option.value && <Check className="h-4 w-4 shrink-0" />}
      </Button>)}
      {shown.length === 1 && search && <p className="px-3 py-6 text-center text-sm text-muted-foreground">No matching results</p>}
    </div>
  </LedgerFilterPopup>;
}