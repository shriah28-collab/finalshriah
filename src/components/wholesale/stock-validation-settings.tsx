import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
export function StockValidationSection() {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const { data: mode } = useQuery({
    queryKey: ["app_settings", "stock_validation_mode"],
    queryFn: async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("stock_validation_mode")
        .eq("id", 1)
        .single();
      return ((data as any)?.stock_validation_mode as "allow_negative" | "block") ?? "allow_negative";
    },
  });
  const value = mode ?? "allow_negative";

  const change = async (v: "allow_negative" | "block") => {
    if (v === value) return;
    setSaving(true);
    const { error } = await supabase
      .from("app_settings")
      .update({ stock_validation_mode: v } as any)
      .eq("id", 1);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Stock validation updated");
    qc.invalidateQueries({ queryKey: ["app_settings", "stock_validation_mode"] });
    qc.invalidateQueries({ queryKey: ["app_settings"] });
  };

  const options: { v: "allow_negative" | "block"; title: string; desc: string }[] = [
    {
      v: "allow_negative",
      title: "Allow Negative Stock (Soft Warning Only)",
      desc: "Wholesale sales can be completed even when stock is 0 or negative. A warning is shown but nothing is blocked.",
    },
    {
      v: "block",
      title: "Block Sale When Stock Is Insufficient",
      desc: "Wholesale sale creation is blocked when requested quantity exceeds available stock.",
    },
  ];

  return (
    <div className="space-y-3 p-3">
      <p className="text-xs text-muted-foreground">
        Controls what happens in <b>Wholesale → New Sale</b> when the requested quantity is greater than the
        available stock. Applies immediately across the app.
      </p>
      <RadioGroup value={value} onValueChange={(v) => change(v as any)} className="gap-2">
        {options.map((o) => (
          <Label
            key={o.v}
            htmlFor={`stkval-${o.v}`}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition",
              value === o.v ? "border-primary bg-primary/5" : "border-border hover:bg-accent/40",
              saving && "opacity-70",
            )}
          >
            <RadioGroupItem value={o.v} id={`stkval-${o.v}`} className="mt-0.5" />
            <div className="flex-1">
              <div className="text-sm font-medium">{o.title}</div>
              <div className="mt-0.5 text-[11.5px] text-muted-foreground">{o.desc}</div>
            </div>
            {value === o.v && <Check className="mt-1 h-4 w-4 text-primary" />}
          </Label>
        ))}
      </RadioGroup>
    </div>
  );
}

