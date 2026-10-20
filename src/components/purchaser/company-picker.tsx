// Reusable searchable Company selector (for future Purchase Entry). Active companies only by default.
import { useMemo, useState } from "react";
import { Check, ChevronsUpDown, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { useCompanies, type PmCompany } from "@/lib/purchaser/api";

export function CompanyPicker({ value, onChange, activeOnly = true, placeholder = "Select company", className }: {
  value: string | null; onChange: (id: string | null, c?: PmCompany) => void; activeOnly?: boolean; placeholder?: string; className?: string;
}) {
  const { data = [], isLoading } = useCompanies();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const selected = data.find((c) => c.id === value);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return data
      .filter((c) => !activeOnly || c.is_active)
      .filter((c) => !s || c.name.toLowerCase().includes(s) || (c.code ?? "").toLowerCase().includes(s))
      .slice(0, 200);
  }, [data, q, activeOnly]);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" className={cn("h-11 w-full justify-between rounded-xl font-normal", className)}>
          <span className={cn("truncate", !selected && "text-muted-foreground")}>
            {selected ? `${selected.name}${selected.code ? ` · ${selected.code}` : ""}` : placeholder}
          </span>
          <span className="flex items-center gap-1">
            {selected && (
              <span role="button" aria-label="Clear" className="rounded p-0.5 hover:bg-muted"
                onClick={(e) => { e.stopPropagation(); onChange(null); }}><X className="h-3.5 w-3.5" /><FeatureHint id="pm.company.clear" /></span>
            )}
            <FeatureHint id="pm.new.company" /><ChevronsUpDown className="h-4 w-4 opacity-50" />
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-2" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or code" className="mb-2 h-9" /><FeatureHint id="pm.new.company" />
        <div className="max-h-64 overflow-y-auto">
          {isLoading ? <p className="p-3 text-center text-xs text-muted-foreground">Loading…</p>
            : !list.length ? <p className="p-3 text-center text-xs text-muted-foreground">No companies found.</p>
            : list.map((c) => (
              <button key={c.id} type="button" onClick={() => { onChange(c.id, c); setOpen(false); }}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted">
                <Check className={cn("h-4 w-4", c.id === value ? "opacity-100" : "opacity-0")} />
                <span className="flex-1 truncate">{c.name}</span>
                {c.code && <span className="text-xs text-muted-foreground">{c.code}</span>}
              </button>
            ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
