import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Plus, Search, ArrowRightLeft, ChevronRight, ArrowLeft,
  FileText, Clock, CheckCircle2, XCircle, Ban,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { supabase } from "@/integrations/supabase/client";
import { SAR_WHOLE } from "@/lib/format";


export const Route = createFileRoute("/_app/salesman-management/stock-transfers/")({
  component: StockTransferList,
});

type TransferRow = {
  id: string; transfer_no: string; transfer_date: string; status: string;
  salesman_id: string; total_products: number; total_qty: number; total_value: number;
  created_at: string; accepted_at: string | null;
  salesman?: { full_name: string | null; email: string | null } | null;
};

const STATUS: Record<string, { label: string; cls: string; Icon: any }> = {
  draft:     { label: "Draft",     cls: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300", Icon: FileText },
  pending:   { label: "Pending",   cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300", Icon: Clock },
  completed: { label: "Completed", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", Icon: CheckCircle2 },
  rejected:  { label: "Rejected",  cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300", Icon: XCircle },
  cancelled: { label: "Cancelled", cls: "border-zinc-500/40 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300", Icon: Ban },
};

function StockTransferList() {
  const nav = useNavigate();
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("all");


  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["stock-transfers-list"],
    queryFn: async (): Promise<TransferRow[]> => {
      const { data } = await supabase
        .from("stock_transfers")
        .select("id, transfer_no, transfer_date, status, salesman_id, total_products, total_qty, total_value, created_at, accepted_at, salesman:profiles!stock_transfers_salesman_id_fkey(full_name, email)")
        .order("created_at", { ascending: false })
        .limit(200);
      return (data ?? []) as any;
    },
  });

  const filtered = useMemo(() => {
    let list = rows;
    if (tab !== "all") list = list.filter((r) => r.status === tab);
    const n = q.trim().toLowerCase();
    if (n) list = list.filter((r) =>
      r.transfer_no.toLowerCase().includes(n) ||
      (r.salesman?.full_name || r.salesman?.email || "").toLowerCase().includes(n)
    );
    return list;
  }, [rows, q, tab]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: rows.length, draft: 0, pending: 0, completed: 0, rejected: 0, cancelled: 0 };
    for (const r of rows) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => nav({ to: "/salesman-management" })}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <h1 className="text-lg font-semibold tracking-tight sm:text-xl">Stock Transfers</h1>
            <p className="text-[11px] text-muted-foreground">Warehouse → Salesman transfer invoices</p>
          </div>
        </div>
        <Button size="sm" className="gap-1.5" onClick={() => nav({ to: "/salesman-management/stock-transfers/new" })}>
          <Plus className="h-4 w-4" /> New Transfer
        </Button>
      </div>

      <>
          <Card className="border-border/60 p-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search transfer no or salesman…" className="h-9 pl-8" />
            </div>
          </Card>

          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="w-full overflow-x-auto">
              <TabsTrigger value="all">All ({counts.all ?? 0})</TabsTrigger>
              <TabsTrigger value="draft">Draft ({counts.draft ?? 0})</TabsTrigger>
              <TabsTrigger value="pending">Pending ({counts.pending ?? 0})</TabsTrigger>
              <TabsTrigger value="completed">Completed ({counts.completed ?? 0})</TabsTrigger>
              <TabsTrigger value="rejected">Rejected ({counts.rejected ?? 0})</TabsTrigger>
              <TabsTrigger value="cancelled">Cancelled ({counts.cancelled ?? 0})</TabsTrigger>
            </TabsList>
          </Tabs>

          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 5 }).map((_, i) => <Card key={i} className="h-20 animate-pulse bg-muted/40" />)}</div>
          ) : filtered.length === 0 ? (
            <Card className="border-dashed p-10 text-center">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
                <ArrowRightLeft className="h-7 w-7 text-primary" />
              </div>
              <h3 className="mt-3 text-sm font-semibold">No transfers yet</h3>
              <p className="mt-1 text-xs text-muted-foreground">Create your first transfer invoice to allocate warehouse stock.</p>
              <Button size="sm" className="mt-4 gap-1.5" onClick={() => nav({ to: "/salesman-management/stock-transfers/new" })}>
                <Plus className="h-4 w-4" /> New Transfer
              </Button>
            </Card>
          ) : (
            <div className="space-y-2">
              {filtered.map((r) => {
                const s = STATUS[r.status] ?? STATUS.draft;
                const Icon = s.Icon;
                return (
                  <Link
                    key={r.id}
                    to="/salesman-management/stock-transfers/$transferId"
                    params={{ transferId: r.id }}
                    className="block"
                  >
                    <Card className="border-border/60 p-3 transition-colors hover:border-primary/40 hover:bg-muted/30">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
                          <ArrowRightLeft className="h-5 w-5" />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold">{r.transfer_no}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {r.salesman?.full_name || r.salesman?.email || "—"} · {new Date(r.transfer_date).toLocaleDateString()}
                              </p>
                            </div>
                            <Badge variant="outline" className={`gap-1 ${s.cls}`}>
                              <Icon className="h-3 w-3" />{s.label}
                            </Badge>
                          </div>
                          <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                            <span>{r.total_products} products · {Number(r.total_qty)} units</span>
                            <span className="font-semibold text-foreground">{SAR_WHOLE(r.total_value)}</span>
                          </div>
                        </div>
                        <ChevronRight className="mt-1 h-4 w-4 flex-none text-muted-foreground" />
                      </div>
                    </Card>
                  </Link>
                );
              })}
            </div>
          )}
      </>
    </div>
  );
}

