import { useMemo, useState } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { Lock, Store } from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { cn } from "@/lib/utils";
import { RESP_LABEL, useAssignments, usePmSettings, usePmShops, usePmUsers, userLabel, type PmResp } from "@/lib/purchaser/api";

export function ShopAccessPanel() {
  const { data } = useAssignments();
  const { data: shops = [], isLoading } = usePmShops();
  const { data: users = [] } = usePmUsers();
  const [shop, setShop] = useState("");
  const uMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const A = (data?.assignments ?? []).filter((a) => a.is_active);
  const shown = shop ? shops.filter((s) => s.id === shop) : shops;
  const mapLine = (kind: "managers" | "verifiers", pid: string) =>
    (data?.[kind] ?? []).filter((m) => m.is_active && m.purchaser_user_id === pid).map((m) => userLabel(uMap.get(m.other_user_id))).join(", ") || "—";

  if (isLoading) return <div className="h-32 animate-pulse rounded-2xl bg-muted" />;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <p className="flex items-center gap-1 text-xs text-muted-foreground">Shop scope is edited inside each assignment. <FeatureHint id="pm.shop" /></p>
        <PickSelect value={shop} onChange={(e) => setShop(e.target.value)} className="ml-auto h-8 rounded-full border border-border bg-background px-2 text-xs">
          <option value="">All shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </PickSelect>
      </div>
      {!shown.length && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No shops available to you.</p>}
      {shown.map((s) => {
        const here = A.filter((a) => a.shop_ids.includes(s.id));
        return (
          <div key={s.id} className="rounded-2xl border border-border/60 bg-card p-3">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold"><Store className="h-4 w-4 text-primary" />{s.name}</p>
            {!here.length ? <p className="text-xs text-muted-foreground">No one assigned to this shop.</p> : (
              <div className="space-y-1.5">
                {(["purchaser", "manager", "verifier"] as PmResp[]).map((r) => {
                  const rows = here.filter((a) => a.responsibility === r);
                  if (!rows.length) return null;
                  return (
                    <div key={r}>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{RESP_LABEL[r]}</p>
                      {rows.map((a) => (
                        <p key={a.id} className="text-xs">
                          <b>{userLabel(uMap.get(a.user_id))}</b>
                          {r === "purchaser" && <span className="text-muted-foreground"> · Manager: {mapLine("managers", a.user_id)} · Verifier: {mapLine("verifiers", a.user_id)}</span>}
                        </p>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const yes = (v?: boolean) => (v ? "Required" : "Not required");

export function ModuleSettingsPanel() {
  const { data: s, isLoading } = usePmSettings();
  if (isLoading) return <div className="h-32 animate-pulse rounded-2xl bg-muted" />;
  const rows: [string, string, string][] = [
    ["Accounting Mode", s?.accounting_mode === "daily_cash_return" ? "Mandatory Daily Cash Return" : s?.accounting_mode ?? "—", "All remaining cash must be returned to the Manager before daily closing."],
    ["Opening Balance", s?.opening_balance_zero ? "Zero" : "Carried forward", "Every new business day begins with zero opening balance."],
    ["Business Timezone", s?.business_timezone ?? "Asia/Riyadh", "Used for the business date shown on this page."],
    ["Purchaser Confirmation", yes(s?.purchaser_confirmation_required), "Purchaser confirms cash received."],
    ["Manager Return Confirmation", yes(s?.manager_return_confirmation_required), "Manager confirms returned cash."],
    ["Entry Verification", yes(s?.entry_verification_required), "A Verifier reviews purchase entries."],
    ["Daily Cash Reconciliation", yes(s?.daily_reconciliation_required), "Cash is reconciled before closing."],
    ["Final Ledger Lock", yes(s?.final_lock_required), "Closed days become locked."],
  ];
  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-primary">Workflow policy</p>
        <p className="mt-1 font-semibold">Accounting Mode: Daily Cash Return</p>
        <p className="mt-1 text-xs text-muted-foreground">All remaining cash must be returned to the Manager before daily closing. Every new business day begins with zero opening balance.</p>
      </div>
      <div className="divide-y divide-border/60 rounded-2xl border border-border/60 bg-card">
        {rows.map(([k, v, d]) => (
          <div key={k} className="flex items-start gap-3 p-3">
            <div className="min-w-0 flex-1"><p className="text-sm font-medium">{k}</p><p className="text-xs text-muted-foreground">{d}</p></div>
            <span className={cn("shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold")}>{v}</span>
          </div>
        ))}
      </div>
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><Lock className="h-3.5 w-3.5" />These V1 rules are fixed and become active with the transaction workflow in the next steps.</p>
    </div>
  );
}
