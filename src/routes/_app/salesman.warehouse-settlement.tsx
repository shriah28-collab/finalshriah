import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Calendar as CalendarIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  WSOverview, WSTransferList, WSDepositList, WSReturnList, WSLedger,
  TransferViewDialog, ReturnViewDialog,
} from "./salesman-management.$salesmanId";
import { DepositDialog } from "./salesman.cash-deposit";


export const Route = createFileRoute("/_app/salesman/warehouse-settlement")({
  component: SalesmanWarehouseSettlement,
});

type WSSub = "overview" | "transfer" | "deposit" | "return" | "ledger";
type RangePreset = "today" | "yesterday" | "week" | "month" | "custom";
type DateRange = { from: string; to: string; preset: RangePreset; label: string };

function computeRange(preset: RangePreset, custom?: { from: string; to: string }): DateRange {
  const now = new Date();
  const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  if (preset === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString(), preset, label: "Yesterday" };
  }
  if (preset === "week") {
    const s = new Date(now); s.setDate(s.getDate() - 6);
    return { from: startOfDay(s).toISOString(), to: endOfDay(now).toISOString(), preset, label: "This Week" };
  }
  if (preset === "month") {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: startOfDay(s).toISOString(), to: endOfDay(now).toISOString(), preset, label: "This Month" };
  }
  if (preset === "custom" && custom?.from && custom?.to) {
    return {
      from: startOfDay(new Date(custom.from)).toISOString(),
      to: endOfDay(new Date(custom.to)).toISOString(),
      preset, label: `${custom.from} → ${custom.to}`,
    };
  }
  return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString(), preset: "today", label: "Today" };
}

