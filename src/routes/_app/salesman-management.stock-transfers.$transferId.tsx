import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, Printer, Copy, XCircle, Send, Pencil, ArrowRightLeft,
  Clock, CheckCircle2, Ban, FileText, User, History,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { SAR_WHOLE, SAR } from "@/lib/format";
import { toast } from "sonner";
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";

export const Route = createFileRoute("/_app/salesman-management/stock-transfers/$transferId")({
  component: StockTransferDetail,
});

const STATUS: Record<string, { label: string; cls: string; Icon: any }> = {
  draft:     { label: "Draft",     cls: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300", Icon: FileText },
  pending:   { label: "Pending Acceptance", cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300", Icon: Clock },
  completed: { label: "Completed", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", Icon: CheckCircle2 },
  rejected:  { label: "Rejected",  cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300", Icon: XCircle },
  cancelled: { label: "Cancelled", cls: "border-zinc-500/40 bg-zinc-500/10 text-zinc-700 dark:text-zinc-300", Icon: Ban },
};

const ACTION_LABEL: Record<string, string> = {
  created: "Draft created", edited: "Edited", sent: "Sent to salesman",
  accepted: "Accepted by salesman", rejected: "Rejected by salesman",
  cancelled: "Cancelled", printed: "Printed", pdf_download: "PDF downloaded",
};

function StockTransferDetail() {
  const { transferId } = Route.useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const [cancelOpen, setCancelOpen] = useState(false);

  const { data, isLoading } = useQuery({
    queryKey: ["stock-transfer", transferId],
    queryFn: async () => {
      const { data: h } = await supabase.from("stock_transfers")
        .select("*, salesman:profiles!stock_transfers_salesman_id_fkey(full_name, email, mobile), creator:profiles!stock_transfers_created_by_fkey(full_name, email)")
        .eq("id", transferId).maybeSingle();
      const { data: items } = await supabase.from("stock_transfer_items")
        .select("*").eq("transfer_id", transferId).order("id");
      const { data: audit } = await supabase.from("stock_transfer_audit")
        .select("*, actor:profiles!stock_transfer_audit_actor_fkey(full_name, email)")
        .eq("transfer_id", transferId).order("created_at", { ascending: true });
      return { header: h, items: items ?? [], audit: audit ?? [] } as any;
    },
    refetchOnMount: "always",
  });

  const header = data?.header;
  const items = data?.items ?? [];
  const audit = data?.audit ?? [];

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("send_stock_transfer", { _transfer_id: transferId });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Sent to salesman"); qc.invalidateQueries({ queryKey: ["stock-transfer", transferId] }); qc.invalidateQueries({ queryKey: ["stock-transfers-list"] }); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const cancel = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc("cancel_stock_transfer", { _transfer_id: transferId });
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Transfer cancelled"); qc.invalidateQueries({ queryKey: ["stock-transfer", transferId] }); qc.invalidateQueries({ queryKey: ["stock-transfers-list"] }); setCancelOpen(false); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  const doPrint = async () => {
    await supabase.from("stock_transfer_audit").insert({ transfer_id: transferId, action: "printed", actor: user?.id });
    qc.invalidateQueries({ queryKey: ["stock-transfer", transferId] });
    window.print();
  };

  const s = header ? (STATUS[header.status] ?? STATUS.draft) : STATUS.draft;
  const StatusIcon = s.Icon;

  const timeline = useMemo(() => {
    const map: Record<string, any> = {};
    for (const a of audit) if (!map[a.action]) map[a.action] = a;
    const order = ["created", "sent", "accepted", "rejected", "cancelled"];
    return order.filter((k) => map[k]).map((k) => ({ action: k, at: map[k].created_at, actor: map[k].actor }));
  }, [audit]);

  if (isLoading) {
    return <div className="p-6"><Card className="h-40 animate-pulse bg-muted/40" /></div>;
  }
  if (!header) {
    return (
      <div className="p-8 text-center">
        <p className="text-sm text-muted-foreground">Transfer not found.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => nav({ to: "/salesman-management/stock-transfers" })}>Back</Button>
      </div>
    );
  }

  const canEdit = header.status === "draft";
  const canSend = header.status === "draft";
  const canCancel = header.status === "draft" || header.status === "pending";

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-4 print:max-w-none print:px-0">
      {/* Sticky action bar */}
      <div className="sticky top-0 z-20 -mx-4 border-b border-border/60 bg-background/95 px-4 py-2 backdrop-blur-xl print:hidden">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost" className="h-8 w-8" onClick={() => nav({ to: "/salesman-management/stock-transfers" })}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div>
              <h1 className="text-base font-semibold">{header.transfer_no}</h1>
              <p className="text-[11px] text-muted-foreground">Stock Transfer Invoice</p>
            </div>
          </div>
          <div className="flex flex-wrap justify-end gap-1.5">
            {canEdit && (
              <Button size="sm" variant="outline" className="gap-1.5" onClick={() => nav({ to: "/salesman-management/stock-transfers/new", search: { id: transferId } })}>
                <Pencil className="h-3.5 w-3.5" /> Edit
              </Button>
            )}
            {canSend && (
              <Button size="sm" className="gap-1.5" disabled={send.isPending} onClick={() => send.mutate()}>
                <Send className="h-3.5 w-3.5" /> Send
              </Button>
            )}
            <Button size="sm" variant="outline" className="gap-1.5" onClick={doPrint}>
              <Printer className="h-3.5 w-3.5" /> Print
            </Button>
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => nav({ to: "/salesman-management/stock-transfers/new", search: { duplicate: transferId } })}>
              <Copy className="h-3.5 w-3.5" /> Duplicate
            </Button>
            {canCancel && (
              <Button size="sm" variant="outline" className="gap-1.5 text-rose-600 hover:text-rose-700" onClick={() => setCancelOpen(true)}>
                <XCircle className="h-3.5 w-3.5" /> Cancel
              </Button>
            )}
          </div>
        </div>
      </div>

      {/* Invoice header */}
      <Card className="border-border/60 p-5 print:border-black">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <ArrowRightLeft className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold">Stock Transfer</h2>
                <p className="text-[11px] text-muted-foreground">Warehouse → Salesman</p>
              </div>
            </div>
          </div>
          <Badge variant="outline" className={`gap-1 ${s.cls}`}>
            <StatusIcon className="h-3.5 w-3.5" /> {s.label}
          </Badge>
        </div>

        <Separator className="my-4" />

        <div className="grid gap-3 sm:grid-cols-2">
          <InfoRow label="Transfer No" value={header.transfer_no} />
          <InfoRow label="Transfer Date" value={new Date(header.transfer_date).toLocaleDateString()} />
          <InfoRow label="Salesman" value={header.salesman?.full_name || header.salesman?.email || "—"} icon={User} />
          <InfoRow label="Salesman Mobile" value={header.salesman?.mobile || "—"} />
          <InfoRow label="Reference No" value={header.reference_no || "—"} />
          <InfoRow label="Created By" value={header.creator?.full_name || header.creator?.email || "—"} />
        </div>
        {header.remarks && (
          <div className="mt-3 rounded-lg bg-muted/40 p-3 text-xs">
            <p className="font-medium text-muted-foreground">Remarks</p>
            <p className="mt-0.5 whitespace-pre-wrap">{header.remarks}</p>
          </div>
        )}
      </Card>

      {/* Products */}
      <Card className="border-border/60 p-4 print:border-black">
        <h3 className="mb-3 text-sm font-semibold">Products ({items.length})</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="border-b text-left text-muted-foreground">
              <tr>
                <th className="pb-2 pr-2 font-medium">Product</th>
                <th className="pb-2 pr-2 text-right font-medium">Qty</th>
                <th className="pb-2 pr-2 text-right font-medium">Purchase</th>
                <th className="pb-2 pr-2 text-right font-medium">Sale</th>
                <th className="pb-2 text-right font-medium">Value</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it: any) => (
                <tr key={it.id} className="border-b border-border/50">
                  <td className="py-2 pr-2">
                    <p className="font-medium">{it.product_name}</p>
                    {it.barcode && <p className="text-[10px] text-muted-foreground">{it.barcode}</p>}
                  </td>
                  <td className="py-2 pr-2 text-right font-semibold">{Number(it.qty)}</td>
                  <td className="py-2 pr-2 text-right">{SAR(it.purchase_price)}</td>
                  <td className="py-2 pr-2 text-right">{SAR(it.sale_price)}</td>
                  <td className="py-2 text-right font-semibold">{SAR_WHOLE(it.line_value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex justify-end">
          <div className="w-full max-w-xs space-y-1.5 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Total Products</span><span className="font-semibold">{header.total_products}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Total Qty</span><span className="font-semibold">{Number(header.total_qty)}</span></div>
            <Separator />
            <div className="flex justify-between text-base"><span className="font-semibold">Total Value</span><span className="font-bold">{SAR_WHOLE(header.total_value)}</span></div>
          </div>
        </div>
      </Card>

      {/* Timeline */}
      <Card className="border-border/60 p-4 print:hidden">
        <h3 className="mb-3 flex items-center gap-1.5 text-sm font-semibold"><History className="h-4 w-4" /> Timeline</h3>
        {timeline.length === 0 ? (
          <p className="text-xs text-muted-foreground">No history yet.</p>
        ) : (
          <ol className="relative space-y-3 border-l border-border/60 pl-4">
            {timeline.map((t) => (
              <li key={t.action} className="relative">
                <span className="absolute -left-[21px] top-1 flex h-3 w-3 items-center justify-center rounded-full bg-primary" />
                <p className="text-sm font-medium">{ACTION_LABEL[t.action] || t.action}</p>
                <p className="text-[11px] text-muted-foreground">
                  {t.actor?.full_name || t.actor?.email || "System"} · {new Date(t.at).toLocaleString()}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Card>

      {/* Audit log */}
      <Card className="border-border/60 p-4 print:hidden">
        <h3 className="mb-2 text-sm font-semibold">Audit Log</h3>
        {audit.length === 0 ? (
          <p className="text-xs text-muted-foreground">No actions recorded.</p>
        ) : (
          <div className="space-y-1.5 text-xs">
            {audit.map((a: any) => (
              <div key={a.id} className="flex items-center justify-between border-b border-border/40 pb-1.5">
                <div>
                  <span className="font-medium">{ACTION_LABEL[a.action] || a.action}</span>
                  <span className="ml-2 text-muted-foreground">{a.actor?.full_name || a.actor?.email || "System"}</span>
                  {a.reason && <span className="ml-2 italic text-muted-foreground">· {a.reason}</span>}
                </div>
                <span className="text-muted-foreground">{new Date(a.created_at).toLocaleString()}</span>
              </div>
            ))}
          </div>
        )}
      </Card>

      <AlertDialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this transfer?</AlertDialogTitle>
            <AlertDialogDescription>The transfer will be marked cancelled and no stock movement will happen.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep</AlertDialogCancel>
            <AlertDialogAction onClick={() => cancel.mutate()}>Cancel Transfer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function InfoRow({ label, value, icon: Icon }: { label: string; value: string; icon?: any }) {
  return (
    <div className="rounded-lg bg-muted/30 p-2.5">
      <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 flex items-center gap-1.5 text-sm font-medium">
        {Icon && <Icon className="h-3.5 w-3.5 text-muted-foreground" />}{value}
      </p>
    </div>
  );
}
