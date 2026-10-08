import { FeatureHint } from "@/components/feature-hint";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Wallet } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SARAmount } from "@/components/sar-amount";
import { computeWalletTotals, type WalletRow } from "@/lib/employee-wallet";

/** Read-only summary of the employee's single wallet (auto-created with the employee). */
export function useEmployeeWalletSummary(employeeId: string) {
  return useQuery({
    queryKey: ["employee-wallet-card", employeeId],
    queryFn: async () => {
      const db = supabase as any;
      const [w, rows] = await Promise.all([
        db.from("employee_wallets").select("id,status").eq("employee_id", employeeId).maybeSingle(),
        db.from("employee_expenses").select("id, employee_id, kind, status, amount, category, note, txn_date, attachment_url, created_at")
          .eq("employee_id", employeeId).eq("is_deleted", false).order("txn_date", { ascending: false }),
      ]);
      return { wallet: w.data as { id: string; status: string } | null, rows: (rows.data ?? []) as WalletRow[] };
    },
  });
}

export function EmployeeWalletCard({ employeeId }: { employeeId: string }) {
  const { data } = useEmployeeWalletSummary(employeeId);
  if (!data) return null;
  const t = computeWalletTotals(data.rows);
  const last = data.rows[0];
  return (
    <div className="space-y-1.5">
      <p className="px-1 text-[10px] uppercase tracking-wider text-muted-foreground flex items-center gap-1">Employee Wallet<FeatureHint id="empd.tab.wallet" /></p>
      <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-muted/20 p-3">
        <Wallet className="h-5 w-5 shrink-0 text-primary" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <SARAmount value={t.balance} size="md" />
            <Badge variant={data.wallet ? "secondary" : "destructive"}>{data.wallet ? (data.wallet.status === "active" ? "Active" : data.wallet.status) : "Needs repair"}</Badge>
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {data.wallet ? `Ref ${data.wallet.id.slice(0, 8).toUpperCase()}` : "No wallet"} · Last: {last ? new Date(last.txn_date).toLocaleDateString() : "No transactions"}
          </p>
        </div>
        <Button asChild size="sm" variant="outline"><Link to="/employees/expenses">View Wallet</Link></Button><FeatureHint id="empd.w.fullLedger" />
      </div>
    </div>
  );
}
