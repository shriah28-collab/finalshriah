import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * Delivery log — completely separate from sales / cash / purchases / expenses.
 * Nothing here is read by any total, dashboard or report.
 */
export type DeliveryMan = { id: string; shop_id: string; name: string; active: boolean };
export type DeliveryLine = { man_id: string; name: string; count: number };
export type DeliveryRow = {
  id: string; shop_id: string; entry_date: string; lines: DeliveryLine[];
  total_count: number; total_amount: number; created_by: string; created_at: string;
};

export function useDeliveryMen(shopId: string | null | undefined) {
  return useQuery<DeliveryMan[]>({
    queryKey: ["shop_delivery_men", shopId ?? "none"],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("shop_delivery_men")
        .select("id,shop_id,name,active").eq("shop_id", shopId).eq("active", true).order("name");
      if (error) throw error;
      return (data ?? []) as DeliveryMan[];
    },
  });
}

export function useDeliveries() {
  return useQuery<DeliveryRow[]>({
    queryKey: ["shop_deliveries"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("shop_deliveries")
        .select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({ ...r, total_amount: Number(r.total_amount) || 0 }));
    },
  });
}

const digits = (s: string) => s.replace(/[^0-9]/g, "");

/** Form body shown when the "Delivery" tab is selected in New Entry. */
export function DeliveryPanel({
  shopId, counts, setCounts, amount, setAmount, legacyLines, isAdmin, onDelete,
}: {
  shopId: string;
  counts: Record<string, string>;
  setCounts: (v: Record<string, string>) => void;
  amount: string;
  setAmount: (v: string) => void;
  legacyLines: DeliveryLine[];
  isAdmin: boolean;
  onDelete?: () => void;
}) {
  const { data: men = [], isLoading } = useDeliveryMen(shopId);
  const known = new Set(men.map((m) => m.id));
  const rows = [
    ...men.map((m) => ({ id: m.id, name: m.name })),
    ...legacyLines.filter((l) => !known.has(l.man_id)).map((l) => ({ id: l.man_id, name: l.name })),
  ];
  const total = rows.reduce((s, r) => s + (Number(counts[r.id]) || 0), 0);

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Delivery By</p>
        {rows.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {isLoading ? "Loading…" : "No delivery men for this shop. Admin can add them in Shop Management."}
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-extrabold text-primary">
                  {r.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{r.name}</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="0"
                  value={counts[r.id] ?? ""}
                  onChange={(e) => setCounts({ ...counts, [r.id]: digits(e.target.value) })}
                  className="h-11 w-24 text-center font-display text-lg font-bold tabular-nums"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-primary/80">Total Delivery</span>
        <span className="font-display text-2xl font-extrabold tabular-nums">{total}</span>
      </div>

      <div>
        <Label className="text-xs">Total Amount</Label>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">SAR</span>
          <Input
            type="number" inputMode="decimal" step="0.01" placeholder="0.00"
            value={amount} onChange={(e) => setAmount(e.target.value)}
            className="h-12 pl-12 font-display text-xl font-bold tabular-nums tracking-tight"
          />
        </div>
      </div>

      <p className="rounded-xl bg-muted/50 px-3 py-2 text-center text-[11px] text-muted-foreground">
        Delivery is a separate record — it is not added to or subtracted from sales, cash, reports or any other total.
      </p>

      {onDelete && isAdmin && (
        <button type="button" onClick={onDelete} className="w-full rounded-xl border border-destructive/40 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10">
          Delete this delivery entry
        </button>
      )}
    </div>
  );
}

/** Delivery rows shown inside Recent Entries (tagged, never counted in totals). */
export function DeliveryRows({
  shopFilter, from, to, shopNames, onOpen,
}: {
  shopFilter: string; from: string; to: string; shopNames: Map<string, string>;
  onOpen: (row: DeliveryRow) => void;
}) {
  const { data = [] } = useDeliveries();
  const rows = data.filter((r) =>
    (shopFilter === "all" || r.shop_id === shopFilter) && (!from || r.entry_date >= from) && (!to || r.entry_date <= to));
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y divide-border border-b border-border">
      {rows.map((r) => (
        <li key={r.id} onClick={() => onOpen(r)} className="flex cursor-pointer items-center gap-3 border-l-2 border-dashed border-primary/60 bg-primary/[0.03] px-4 py-3 hover:bg-muted/40">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary"><Bike className="h-4 w-4" /></span>
          <div className="min-w-0 flex-1">
            <p className="flex items-center gap-1.5 text-sm font-semibold">
              Delivery
              <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider text-primary">Delivery</span>
              <span className="truncate text-xs font-normal text-muted-foreground">· {shopNames.get(r.shop_id) ?? "—"}</span>
            </p>
            <p className="truncate text-[11px] text-muted-foreground">
              {r.entry_date} · {(r.lines ?? []).map((l) => `${l.name} ${l.count}`).join(" · ")} = <b className="text-foreground">{r.total_count} deliveries</b>
            </p>
          </div>
          <span className="shrink-0 font-display text-sm font-bold tabular-nums text-primary">{r.total_amount.toFixed(2)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Admin-only: choose who the delivery men of a shop are. */
export function DeliveryMenManager({ shopId }: { shopId: string }) {
  const qc = useQueryClient();
  const { data: men = [] } = useDeliveryMen(shopId);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["shop_delivery_men"] });

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    const { error } = await (supabase as any).from("shop_delivery_men").insert({ shop_id: shopId, name: n });
    setBusy(false);
    if (error) return toast.error(error.message.includes("duplicate") ? "This name is already added" : error.message);
    setName(""); refresh();
  };
  const remove = async (id: string) => {
    const { error } = await (supabase as any).from("shop_delivery_men").update({ active: false }).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  };

  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        <Bike className="h-3.5 w-3.5" /> Delivery Men
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {men.length === 0 && <span className="text-xs text-muted-foreground">No delivery men yet</span>}
        {men.map((m) => (
          <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-3 py-1.5 text-sm font-semibold text-primary">
            {m.name}
            <button type="button" aria-label={`Remove ${m.name}`} onClick={() => remove(m.id)} className="rounded-full p-0.5 hover:bg-primary/20"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Delivery man name" className="h-10"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } }} />
        <Button type="button" onClick={add} disabled={busy || !name.trim()} className={cn("h-10 gap-1")}><Plus className="h-4 w-4" /> Add</Button>
      </div>
    </div>
  );
}
