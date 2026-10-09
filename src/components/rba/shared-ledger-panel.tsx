// Rules By Ahsan → Purchaser Management → Shop-wise Shared Ledger.
// One authoritative mode per Shop (purchaser_shop_ledger_modes); changed only via pm_set_shop_ledger_mode (Admin, safe cutover date).
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Switch } from "@/components/ui/switch";
import { riyadhToday } from "@/lib/purchaser/money";

const sb = supabase as any;
type ModeRow = { shop_id: string; mode: "shared" | "separate"; effective_from: string; created_at: string };

/** Mode for a shop on a date: newest row with effective_from <= date. */
export function shopModeOn(rows: ModeRow[], shop: string, date: string): { shared: boolean; next?: ModeRow } {
  const r = rows.filter((x) => x.shop_id === shop).sort((a, b) => (b.effective_from + b.created_at).localeCompare(a.effective_from + a.created_at));
  const cur = r.find((x) => x.effective_from <= date);
  const next = r.find((x) => x.effective_from > date);
  return { shared: cur?.mode === "shared", next };
}

export function useShopLedgerModes() {
  return useQuery<ModeRow[]>({
    queryKey: ["pm", "ledger", "modes"], staleTime: 30_000,
    queryFn: async () => { const { data, error } = await sb.from("purchaser_shop_ledger_modes").select("shop_id,mode,effective_from,created_at"); if (error) throw error; return data ?? []; },
  });
}

export function SharedLedgerPanel({ isAdmin }: { isAdmin: boolean }) {
  const qc = useQueryClient();
  const today = riyadhToday();
  const { data: shops = [] } = useQuery<any[]>({ queryKey: ["shops", "pm-shared"], queryFn: async () => (await supabase.from("shops").select("id,name").eq("is_deleted", false).order("name")).data ?? [] });
  const { data: modes = [] } = useShopLedgerModes();
  const set = async (shop: string, on: boolean) => {
    const { data, error } = await sb.rpc("pm_set_shop_ledger_mode", { _shop: shop, _shared: on });
    if (error) return toast.error(error.message);
    toast.success(`${on ? "Shared" : "Separate"} Ledger ${data === today ? "active from today" : `starts ${data}`}`);
    qc.invalidateQueries({ queryKey: ["pm", "ledger"] });
  };
  return (
    <div className="rounded-xl border border-border/60 p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><Users className="h-4 w-4 text-primary" />Shop-wise Shared Ledger</p>
      <p className="mb-2 text-[11px] text-muted-foreground">Applies to the whole shop, not just this role. When ON, all assigned Purchasers of the shop share one daily cash ledger and one closing. If the shop already has entries today, the change starts tomorrow.{!isAdmin && " Only Admin can change this."}</p>
      <div className="divide-y divide-border/60">
        {shops.map((s) => {
          const m = shopModeOn(modes, s.id, today);
          const want = m.next ? m.next.mode === "shared" : m.shared;
          return (
            <label key={s.id} className="flex items-center gap-2 py-2">
              <span className="min-w-0 flex-1"><span className="block text-sm">{s.name}</span>
                <span className="block text-[11px] text-muted-foreground">Share Ledger With All Assigned Purchasers</span>
                {m.next ? (
                  <span className="mt-0.5 block rounded-md bg-accent px-2 py-1 text-[11px] font-medium text-accent-foreground">
                    {m.next.mode === "shared" ? "Shared Ledger Pending Activation" : "Separate Ledger Pending Activation"} — starts {m.next.effective_from}. Today ({today}) is still {m.shared ? "Shared" : "Separate"} because this shop already has entries today; they are never merged or split.
                  </span>
                ) : (
                  <span className={m.shared ? "block text-[11px] font-semibold text-primary" : "block text-[11px] text-muted-foreground"}>{m.shared ? "Shared Ledger Active" : "Separate Ledgers"}</span>
                )}
              </span>
              <Switch checked={want} disabled={!isAdmin} onCheckedChange={(c) => set(s.id, c)} />
            </label>
          );
        })}
      </div>
    </div>
  );
}
