// Searchable company list for Price Compare invoice import / rules:
// Short Name (bold) + English legal name, ✓ when invoice rules are taught.
import { useMemo, useState } from "react";
import { Check, Search, Sparkles, BookOpenText } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { companyMatches } from "@/lib/company-directory";

type Co = { id: string; code?: string | null; name: string; legal_name?: string | null; arabic_name?: string | null; vat_number?: string | null; is_active?: boolean };

export function companyShort(c: Co | undefined | null): string {
  return (c?.code?.trim() || c?.name || "").trim();
}

export function CompanyPickList({ companies, value, onChange, ruled, allowAuto, disabled }: {
  companies: Co[];
  value: string;
  onChange: (id: string) => void;
  /** company ids that have invoice rules (shown first, with a ✓ badge) */
  ruled?: Set<string>;
  /** show "let AI find it" as the first option (value "auto") */
  allowAuto?: boolean;
  disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const list = useMemo(() => {
    const n = q.trim().toLowerCase();
    const act = companies.filter((c) => c.is_active !== false);
    const hit = n ? act.filter((c) => companyMatches(c, n)) : act;
    return [...hit].sort((a, b) =>
      Number(!!ruled?.has(b.id)) - Number(!!ruled?.has(a.id)) || companyShort(a).localeCompare(companyShort(b)));
  }, [companies, q, ruled]);

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} disabled={disabled}
          placeholder="Search name, Arabic name or VAT" className="h-11 rounded-xl pl-9" />
      </div>
      <div className="max-h-[60dvh] overflow-y-auto rounded-xl border bg-background divide-y">
        {allowAuto && (
          <button type="button" disabled={disabled} onClick={() => onChange("auto")}
            className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left bg-gradient-to-r from-primary/10 to-sky-500/10", value === "auto" && "ring-2 ring-inset ring-primary")}>
            <div className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground"><Sparkles className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-semibold">Not sure — try AI</div>
              <div className="text-[11px] text-muted-foreground">AI finds the company from the invoice</div>
            </div>
            {value === "auto" && <Check className="h-4 w-4 text-primary" />}
          </button>
        )}
        {list.map((c) => {
          const short = companyShort(c);
          const full = (c.legal_name || c.name || "").trim();
          const on = value === c.id;
          return (
            <button key={c.id} type="button" disabled={disabled} onClick={() => onChange(c.id)}
              className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left", on && "bg-primary/10")}>
              <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold",
                ruled?.has(c.id) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                {ruled?.has(c.id) ? <BookOpenText className="h-4 w-4" /> : short.slice(0, 2).toUpperCase()}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold">{short}</div>
                {full && full.toLowerCase() !== short.toLowerCase() && <div className="truncate text-[11px] text-muted-foreground">{full}</div>}
              </div>
              {ruled?.has(c.id) && <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">Rules</span>}
              {on && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          );
        })}
        {!list.length && <div className="px-3 py-4 text-center text-xs text-muted-foreground">No company found</div>}
      </div>
    </div>
  );
}

/** Search bar that opens the company list on tap (or while typing); picking closes the list. No pop-up dialog. */
export function CompanySearchSelect({ companies, value, onChange, ruled }: {
  companies: Co[];
  value: string;
  onChange: (id: string) => void;
  ruled?: Set<string>;
}) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const cur = companies.find((c) => c.id === value);
  const list = useMemo(() => {
    const act = companies.filter((c) => c.is_active !== false && companyMatches(c, q));
    return [...act].sort((a, b) =>
      Number(!!ruled?.has(b.id)) - Number(!!ruled?.has(a.id)) || companyShort(a).localeCompare(companyShort(b)));
  }, [companies, q, ruled]);

  return (
    <div className="space-y-1.5">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={open ? q : cur ? companyShort(cur) : ""} autoComplete="off"
          onFocus={() => { setOpen(true); setQ(""); }}
          onChange={(e) => { setQ(e.target.value); setOpen(true); }}
          placeholder="Search name, Arabic name or VAT" className="h-11 rounded-xl pl-9" />
      </div>
      {!open && cur && (
        <div className="px-1 text-[11px] text-muted-foreground">{(cur.legal_name || cur.name)}{cur.vat_number ? ` · VAT ${cur.vat_number}` : ""}</div>
      )}
      {open && (
        <div className="max-h-[45dvh] overflow-y-auto rounded-xl border bg-background divide-y">
          {list.map((c) => {
            const short = companyShort(c);
            const full = (c.legal_name || c.name || "").trim();
            return (
              <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onChange(c.id); setOpen(false); setQ(""); (document.activeElement as HTMLElement | null)?.blur?.(); }}
                className={cn("flex w-full items-center gap-3 px-3 py-2.5 text-left", value === c.id && "bg-primary/10")}>
                <div className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-lg text-xs font-bold",
                  ruled?.has(c.id) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
                  {ruled?.has(c.id) ? <BookOpenText className="h-4 w-4" /> : short.slice(0, 2).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{short}</div>
                  {full && full.toLowerCase() !== short.toLowerCase() && <div className="truncate text-[11px] text-muted-foreground">{full}</div>}
                </div>
                {ruled?.has(c.id) && <span className="shrink-0 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-400">Rules</span>}
              </button>
            );
          })}
          {!list.length && <div className="px-3 py-4 text-center text-xs text-muted-foreground">No company found</div>}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setOpen(false); setQ(""); }}
            className="w-full px-3 py-2 text-center text-[11px] font-semibold text-muted-foreground">Close list</button>
        </div>
      )}
    </div>
  );
}
