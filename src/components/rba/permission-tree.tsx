import { useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { ACTION_LABEL, RBA_TREE, moduleKeys, permKey, sectionKeys, type RbaModule } from "@/lib/rba/registry";
import { cn } from "@/lib/utils";

type State = boolean | "indeterminate";
const stateOf = (keys: string[], v: Set<string>): State => {
  const n = keys.filter((k) => v.has(k)).length;
  return n === 0 ? false : n === keys.length ? true : "indeterminate";
};

export function PermissionTree({ value, onChange, readOnly, grantedBy }: {
  value: Set<string>;
  onChange?: (next: Set<string>) => void;
  readOnly?: boolean;
  grantedBy?: Map<string, string[]>;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [q, setQ] = useState("");
  const toggle = (keys: string[], on: boolean) => {
    if (readOnly || !onChange) return;
    const n = new Set(value);
    keys.forEach((k) => (on ? n.add(k) : n.delete(k)));
    onChange(n);
  };
  const ql = q.trim().toLowerCase();
  const mods: RbaModule[] = ql
    ? RBA_TREE.filter((m) => m.label.toLowerCase().includes(ql) || m.sections.some((s) => s.label.toLowerCase().includes(ql)))
    : RBA_TREE;

  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages and features" className="pl-9" />
      </div>
      {mods.map((m) => {
        const mk = moduleKeys(m);
        const st = stateOf(mk, value);
        const isOpen = open[m.key] || !!ql;
        const count = mk.filter((k) => value.has(k)).length;
        return (
          <div key={m.key} className="rounded-xl border border-border/60 bg-card">
            <div className="flex items-center gap-3 px-3 py-2.5">
              <Checkbox checked={st} disabled={readOnly} onCheckedChange={() => toggle(mk, st !== true)} className="h-5 w-5" aria-label={`${m.label} full access`} />
              <button type="button" className="flex min-w-0 flex-1 items-center gap-2 text-left" onClick={() => setOpen((o) => ({ ...o, [m.key]: !o[m.key] }))}>
                <span className="truncate text-sm font-semibold">{m.label}</span>
                <span className="ml-auto shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">{count}/{mk.length}</span>
                <ChevronDown className={cn("h-4 w-4 shrink-0 transition-transform", isOpen && "rotate-180")} />
              </button>
            </div>
            {isOpen && (
              <div className="space-y-2 border-t border-border/50 px-3 py-2.5">
                {m.sections.map((s) => {
                  const sk = sectionKeys(m, s);
                  const ss = stateOf(sk, value);
                  return (
                    <div key={s.key} className="rounded-lg bg-muted/40 p-2.5">
                      <label className="flex items-center gap-2.5">
                        <Checkbox checked={ss} disabled={readOnly} onCheckedChange={() => toggle(sk, ss !== true)} className="h-5 w-5" />
                        <span className="text-[13px] font-medium">{s.label}</span>
                        {s.actions.length > 1 && <span className="ml-auto text-[11px] text-muted-foreground">Full access</span>}
                      </label>
                      {s.actions.length > 1 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 pl-7">
                          {s.actions.map((a) => {
                            const k = permKey(m.key, s.key, a);
                            const on = value.has(k);
                            return (
                              <button key={k} type="button" disabled={readOnly}
                                onClick={() => toggle([k], !on)}
                                title={grantedBy?.get(k)?.length ? `Granted by: ${grantedBy.get(k)!.join(", ")}` : undefined}
                                className={cn("min-h-8 rounded-full border px-3 text-[12px] font-medium transition-colors",
                                  on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background text-muted-foreground",
                                  readOnly && "cursor-default")}>
                                {ACTION_LABEL[a]}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {grantedBy && sk.some((k) => grantedBy.has(k)) && (
                        <p className="mt-1.5 pl-7 text-[11px] text-muted-foreground">
                          Granted by: {[...new Set(sk.flatMap((k) => grantedBy.get(k) ?? []))].join(", ")}
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Summary level for the access matrix. */
export function moduleLevel(m: RbaModule, v: Set<string>): "Full" | "View" | "Partial" | "None" {
  const mk = moduleKeys(m);
  const n = mk.filter((k) => v.has(k)).length;
  if (n === 0) return "None";
  if (n === mk.length) return "Full";
  if (mk.filter((k) => v.has(k)).every((k) => k.endsWith(".view"))) return "View";
  return "Partial";
}
