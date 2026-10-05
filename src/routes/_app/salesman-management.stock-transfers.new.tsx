import { createFileRoute, useNavigate, useSearch } from "@tanstack/react-router";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import {
  ArrowLeft, Plus, Minus, Trash2, Search, Save, Send, AlertTriangle, Package,
  ShoppingCart, ChevronUp, X, ChevronDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const searchSchema = z.object({
  id: z.string().optional(),
  duplicate: z.string().optional(),
  salesman: z.string().optional(),
});

export const Route = createFileRoute("/_app/salesman-management/stock-transfers/new")({
  validateSearch: searchSchema,
  component: NewStockTransfer,
});

type Product = {
  id: string; name: string; barcode: string | null; item_code: string | null;
  stock: number; purchase_price: number; price: number; image_url: string | null;
};
type Line = {
  product_id: string;
  name: string;
  barcode: string | null;
  image_url: string | null;
  warehouse_stock: number;
  qty: number;
  purchase_price: number;
  sale_price: number;
};

function NewStockTransfer() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const search = useSearch({ from: "/_app/salesman-management/stock-transfers/new" });

  const editingId = search.id;
  const duplicateFrom = search.duplicate;

  const [salesmanId, setSalesmanId] = useState<string>(search.salesman ?? "");
  const [transferDate, setTransferDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [referenceNo, setReferenceNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [optionalOpen, setOptionalOpen] = useState(false);
  const [lines, setLines] = useState<Line[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [warnOpen, setWarnOpen] = useState<null | "draft" | "send">(null);
  const [transferNo, setTransferNo] = useState<string>("");
  const [searchText, setSearchText] = useState("");
  const [mounted, setMounted] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => setMounted(true), []);

  const { data: salesmen = [] } = useQuery({
    queryKey: ["salesmen-picker"],
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "salesman");
      const ids = (roles ?? []).map((r) => r.user_id);
      if (!ids.length) return [];
      const { data } = await supabase.from("profiles")
        .select("id, full_name, email, salesman_settings").in("id", ids);
      return (data ?? []) as any[];
    },
  });

  // Auto-select salesman when only one exists
  useEffect(() => {
    if (!salesmanId && salesmen.length === 1) setSalesmanId(salesmen[0].id);
  }, [salesmen, salesmanId]);

  const { data: products = [], isLoading: productsLoading } = useQuery({
    queryKey: ["products-transfer-picker"],
    queryFn: async (): Promise<Product[]> => {
      const { data } = await supabase.from("shop_products_safe")
        .select("id, name, barcode, item_code, stock, purchase_price, price, image_url")
        .eq("is_deleted", false)
        .order("name").limit(1000);
      return (data ?? []) as any;
    },
  });

  const salesmanSettings = useMemo(() => {
    const s = salesmen.find((x) => x.id === salesmanId);
    return (s?.salesman_settings ?? {}) as any;
  }, [salesmen, salesmanId]);
  const allowNegative = Boolean(salesmanSettings?.allow_negative_stock_transfer);

  // Load existing draft / duplicate
  useEffect(() => {
    const load = async (id: string, isDup: boolean) => {
      const { data: header } = await supabase.from("stock_transfers").select("*").eq("id", id).maybeSingle();
      if (!header) { toast.error("Transfer not found"); return; }
      const { data: items } = await supabase.from("stock_transfer_items").select("*").eq("transfer_id", id);
      if (!isDup) setTransferNo(header.transfer_no ?? "");
      setSalesmanId(header.salesman_id ?? "");
      setTransferDate(isDup ? new Date().toISOString().slice(0, 10) : (header.transfer_date ?? "").slice(0, 10));
      setReferenceNo(header.reference_no ?? "");
      setRemarks(header.remarks ?? "");
      if (header.reference_no || header.remarks) setOptionalOpen(true);
      setLines((items ?? []).map((it: any) => ({
        product_id: it.product_id,
        name: it.product_name,
        barcode: it.barcode,
        image_url: null,
        warehouse_stock: 0,
        qty: Number(it.qty),
        purchase_price: Number(it.purchase_price || 0),
        sale_price: Number(it.sale_price || 0),
      })));
    };
    if (editingId) load(editingId, false);
    else if (duplicateFrom) load(duplicateFrom, true);
  }, [editingId, duplicateFrom]);

  // Sync warehouse stock + image into loaded lines when products arrive
  useEffect(() => {
    if (!products.length || !lines.length) return;
    setLines((prev) => prev.map((l) => {
      const p = products.find((x) => x.id === l.product_id);
      return p ? { ...l, warehouse_stock: Number(p.stock || 0), image_url: p.image_url ?? l.image_url } : l;
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products.length]);

  const debounced = useDebouncedValue(searchText, 200);
  const trimmed = debounced.trim().toLowerCase();
  const filteredProducts = useMemo(() => {
    if (!trimmed) return products.slice(0, 60);
    return products.filter((p) =>
      p.name.toLowerCase().includes(trimmed) ||
      (p.barcode ?? "").toLowerCase().includes(trimmed) ||
      (p.item_code ?? "").toLowerCase().includes(trimmed),
    ).slice(0, 100);
  }, [products, trimmed]);

  const lineMap = useMemo(() => {
    const m = new Map<string, Line>();
    lines.forEach((l) => m.set(l.product_id, l));
    return m;
  }, [lines]);

  const addOrInc = (p: Product) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product_id === p.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, {
        product_id: p.id, name: p.name, barcode: p.barcode, image_url: p.image_url,
        warehouse_stock: Number(p.stock || 0), qty: 1,
        purchase_price: Number(p.purchase_price || 0), sale_price: Number(p.price || 0),
      }];
    });
  };
  const setQty = (id: string, qty: number) => {
    setLines((prev) => qty <= 0
      ? prev.filter((l) => l.product_id !== id)
      : prev.map((l) => l.product_id === id ? { ...l, qty } : l));
  };
  const setPurchase = (id: string, v: number) =>
    setLines((prev) => prev.map((l) => l.product_id === id ? { ...l, purchase_price: v } : l));
  const removeLine = (id: string) => setLines((prev) => prev.filter((l) => l.product_id !== id));

  const totals = useMemo(() => {
    let qty = 0, val = 0;
    for (const l of lines) {
      qty += l.qty;
      val += l.qty * Number(l.purchase_price || 0);
    }
    return { qty, val, products: lines.length };
  }, [lines]);

  const negativeLines = useMemo(
    () => lines.filter((l) => l.qty > l.warehouse_stock),
    [lines],
  );

  const validate = (): string | null => {
    if (!salesmanId) return "Choose a salesman";
    if (!transferDate) return "Choose a transfer date";
    if (!lines.length) return "Add at least one product";
    for (const l of lines) if (l.qty <= 0) return `Enter quantity for ${l.name}`;
    return null;
  };

  const persist = useMutation({
    mutationFn: async (action: "draft" | "send") => {
      const err = validate();
      if (err) throw new Error(err);
      const items = lines.map((l) => ({
        product_id: l.product_id, product_name: l.name, barcode: l.barcode,
        qty: l.qty, purchase_price: Number(l.purchase_price || 0), sale_price: Number(l.sale_price || 0),
        line_value: l.qty * Number(l.purchase_price || 0),
      }));

      let id = editingId;
      if (!id) {
        const { data: numRes, error: numErr } = await supabase.rpc("next_stock_transfer_no");
        if (numErr) throw numErr;
        const { data: header, error: hErr } = await supabase.from("stock_transfers").insert({
          transfer_no: numRes, transfer_date: transferDate, salesman_id: salesmanId,
          reference_no: referenceNo.trim() || null, remarks: remarks.trim() || null, status: "draft",
          total_products: totals.products, total_qty: totals.qty, total_value: totals.val,
          created_by: user!.id,
        }).select("id").single();
        if (hErr) throw hErr;
        id = header.id;
      } else {
        const { error: uErr } = await supabase.from("stock_transfers").update({
          transfer_date: transferDate, salesman_id: salesmanId,
          reference_no: referenceNo.trim() || null, remarks: remarks.trim() || null,
          total_products: totals.products, total_qty: totals.qty, total_value: totals.val,
        }).eq("id", id);
        if (uErr) throw uErr;
        await supabase.from("stock_transfer_items").delete().eq("transfer_id", id);
      }
      const { error: iErr } = await supabase.from("stock_transfer_items")
        .insert(items.map((it) => ({ ...it, transfer_id: id })));
      if (iErr) throw iErr;
      await supabase.from("stock_transfer_audit").insert({
        transfer_id: id, action: editingId ? "edited" : "created", actor: user!.id,
        meta: { total_qty: totals.qty, total_value: totals.val },
      });
      if (action === "send") {
        const { error: sErr } = await supabase.rpc("send_stock_transfer", { _transfer_id: id });
        if (sErr) throw sErr;
      }
      return id;
    },
    onSuccess: (id, action) => {
      toast.success(action === "send" ? "Transfer sent to salesman" : "Draft saved");
      qc.invalidateQueries({ queryKey: ["stock-transfers-list"] });
      nav({ to: "/salesman-management/stock-transfers/$transferId", params: { transferId: id! } });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to save"),
  });

  const trySave = (action: "draft" | "send") => {
    const err = validate();
    if (err) { toast.error(err); return; }
    if (action === "send" && negativeLines.length) {
      if (!allowNegative) {
        toast.error("Insufficient warehouse stock. Enable 'Allow Negative Stock Transfer' in Salesman Settings.");
        return;
      }
      setWarnOpen("send"); return;
    }
    persist.mutate(action);
  };

  const selectedSalesman = salesmen.find((s) => s.id === salesmanId);

  return (
    <div className="mx-auto flex min-h-[calc(100vh-4rem)] w-full min-w-0 max-w-2xl flex-col overflow-x-hidden">
      {/* Compact sticky header — matches New Sale Entry */}
      <div className="sticky top-0 z-20 w-full min-w-0 border-b border-border/60 bg-background/95 px-3 py-2.5 backdrop-blur-xl sm:px-5">
        <div className="flex min-w-0 items-center gap-2">
          <Button size="icon" variant="ghost" className="h-9 w-9 shrink-0 -ml-1"
            onClick={() => nav({ to: "/salesman-management/stock-transfers" })}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-semibold leading-tight">
              {editingId ? `Edit ${transferNo}` : "New Stock Transfer"}
            </h1>
            <p className="truncate text-[11px] text-muted-foreground">
              {selectedSalesman?.full_name || selectedSalesman?.email || "Choose salesman"} · {new Date(transferDate).toLocaleDateString()}
            </p>
          </div>
          <Button size="sm" variant="outline" className="h-9 shrink-0 gap-1.5" disabled={persist.isPending}
            onClick={() => trySave("draft")}>
            <Save className="h-4 w-4" /><span className="hidden sm:inline">Draft</span>
          </Button>
        </div>
      </div>

      {/* Auto-filled meta chips */}
      <div className="w-full min-w-0 border-b border-border/60 px-3 py-2 sm:px-5">
        <div className="grid min-w-0 grid-cols-2 gap-2">
          <Select value={salesmanId} onValueChange={setSalesmanId}>
            <SelectTrigger className="h-10 min-w-0 rounded-xl text-xs">
              <SelectValue placeholder="Salesman" />
            </SelectTrigger>
            <SelectContent>
              {salesmen.map((s) => (
                <SelectItem key={s.id} value={s.id}>{s.full_name || s.email || s.id.slice(0, 6)}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Input type="date" value={transferDate} onChange={(e) => setTransferDate(e.target.value)}
            className="h-10 min-w-0 rounded-xl text-xs" />
        </div>


        <button type="button" onClick={() => setOptionalOpen((v) => !v)}
          className="mt-2 flex w-full items-center justify-between rounded-lg px-1 py-1 text-[11px] font-medium text-muted-foreground hover:text-foreground">
          <span>Reference &amp; Remarks (optional)</span>
          {optionalOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
        </button>
        {optionalOpen && (
          <div className="mt-1 grid gap-2 sm:grid-cols-2">
            <Input value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="Reference no" className="h-9 rounded-xl text-xs" />
            <Textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} rows={1}
              placeholder="Remarks" className="rounded-xl text-xs" />
          </div>
        )}
      </div>

      {/* Search — identical style to New Sale */}
      <div className="w-full min-w-0 border-b border-border/60 px-3 py-2 sm:px-5">
        <div className="relative w-full min-w-0">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            placeholder="Search products, barcode…"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            className="h-11 w-full rounded-xl pl-9 pr-9 text-base"
            autoComplete="off"
          />
          {searchText && (
            <button type="button" onClick={() => { setSearchText(""); searchRef.current?.focus(); }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted"
              aria-label="Clear">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Product list (scrollable) — same layout as New Sale */}
      <div className="w-full min-w-0 flex-1 overflow-y-auto px-3 py-1 sm:px-5">

        {productsLoading ? (
          <div className="space-y-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/50" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Package className="mb-2 h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">No products found</p>
          </div>
        ) : (
          <div className={cn("space-y-1", lines.length > 0 ? "pb-[140px] md:pb-[120px]" : "pb-4")}>
            {filteredProducts.map((p) => {
              const inCart = lineMap.get(p.id);
              return (
                <ProductPickRow
                  key={p.id}
                  product={p}
                  inCart={inCart}
                  onAdd={() => addOrInc(p)}
                  onSetQty={(q) => setQty(p.id, q)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Global fixed mini-cart footer — rendered outside the product list */}
      {mounted && lines.length > 0 && !cartOpen && createPortal(
        <div
          className="fixed left-0 right-0 bottom-[calc(var(--mobile-bottom-nav-height)+env(safe-area-inset-bottom,0px))] z-[9999] w-full animate-in slide-in-from-bottom-4 fade-in duration-200 md:bottom-0"
        >
          <div className="mx-auto w-full max-w-2xl px-3 pb-2 md:px-0 md:pb-[env(safe-area-inset-bottom)]">
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              className="flex w-full min-w-0 items-center justify-between gap-3 rounded-2xl border border-border/60 bg-gradient-to-r from-primary to-primary-glow px-3 py-3 text-primary-foreground shadow-[var(--shadow-glow)] transition-transform active:scale-[0.99] sm:px-5 md:rounded-none md:border-x-0 md:border-b-0"
            >
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="relative shrink-0">
                  <ShoppingCart className="h-5 w-5" />
                  <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-background px-1 text-[10px] font-bold text-primary">
                    {lines.length}
                  </span>
                </div>
                <div className="min-w-0 text-left leading-tight">
                  <p className="truncate text-[11px] font-medium uppercase tracking-wider opacity-90">
                    {lines.length} item{lines.length !== 1 ? "s" : ""} · Qty {totals.qty}
                  </p>
                  <p className="truncate text-base font-bold">SAR {totals.val.toFixed(2)}</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-1.5 rounded-lg bg-background/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm">
                Review<ChevronUp className="h-3.5 w-3.5" />
              </div>
            </button>
          </div>
        </div>,
        document.body,
      )}




      {/* Review cart drawer */}
      <Drawer open={cartOpen} onOpenChange={setCartOpen}>
        <DrawerContent className="mx-auto max-w-2xl">
          <DrawerHeader className="border-b border-border/60 px-4 py-3">
            <DrawerTitle className="flex items-center gap-2 text-base">
              <ShoppingCart className="h-4 w-4 text-primary" />
              Review transfer
            </DrawerTitle>
          </DrawerHeader>

          <div className="max-h-[55vh] space-y-2 overflow-y-auto px-3 py-3">
            {lines.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <ShoppingCart className="mb-2 h-10 w-10 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">Cart is empty</p>
              </div>
            ) : lines.map((l) => (
              <TransferCartItem key={l.product_id} line={l}
                onQty={(q) => setQty(l.product_id, q)}
                onPurchase={(v) => setPurchase(l.product_id, v)}
                onRemove={() => removeLine(l.product_id)}
              />
            ))}
          </div>

          {/* Sticky bottom: totals + actions */}
          <div className="border-t border-border/60 bg-background/95 px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur-xl">
            <div className="mb-2 grid grid-cols-3 gap-2 text-center">
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Products</p>
                <p className="text-sm font-bold">{totals.products}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Qty</p>
                <p className="text-sm font-bold">{totals.qty}</p>
              </div>
              <div>
                <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total Value</p>
                <p className="text-sm font-bold">SAR {totals.val.toFixed(2)}</p>
              </div>
            </div>
            {negativeLines.length > 0 && (
              <div className="mb-2 flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 flex-shrink-0" />
                <span>{negativeLines.length} line{negativeLines.length === 1 ? "" : "s"} exceed warehouse stock — warehouse will go negative on accept.</span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-11 gap-1.5" disabled={persist.isPending}
                onClick={() => trySave("draft")}>
                <Save className="h-4 w-4" /> Save Draft
              </Button>
              <Button className="h-11 gap-1.5" disabled={persist.isPending}
                onClick={() => trySave("send")}>
                <Send className="h-4 w-4" /> Send to Salesman
              </Button>
            </div>
          </div>
        </DrawerContent>
      </Drawer>

      {/* Soft warning */}
      <AlertDialog open={warnOpen !== null} onOpenChange={(o) => !o && setWarnOpen(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-amber-600" /> Warehouse stock will go negative
            </AlertDialogTitle>
            <AlertDialogDescription>
              {negativeLines.length} product{negativeLines.length === 1 ? "" : "s"} exceed available warehouse stock.
              Continuing will let warehouse stock become negative when the salesman accepts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { const a = warnOpen; setWarnOpen(null); if (a) persist.mutate(a); }}>
              Transfer Anyway
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

const ProductPickRow = memo(function ProductPickRow({
  product, inCart, onAdd, onSetQty,
}: {
  product: Product; inCart: Line | undefined;
  onAdd: () => void; onSetQty: (qty: number) => void;
}) {
  const active = !!inCart;
  const currentQty = inCart?.qty ?? 0;
  const [editing, setEditing] = useState(false);

  function commit(raw: string) {
    const n = Math.max(0, Math.floor(Number(raw) || 0));
    if (n !== currentQty) onSetQty(n);
    setEditing(false);
  }

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => { if (!editing) onAdd(); }}
      onKeyDown={(e) => { if (!editing && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); onAdd(); } }}
      className={cn(
        "flex w-full cursor-pointer select-none touch-manipulation items-center gap-2 rounded-xl border p-2 text-left transition-all active:scale-[0.99]",
        active ? "border-primary/50 bg-primary/[0.04]" : "border-border/60 bg-card hover:border-border",
      )}
    >
      <div className="h-10 w-10 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
        {product.image_url ? (
          <img src={product.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
            <Package className="h-4 w-4" />
          </div>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium leading-tight">{product.name}</p>
        <div className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[11px]">
          <span className="shrink-0 font-semibold text-foreground">SAR {Number(product.purchase_price || 0).toFixed(2)}</span>
          {product.price ? <span className="shrink-0 text-muted-foreground/70">· Sale {Number(product.price).toFixed(0)}</span> : null}
          <span className={cn("truncate text-muted-foreground", Number(product.stock) <= 0 && "text-rose-600")}>
            · Stock {product.stock}
          </span>
        </div>
      </div>

      {active ? (
        editing ? (
          <input
            key={`edit-${currentQty}`}
            autoFocus
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min={0}
            defaultValue={currentQty || ""}
            onFocus={(e) => e.currentTarget.select()}
            onClick={(e) => e.stopPropagation()}
            onPointerDown={(e) => e.stopPropagation()}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") { e.preventDefault(); commit((e.target as HTMLInputElement).value); }
              if (e.key === "Escape") { e.preventDefault(); setEditing(false); }
            }}
            onBlur={(e) => commit(e.currentTarget.value)}
            className="h-9 w-16 rounded-full bg-primary px-2 text-center text-xs font-bold text-primary-foreground shadow-sm outline-none ring-2 ring-primary/40 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
        ) : (
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); setEditing(true); }}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex h-9 min-w-12 items-center justify-center rounded-full bg-primary px-3 text-xs font-bold text-primary-foreground shadow-sm hover:brightness-110"
            aria-label="Edit quantity"
          >
            {currentQty}
          </button>
        )
      ) : (
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-sm">
          <Plus className="h-4 w-4" />
        </div>
      )}
    </div>
  );
});

function TransferCartItem({
  line, onQty, onPurchase, onRemove,
}: {
  line: Line;
  onQty: (q: number) => void;
  onPurchase: (v: number) => void;
  onRemove: () => void;
}) {
  const amount = line.qty * Number(line.purchase_price || 0);
  const negative = line.qty > line.warehouse_stock;
  return (
    <div className={cn(
      "rounded-xl border bg-card shadow-sm",
      negative ? "border-amber-500/40" : "border-primary/30",
    )}>
      <div className="flex items-start gap-2 p-2">
        <div className="h-9 w-9 flex-shrink-0 overflow-hidden rounded-lg bg-muted">
          {line.image_url ? (
            <img src={line.image_url} alt="" className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/50">
              <Package className="h-4 w-4" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium leading-tight">{line.name}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Warehouse{" "}
            <span className={cn("font-medium", negative ? "text-amber-600" : "text-foreground")}>
              {line.warehouse_stock}
            </span>
            {line.barcode ? ` · ${line.barcode}` : ""}
          </p>
        </div>
        <div className="text-right">
          <p className="text-sm font-bold leading-none">{amount.toFixed(2)}</p>
          <p className="text-[10px] text-muted-foreground">SAR</p>
        </div>
        <button type="button" onClick={onRemove}
          className="-mr-0.5 flex h-7 w-7 items-center justify-center rounded-lg text-rose-500 hover:bg-rose-500/10 active:scale-95"
          aria-label="Remove">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex items-center gap-2 border-t border-border/40 bg-muted/20 px-2 py-1.5">
        <div className="flex items-center rounded-lg border border-border bg-background">
          <button type="button" onClick={() => onQty(Math.max(0, line.qty - 1))}
            className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground active:scale-95"
            aria-label="Decrease">
            <Minus className="h-3.5 w-3.5" />
          </button>
          <Input type="number" inputMode="numeric" value={line.qty || ""} placeholder="0"
            onChange={(e) => onQty(Math.max(0, Number(e.target.value) || 0))}
            className="h-8 w-12 border-0 px-0 text-center text-sm font-semibold focus-visible:ring-0" />
          <button type="button" onClick={() => onQty(line.qty + 1)}
            className="flex h-8 w-8 items-center justify-center text-muted-foreground hover:text-foreground active:scale-95"
            aria-label="Increase">
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
        <div className="flex flex-1 items-center gap-1.5">
          <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">SAR</span>
          <Input type="number" step="0.01" inputMode="decimal" value={line.purchase_price || ""} placeholder="0.00"
            onChange={(e) => onPurchase(Number(e.target.value) || 0)}
            className="h-8 flex-1 text-sm" />
        </div>
        {negative && (
          <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
            −{line.qty - line.warehouse_stock}
          </span>
        )}
      </div>
    </div>
  );
}
