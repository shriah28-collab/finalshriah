// Manage Verifiers: Admin assigns one or more users per shop (purchaser_shop_verifiers via pm_set_shop_verifier).
// Assignment says WHERE; Rules By Ahsan verification keys still say WHAT the user may do.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldCheck, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { PickSelect } from "@/components/purchaser/pick-select";
import { usePmShops, usePmUsers, userLabel } from "@/lib/purchaser/api";
import { friendlyLedgerError } from "@/lib/purchaser/ledger-api";

const sb = supabase as any;

export function ShopVerifiersPanel() {
  const qc = useQueryClient();
  const { data: shops = [] } = usePmShops();
  const { data: users = [] } = usePmUsers();
  const { data: rows = [] } = useQuery<any[]>({ queryKey: ["pm", "ledger", "shop-verifiers"], queryFn: async () => (await sb.from("purchaser_shop_verifiers").select("shop_id,user_id").eq("is_active", true)).data ?? [] });
  const uMap = new Map(users.map((u) => [u.id, u]));
  const set = async (shop: string, user: string, on: boolean) => {
    const { error } = await sb.rpc("pm_set_shop_verifier", { _shop: shop, _user: user, _on: on });
    if (error) return toast.error(friendlyLedgerError(error));
    toast.success(on ? "Verifier assigned" : "Verifier removed");
    qc.invalidateQueries({ queryKey: ["pm", "ledger"] });
  };
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3">
      <p className="flex items-center gap-2 text-sm font-semibold"><ShieldCheck className="h-4 w-4 text-primary" />Manage Verifiers<FeatureHint id="pm.setup.verifiers" /></p>
      <p className="mb-2 text-[11px] text-muted-foreground">Users assigned here verify this shop's daily entries and share one progress. They still need verification permissions in Rules By AhsaN.</p>
      <div className="divide-y divide-border/60">
        {shops.map((s) => {
          const here = rows.filter((r) => r.shop_id === s.id).map((r) => r.user_id);
          return (
            <div key={s.id} className="space-y-1.5 py-2">
              <p className="text-sm font-medium">{s.name}</p>
              <div className="flex flex-wrap gap-1.5">
                {here.map((u) => (
                  <span key={u} className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                    {userLabel(uMap.get(u))}<button aria-label="Remove verifier" onClick={() => set(s.id, u, false)}><X className="h-3 w-3" /><FeatureHint id="pm.setup.verifier.remove" /></button>
                  </span>
                ))}
                <FeatureHint id="pm.setup.verifier.add" /><PickSelect value="" onChange={(e) => e.target.value && set(s.id, e.target.value, true)} className="h-7 rounded-full border border-border bg-background px-2 text-xs">
                  <option value="">+ Add verifier</option>
                  {users.filter((u) => !u.is_disabled && !here.includes(u.id)).map((u) => <option key={u.id} value={u.id}>{userLabel(u)}</option>)}
                </PickSelect>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
