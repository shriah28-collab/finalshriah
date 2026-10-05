import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Minus, Trash2, Search, ChevronUp, X, Package,
  ShoppingCart, CheckCircle2, ArrowLeft, ImageOff,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman/stock-request")({
  component: SalesmanStockRequestPage,
});

type WholesaleProduct = {
  id: string;
  name: string;
  item_code: string | null;
  barcode: string | null;
  image_url: string | null;
  price: number;
  stock: number;
  min_stock: number;
  category_id: string | null;
};
type CategoryRow = { id: string; name: string };


type Line = {
  product_id: string;
  name: string;
  qty: number;
  price: number;
  image_url: string | null;
  stock: number;
};

function norm(s: string) {
  return (s || "").toString().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}

function SalesmanStockRequestPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const salesmanId = user?.id ?? "";

  const [search, setSearch] = useState("");
  const [catFilter, setCatFilter] = useState<string>("all");
  const [stockFilter, setStockFilter] = useState<"all" | "in" | "low" | "out">("all");
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);

  const debouncedSearch = useDebouncedValue(search, 200);
  const trimmedSearch = debouncedSearch.trim();

  // Admin-controlled OOS visibility
  const { data: showOos = true } = useQuery({
    queryKey: ["app_settings", "salesman_request_show_oos"],
    queryFn: async () => {
      const { data } = await supabase
        .from("app_settings")
        .select("salesman_request_show_oos" as any)
        .eq("id", 1)
        .single();
      const v = (data as any)?.salesman_request_show_oos;
      return v === undefined || v === null ? true : Boolean(v);
    },
  });

  const { data: products = [], isLoading: prodLoading } = useQuery({
    queryKey: ["salesman-request-wholesale-products"],
    queryFn: async (): Promise<WholesaleProduct[]> => {
      const { data } = await supabase
        .from("shop_products_safe")
        .select("id, name, item_code, barcode, image_url, price, stock, min_stock, category_id")
        .eq("is_deleted", false)
        .order("name");
      return (data ?? []) as any;
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["salesman-request-shop-categories"],
    queryFn: async (): Promise<CategoryRow[]> => {
      const { data } = await supabase.from("shop_categories").select("id, name").order("name");
      return (data ?? []) as any;
    },
  });

  // Real-time refresh
  useEffect(() => {
    const channel = supabase
      .channel(`salesman-req-page-shop-products-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "shop_products" }, () => {
        qc.invalidateQueries({ queryKey: ["salesman-request-wholesale-products"] });
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [qc]);

  const catMap = useMemo(() => Object.fromEntries(categories.map((c) => [c.id, c.name])), [categories]);

  const filteredProducts = useMemo(() => {
    const n = norm(trimmedSearch);
    return products.filter((p) => {
      const stk = Number(p.stock || 0);
      if (!showOos && stk <= 0) return false;
      if (catFilter !== "all" && p.category_id !== catFilter) return false;
      if (stockFilter === "in" && stk <= 0) return false;
      if (stockFilter === "out" && stk > 0) return false;
      if (stockFilter === "low") {
        const min = Number(p.min_stock || 0);
        if (!(stk > 0 && min > 0 && stk <= min)) return false;
      }
      if (n) {
        const hay = norm(`${p.name} ${p.item_code ?? ""} ${p.barcode ?? ""}`);
        if (!hay.includes(n)) return false;
      }
      return true;
    });
  }, [products, trimmedSearch, catFilter, stockFilter, showOos]);

  const lineMap = useMemo(() => new Map(lines.map((l) => [l.product_id, l])), [lines]);
  const totalQty = useMemo(() => lines.reduce((a, l) => a + l.qty, 0), [lines]);

  const addOrInc = (p: WholesaleProduct) => {
    setLines((prev) => {
      const idx = prev.findIndex((l) => l.product_id === p.id);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = { ...next[idx], qty: next[idx].qty + 1 };
        return next;
      }
      return [...prev, {
        product_id: p.id,
        name: p.name,
        qty: 1,
        price: Number(p.price) || 0,
        image_url: p.image_url,
        stock: Number(p.stock) || 0,
      }];
    });
  };
  const setQty = (id: string, q: number) => {
    const nq = Math.max(0, Math.floor(q || 0));
    setLines((prev) => {
      if (nq <= 0) return prev.filter((l) => l.product_id !== id);
      return prev.map((l) => l.product_id === id ? { ...l, qty: nq } : l);
    });
  };
  const removeLine = (id: string) => setLines((prev) => prev.filter((l) => l.product_id !== id));
  const clearAll = () => setLines([]);

  const save = useMutation({
    mutationFn: async () => {
      if (lines.length === 0) throw new Error("Add at least one product");
      const rows = lines.map((l) => ({
        salesman_id: salesmanId,
        product_id: l.product_id,
        requested_qty: l.qty,
        notes: notes.trim() || null,
      }));
      const { error } = await supabase.from("salesman_stock_requests").insert(rows);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Stock request submitted");
      qc.invalidateQueries({ queryKey: ["salesman-stock-requests", salesmanId] });
      setLines([]); setNotes(""); setCartOpen(false);
      navigate({ to: "/salesman/stock" });
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <div className="mx-auto flex h-[100dvh] max-h-[100dvh] w-full max-w-2xl flex-col overflow-hidden bg-background">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border/60 px-4 py-3 sm:px-5">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" onClick={() => history.back()}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div>
            <p className="text-base font-semibold sm:text-lg">Stock Request</p>
            <p className="text-[11px] text-muted-foreground">From Wholesale catalogue</p>
          </div>
        </div>
        <Badge variant="outline" className="text-[10px] uppercase tracking-wide">Salesman</Badge>
      </div>

      {/* Filters */}
      <div className="space-y-2 border-b border-border/60 px-4 py-2 sm:px-5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            ref={searchRef}
            placeholder="Search name, SKU, barcode or brand…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-11 rounded-xl pl-9 pr-9 text-base"
            autoComplete="off"
          />
          {search && (
            <button
              type="button"
              onClick={() => { setSearch(""); searchRef.current?.focus(); }}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground hover:bg-muted"
              aria-label="Clear"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Select value={catFilter} onValueChange={setCatFilter}>
            <SelectTrigger className="h-9"><SelectValue placeholder="Category" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={stockFilter} onValueChange={(v) => setStockFilter(v as any)}>
            <SelectTrigger className="h-9"><SelectValue placeholder="Stock" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All stock</SelectItem>
              <SelectItem value="in">In stock</SelectItem>
              <SelectItem value="low">Low stock</SelectItem>
              {showOos && <SelectItem value="out">Out of stock</SelectItem>}
            </SelectContent>
          </Select>
        </div>
        <p className="text-[11px] text-muted-foreground">{filteredProducts.length} product{filteredProducts.length === 1 ? "" : "s"}</p>
      </div>

      {/* Products list */}
      <div className="flex-1 overflow-y-auto px-3 py-1 sm:px-5">
        {prodLoading ? (
          <div className="space-y-1">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/50" />
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-12 text-center">
            <Package className="mb-2 h-10 w-10 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">No products match your filters</p>
          </div>
        ) : (
          <div className={cn("space-y-1", lines.length > 0 ? "pb-16" : "pb-1")}>
            {filteredProducts.map((p) => {
              const inCart = lineMap.get(p.id);
              return (
                <ProductRow
                  key={p.id}
                  product={p}
                  categoryName={p.category_id ? catMap[p.category_id] : undefined}
                  inCartQty={inCart?.qty ?? 0}
                  onAdd={() => addOrInc(p)}
                  onSetQty={(q) => setQty(p.id, q)}
                />
              );
            })}
          </div>
        )}
      </div>

      {/* Mini cart bar */}
      {lines.length > 0 ? (
        <button
          type="button"
          onClick={() => setCartOpen(true)}
          className="flex items-center justify-between gap-3 border-t border-border/60 bg-gradient-to-r from-primary to-primary-glow px-4 py-3 text-primary-foreground shadow-[var(--shadow-glow)] transition-transform active:scale-[0.99] sm:px-5"
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="relative">
              <ShoppingCart className="h-5 w-5" />
              <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-background px-1 text-[10px] font-bold text-primary">
                {lines.length}
              </span>
            </div>
            <div className="min-w-0 text-left leading-tight">
              <p className="text-[11px] font-medium uppercase tracking-wider opacity-90">
                Total Requested Items · {lines.length}
              </p>
              <p className="text-base font-bold">Qty {totalQty}</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 rounded-lg bg-background/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm">
            Review
            <ChevronUp className="h-3.5 w-3.5" />
          </div>
        </button>
      ) : (
        <div className="border-t border-border/60 bg-muted/30 px-4 py-3 text-center text-xs text-muted-foreground sm:px-5">
          Tap a product to add it to your request
        </div>
      )}

      {/* Review drawer */}
      <Drawer open={cartOpen} onOpenChange={setCartOpen}>
        <DrawerContent className="flex h-[92dvh] max-h-[92dvh] flex-col p-0">
          <DrawerHeader className="shrink-0 border-b border-border/50 px-4 pb-2 pt-2 sm:px-5">
            <div className="flex items-center justify-between gap-2">
              <DrawerTitle className="flex items-center gap-2 text-sm">
                <ShoppingCart className="h-4 w-4 text-primary" />
                Stock Request Summary
                <Badge variant="secondary" className="text-[10px]">
                  {lines.length} item{lines.length !== 1 ? "s" : ""}
                </Badge>
              </DrawerTitle>
              {lines.length > 0 && (
                <button
                  type="button"
                  onClick={clearAll}
                  className="rounded-md px-2 py-1 text-[11px] font-medium text-rose-600 hover:bg-rose-500/10"
                >
                  Clear all
                </button>
              )}
            </div>
          </DrawerHeader>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-2 sm:px-5">
            {lines.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-10 text-center">
                <ShoppingCart className="mb-2 h-10 w-10 text-muted-foreground/40" />
                <p className="text-sm text-muted-foreground">No products in request</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {lines.map((l) => (
                  <CartItem
                    key={l.product_id}
                    line={l}
                    onQty={(q) => setQty(l.product_id, q)}
                    onRemove={() => removeLine(l.product_id)}
                  />
                ))}
              </div>
            )}

            {lines.length > 0 && (
              <Textarea
                placeholder="Add notes (optional)"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="mt-3"
              />
            )}
          </div>

          <div className="shrink-0 border-t border-border/60 bg-background px-4 py-3 sm:px-5">
            <div className="mb-2 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Total Requested Qty</p>
                <p className="text-xl font-bold leading-tight tabular-nums">{totalQty}</p>
              </div>
              <div className="text-right text-[10px] leading-tight text-muted-foreground">
                <p>{lines.length} item{lines.length !== 1 ? "s" : ""}</p>
                <p>Expected value {SAR_WHOLE(lines.reduce((a, l) => a + l.qty * l.price, 0))}</p>
              </div>
            </div>
            <Button
              disabled={save.isPending || lines.length === 0}
              onClick={() => save.mutate()}
              className="h-11 w-full gap-1 bg-gradient-to-r from-primary to-primary-glow text-sm font-semibold shadow-md"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{save.isPending ? "Submitting…" : "Submit Stock Request"}</span>
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    </div>
  );
}

function ProductRow({
  product, categoryName, inCartQty, onAdd, onSetQty,
}: {
  product: WholesaleProduct;
  categoryName?: string;
  inCartQty: number;
  onAdd: () => void;
  onSetQty: (q: number) => void;
}) {
  const stk = Number(product.stock || 0);
  const min = Number(product.min_stock || 0);
  const isOut = stk <= 0;
  const isLow = !isOut && min > 0 && stk <= min;
  const selected = inCartQty > 0;
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const editingQtyRef = useRef(false);
  const [qtyDraft, setQtyDraft] = useState<string>(String(inCartQty));
  const [imgErr, setImgErr] = useState(false);

  useEffect(() => {
    if (!editingQtyRef.current) setQtyDraft(String(inCartQty));
  }, [inCartQty]);

  const applyQtyDraft = (raw: string, commit = false) => {
    const cleaned = raw.replace(/[^\d]/g, "");
    if (cleaned === "") {
      setQtyDraft(commit ? "1" : "");
      onSetQty(1);
      return;
    }
    const n = parseInt(cleaned, 10);
    if (!Number.isFinite(n) || n < 1) { setQtyDraft("1"); onSetQty(1); return; }
    setQtyDraft(String(n));
    onSetQty(n);
  };
  const commitQty = (raw: string) => { editingQtyRef.current = false; applyQtyDraft(raw, true); };

  const handleActivate = () => {
    if (isOut) { toast.warning("This product is currently out of stock."); return; }
    onAdd();
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={handleActivate}
      onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); handleActivate(); } }}
      className={cn(
        "relative flex items-center gap-3 rounded-xl border p-2.5 cursor-pointer select-none transition-colors active:scale-[0.995]",
        selected
          ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-sm"
          : "border-border/40 bg-card hover:bg-muted/40",
        isOut && !selected && "opacity-70",
      )}
    >
      <div className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg",
        selected ? "bg-primary/15" : "bg-muted",
      )}>
        {product.image_url && !imgErr ? (
          <img src={product.image_url} alt="" onError={() => setImgErr(true)} className="h-full w-full object-cover" />
        ) : (
          <ImageOff className={cn("h-5 w-5", selected ? "text-primary" : "text-muted-foreground/60")} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn("truncate text-sm font-medium", selected && "text-primary")}>{product.name}</p>
          {isOut ? (
            <Badge variant="outline" className="h-4 shrink-0 rounded-full border-rose-500/40 bg-rose-500/10 px-1.5 text-[9px] leading-none text-rose-700">Out of Stock</Badge>
          ) : isLow ? (
            <Badge variant="outline" className="h-4 shrink-0 rounded-full border-amber-500/40 bg-amber-500/10 px-1.5 text-[9px] leading-none text-amber-700">Low</Badge>
          ) : (
            <Badge variant="outline" className="h-4 shrink-0 rounded-full border-emerald-500/40 bg-emerald-500/10 px-1.5 text-[9px] leading-none text-emerald-700">In Stock</Badge>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {categoryName ? `${categoryName} · ` : ""}
          SAR {Number(product.price).toFixed(2)} · Stock <span className={cn(isOut && "font-medium text-rose-600")}>{stk}</span>
        </p>
      </div>
      {inCartQty > 0 ? (
        <div className="flex items-center gap-1" onPointerDown={(e) => e.stopPropagation()} onClick={(e) => e.stopPropagation()}>
          <button
            type="button" onClick={() => onSetQty(inCartQty - 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-background/80 hover:bg-muted"
            aria-label="Decrease"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <Input
            ref={qtyInputRef}
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min={1}
            step={1}
            value={qtyDraft}
            onChange={(e) => applyQtyDraft(e.target.value)}
            onBlur={(e) => commitQty(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
            onPointerDown={(e) => { e.stopPropagation(); window.requestAnimationFrame(() => qtyInputRef.current?.focus()); }}
            onClick={(e) => { e.stopPropagation(); e.currentTarget.focus(); e.currentTarget.select(); }}
            onFocus={(e) => { editingQtyRef.current = true; e.target.select(); }}
            className="h-8 w-12 px-1 text-center text-sm font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button" onClick={() => onSetQty(inCartQty + 1)}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90"
            aria-label="Increase"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <Button
          type="button" size="sm"
          onClick={(e) => { e.stopPropagation(); handleActivate(); }}
          disabled={isOut}
          className="h-8 gap-1 rounded-lg px-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      )}
    </div>
  );
}

function CartItem({
  line, onQty, onRemove,
}: {
  line: Line;
  onQty: (q: number) => void;
  onRemove: () => void;
}) {
  const [qtyDraft, setQtyDraft] = useState<string>(String(line.qty));
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const editingQtyRef = useRef(false);

  useEffect(() => { if (!editingQtyRef.current) setQtyDraft(String(line.qty)); }, [line.qty]);

  const applyQtyDraft = (raw: string, commit = false) => {
    const cleaned = raw.replace(/[^\d]/g, "");
    if (cleaned === "") { setQtyDraft(commit ? "1" : ""); onQty(1); return; }
    const n = parseInt(cleaned, 10);
    if (!Number.isFinite(n) || n < 1) { setQtyDraft("1"); onQty(1); return; }
    setQtyDraft(String(n));
    onQty(n);
  };
  const commitQty = (raw: string) => { editingQtyRef.current = false; applyQtyDraft(raw, true); };

  return (
    <div className="flex items-start gap-2 rounded-xl border border-border/40 bg-card p-2">
      <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
        {line.image_url
          ? <img src={line.image_url} alt="" className="h-full w-full object-cover" />
          : <Package className="h-4 w-4 text-muted-foreground/60" />}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{line.name}</p>
        <div className="mt-1 flex items-center gap-1.5" onPointerDown={(e) => e.stopPropagation()}>
          <button
            type="button" onClick={() => onQty(Math.max(1, line.qty - 1))}
            disabled={line.qty <= 1}
            className="flex h-7 w-7 items-center justify-center rounded-md bg-muted hover:bg-muted/70 disabled:opacity-40"
          >
            <Minus className="h-3 w-3" />
          </button>
          <Input
            ref={qtyInputRef}
            type="number"
            inputMode="numeric"
            pattern="[0-9]*"
            min={1}
            step={1}
            data-vaul-no-drag
            value={qtyDraft}
            onChange={(e) => applyQtyDraft(e.target.value)}
            onBlur={(e) => commitQty(e.target.value)}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); } }}
            onPointerDown={(e) => { e.stopPropagation(); window.requestAnimationFrame(() => qtyInputRef.current?.focus()); }}
            onClick={(e) => { e.stopPropagation(); e.currentTarget.focus(); e.currentTarget.select(); }}
            onFocus={(e) => { editingQtyRef.current = true; e.target.select(); }}
            className="h-7 w-14 px-1 text-center text-sm tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button" onClick={() => onQty(line.qty + 1)}
            className="flex h-7 w-7 items-center justify-center rounded-md bg-muted hover:bg-muted/70"
          >
            <Plus className="h-3 w-3" />
          </button>
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <p className="text-[11px] text-muted-foreground tabular-nums">Ref SAR {(line.qty * line.price).toFixed(2)}</p>
        <button
          type="button" onClick={onRemove}
          className="rounded-md p-1 text-rose-600 hover:bg-rose-500/10"
          aria-label="Remove"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
