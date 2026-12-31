import { useMemo, useState } from "react";
import { Check, ChevronDown, Search, User, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

let pickerClosedAt = 0;
/** True while the picker is open or just closed: a parent dialog must not treat that tap as its own close. */
export function employeePickerBusy() {
  return Date.now() - pickerClosedAt < 700;
}

export type PickerEmployee = { id: string; name: string; shopName?: string | null };

/** Searchable employee chooser: a button that opens a card with a search bar and each name with its shop below. */
export function EmployeePicker({
  employees,
  value,
  onChange,
  noneLabel = "None",
  ariaLabel,
  className,
}: {
  employees: PickerEmployee[];
  /** Selected employee id, or "" for none. */
  value: string;
  onChange: (id: string) => void;
  noneLabel?: string;
  ariaLabel?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = employees.find((e) => e.id === value);

  const list = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return employees;
    return employees.filter((e) => {
      const blob = `${e.name} ${e.shopName ?? ""}`.toLowerCase();
      return words.every((w) => blob.includes(w));
    });
  }, [employees, q]);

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
        aria-label={ariaLabel}
        onClick={() => {
          setQ("");
          setOpen(true);
        }}
        className={cn(
          "flex h-9 w-full cursor-pointer items-center justify-between whitespace-nowrap rounded-md border border-input bg-transparent px-3 py-2 text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring",
          className,
        )}
      >
        <span className="line-clamp-1 text-left">{selected ? selected.name : noneLabel}</span>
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
            <DialogTitle>Employee</DialogTitle>
          </DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search employee or shop…"
              className="h-11 rounded-xl bg-muted/40 pl-9 pr-9"
              aria-label="Search employee"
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
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
                  <X className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1 font-medium">{noneLabel}</span>
                {!value && <Check className="h-4 w-4 text-primary" />}
              </button>
            </li>
            {list.map((e) => (
              <li key={e.id}>
                <button
                  type="button"
                  onClick={() => pick(e.id)}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-muted/60",
                    value === e.id && "bg-primary/10",
                  )}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
                    <User className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{e.name}</span>
                    <span className="block truncate text-[11px] text-muted-foreground">
                      {e.shopName || "No shop"}
                    </span>
                  </span>
                  {value === e.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
                </button>
              </li>
            ))}
            {list.length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">No employee found</li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </>
  );
}
