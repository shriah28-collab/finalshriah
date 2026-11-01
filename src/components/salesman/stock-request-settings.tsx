import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Check } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
export function SalesmanStockRequestSection() {
  const qc = useQueryClient();
  const [saving, setSaving] = useState(false);
  const { data: showOos } = useQuery({
    queryKey: ["app_settings", "salesman_request_show_oos"],
    queryFn: async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("salesman_request_show_oos" as any)
        .eq("id", 1)
        .single();
      const v = (data as any)?.salesman_request_show_oos;
      return v === undefined || v === null ? true : Boolean(v);
    },
  });
  const value = showOos ?? true;

  const change = async (v: boolean) => {
    if (v === value) return;
    setSaving(true);
    const { error } = await supabase
      .from("app_settings")
      .update({ salesman_request_show_oos: v } as any)
      .eq("id", 1);
    setSaving(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Salesman stock request updated");
    qc.invalidateQueries({ queryKey: ["app_settings", "salesman_request_show_oos"] });
  };

  const options: { v: boolean; title: string; desc: string }[] = [
    { v: true, title: "Show Out of Stock Products (with badge)", desc: "Salesmen see all wholesale products in Stock → Request. Zero-stock items appear with an Out of Stock badge and cannot be added." },
    { v: false, title: "Hide Out of Stock Products", desc: "Wholesale products with zero or negative stock are hidden from the salesman Stock → Request page." },
  ];

  return (
    <div className="space-y-3 p-3">
      <p className="text-xs text-muted-foreground">
        Controls whether out-of-stock wholesale products are visible on <b>Salesman → Stock → Request</b>.
      </p>
      <RadioGroup value={String(value)} onValueChange={(v) => change(v === "true")} className="gap-2">
        {options.map((o) => (
          <Label
            key={String(o.v)}
            htmlFor={`smoos-${o.v}`}
            className={cn(
              "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition",
              value === o.v ? "border-primary bg-primary/5" : "border-border hover:bg-accent/40",
              saving && "opacity-70",
            )}
          >
            <RadioGroupItem value={String(o.v)} id={`smoos-${o.v}`} className="mt-0.5" />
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

