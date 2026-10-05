import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Search, Package, AlertTriangle, PackageOpen, ImageIcon, Barcode, Tag, Boxes,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman/products")({
  component: SalesmanProductsPage,
});

type ProductRow = {
  id: string;
  quantity: number;
  min_stock: number;
  product: {
    id: string;
    name: string;
    name_ar: string | null;
    barcode: string | null;
    item_code: string | null;
    price: number;
    stock: number;
    min_stock: number;
    image_url: string | null;
    category_id: string | null;
    gallery_image_urls?: string[] | null;
  } | null;
};

function SalesmanProductsPage() {
  const { user } = useAuth();
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<string>("all");
  const [selected, setSelected] = useState<ProductRow | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["salesman-products", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<ProductRow[]> => {
      const { data } = await supabase
        .from("salesman_stock")
        .select(`
          id, quantity, min_stock,
          product:shop_products(id, name, name_ar, barcode, item_code, price, stock, min_stock, image_url, category_id, gallery_image_urls)
        `)
        .eq("salesman_id", user!.id);
      return ((data ?? []) as any[]).filter((r) => r.product) as any;
    },
  });

  const { data: categories = [] } = useQuery({
    queryKey: ["shop-categories"],
    queryFn: async () => {
      const { data } = await supabase.from("shop_categories").select("id, name").order("sort_order");
      return data ?? [];
    },
  });

  const catMap = useMemo(() => {
    const m = new Map<string, string>();
    categories.forEach((c: any) => m.set(c.id, c.name));
    return m;
  }, [categories]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    return rows.filter((r) => {
      const p = r.product!;
      if (cat !== "all" && p.category_id !== cat) return false;
      if (!n) return true;
      return (
        p.name.toLowerCase().includes(n) ||
        (p.name_ar || "").toLowerCase().includes(n) ||
        (p.barcode || "").toLowerCase().includes(n) ||
        (p.item_code || "").toLowerCase().includes(n)
      );
    });
  }, [rows, q, cat]);

  return (
    <div className="mx-auto max-w-3xl space-y-3 px-4 py-4">
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/10 via-background to-background p-4">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <Package className="h-5 w-5" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary">Assigned Products</p>
            <p className="text-sm font-semibold">{rows.length} products in your catalog</p>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, barcode or SKU" className="h-9 pl-8" />
          </div>
          <Select value={cat} onValueChange={setCat}>
            <SelectTrigger className="h-9"><SelectValue placeholder="All categories" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              {categories.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </Card>

      {isLoading && <p className="text-center text-xs text-muted-foreground">Loading…</p>}

      {!isLoading && filtered.length === 0 && (
        <Card className="flex flex-col items-center gap-2 border-dashed border-border/60 p-8 text-center">
          <PackageOpen className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-semibold">No products found</p>
          <p className="text-xs text-muted-foreground">
            {rows.length === 0 ? "You have no assigned products yet." : "Try a different search or filter."}
          </p>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {filtered.map((r) => (
          <ProductCard key={r.id} row={r} categoryName={catMap.get(r.product!.category_id || "") || "Uncategorized"} onClick={() => setSelected(r)} />
        ))}
      </div>

      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent side="bottom" className="max-h-[90vh] overflow-y-auto rounded-t-2xl">
          {selected && (
            <ProductDetails row={selected} categoryName={catMap.get(selected.product!.category_id || "") || "Uncategorized"} />
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function ProductCard({ row, categoryName, onClick }: { row: ProductRow; categoryName: string; onClick: () => void }) {
  const p = row.product!;
  const stock = Number(row.quantity || 0);
  const min = Number(row.min_stock || p.min_stock || 0);
  const low = min > 0 && stock <= min;

  return (
    <Card
      className="group cursor-pointer overflow-hidden border-border/60 p-0 transition hover:border-primary/40 hover:shadow-md"
      onClick={onClick}
    >
      <div className="relative aspect-square w-full bg-muted/40">
        {p.image_url ? (
          <img src={p.image_url} alt={p.name} className="h-full w-full object-cover" loading="lazy" />
        ) : (
          <div className="flex h-full w-full items-center justify-center">
            <ImageIcon className="h-8 w-8 text-muted-foreground/40" />
          </div>
        )}
        {low && (
          <Badge className="absolute left-1.5 top-1.5 h-5 gap-1 bg-amber-500 px-1.5 text-[9px] uppercase text-white">
            <AlertTriangle className="h-2.5 w-2.5" /> Low
          </Badge>
        )}
        {stock <= 0 && (
          <Badge className="absolute right-1.5 top-1.5 h-5 bg-rose-600 px-1.5 text-[9px] uppercase text-white">Out</Badge>
        )}
      </div>
      <div className="space-y-1 p-2.5">
        <p className="line-clamp-2 text-[12.5px] font-semibold leading-tight">{p.name}</p>
        <p className="text-[10px] text-muted-foreground">{categoryName}</p>
        <div className="flex items-center justify-between pt-0.5">
          <span className={cn("text-[10.5px] tabular-nums", low ? "text-amber-600 font-semibold" : "text-muted-foreground")}>
            Stock {stock}
          </span>
          <span className="text-[12.5px] font-bold tabular-nums text-primary">{SAR_WHOLE(p.price)}</span>
        </div>
      </div>
    </Card>
  );
}

function ProductDetails({ row, categoryName }: { row: ProductRow; categoryName: string }) {
  const p = row.product!;
  const stock = Number(row.quantity || 0);
  const min = Number(row.min_stock || p.min_stock || 0);
  const low = min > 0 && stock <= min;

  return (
    <>
      <SheetHeader>
        <SheetTitle className="text-left">Product Details</SheetTitle>
      </SheetHeader>
      <div className="mt-3 space-y-4">
        <div className="overflow-hidden rounded-xl border border-border/60 bg-muted/40">
          {p.image_url ? (
            <img src={p.image_url} alt={p.name} className="aspect-square w-full object-cover" />
          ) : (
            <div className="flex aspect-square w-full items-center justify-center">
              <ImageIcon className="h-16 w-16 text-muted-foreground/30" />
            </div>
          )}
        </div>

        <div>
          <p className="text-lg font-bold">{p.name}</p>
          {p.name_ar && <p className="text-sm text-muted-foreground" dir="rtl">{p.name_ar}</p>}
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {low && <Badge className="bg-amber-500 text-white"><AlertTriangle className="mr-1 h-3 w-3" />Low Stock</Badge>}
            {stock <= 0 && <Badge className="bg-rose-600 text-white">Out of Stock</Badge>}
            <Badge variant="secondary">Read Only</Badge>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field icon={Barcode} label="Barcode" value={p.barcode || "—"} />
          <Field icon={Tag} label="SKU" value={p.item_code || "—"} />
          <Field icon={Package} label="Category" value={categoryName} />
          <Field icon={Boxes} label="Unit" value="Pcs" />
          <Field icon={Boxes} label="Available Stock" value={String(stock)} highlight={low ? "amber" : undefined} />
          <Field icon={Tag} label="Sale Price" value={SAR_WHOLE(p.price)} highlight="primary" />
        </div>
      </div>
    </>
  );
}

function Field({ icon: Icon, label, value, highlight }: { icon: any; label: string; value: string; highlight?: "amber" | "primary" }) {
  return (
    <div className="rounded-lg border border-border/50 bg-card/50 p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3 w-3" /> {label}
      </div>
      <p className={cn(
        "mt-1 text-sm font-semibold tabular-nums",
        highlight === "amber" && "text-amber-600",
        highlight === "primary" && "text-primary",
      )}>{value}</p>
    </div>
  );
}
