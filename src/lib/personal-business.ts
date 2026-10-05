/**
 * Salesman Personal Business — data layer.
 *
 * Fully isolated from Warehouse / Wholesale / FIFO.
 * Backing tables (see migration):
 *   - salesman_personal_products
 *   - salesman_personal_stock_movements
 *   - salesman_personal_sale_lines
 *   - salesman_personal_stock_view (product_id, salesman_id, current_stock)
 */

import { useEffect, useId, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type PersonalProduct = {
  id: string;
  salesman_id: string;
  name: string;
  name_bn: string | null;
  name_ar: string | null;
  category: string | null;
  brand: string | null;
  unit: string | null;
  barcode: string | null;
  item_code: string | null;
  image_url: string | null;
  gallery_image_urls: string[] | null;
  purchase_price: number;
  selling_price: number;
  compare_price: number | null;
  tax_rate: number;
  opening_stock: number;
  min_stock: number;
  supplier: string | null;
  expiry_date: string | null;
  description: string | null;
  notes: string | null;
  category_id: string | null;
  category_ids: string[] | null;
  is_visible: boolean;
  is_featured: boolean;
  show_stock: boolean;
  is_active: boolean;
  is_deleted: boolean;
  created_at: string;
  updated_at: string;
};


export type PersonalStockMovement = {
  id: string;
  salesman_id: string;
  product_id: string;
  type: "opening" | "add" | "sale" | "damage" | "adjustment" | "return";
  qty: number;
  unit_cost: number;
  ref_type: string | null;
  ref_id: string | null;
  note: string | null;
  created_at: string;
};

export type PersonalSaleLine = {
  id: string;
  sale_id: string;
  salesman_id: string;
  product_id: string;
  name: string;
  qty: number;
  price: number;
  purchase_price: number;
  revenue: number;
  cost: number;
  profit: number;
  created_at: string;
};

export type PersonalProductWithStock = PersonalProduct & { current_stock: number };

/* --------------------------------------------------------------------- */
/* Queries                                                               */
/* --------------------------------------------------------------------- */

export function usePersonalProducts(salesmanId: string | undefined) {
  const qc = useQueryClient();
  const key = ["personal-products", salesmanId] as const;

  const q = useQuery({
    queryKey: key,
    enabled: !!salesmanId,
    staleTime: 30_000,
    queryFn: async (): Promise<PersonalProductWithStock[]> => {
      const [prodRes, stockRes] = await Promise.all([
        (supabase as any).from("salesman_personal_products")
          .select("*")
          .eq("salesman_id", salesmanId)
          .eq("is_deleted", false)
          .order("name", { ascending: true }),
        (supabase as any).from("salesman_personal_stock_view")
          .select("product_id, current_stock")
          .eq("salesman_id", salesmanId),
      ]);
      const stockMap = new Map<string, number>();
      for (const r of (stockRes.data ?? []) as any[]) {
        stockMap.set(r.product_id, Number(r.current_stock || 0));
      }
      return ((prodRes.data ?? []) as PersonalProduct[]).map((p) => ({
        ...p,
        current_stock: stockMap.get(p.id) ?? 0,
      }));
    },
  });

  const uid = useId();
  useEffect(() => {
    if (!salesmanId) return;
    const ch = supabase
      .channel(`personal-products-${salesmanId}-${uid}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_personal_products", filter: `salesman_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["personal-products", salesmanId] }))
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_personal_stock_movements", filter: `salesman_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["personal-products", salesmanId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc, uid]);

  return q;
}

export function usePersonalStockMovements(salesmanId: string | undefined, productId?: string) {
  return useQuery({
    queryKey: ["personal-movements", salesmanId, productId ?? "all"],
    enabled: !!salesmanId,
    staleTime: 15_000,
    queryFn: async (): Promise<PersonalStockMovement[]> => {
      let q = (supabase as any).from("salesman_personal_stock_movements")
        .select("*")
        .eq("salesman_id", salesmanId)
        .order("created_at", { ascending: false })
        .limit(500);
      if (productId) q = q.eq("product_id", productId);
      const { data } = await q;
      return (data ?? []) as PersonalStockMovement[];
    },
  });
}

export function usePersonalSaleLines(salesmanId: string | undefined) {
  const qc = useQueryClient();
  const key = ["personal-sale-lines", salesmanId] as const;
  const q = useQuery({
    queryKey: key,
    enabled: !!salesmanId,
    staleTime: 30_000,
    queryFn: async (): Promise<PersonalSaleLine[]> => {
      const { data } = await (supabase as any).from("salesman_personal_sale_lines")
        .select("*")
        .eq("salesman_id", salesmanId)
        .order("created_at", { ascending: false })
        .limit(2000);
      return (data ?? []) as PersonalSaleLine[];
    },
  });
  const uid = useId();
  useEffect(() => {
    if (!salesmanId) return;
    const ch = supabase.channel(`personal-lines-${salesmanId}-${uid}-${Math.random().toString(36).slice(2, 8)}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_personal_sale_lines", filter: `salesman_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["personal-sale-lines", salesmanId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc, uid]);
  return q;
}

/* --------------------------------------------------------------------- */
/* Mutations                                                             */
/* --------------------------------------------------------------------- */

export async function createPersonalProduct(input: Partial<PersonalProduct> & {
  salesman_id: string; name: string; purchase_price: number;
}) {
  const { error, data } = await (supabase as any)
    .from("salesman_personal_products")
    .insert(input)
    .select("*")
    .single();
  if (error) throw error;
  return data as PersonalProduct;
}

export async function updatePersonalProduct(id: string, patch: Partial<PersonalProduct>) {
  const { error } = await (supabase as any)
    .from("salesman_personal_products")
    .update(patch)
    .eq("id", id);
  if (error) throw error;
}

export async function deletePersonalProduct(id: string) {
  const { error } = await (supabase as any)
    .from("salesman_personal_products")
    .update({ is_deleted: true, is_active: false })
    .eq("id", id);
  if (error) throw error;
}

export async function insertPersonalStockMovement(m: {
  salesman_id: string;
  product_id: string;
  type: PersonalStockMovement["type"];
  qty: number;
  unit_cost?: number;
  note?: string;
}) {
  const { error } = await (supabase as any)
    .from("salesman_personal_stock_movements")
    .insert({ ...m, unit_cost: m.unit_cost ?? 0, created_by: m.salesman_id });
  if (error) throw error;
}

/* --------------------------------------------------------------------- */
/* Aggregated stats hook                                                 */
/* --------------------------------------------------------------------- */

export type PersonalStats = {
  totalProducts: number;
  currentStockQty: number;
  investment: number;   // sum(current_stock * purchase_price)
  totalSales: number;   // Σ revenue
  totalProfit: number;  // Σ profit
  totalCost: number;    // Σ cost
  invoiceCount: number;
  soldQty: number;
  isLoading: boolean;
};

const EMPTY_STATS: PersonalStats = {
  totalProducts: 0, currentStockQty: 0, investment: 0,
  totalSales: 0, totalProfit: 0, totalCost: 0,
  invoiceCount: 0, soldQty: 0, isLoading: false,
};

export function usePersonalStats(
  salesmanId: string | undefined,
  range?: { from: string; to: string },
): PersonalStats {
  const productsQ = usePersonalProducts(salesmanId);
  const linesQ = usePersonalSaleLines(salesmanId);

  return useMemo(() => {
    if (!salesmanId) return EMPTY_STATS;
    const products = productsQ.data ?? [];
    const lines = (linesQ.data ?? []).filter((l) =>
      !range ? true : (l.created_at >= range.from && l.created_at <= range.to),
    );
    const totalProducts = products.length;
    let currentStockQty = 0;
    let investment = 0;
    for (const p of products) {
      currentStockQty += Number(p.current_stock || 0);
      investment += Number(p.current_stock || 0) * Number(p.purchase_price || 0);
    }
    let totalSales = 0, totalProfit = 0, totalCost = 0, soldQty = 0;
    const invoices = new Set<string>();
    for (const l of lines) {
      totalSales  += Number(l.revenue || 0);
      totalCost   += Number(l.cost || 0);
      totalProfit += Number(l.profit || 0);
      soldQty     += Number(l.qty || 0);
      invoices.add(l.sale_id);
    }
    return {
      totalProducts,
      currentStockQty,
      investment,
      totalSales,
      totalProfit,
      totalCost,
      invoiceCount: invoices.size,
      soldQty,
      isLoading: productsQ.isLoading || linesQ.isLoading,
    };
  }, [salesmanId, productsQ.data, linesQ.data, productsQ.isLoading, linesQ.isLoading, range?.from, range?.to]);
}
