// Company Vault — copy fields on notes (meter, account numbers).
import { useState } from "react";
import { toast } from "sonner";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { VaultNoteField } from "@/lib/vault";

/** Clipboard API first; old Android WebViews need the textarea fallback (placed inside dialogs so focus stays). */
async function copyText(text: string, host: HTMLElement) {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* fall back */ }
  const area = document.createElement("textarea");
  area.value = text; area.readOnly = true; area.style.position = "fixed"; area.style.opacity = "0";
  host.appendChild(area); area.select();
  let ok = false;
  try { ok = document.execCommand("copy"); } catch { ok = false; }
  area.remove();
  return ok;
}

export function CopyButton({ text, label = "Copy", className }: { text: string; label?: string; className?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={cn("inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-primary bg-card px-3 text-xs font-semibold text-primary", done && "bg-primary text-primary-foreground", className)}
      onClick={async (e) => {
        if (await copyText(text, e.currentTarget.parentElement ?? document.body)) { setDone(true); setTimeout(() => setDone(false), 1200); }
        else toast.error("Copy failed");
      }}>
      {done ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{done ? "Copied" : label}
    </button>
  );
}

export function FieldRows({ fields }: { fields: VaultNoteField[] }) {
  return (
    <>
      {fields.map((f, i) => (
        <div key={i} className="flex items-center gap-2 rounded-2xl bg-muted py-1.5 pl-3 pr-1.5">
          <div className="min-w-0 flex-1" data-no-translate>
            {f.name && <p className="text-[11px] text-muted-foreground">{f.name}</p>}
            <p className="break-all text-base font-bold" dir="ltr">{f.value}</p>
          </div>
          <CopyButton text={f.value} />
        </div>
      ))}
    </>
  );
}
