import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowDownToLine, Clock, CheckCircle2, XCircle, ArrowRightLeft, PackageOpen,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/pending-transfers")({
  component: SalesmanPendingTransfers,
});

type TransferRow = {
  id: string; transfer_no: string; transfer_date: string; status: string;
  total_products: number; total_qty: number; total_value: number;
  reference_no: string | null; remarks: string | null;
  created_at: string; accepted_at: string | null;
};

function SalesmanPendingTransfers() {
  const { user } = useAuth();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [acceptId, setAcceptId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const qc = useQueryClient();

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["salesman-transfers", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<TransferRow[]> => {
      const { data } = await supabase.from("stock_transfers")
        .select("id, transfer_no, transfer_date, status, total_products, total_qty, total_value, reference_no, remarks, created_at, accepted_at")
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      return (data ?? []) as any;
    },
  });

  const pending = useMemo(() => rows.filter((r) => r.status === "pending"), [rows]);
  const history = useMemo(() => rows.filter((r) => r.status !== "pending"), [rows]);

  const accept = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("accept_stock_transfer", { _transfer_id: id });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Transfer accepted. Stock added to your van.");
      qc.invalidateQueries({ queryKey: ["salesman-transfers", user?.id] });
      qc.invalidateQueries({ queryKey: ["salesman-stock", user?.id] });
      qc.invalidateQueries({ queryKey: ["salesman-stock-movements", user?.id] });
      setAcceptId(null); setDetailId(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const reject = useMutation({
    mutationFn: async () => {
      if (!rejectId) return;
      if (!rejectReason.trim()) throw new Error("Please enter a reason");
      const { error } = await supabase.rpc("reject_stock_transfer", { _transfer_id: rejectId, _reason: rejectReason.trim() });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Transfer rejected");
      qc.invalidateQueries({ queryKey: ["salesman-transfers", user?.id] });
      setRejectId(null); setRejectReason(""); setDetailId(null);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">

      <Tabs defaultValue="pending">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="pending">Pending{pending.length ? ` (${pending.length})` : ""}</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
        </TabsList>

        <TabsContent value="pending" className="mt-3 space-y-2">
          {isLoading ? (
            <div className="space-y-2">{Array.from({ length: 3 }).map((_, i) => <Card key={i} className="h-20 animate-pulse bg-muted/40" />)}</div>
          ) : pending.length === 0 ? (
            <EmptyState icon={PackageOpen} text="No pending transfers" />
          ) : pending.map((r) => (
            <TransferCard key={r.id} row={r}
              onView={() => setDetailId(r.id)}
              onAccept={() => setAcceptId(r.id)}
              onReject={() => setRejectId(r.id)}
            />
          ))}
        </TabsContent>

        <TabsContent value="history" className="mt-3 space-y-2">
          {history.length === 0 ? <EmptyState icon={ArrowRightLeft} text="No transfer history" /> :
            history.map((r) => <TransferCard key={r.id} row={r} onView={() => setDetailId(r.id)} />)}
        </TabsContent>
      </Tabs>

      <DetailDialog transferId={detailId} onOpenChange={(v) => !v && setDetailId(null)}
        onAccept={(id) => setAcceptId(id)} onReject={(id) => setRejectId(id)} />

      <AlertDialog open={acceptId !== null} onOpenChange={(v) => !v && setAcceptId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Accept this transfer?</AlertDialogTitle>
            <AlertDialogDescription>
              Warehouse stock will move into your van. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={accept.isPending} onClick={() => acceptId && accept.mutate(acceptId)}>
              Accept & Receive Stock
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={rejectId !== null} onOpenChange={(v) => { if (!v) { setRejectId(null); setRejectReason(""); } }}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>Reject transfer</DialogTitle></DialogHeader>
          <p className="text-xs text-muted-foreground">Please tell your admin why you're rejecting this transfer.</p>
          <Textarea rows={3} value={rejectReason} onChange={(e) => setRejectReason(e.target.value)} placeholder="Reason (required)" />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setRejectId(null); setRejectReason(""); }}>Cancel</Button>
            <Button variant="destructive" disabled={reject.isPending} onClick={() => reject.mutate()}>Reject Transfer</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

const STATUS: Record<string, { label: string; cls: string; Icon: any }> = {
  pending:   { label: "Pending",   cls: "border-amber-500/40 bg-amber-500/10 text-amber-700", Icon: Clock },
  completed: { label: "Accepted",  cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700", Icon: CheckCircle2 },
  rejected:  { label: "Rejected",  cls: "border-rose-500/40 bg-rose-500/10 text-rose-700", Icon: XCircle },
  cancelled: { label: "Cancelled", cls: "border-zinc-500/40 bg-zinc-500/10 text-zinc-700", Icon: XCircle },
  draft:     { label: "Draft",     cls: "border-slate-500/40 bg-slate-500/10 text-slate-700", Icon: Clock },
};

function TransferCard({ row, onView, onAccept, onReject }: {
  row: TransferRow; onView: () => void; onAccept?: () => void; onReject?: () => void;
}) {
  const s = STATUS[row.status] ?? STATUS.pending;
  const Icon = s.Icon;
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-primary/10 text-primary">
          <ArrowRightLeft className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{row.transfer_no}</p>
              <p className="text-[11px] text-muted-foreground">
                {new Date(row.transfer_date).toLocaleDateString()} · {row.total_products} products · {Number(row.total_qty)} units
              </p>
              <p className="mt-0.5 text-[11px] font-semibold">{SAR_WHOLE(row.total_value)}</p>
            </div>
            <Badge variant="outline" className={`gap-1 ${s.cls}`}><Icon className="h-3 w-3" />{s.label}</Badge>
          </div>
          <div className="mt-2 flex flex-wrap justify-end gap-1.5">
            <Button size="sm" variant="outline" className="h-7 gap-1.5 text-[11px]" onClick={onView}>Details</Button>
            {onReject && <Button size="sm" variant="outline" className="h-7 gap-1.5 text-[11px] text-rose-600" onClick={onReject}>Reject</Button>}
            {onAccept && <Button size="sm" className="h-7 gap-1.5 text-[11px]" onClick={onAccept}><ArrowDownToLine className="h-3 w-3" />Accept</Button>}
          </div>
        </div>
      </div>
    </Card>
  );
}

function DetailDialog({ transferId, onOpenChange, onAccept, onReject }: {
  transferId: string | null; onOpenChange: (v: boolean) => void;
  onAccept: (id: string) => void; onReject: (id: string) => void;
}) {
  const { data } = useQuery({
    queryKey: ["salesman-transfer-detail", transferId],
    enabled: !!transferId,
    queryFn: async () => {
      const { data: h } = await supabase.from("stock_transfers").select("*").eq("id", transferId!).maybeSingle();
      const { data: items } = await supabase.from("stock_transfer_items").select("*").eq("transfer_id", transferId!).order("id");
      return { header: h, items: items ?? [] } as any;
    },
  });
  const header = data?.header;
  const items = data?.items ?? [];
  const open = transferId !== null;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{header?.transfer_no || "Transfer"}</DialogTitle></DialogHeader>
        {header && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div className="rounded bg-muted/40 p-2"><p className="text-muted-foreground">Date</p><p className="font-medium">{new Date(header.transfer_date).toLocaleDateString()}</p></div>
              <div className="rounded bg-muted/40 p-2"><p className="text-muted-foreground">Reference</p><p className="font-medium">{header.reference_no || "—"}</p></div>
              <div className="rounded bg-muted/40 p-2"><p className="text-muted-foreground">Products</p><p className="font-medium">{header.total_products}</p></div>
              <div className="rounded bg-muted/40 p-2"><p className="text-muted-foreground">Total Value</p><p className="font-medium">{SAR_WHOLE(header.total_value)}</p></div>
            </div>
            {header.remarks && <div className="rounded bg-muted/30 p-2 text-xs"><p className="text-muted-foreground">Remarks</p><p>{header.remarks}</p></div>}
            <div className="max-h-64 overflow-y-auto rounded border">
              <table className="w-full text-xs">
                <thead className="border-b bg-muted/40 text-left"><tr><th className="p-2">Product</th><th className="p-2 text-right">Qty</th></tr></thead>
                <tbody>
                  {items.map((it: any) => (
                    <tr key={it.id} className="border-b border-border/40">
                      <td className="p-2">{it.product_name}{it.barcode && <span className="ml-1 text-[10px] text-muted-foreground">· {it.barcode}</span>}</td>
                      <td className="p-2 text-right font-semibold">{Number(it.qty)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
        {header?.status === "pending" && (
          <DialogFooter>
            <Button variant="outline" className="text-rose-600" onClick={() => onReject(header.id)}>Reject</Button>
            <Button onClick={() => onAccept(header.id)}><ArrowDownToLine className="mr-1.5 h-4 w-4" />Accept</Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EmptyState({ icon: Icon, text }: { icon: any; text: string }) {
  return (
    <Card className="border-dashed p-10 text-center">
      <Icon className="mx-auto h-8 w-8 text-muted-foreground/60" />
      <p className="mt-2 text-xs text-muted-foreground">{text}</p>
    </Card>
  );
}
