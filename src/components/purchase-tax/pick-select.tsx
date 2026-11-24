// In-app replacement for native <select> in Purchase Tax Management: same props and <option> children,
// shown as a clean bottom sheet with search, a check on the selected row, and instant select-and-close.
import { Children, isValidElement, useMemo, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search } from "lucide-react";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

type Opt = { value: string; label: string; disabled?: boolean };
const text = (n: ReactNode): string => Children.toArray(n).map((c) => (typeof c === "string" || typeof c === "number" ? String(c) : isValidElement(c) ? text((c.props as any).children) : "")).join("");
function collect(n: ReactNode, out: Opt[] = []): Opt[] {
  Children.forEach(n, (c) => {
    if (!isValidElement(c)) return;
    const p = c.props as any;
    if (c.type === "option") out.push({ value: String(p.value ?? text(p.children)), label: text(p.children), disabled: p.disabled });
    else if (p?.children) collect(p.children, out);
  });
  return out;
}

export function PickSelect({ value, onChange, children, className, disabled, title, "aria-label": aria }: {
  value?: string; onChange?: (e: { target: { value: string } }) => void; children?: ReactNode; className?: string; disabled?: boolean; title?: string; "aria-label"?: string;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const opts = useMemo(() => collect(children), [children]);
  const cur = opts.find((o) => o.value === (value ?? ""));
  const heading = title ?? aria ?? (opts[0]?.value === "" ? opts[0].label : "Select");
  const t = q.trim().toLowerCase();
  const shown = t ? opts.filter((o) => o.label.toLowerCase().includes(t)) : opts;
  return (
    <>
      <button type="button" disabled={disabled} aria-label={aria} onClick={() => { setQ(""); setOpen(true); }}
        className={cn("flex items-center justify-between gap-1.5 text-left disabled:opacity-50", className)}>
        <span className="min-w-0 truncate">{cur?.label ?? "—"}</span><ChevronDown className="h-3.5 w-3.5 shrink-0 opacity-60" />
      </button>
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerContent className="max-h-[80dvh] pb-[env(safe-area-inset-bottom)]">
          <DrawerHeader className="pb-2 pt-3"><DrawerTitle className="text-base">{heading.replace(/^(All|Any)\s/i, "Select ")}</DrawerTitle></DrawerHeader>
          {opts.length > 6 && (
            <div className="relative px-4 pb-2">
              <Search className="pointer-events-none absolute left-6.5 top-1/2 h-4 w-4 -translate-y-[60%] text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search…" className="h-10 rounded-xl pl-9 text-sm" />
            </div>
          )}
          <div className="overflow-y-auto px-2 pb-3">
            {!shown.length && <p className="p-4 text-center text-sm text-muted-foreground">No matches</p>}
            {shown.map((o) => (
              <button key={o.value} type="button" disabled={o.disabled}
                onClick={() => { onChange?.({ target: { value: o.value } }); setOpen(false); }}
                className={cn("flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm transition hover:bg-muted disabled:opacity-40", o.value === (value ?? "") && "bg-primary/10 font-semibold text-primary")}>
                <span className="min-w-0 flex-1 truncate">{o.label}</span>
                {o.value === (value ?? "") && <Check className="h-4 w-4 shrink-0" />}
              </button>
            ))}
          </div>
        </DrawerContent>
      </Drawer>
    </>
  );
}
