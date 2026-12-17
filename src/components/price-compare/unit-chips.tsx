import { cn } from "@/lib/utils";
import { convPrice, type PUnit } from "@/lib/price-compare/queries";

/** Carton / Piece choice for a price. */
export function UnitChips({ value, onChange, size = "md", labels }: { value: PUnit; onChange: (u: PUnit) => void; size?: "sm" | "md"; labels?: [string, string] }) {
  const [c, p] = labels ?? ["Carton", "Piece"];
  return (
    <div className={cn("inline-flex rounded-xl bg-muted p-0.5", size === "sm" ? "text-[11.5px]" : "text-[13px]")}>
      {(["ctn", "pc"] as PUnit[]).map((u) => (
        <button key={u} type="button" onClick={() => onChange(u)}
          className={cn("rounded-[10px] font-bold transition", size === "sm" ? "px-2.5 py-1" : "px-3.5 py-1.5",
            value === u ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}>
          {u === "ctn" ? c : p}
        </button>
      ))}
    </div>
  );
}

/** "= 9.10 per piece" under a price, or a note when pieces per carton are unknown. */
export function ConvHint({ price, unit, pcs, className }: { price: number; unit: PUnit; pcs: number | null | undefined; className?: string }) {
  if (!(price > 0)) return null;
  const other: PUnit = unit === "ctn" ? "pc" : "ctn";
  const v = convPrice(price, unit, pcs, other);
  return (
    <div className={cn("text-[11px]", v == null ? "text-amber-700 dark:text-amber-400" : "text-primary", className)}>
      {v == null ? `Pieces per carton not set — saved per ${unit === "ctn" ? "carton" : "piece"}` : `= ${v.toFixed(2)} per ${other === "ctn" ? "carton" : "piece"}`}
    </div>
  );
}
