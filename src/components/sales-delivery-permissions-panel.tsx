import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Info, Loader2, Save, ShieldCheck } from "lucide-react";
import { SD_FIELDS, SD_INFO, type SDKey } from "@/lib/sales-delivery-permissions";
import { SD_QUERY_KEY, useSalesDeliverySettings } from "@/hooks/use-sales-delivery-permissions";
import { useUserAccess } from "@/hooks/use-user-access";

export function SalesDeliveryPermissionsPanel() {
  const { isAdmin } = useUserAccess();
  const { data, isLoading, error: loadError } = useSalesDeliverySettings();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<SDKey, any> | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => { if (data) setDraft(data.perms); }, [data]);

  if (loadError) return <div className="py-8 text-center text-sm text-destructive">Could not load settings: {(loadError as Error).message}</div>;
  if (isLoading || !draft) return (
    <div className="space-y-4" aria-label="Loading Delivery and Sales permissions">
      <div className="space-y-2">
        <div className="h-6 w-56 animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-full max-w-xl animate-pulse rounded-md bg-muted/70" />
      </div>
      <div className="overflow-hidden rounded-lg border border-border/60 bg-card/70">
        {Array.from({ length: 6 }).map((_, index) => (
          <div key={index} className="flex min-h-20 items-center justify-between gap-4 border-b border-border/50 px-4 py-3 last:border-b-0">
            <div className="w-full max-w-md space-y-2">
              <div className="h-4 w-40 animate-pulse rounded bg-muted" />
              <div className="h-3 w-full animate-pulse rounded bg-muted/60" />
            </div>
            <div className="h-6 w-11 shrink-0 animate-pulse rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );

  const normalizedDraft = { ...draft, max_discount_pct: Number(draft.max_discount_pct) };
  const hasChanges = JSON.stringify(normalizedDraft) !== JSON.stringify(data?.perms);

  const save = async () => {
    const pct = Number(draft.max_discount_pct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 100) return toast.error("Maximum discount must be between 0 and 100");
    setSaving(true);
    const next = { ...draft, max_discount_pct: pct };
    const { data: saved, error } = await (supabase as any).from("app_settings")
      .update({ sales_delivery_permissions: next }).eq("id", 1).select("id");
    setSaving(false);
    if (error) return toast.error(error.message);
    if (!saved?.length) return toast.error("You are not allowed to change these settings.");
    setDraft(next);
    toast.success("Delivery & Sales permissions saved");
    qc.invalidateQueries({ queryKey: SD_QUERY_KEY });
  };

  return (
    <section className="space-y-5">
      <header className="space-y-2 px-1">
        <h2 className="font-display text-xl font-semibold text-foreground">Delivery &amp; Sales Permissions</h2>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Control what Delivery &amp; Sales users can do in selling, customers, invoices, returns, expenses and visibility.
        </p>
      </header>

      <div className="flex items-start gap-3 rounded-lg border border-primary/15 bg-primary/5 px-4 py-3">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
        <p className="text-xs leading-relaxed text-muted-foreground">
          Applies to every Delivery &amp; Sales user. Admins and managers are not restricted.
        </p>
      </div>

      <div className="overflow-hidden rounded-lg border border-border/60 bg-card/70 shadow-sm backdrop-blur-sm">
        {SD_FIELDS.map((f) => (
          <div key={f.key} className="flex min-h-20 items-center justify-between gap-4 border-b border-border/50 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-muted/25 sm:px-5">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-semibold leading-snug text-foreground">
                  {f.type === "number" ? "Maximum Discount" : f.label}
                </h3>
              <Popover>
                <PopoverTrigger asChild>
                    <Button type="button" variant="ghost" size="icon" aria-label={`About ${f.label}`}
                      className="h-8 w-8 shrink-0 rounded-full text-muted-foreground hover:text-foreground">
                    <Info className="h-3.5 w-3.5" />
                    </Button>
                </PopoverTrigger>
                  <PopoverContent side="top" align="start" sideOffset={8} className="w-[min(calc(100vw-2rem),20rem)] rounded-lg p-4 shadow-lg">
                    <p className="text-sm font-semibold text-foreground">{f.type === "number" ? "Maximum Discount" : f.label}</p>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{SD_INFO[f.key]}</p>
                  </PopoverContent>
              </Popover>
              </div>
              <p className="mt-0.5 max-w-xl text-xs leading-relaxed text-muted-foreground">
                {SD_INFO[f.key]}
              </p>
            </div>
            {f.type === "toggle" ? (
              <div className="flex min-w-16 shrink-0 flex-col items-end gap-1">
                <Switch disabled={!isAdmin} checked={!!draft[f.key]}
                  aria-label={`${f.label}: ${draft[f.key] ? "On" : "Off"}`}
                  onCheckedChange={(v) => setDraft({ ...draft, [f.key]: v })} />
                <span className="text-[10px] font-semibold uppercase text-muted-foreground">
                  {draft[f.key] ? "On" : "Off"}
                </span>
              </div>
            ) : (
              <div className="relative w-24 shrink-0">
                <Input disabled={!isAdmin} type="number" min={0} max={100} inputMode="decimal" aria-label="Maximum discount percentage" className="h-10 w-full rounded-md pr-8 text-right font-semibold tabular-nums"
                  value={draft[f.key]} onChange={(e) => setDraft({ ...draft, [f.key]: e.target.value })} />
                <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {isAdmin && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-end">
          <p className="text-xs text-muted-foreground sm:mr-auto">
            {hasChanges ? "You have unsaved permission changes." : "All permission changes are saved."}
          </p>
          <Button onClick={save} disabled={saving || !hasChanges} className="h-11 w-full gap-2 rounded-lg px-6 sm:w-auto">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            {saving ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      )}
    </section>
  );
}