function SalesmanWarehouseSettlement() {
  const { user } = useAuth();
  const salesmanId = user?.id ?? "";
  const qc = useQueryClient();

  const [preset, setPreset] = useState<RangePreset>("month");
  const [custom, setCustom] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const range = useMemo(() => computeRange(preset, custom), [preset, custom]);

  const [sub, setSub] = useState<WSSub>("overview");
  const [depDlg, setDepDlg] = useState(false);
  
  const [viewTransfer, setViewTransfer] = useState<any | null>(null);
  const [viewReturn, setViewReturn] = useState<any | null>(null);

  const fromDate = range.from.slice(0, 10);
  const toDate = range.to.slice(0, 10);

  const transfersQ = useQuery({
    queryKey: ["sws-transfers", salesmanId, fromDate, toDate],
    enabled: !!salesmanId,
    queryFn: async () => {
      const { data, error } = await supabase.from("stock_transfers")
        .select("id, transfer_no, transfer_date, status, total_products, total_qty, total_value, remarks, accepted_at, items:stock_transfer_items(id, product_name, qty, unit, purchase_price, line_value)")
        .eq("salesman_id", salesmanId)
        .eq("status", "completed")
        .gte("transfer_date", fromDate).lte("transfer_date", toDate)
        .order("transfer_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const depositsQ = useQuery({
    queryKey: ["sws-deposits", salesmanId, fromDate, toDate],
    enabled: !!salesmanId,
    queryFn: async () => {
      const { data, error } = await supabase.from("salesman_cash_deposits")
        .select("id, deposit_date, amount, method, status, reference_number, notes, attachment_url, attachment_mime, created_at, reviewed_by, reviewed_at")
        .eq("salesman_id", salesmanId)
        .gte("deposit_date", fromDate).lte("deposit_date", toDate)
        .order("deposit_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const approverIds = useMemo(
    () => Array.from(new Set((depositsQ.data ?? []).map((d: any) => d.reviewed_by).filter(Boolean))),
    [depositsQ.data],
  );
  const approversQ = useQuery({
    queryKey: ["sws-approvers", approverIds],
    enabled: approverIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, full_name").in("id", approverIds);
      const map: Record<string, string> = {};
      for (const p of (data ?? []) as any[]) map[p.id] = p.full_name || "Admin";
      return map;
    },
  });
  const approverMap = approversQ.data ?? {};

  const returnsQ = useQuery({
    queryKey: ["sws-returns", salesmanId, fromDate, toDate],
    enabled: !!salesmanId,
    queryFn: async () => {
      const { data, error } = await supabase.from("salesman_stock_returns")
        .select("id, created_at, updated_at, quantity, reason, status, notes, product:shop_products(id, name, purchase_price)")
        .eq("salesman_id", salesmanId)
        .eq("status", "received")
        .gte("created_at", range.from).lte("created_at", range.to)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        ...r,
        return_value: Number(r.quantity || 0) * Number(r.product?.purchase_price || 0),
      })) as any[];
    },
  });

  const returnsListQ = useQuery({
    queryKey: ["sws-returns-list", salesmanId, fromDate, toDate],
    enabled: !!salesmanId,
    queryFn: async () => {
      const { data } = await supabase.from("salesman_stock_returns")
        .select("id, created_at, quantity, reason, status, notes, product:shop_products(id, name, purchase_price)")
        .eq("salesman_id", salesmanId)
        .gte("created_at", range.from).lte("created_at", range.to)
        .order("created_at", { ascending: false }).limit(300);
      return (data ?? []).map((r: any) => ({
        ...r,
        return_value: Number(r.quantity || 0) * Number(r.product?.purchase_price || 0),
      })) as any[];
    },
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["sws-transfers", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sws-deposits", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sws-returns", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sws-returns-list", salesmanId] });
  };

  useEffect(() => {
    if (!salesmanId) return;
    const ch = supabase.channel(`sws-${salesmanId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_transfers", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_cash_deposits", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_stock_returns", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesmanId]);

  const totals = useMemo(() => {
    const t = (transfersQ.data ?? []).reduce((s: number, r: any) => s + Number(r.total_value || 0), 0);
    const d = (depositsQ.data ?? []).filter((r: any) => r.status === "approved").reduce((s: number, r: any) => s + Number(r.amount || 0), 0);
    const rv = (returnsQ.data ?? []).reduce((s: number, r: any) => s + Number(r.return_value || 0), 0);
    return { transfer: t, deposit: d, return: rv, due: t - d - rv };
  }, [transfersQ.data, depositsQ.data, returnsQ.data]);

  const isAnyLoading = transfersQ.isLoading || depositsQ.isLoading || returnsQ.isLoading;

  const denySalesman = () => toast.error("Only Admin can perform this action");

  if (!user) {
    return <div className="px-4 py-10 text-center text-sm text-muted-foreground">Sign in required.</div>;
  }

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-3 py-3 pb-24">
      {/* Filter bar */}
      <Card className="p-2">
        <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {(["today", "yesterday", "week", "month", "custom"] as const).map((p) => (
            <button key={p} onClick={() => setPreset(p)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1.5 text-[11px] font-medium capitalize transition",
                preset === p
                  ? "bg-primary text-primary-foreground"
                  : "bg-card text-muted-foreground border border-border hover:text-foreground",
              )}>
              {p === "week" ? "This Week" : p === "month" ? "This Month" : p}
            </button>
          ))}
          {preset === "custom" && (
            <div className="ml-1 flex shrink-0 items-center gap-1.5">
              <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
              <Input type="date" value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} className="h-7 w-[130px] text-[11px]" />
              <span className="text-[11px] text-muted-foreground">→</span>
              <Input type="date" value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} className="h-7 w-[130px] text-[11px]" />
            </div>
          )}
        </div>
      </Card>

      {/* Sticky sub-tabs */}
      <div className="sticky top-[112px] z-10 -mx-1 border-b border-border/60 bg-background/85 px-1 py-1 backdrop-blur">
        <div className="overflow-x-auto scrollbar-none">
          <div className="inline-flex gap-1">
            {([
              ["overview", "📊 Overview"],
              ["transfer", "📦 Transfer"],
              ["deposit", "💰 Cash Deposit"],
              ["return", "🔄 Stock Return"],
              ["ledger", "📒 Ledger"],
            ] as const).map(([k, label]) => (
              <button key={k} onClick={() => setSub(k)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium transition",
                  sub === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:text-foreground border border-border",
                )}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      {sub === "overview" && (
        <WSOverview totals={totals} loading={isAnyLoading} rangeLabel={range.label} />
      )}

      {sub === "transfer" && (
        <WSTransferList
          rows={transfersQ.data ?? []}
          loading={transfersQ.isLoading}
          rangeLabel={range.label}
          onView={setViewTransfer}
        />
      )}

      {sub === "deposit" && (
        <WSDepositList
          rows={depositsQ.data ?? []}
          loading={depositsQ.isLoading}
          rangeLabel={range.label}
          approverMap={approverMap}
          onNew={() => setDepDlg(true)}
          onEdit={denySalesman}
          onApprove={denySalesman}
          onReject={denySalesman}
          onDelete={denySalesman}
          admin={false}
        />
      )}

      {sub === "return" && (
        <WSReturnList
          rows={returnsListQ.data ?? []}
          loading={returnsListQ.isLoading}
          rangeLabel={range.label}
          onView={setViewReturn}
        />
      )}

      {sub === "ledger" && (
        <WSLedger
          totals={totals}
          transfers={transfersQ.data ?? []}
          deposits={(depositsQ.data ?? []).filter((d: any) => d.status === "approved")}
          returns={returnsQ.data ?? []}
          rangeLabel={range.label}
        />
      )}

      {depDlg && (
        <DepositDialog
          open={depDlg}
          onOpenChange={(v) => { setDepDlg(v); if (!v) invalidateAll(); }}
          cashInHand={Number.MAX_SAFE_INTEGER}
        />
      )}


      {viewTransfer && <TransferViewDialog transfer={viewTransfer} onClose={() => setViewTransfer(null)} />}
      {viewReturn && <ReturnViewDialog row={viewReturn} onClose={() => setViewReturn(null)} />}
    </div>
  );
}
