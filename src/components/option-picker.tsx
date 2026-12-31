import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

let pickerClosedAt = 0;
/** True while a picker is open or just closed: a parent dialog must not treat that tap as its own close. */
export function employeePickerBusy() {
  return Date.now() - pickerClosedAt < 700;
}

export type PickerOption = { id: string; label: string; sub?: string | null };

/** Dropdown-style chooser: a field that opens a card list. A search bar appears only above `searchAbove` items. */
export function OptionPicker({
  options,
  value,
  onChange,
  title,
  noneLabel = "None",
  ariaLabel,
  className,
  searchAbove = 10,
}: {
  options: PickerOption[];
  /** Selected option id, or "" for none. */
  value: string;
  onChange: (id: string) => void;
  title: string;
  noneLabel?: string;
  ariaLabel?: string;
  className?: string;
  searchAbove?: number;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = options.find((o) => o.id === value);
  const showSearch = options.length > searchAbove;

  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!showSearch || !words.length) return options;
    return options.filter((o) => {
      const blob = `${o.label} ${o.sub ?? ""}`.toLowerCase();
      return words.every((w) => blob.includes(w));
    });
  }, [options, q, showSearch]);

  const pick = (id: string) => {
    onChange(id);
    pickerClosedAt = Date.now();
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-label={ariaLabel ?? title}
        onClick={() => {
          setQ("");
          setOpen(true);
        }}
        className={cn(
          "flex h-11 w-full cursor-pointer items-center justify-between gap-2 whitespace-nowrap rounded-xl border border-input bg-transparent px-3 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring",
          !selected && "text-muted-foreground",
          className,
        )}
      >
        <span className="line-clamp-1 text-left">{selected ? selected.label : noneLabel}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-50" />
      </button>

      <Dialog
        open={open}
        onOpenChange={(o) => {
          if (!o) pickerClosedAt = Date.now();
          setOpen(o);
        }}
      >
        <DialogContent className="max-h-[85dvh] gap-3 p-4 pt-8">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          {showSearch && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search…"
                className="h-11 rounded-xl bg-muted/40 pl-9 pr-9"
                aria-label={`Search ${title}`}
              />
              {q && (
                <button
                  type="button"
                  aria-label="Clear search"
                  onClick={() => setQ("")}
                  className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}
          <ul className="-mx-1 max-h-[52dvh] space-y-1 overflow-y-auto px-1 pb-1">
            <li>
              <button
                type="button"
                onClick={() => pick("")}
                className={cn(
                  "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left text-sm hover:bg-muted/60",
                  !value && "bg-primary/10",
                )}
              >
                <span className="min-w-0 flex-1 font-medium">{noneLabel}</span>
                {!value && <Check className="h-4 w-4 text-primary" />}
              </button>
            </li>
            {list.map((o) => (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => pick(o.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-muted/60",
                    value === o.id && "bg-primary/10",
                  )}
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{o.label}</span>
                    {o.sub && (
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {o.sub}
                      </span>
                    )}
                  </span>
                  {value === o.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              </li>
            ))}
            {list.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">Nothing found</li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
