// Company picker used everywhere a company is typed or chosen: search as you type,
// each row shows the Short Name on top and the English full name below.
import { useMemo, useState } from "react";
import { Building2, Plus, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Popover, PopoverAnchor, PopoverContent } from "@/components/ui/popover";
import { companyLines, findCompany, useCompanyDirectory, type DirCompany } from "@/lib/company-directory";
import { cn } from "@/lib/utils";
import { useLocalName } from "@/lib/local-names";

/** Short company label (Short Name, else the name) in the user's language. */
export function useCompanyLabel() {
  const dir = useCompanyDirectory();
  const ln = useLocalName();
  return (name?: string | null) => ln(companyLines(findCompany(dir.data, name), name).top);
}

export function CompanyName({ name, className }: { name?: string | null; className?: string }) {
  const dir = useCompanyDirectory();
  const ln = useLocalName();
  const l = companyLines(findCompany(dir.data, name), name);
  return (
    <span className={cn("block min-w-0", className)}>
      <span className="block truncate font-semibold">{ln(l.top)}</span>
      {l.sub && <span className="block truncate text-[11px] font-normal text-muted-foreground">{ln(l.sub)}</span>}
    </span>
  );
}

export function CompanyCombo({ value, onChange, placeholder = "Search or type company", extra = [], onAddNew, allowClear, className }: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  /** Other names (e.g. from old records) shown after the company list. */
  extra?: string[];
  onAddNew?: () => void;
  allowClear?: boolean;
  className?: string;
}) {
  const dir = useCompanyDirectory();
  const ln = useLocalName();
  const [focus, setFocus] = useState(false);
  const q = value.trim().toLowerCase();
  const rows = useMemo(() => {
    const list: DirCompany[] = (dir.data ?? []).filter((c) => c.is_active);
    const hit = (s?: string | null) => !q || (s ?? "").toLowerCase().includes(q);
    const companies = list.filter((c) => hit(c.code) || hit(c.name) || hit(c.arabic_name));
    const known = new Set(list.flatMap((c) => [c.name, c.code, c.arabic_name].filter(Boolean).map((s) => s!.toLowerCase())));
    const others = [...new Set(extra)].filter((s) => s && !known.has(s.toLowerCase()) && hit(s));
    return { companies: companies.slice(0, 40), others: others.slice(0, 10) };
  }, [dir.data, extra, q]);
  const cur = findCompany(dir.data, value);
  const curL = cur ? companyLines(cur) : null;
  const open = focus && (rows.companies.length > 0 || rows.others.length > 0 || !!onAddNew);

  return (
    <Popover open={open}>
      <PopoverAnchor asChild>
        <div className={cn("relative", className)}>
          <Input value={value} placeholder={placeholder} autoComplete="off"
            onChange={(e) => onChange(e.target.value)}
            onFocus={() => setFocus(true)}
            onBlur={() => setTimeout(() => setFocus(false), 150)}
            className={cn("h-11 rounded-xl", allowClear && value && "pr-9")} />
          {allowClear && value && (
            <button type="button" aria-label="Clear" onMouseDown={(e) => e.preventDefault()} onClick={() => onChange("")}
              className="absolute right-2 top-1/2 grid h-7 w-7 -translate-y-1/2 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
          )}
          {curL && !focus && <p className="mt-1 truncate px-1 text-[11px] text-muted-foreground">{ln(curL.top)}{curL.sub ? ` · ${ln(curL.sub)}` : ""}</p>}
        </div>
      </PopoverAnchor>
      <PopoverContent align="start" onOpenAutoFocus={(e) => e.preventDefault()} className="max-h-64 w-[var(--radix-popover-trigger-width)] overflow-y-auto overscroll-contain p-1">
        {rows.companies.map((c) => {
          const l = companyLines(c);
          return (
            <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(c.name); setFocus(false); }}
              className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-accent", cur?.id === c.id && "bg-primary/5")}>
              <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{ln(l.top)}</span>{l.sub && <span className="block truncate text-[11px] text-muted-foreground">{ln(l.sub)}</span>}</span>
            </button>
          );
        })}
        {rows.others.map((s) => (
          <button key={s} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(s); setFocus(false); }}
            className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm text-muted-foreground hover:bg-accent">
            <Building2 className="h-4 w-4 shrink-0 opacity-50" /><span className="truncate">{ln(s)}</span>
          </button>
        ))}
        {onAddNew && (
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setFocus(false); onAddNew(); }}
            className="mt-1 flex w-full items-center gap-2 rounded-lg border-t px-2 py-2 text-left text-sm font-medium text-primary hover:bg-accent">
            <Plus className="h-4 w-4" />Add new company
          </button>
        )}
      </PopoverContent>
    </Popover>
  );
}
