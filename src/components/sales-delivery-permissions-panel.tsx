import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { SD_FIELDS, type SDKey } from "@/lib/sales-delivery-permissions";
import { SD_QUERY_KEY, useSalesDeliverySettings } from "@/hooks/use-sales-delivery-permissions";
import { useUserAccess } from "@/hooks/use-user-access";

export function SalesDeliveryPermissionsPanel() {
  const { isAdmin } = useUserAccess();
  const { data, isLoading, error: loadError } = useSalesDeliverySettings();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<SDKey, any> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (data) setDraft(data.perms); }, [data]);

  if (loadError) return <div className="py-6 text-center text-xs text-destructive">Could not load settings: {(loadError as Error).message}</div>;
  if (isLoading || !draft) return <div className="py-6 text-center text-xs text-muted-foreground">Loading…</div>;

  const save = async () => {
    const pct = Number(draft.max_discount_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast.error("Maximum discount must be between 0 and 100");
    setSaving(true);
    const { data: saved, error } = await (supabase as any).from("app_settings")
      .update({ sales_delivery_permissions: { ...draft, max_discount_pct: pct } }).eq("id", 1).select("id");
    setSaving(false);
    if (error) return toast.error(error.message);
    if (!saved?.length) return toast.error("You are not allowed to change these settings.");
    toast.success("Delivery & Sales permissions saved");
    qc.invalidateQueries({ queryKey: SD_QUERY_KEY });
  };

  return (
    <div className="space-y-2">
      <p className="text-[12px] text-muted-foreground">
        Applies to every Delivery &amp; Sales user. Admins and managers are never restricted.
      </p>
      <div className="divide-y divide-border/40 rounded-xl border border-border/40">
        {SD_FIELDS.map((f) => (
          <div key={f.key} className="flex items-center justify-between gap-3 px-3 py-2.5">
            <span className="text-sm">{f.label}</span>
            {f.type === "toggle" ? (
              <Switch disabled={!isAdmin} checked={!!draft[f.key]}
                onCheckedChange={(v) => setDraft({ ...draft, [f.key]: v })} />
            ) : (
              <Input disabled={!isAdmin} type="number" min={0} max={100} className="h-8 w-20 text-right"
                value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
            )}
          </div>
        ))}
      </div>
      {isAdmin && <Button onClick={save} disabled={saving} className="w-full">{saving ? "Saving…" : "Save"}</Button>}
    </div>
  );
}
