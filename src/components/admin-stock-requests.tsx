import { useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  Package, Clock, CheckCircle2, XCircle, User, ChevronRight, Search,
  AlertTriangle, ArrowRightLeft,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { useUserAccess } from "@/hooks/use-user-access";
import { SalesmanStockRequestSection } from "@/components/salesman/stock-request-settings";
import { ModuleSettingsSheet } from "@/components/module-settings-sheet";
import { Settings2 } from "lucide-react";


type Row = {
  id: string;
  salesman_id: string;
  product_id: string;
  requested_qty: number;
  approved_qty: number | null;
  status: string;
  notes: string | null;
  admin_notes: string | null;
  created_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  product?: {
    id: string; name: string; barcode: string | null; item_code: string | null;
    image_url: string | null; stock: number | null;
    purchase_price: number | null; price: number | null;
  } | null;
};

type Group = {
  key: string;
  salesman_id: string;
  salesman_name: string;
  salesman_avatar: string | null;
  created_at: string;
  status: string;
  rows: Row[];
  total_products: number;
  total_qty: number;
  notes: string | null;
  reviewed_by_name?: string | null;
  reviewed_at?: string | null;
};

const STATUS: Record<string, { label: string; cls: string; Icon: any }> = {
  pending:  { label: "Pending",  cls: "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300", Icon: Clock },
  approved: { label: "Approved", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300", Icon: CheckCircle2 },
  rejected: { label: "Rejected", cls: "border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300", Icon: XCircle },
  mixed:    { label: "Mixed",    cls: "border-slate-500/40 bg-slate-500/10 text-slate-700 dark:text-slate-300", Icon: Package },
};

export function AdminStockRequests({ embedded = false }: { embedded?: boolean } = {}) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { isAdmin } = useUserAccess();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [q, setQ] = useState("");
  const [tab, setTab] = useState("pending");
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [adminNote, setAdminNote] = useState("");
  const [approvedQty, setApprovedQty] = useState<Record<string, number>>({});

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["admin-stock-requests"],
    queryFn: async (): Promise<Row[]> => {
      const { data } = await supabase
        .from("salesman_stock_requests")
        .select("id, salesman_id, product_id, requested_qty, approved_qty, status, notes, admin_notes, created_at, reviewed_at, reviewed_by, product:shop_products(id, name, barcode, item_code, image_url, stock, purchase_price, price)")
        .order("created_at", { ascending: false })
        .limit(500);
      return (data ?? []) as any;
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel("admin-stock-requests-live")
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_stock_requests" }, () => {
        qc.invalidateQueries({ queryKey: ["admin-stock-requests"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  const profileIds = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => { s.add(r.salesman_id); if (r.reviewed_by) s.add(r.reviewed_by); });
    return Array.from(s);
  }, [rows]);
  const { data: profileMap = {} } = useQuery({
    queryKey: ["admin-stock-requests-profiles", profileIds.join(",")],
    enabled: profileIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, full_name, email, avatar_url").in("id", profileIds);
      const map: Record<string, { name: string; avatar: string | null }> = {};
      (data ?? []).forEach((p: any) => {
        map[p.id] = { name: p.full_name || p.email || "Salesman", avatar: p.avatar_url ?? null };
      });
      return map;
    },
  });

  // Salesman-side current stock lookup for products in view
  const salesmanProductPairs = useMemo(() => {
    const s = new Set<string>();
    rows.forEach((r) => { s.add(`${r.salesman_id}::${r.product_id}`); });
    return Array.from(s);
  }, [rows]);
  const { data: salesmanStockMap = {} } = useQuery({
    queryKey: ["admin-stock-requests-salesman-stock", salesmanProductPairs.length],
    enabled: rows.length > 0,
    queryFn: async () => {
      const salesmanIds = Array.from(new Set(rows.map((r) => r.salesman_id)));
      const productIds = Array.from(new Set(rows.map((r) => r.product_id)));
      const { data } = await supabase.from("salesman_stock")
        .select("salesman_id, product_id, quantity")
        .in("salesman_id", salesmanIds).in("product_id", productIds);
      const m: Record<string, number> = {};
      (data ?? []).forEach((s: any) => { m[`${s.salesman_id}::${s.product_id}`] = Number(s.quantity || 0); });
      return m;
    },
  });

  const groups: Group[] = useMemo(() => {
    const map = new Map<string, Group>();
    for (const r of rows) {
      const key = `${r.salesman_id}::${r.created_at}`;
      let g = map.get(key);
      if (!g) {
        const p = profileMap[r.salesman_id];
        g = {
          key,
          salesman_id: r.salesman_id,
          salesman_name: p?.name || "Salesman",
          salesman_avatar: p?.avatar ?? null,
          created_at: r.created_at,
          status: "pending",
          rows: [],
          total_products: 0,
          total_qty: 0,
          notes: r.notes,
          reviewed_by_name: r.reviewed_by ? profileMap[r.reviewed_by]?.name ?? null : null,
          reviewed_at: r.reviewed_at,
        };
        map.set(key, g);
      }
      g.rows.push(r);
      g.total_products += 1;
      g.total_qty += Number(r.requested_qty || 0);
      if (!g.notes && r.notes) g.notes = r.notes;
      if (r.reviewed_by && !g.reviewed_by_name) g.reviewed_by_name = profileMap[r.reviewed_by]?.name ?? null;
      if (r.reviewed_at && !g.reviewed_at) g.reviewed_at = r.reviewed_at;
    }
    for (const g of map.values()) {
      const statuses = new Set(g.rows.map((r) => r.status));
      if (statuses.size === 1) g.status = [...statuses][0];
      else if (statuses.has("pending")) g.status = "pending";
      else g.status = "mixed";
    }
    return [...map.values()].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  }, [rows, profileMap]);

  const filtered = useMemo(() => {
    let list = groups;
    if (tab !== "all") list = list.filter((g) => g.status === tab);
    const n = q.trim().toLowerCase();
    if (n) list = list.filter((g) =>
      g.salesman_name.toLowerCase().includes(n) ||
      g.rows.some((r) => (r.product?.name || "").toLowerCase().includes(n))
    );
    return list;
  }, [groups, q, tab]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: groups.length, pending: 0, approved: 0, rejected: 0, mixed: 0 };
    for (const g of groups) c[g.status] = (c[g.status] ?? 0) + 1;
    return c;
  }, [groups]);

  const openGroup = useMemo(() => groups.find((g) => g.key === openKey) ?? null, [groups, openKey]);

  // Initialize approved-qty editors when a request is opened
  useEffect(() => {
    if (!openGroup) return;
    const init: Record<string, number> = {};
    openGroup.rows.forEach((r) => {
      init[r.id] = r.status === "pending"
        ? Math.min(Number(r.requested_qty || 0), Math.max(0, Number(r.product?.stock ?? 0)))
        : Number(r.approved_qty ?? r.requested_qty ?? 0);
      // If warehouse has enough stock, default to full requested qty
      if (Number(r.product?.stock ?? 0) >= Number(r.requested_qty || 0)) init[r.id] = Number(r.requested_qty || 0);
    });
    setApprovedQty(init);
  }, [openKey, openGroup]);

  // Notify salesman helper
  async function notifySalesman(salesmanId: string, kind: "approved" | "rejected", meta: { count: number; note?: string | null }) {
    try {
      const isApproved = kind === "approved";
      const { data: inserted } = await supabase.from("salesman_notifications").insert({
        user_id: salesmanId,
        title: isApproved ? "Stock Request Approved" : "Stock Request Rejected",
        message: isApproved
          ? `Your stock request (${meta.count} product${meta.count > 1 ? "s" : ""}) has been approved.${meta.note ? ` Note: ${meta.note}` : ""}`
          : `Your stock request has been rejected.${meta.note ? ` Reason: ${meta.note}` : ""}`,
        type: "important",
        priority: isApproved ? "normal" : "high",
        ack_required: false,
        status: "sent",
        created_by: user?.id ?? null,
      } as any).select("id");
      if (inserted && inserted.length) {
        try {
          await fetch("/api/public/send-salesman-push", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ notificationIds: inserted.map((r: any) => r.id) }),
          });
        } catch { /* non-blocking */ }
      }
    } catch { /* non-blocking */ }
  }

  const decide = useMutation({
    mutationFn: async ({ group, decision }: { group: Group; decision: "approved" | "rejected" }) => {
      const pending = group.rows.filter((r) => r.status === "pending");
      if (pending.length === 0) return { decision, transferId: null as string | null, count: 0 };

      if (decision === "rejected") {
        const ids = pending.map((r) => r.id);
        const { error } = await supabase.from("salesman_stock_requests").update({
          status: "rejected",
          reviewed_at: new Date().toISOString(),
          reviewed_by: user?.id ?? null,
          admin_notes: adminNote.trim() || null,
        }).in("id", ids);
        if (error) throw error;
        return { decision, transferId: null, count: ids.length };
      }

      // ===== APPROVE — reuse existing Stock Transfer flow =====
      // Build lines using edited approved qty (default = requested).
      const lines = pending
        .map((r) => {
          const qty = Math.max(0, Number(approvedQty[r.id] ?? r.requested_qty ?? 0));
          return { req: r, qty };
        })
        .filter((l) => l.qty > 0);

      if (!lines.length) throw new Error("Set at least one approved quantity greater than zero.");

      // Stock validation: never create negative stock
      const insufficient = lines.filter((l) => l.qty > Number(l.req.product?.stock ?? 0));
      if (insufficient.length) {
        throw new Error(
          `Insufficient warehouse stock for ${insufficient.length} product${insufficient.length > 1 ? "s" : ""}. Reduce approved qty to available stock.`,
        );
      }

      const totalQty = lines.reduce((s, l) => s + l.qty, 0);
      const totalValue = lines.reduce((s, l) => s + l.qty * Number(l.req.product?.purchase_price || 0), 0);

      const { data: numRes, error: numErr } = await supabase.rpc("next_stock_transfer_no");
      if (numErr) throw numErr;

      const { data: header, error: hErr } = await supabase.from("stock_transfers").insert({
        transfer_no: numRes,
        transfer_date: new Date().toISOString().slice(0, 10),
        salesman_id: group.salesman_id,
        reference_no: `Request Approval`,
        remarks: (adminNote.trim() || group.notes || null) ? `[Stock Request Approval] ${adminNote.trim() || group.notes || ""}`.trim() : "[Stock Request Approval]",
        status: "draft",
        total_products: lines.length,
        total_qty: totalQty,
        total_value: totalValue,
        created_by: user?.id,
      } as any).select("id").single();
      if (hErr) throw hErr;

      const items = lines.map((l) => ({
        transfer_id: header.id,
        product_id: l.req.product_id,
        product_name: l.req.product?.name || "—",
        barcode: l.req.product?.barcode ?? null,
        qty: l.qty,
        purchase_price: Number(l.req.product?.purchase_price || 0),
        sale_price: Number(l.req.product?.price || 0),
        line_value: l.qty * Number(l.req.product?.purchase_price || 0),
      }));
      const { error: iErr } = await supabase.from("stock_transfer_items").insert(items);
      if (iErr) throw iErr;

      await supabase.from("stock_transfer_audit").insert({
        transfer_id: header.id,
        action: "created",
        actor: user?.id,
        meta: { source: "stock_request_approval", total_qty: totalQty, total_value: totalValue } as any,
      } as any);

      // Send transfer using existing RPC (same as manual Send)
      const { error: sErr } = await supabase.rpc("send_stock_transfer", { _transfer_id: header.id });
      if (sErr) throw sErr;

      // Mark the requests approved with the final approved qty
      for (const l of lines) {
        await supabase.from("salesman_stock_requests").update({
          status: "approved",
          reviewed_at: new Date().toISOString(),
          reviewed_by: user?.id ?? null,
          approved_qty: l.qty,
          admin_notes: adminNote.trim() || null,
        }).eq("id", l.req.id);
      }

      return { decision, transferId: header.id as string, count: lines.length };
    },
    onSuccess: async (res, { group }) => {
      if (res.count === 0) { toast.error("Nothing to update"); return; }
      if (res.decision === "approved") {
        toast.success("Request approved — stock transfer created & sent");
        await notifySalesman(group.salesman_id, "approved", { count: res.count, note: adminNote.trim() || null });
        qc.invalidateQueries({ queryKey: ["stock-transfers-list"] });
      } else {
        toast.success("Request rejected");
        await notifySalesman(group.salesman_id, "rejected", { count: res.count, note: adminNote.trim() || null });
      }
      qc.invalidateQueries({ queryKey: ["admin-stock-requests"] });
      setOpenKey(null);
      setAdminNote("");
      if (res.decision === "approved" && res.transferId) {
        toast("View created transfer?", {
          action: {
            label: "Open",
            onClick: () => nav({ to: "/salesman-management/stock-transfers/$transferId", params: { transferId: res.transferId! } }),
          },
        });
      }
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to update"),
  });

  return (
    <div className={embedded ? "space-y-4" : "mx-auto max-w-5xl space-y-4 px-4 py-4"}>
      {isAdmin && <>
        <div className="flex justify-end"><Button variant="outline" size="icon" aria-label="Salesman Stock Request settings" title="Salesman Stock Request settings" onClick={() => setSettingsOpen(true)}><Settings2 className="h-4 w-4" /></Button></div>
        <ModuleSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} title="Salesman Stock Request settings"><SalesmanStockRequestSection /></ModuleSettingsSheet>
      </>}
      <Card className="border-border/60 p-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search salesman or product…" className="h-9 pl-8" />
        </div>
      </Card>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="w-full overflow-x-auto">
          <TabsTrigger value="pending">Pending ({counts.pending ?? 0})</TabsTrigger>
          <TabsTrigger value="approved">Approved ({counts.approved ?? 0})</TabsTrigger>
          <TabsTrigger value="rejected">Rejected ({counts.rejected ?? 0})</TabsTrigger>
          <TabsTrigger value="all">All ({counts.all ?? 0})</TabsTrigger>
        </TabsList>
      </Tabs>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-20 animate-pulse bg-muted/40" />)}</div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed p-10 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10">
            <Package className="h-7 w-7 text-primary" />
          </div>
          <h3 className="mt-3 text-sm font-semibold">No stock requests</h3>
          <p className="mt-1 text-xs text-muted-foreground">New requests from salesmen will appear here in real-time.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((g) => {
            const s = STATUS[g.status] ?? STATUS.pending;
            const Icon = s.Icon;
            const initials = (g.salesman_name || "S").split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase();
            return (
              <Card
                key={g.key}
                className="cursor-pointer border-border/60 p-3 transition-colors hover:border-primary/40 hover:bg-muted/30"
                onClick={() => { setOpenKey(g.key); setAdminNote(""); }}
              >
                <div className="flex items-start gap-3">
                  <Avatar className="h-10 w-10 flex-none">
                    {g.salesman_avatar ? <AvatarImage src={g.salesman_avatar} alt={g.salesman_name} /> : null}
                    <AvatarFallback className="bg-primary/10 text-primary text-[11px] font-semibold">{initials}</AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-muted-foreground" /> {g.salesman_name}
                        </p>
                        <p className="text-[11px] text-muted-foreground">
                          #{g.key.slice(-6)} · {new Date(g.created_at).toLocaleString()}
                        </p>
                      </div>
                      <Badge variant="outline" className={`gap-1 ${s.cls}`}>
                        <Icon className="h-3 w-3" />{s.label}
                      </Badge>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>{g.total_products} products · {g.total_qty} units</span>
                      <span className="text-primary">Review</span>
                    </div>
                    {g.status === "approved" && g.reviewed_by_name && (
                      <p className="mt-1 text-[10.5px] text-emerald-700 dark:text-emerald-300">
                        Approved by {g.reviewed_by_name}
                        {g.reviewed_at ? ` · ${new Date(g.reviewed_at).toLocaleString()}` : ""}
                      </p>
                    )}
                  </div>
                  <ChevronRight className="mt-1 h-4 w-4 flex-none text-muted-foreground" />
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Dialog open={!!openGroup} onOpenChange={(o) => { if (!o) { setOpenKey(null); setAdminNote(""); } }}>
        <DialogContent className="max-w-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <ArrowRightLeft className="h-4 w-4" /> Stock Request
            </DialogTitle>
          </DialogHeader>
          {openGroup && (
            <div className="space-y-3">
              <div className="rounded-xl border border-border/60 p-3">
                <div className="flex items-center gap-3">
                  <Avatar className="h-10 w-10">
                    {openGroup.salesman_avatar ? <AvatarImage src={openGroup.salesman_avatar} /> : null}
                    <AvatarFallback className="bg-primary/10 text-primary text-[11px] font-semibold">
                      {(openGroup.salesman_name || "S").split(" ").map((x) => x[0]).slice(0, 2).join("").toUpperCase()}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <p className="text-sm font-semibold">{openGroup.salesman_name}</p>
                    <p className="text-[11px] text-muted-foreground">
                      #{openGroup.key.slice(-6)} · {new Date(openGroup.created_at).toLocaleString()} · {openGroup.total_products} products · {openGroup.total_qty} units
                    </p>
                  </div>
                </div>
                {openGroup.notes && (
                  <p className="mt-2 text-[12px] text-muted-foreground italic">Note: {openGroup.notes}</p>
                )}
              </div>

              <div className="max-h-80 space-y-2 overflow-y-auto pr-1">
                {openGroup.rows.map((r) => {
                  const whStock = Number(r.product?.stock ?? 0);
                  const smStock = salesmanStockMap[`${r.salesman_id}::${r.product_id}`] ?? 0;
                  const editing = openGroup.status === "pending" && r.status === "pending";
                  const val = editing ? (approvedQty[r.id] ?? r.requested_qty) : (r.approved_qty ?? r.requested_qty);
                  const insufficient = editing && Number(val) > whStock;
                  return (
                    <div key={r.id} className="flex items-start gap-3 rounded-lg border border-border/60 p-2.5">
                      {r.product?.image_url ? (
                        <img src={r.product.image_url} alt="" className="h-12 w-12 flex-none rounded-lg object-cover" />
                      ) : (
                        <div className="flex h-12 w-12 flex-none items-center justify-center rounded-lg bg-muted"><Package className="h-5 w-5 text-muted-foreground" /></div>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{r.product?.name || "—"}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {r.product?.item_code ? `SKU ${r.product.item_code}` : (r.product?.barcode ? `Barcode ${r.product.barcode}` : "—")}
                        </p>
                        <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[10.5px]">
                          <span className={whStock <= 0 ? "text-rose-600" : "text-muted-foreground"}>WH stock: {whStock}</span>
                          <span className="text-muted-foreground">Salesman stock: {smStock}</span>
                        </div>
                        {r.admin_notes && <p className="mt-0.5 text-[11px] italic text-muted-foreground">Admin: {r.admin_notes}</p>}
                      </div>
                      <div className="w-24 text-right">
                        <p className="text-[10px] uppercase tracking-wide text-muted-foreground">Requested</p>
                        <p className="text-sm font-bold">{r.requested_qty}</p>
                        {editing ? (
                          <>
                            <p className="mt-1 text-[10px] uppercase tracking-wide text-muted-foreground">Approve</p>
                            <Input
                              type="number" min={0} max={whStock}
                              value={val}
                              onChange={(e) => setApprovedQty((prev) => ({ ...prev, [r.id]: Math.max(0, Number(e.target.value) || 0) }))}
                              className={cn("h-8 rounded-md text-right text-sm", insufficient && "border-rose-500 text-rose-600")}
                            />
                          </>
                        ) : (
                          <Badge variant="outline" className={`mt-1 gap-1 text-[10px] ${(STATUS[r.status] ?? STATUS.pending).cls}`}>
                            {(STATUS[r.status] ?? STATUS.pending).label}
                          </Badge>
                        )}
                        {insufficient && (
                          <p className="mt-1 flex items-center justify-end gap-0.5 text-[10px] text-rose-600">
                            <AlertTriangle className="h-3 w-3" /> Over stock
                          </p>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {openGroup.status === "pending" && (
                <div>
                  <label className="text-[11px] font-medium text-muted-foreground">Admin notes (optional)</label>
                  <Textarea value={adminNote} onChange={(e) => setAdminNote(e.target.value)} rows={2} placeholder="Reason for rejection or notes…" />
                </div>
              )}

              {openGroup.status === "approved" && openGroup.reviewed_by_name && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/5 p-2 text-[11px] text-emerald-700 dark:text-emerald-300">
                  Approved by {openGroup.reviewed_by_name}
                  {openGroup.reviewed_at ? ` on ${new Date(openGroup.reviewed_at).toLocaleString()}` : ""}
                </div>
              )}
            </div>
          )}
          <DialogFooter className="gap-2 sm:justify-between">
            <Button variant="ghost" onClick={() => setOpenKey(null)}>Close</Button>
            {openGroup && openGroup.status === "pending" && (
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="gap-1.5 border-rose-500/40 text-rose-700 hover:bg-rose-500/10"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ group: openGroup, decision: "rejected" })}
                >
                  <XCircle className="h-4 w-4" /> Reject
                </Button>
                <Button
                  className="gap-1.5"
                  disabled={decide.isPending}
                  onClick={() => decide.mutate({ group: openGroup, decision: "approved" })}
                >
                  <CheckCircle2 className="h-4 w-4" /> Approve &amp; Transfer
                </Button>
              </div>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
