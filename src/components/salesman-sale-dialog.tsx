import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  Drawer, DrawerContent, DrawerHeader, DrawerTitle,
} from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Plus, Minus, Trash2, Search, ChevronDown, ChevronUp, X, Package,
  ShoppingCart, CheckCircle2, User2,

} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useAuth } from "@/hooks/use-auth";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useSalesmanPermissions } from "@/hooks/use-salesman-permissions";

type Source = "warehouse" | "personal";

type Line = {
  product_id: string;             // uuid: warehouse product_id OR personal product id
  personal_product_id?: string;   // set when source === "personal"
  source: Source;
  name: string;
  qty: number;
  price: number;
  cost?: number;
  image_url?: string | null;
  stock: number; // salesman stock at add-time
};

type StockProduct = {
  product_id: string;
  personal_product_id?: string;
  source: Source;
  name: string;
  price: number;
  purchase_price: number;
  image_url: string | null;
  quantity: number; // salesman-owned qty
  tax_rate: number;
};

type Customer = {
  id: string;         // party id
  name: string;
  phone: string | null;
  area: string | null;
  vat_number: string | null;
  cr_number: string | null;
  email: string | null;
  address: string | null;
};

type PaymentMethod = "cash" | "pos" | "bank" | "due" | "mixed";

function norm(s: string) {
  return (s || "").toString().toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").trim();
}

/**
 * Fully isolated Salesman Sale dialog.
 * - Products from salesman_stock (only what warehouse transferred to this salesman)
 * - Customers from salesman_customer_assignments (only the ones assigned)
 * - Inserts into salesman_sales + salesman_sale_items (no shop_sales, no pos_payments)
 * - Invoice numbering handled by DB trigger (SM-{code}-000001, per salesman)
 * - Stock deducted from salesman_stock only via DB trigger
 */
export function SalesmanSaleDialog({
  open, onOpenChange,
}: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const salesmanId = user?.id ?? "";
  const { can, num } = useSalesmanPermissions();

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [customerSearch, setCustomerSearch] = useState("");
  const [customerOpen, setCustomerOpen] = useState(false);

  const [search, setSearch] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [notes, setNotes] = useState("");
  const [discount, setDiscount] = useState(0);
  const [paidStr, setPaidStr] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  // B2B tax-invoice customer info (required for Save & Share / Save & Print)
  const [custVat, setCustVat] = useState("");
  const [custCr, setCustCr] = useState("");
  const [custAddr, setCustAddr] = useState("");
  const [custEmail, setCustEmail] = useState("");
  const [b2bOpen, setB2bOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const customerRef = useRef<HTMLDivElement | null>(null);

  const debouncedSearch = useDebouncedValue(search, 200);
  const trimmedSearch = debouncedSearch.trim();

  useEffect(() => {
    if (!open) {
      setLines([]); setNotes(""); setDiscount(0);
      setPaidStr(""); setPaymentMethod("cash");
      setCustomer(null); setCustomerSearch("");
      setSearch(""); setDetailsOpen(false); setCartOpen(false);
      setCustVat(""); setCustCr(""); setCustAddr(""); setCustEmail(""); setB2bOpen(false);
    }
  }, [open]);

  // Auto-load B2B customer info (VAT / CR / address / email) from Customer Ledger
  useEffect(() => {
    if (!customer) return;
    setCustVat((customer.vat_number ?? "").trim());
    setCustCr((customer.cr_number ?? "").trim());
    setCustAddr((customer.address ?? "").trim());
    setCustEmail((customer.email ?? "").trim());
  }, [customer]);

  // ------------------------------------------------------------------
  // Product source — salesman_stock JOIN shop_products, only qty > 0
  // ------------------------------------------------------------------
  const stockQuery = useQuery({
    queryKey: ["salesman-sale-products", salesmanId],
    enabled: open && !!salesmanId,
    staleTime: 30_000,
    queryFn: async (): Promise<StockProduct[]> => {
      const [whRes, pRes, pStockRes] = await Promise.all([
        supabase
          .from("salesman_stock")
          .select("product_id, quantity, shop_products!inner(id,name,price,purchase_price,image_url,tax_rate,is_deleted)")
          .eq("salesman_id", salesmanId)
          .gt("quantity", 0),
        can("sp_allow_personal_business")
          ? (supabase as any).from("salesman_personal_products")
              .select("id,name,selling_price,purchase_price,image_url")
              .eq("salesman_id", salesmanId)
              .eq("is_deleted", false)
              .eq("is_active", true)
          : Promise.resolve({ data: [] }),
        can("sp_allow_personal_business")
          ? (supabase as any).from("salesman_personal_stock_view")
              .select("product_id,current_stock")
              .eq("salesman_id", salesmanId)
          : Promise.resolve({ data: [] }),
      ]);
      const wh = ((whRes.data ?? []) as any[])
        .filter((r) => r.shop_products && r.shop_products.is_deleted !== true)
        .map<StockProduct>((r) => ({
          product_id: r.product_id as string,
          source: "warehouse",
          name: r.shop_products.name as string,
          price: Number(r.shop_products.price) || 0,
          purchase_price: Number(r.shop_products.purchase_price) || 0,
          image_url: r.shop_products.image_url as string | null,
          tax_rate: Number(r.shop_products.tax_rate) || 0,
          quantity: Number(r.quantity) || 0,
        }));
      const stockMap = new Map<string, number>();
      for (const r of ((pStockRes as any).data ?? []) as any[]) {
        stockMap.set(r.product_id, Number(r.current_stock || 0));
      }
      const personal = (((pRes as any).data ?? []) as any[])
        .map<StockProduct>((p) => ({
          product_id: p.id as string,
          personal_product_id: p.id as string,
          source: "personal",
          name: p.name as string,
          price: Number(p.selling_price) || 0,
          purchase_price: Number(p.purchase_price) || 0,
          image_url: p.image_url as string | null,
          tax_rate: 15,
          quantity: stockMap.get(p.id) ?? 0,
        }))
        .filter((p) => p.quantity > 0);
      return [...wh, ...personal].sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  const filteredProducts = useMemo(() => {
    const list = stockQuery.data ?? [];
    if (!trimmedSearch) return list;
    const n = norm(trimmedSearch);
    return list.filter((p) => norm(p.name).includes(n));
  }, [stockQuery.data, trimmedSearch]);

  // ------------------------------------------------------------------
  // Customer source — salesman_customer_assignments only (assigned parties)
  // ------------------------------------------------------------------
  const customersQuery = useQuery({
    queryKey: ["salesman-sale-customers", salesmanId],
    enabled: open && !!salesmanId,
    staleTime: 60_000,
    queryFn: async (): Promise<Customer[]> => {
      const { data, error } = await supabase
        .from("salesman_customer_assignments")
        .select("party_id, area, shop_name, vat_number, cr_number, email, building_number, street_name, district, city, postal_code, parties!inner(id,name,phone,address,is_deleted)")
        .eq("salesman_id", salesmanId)
        .eq("status", "active");
      if (error) throw error;
      const rows = (data ?? []) as any[];
      return rows
        .filter((r) => r.parties && r.parties.is_deleted !== true)
        .map((r) => {
          const composed = [r.building_number, r.street_name, r.district, r.city, r.postal_code]
            .filter((x) => x && String(x).trim())
            .join(", ");
          return {
            id: r.party_id as string,
            name: (r.shop_name || r.parties.name) as string,
            phone: (r.parties.phone as string | null) ?? null,
            area: (r.area as string | null) ?? null,
            vat_number: (r.vat_number as string | null) ?? null,
            cr_number: (r.cr_number as string | null) ?? null,
            email: (r.email as string | null) ?? null,
            address: composed || ((r.parties.address as string | null) ?? null),
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name));
    },
  });

  const filteredCustomers = useMemo(() => {
    const list = customersQuery.data ?? [];
    if (!customerSearch.trim()) return list.slice(0, 30);
    const n = norm(customerSearch);
    return list.filter((c) =>
      norm(c.name).includes(n) ||
      norm(c.phone ?? "").includes(n) ||
      norm(c.area ?? "").includes(n)
    ).slice(0, 30);
  }, [customersQuery.data, customerSearch]);

  // Close customer dropdown on outside click
  useEffect(() => {
    if (!customerOpen) return;
    const handler = (e: MouseEvent) => {
      if (customerRef.current && !customerRef.current.contains(e.target as Node)) {
        setCustomerOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [customerOpen]);

  // ------------------------------------------------------------------
  // Cart helpers
  // ------------------------------------------------------------------
  const lineMap = useMemo(() => new Map(lines.map((l) => [l.product_id, l])), [lines]);

  function addOrInc(p: StockProduct) {
    setLines((prev) => {
      const found = prev.find((l) => l.product_id === p.product_id);
      if (found) {
        const nextQty = Math.min(found.qty + 1, p.quantity);
        if (nextQty === found.qty) {
          toast.warning(`Only ${p.quantity} in your stock`);
          return prev;
        }
        return prev.map((l) => l.product_id === p.product_id ? { ...l, qty: nextQty, stock: p.quantity } : l);
      }
      return [...prev, {
        product_id: p.product_id,
        personal_product_id: p.personal_product_id,
        source: p.source,
        name: p.name,
        qty: 1,
        price: p.price,
        cost: p.purchase_price,
        image_url: p.image_url,
        stock: p.quantity,
      }];
    });
  }

  function setQty(id: string, qty: number, silent = false) {
    setLines((prev) => prev
      .map((l) => {
        if (l.product_id !== id) return l;
        const rounded = Math.max(0, Math.floor(qty));
        if (rounded > l.stock) {
          if (!silent) toast.error(`Insufficient Stock — only ${l.stock} available`);
          return { ...l, qty: l.stock };
        }
        return { ...l, qty: rounded };
      })
      .filter((l) => l.qty > 0));
  }

  function setPrice(id: string, price: number) {
    setLines((prev) => prev.map((l) => l.product_id === id ? { ...l, price: Math.max(0, price) } : l));
  }
  function removeLine(id: string) {
    setLines((prev) => prev.filter((l) => l.product_id !== id));
  }
  function clearAll() {
    setLines([]);
    toast.success("Cart cleared");
  }

  const subtotal = lines.reduce((s, l) => s + l.qty * l.price, 0);
  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const total = Math.max(0, subtotal - discount);
  const vatPortion = subtotal - subtotal / 1.15;
  const estProfit = lines.reduce((s, l) => s + l.qty * (l.price - (l.cost ?? 0)), 0) - discount;
  const paidAmount = Math.max(0, Number(paidStr) || 0);
  const dueAmount = Math.max(0, total - paidAmount);

  // ------------------------------------------------------------------
  // Save — isolated INSERT to salesman_sales + salesman_sale_items
  // ------------------------------------------------------------------
  const save = useMutation({
    mutationFn: async (opts?: { after?: "share" | "print" | "close" }) => {
      if (!salesmanId) throw new Error("Not signed in");
      if (!customer) throw new Error("Please select a customer");
      if (lines.length === 0) throw new Error("Add at least one product");
      const over = lines.filter((l) => l.qty > l.stock);
      if (over.length) throw new Error(`Not enough stock for: ${over.map((o) => o.name).join(", ")}`);

      // Permission enforcement (frontend guard; DB trigger also enforces max discount).
      if (discount > 0 && !can("sp_allow_discount")) {
        throw new Error("You do not have permission to apply a discount.");
      }
      const maxPct = num("sp_max_discount_pct");
      if (discount > 0 && maxPct > 0 && subtotal > 0) {
        const pct = (discount / subtotal) * 100;
        if (pct > maxPct + 0.001) {
          throw new Error(`Discount ${pct.toFixed(2)}% exceeds your allowed maximum of ${maxPct}%.`);
        }
      }

      // B2B Tax Invoice: Customer VAT (Tax Number) is MANDATORY.
      if (!custVat.trim()) {
        throw new Error("Customer VAT Number (Tax Number) is required for B2B Tax Invoice. Please add it in the Customer Ledger.");
      }

      const method: PaymentMethod =
        paymentMethod === "mixed" ? "mixed"
        : paidAmount >= total ? paymentMethod
        : paidAmount > 0 ? "mixed"
        : "due";

      // Compute customer's previous due BEFORE this sale
      // = Σ due_amount of prior sales (not cancelled) − Σ received payments.
      let previousDue = 0;
      try {
        const [{ data: prevSales }, { data: prevPays }] = await Promise.all([
          supabase.from("salesman_sales")
            .select("due_amount,status")
            .eq("salesman_id", salesmanId)
            .eq("customer_id", customer.id),
          supabase.from("salesman_payments")
            .select("amount")
            .eq("salesman_id", salesmanId)
            .eq("customer_id", customer.id),
        ]);
        const sumSales = (prevSales ?? [])
          .filter((s: any) => s.status !== "cancelled")
          .reduce((a: number, s: any) => a + Number(s.due_amount || 0), 0);
        const sumPays = (prevPays ?? [])
          .reduce((a: number, p: any) => a + Number(p.amount || 0), 0);
        previousDue = Math.max(0, sumSales - sumPays);
      } catch (e) {
        console.warn("[salesman-sale] previous due lookup failed", e);
      }

      const itemsPayload = lines.map((l) => ({
        product_id: l.source === "warehouse" ? l.product_id : null,
        personal_product_id: l.source === "personal" ? l.personal_product_id : null,
        source: l.source,
        name: l.name,
        qty: l.qty,
        price: l.price,
        cost: l.cost ?? 0,
        line_total: l.qty * l.price,
      }));


      const { data: sale, error } = await supabase
        .from("salesman_sales")
        .insert({
          salesman_id: salesmanId,
          invoice_number: "",
          customer_id: customer.id,
          customer_name: customer.name,
          customer_mobile: customer.phone,
          items: itemsPayload as any,
          subtotal,
          discount,
          tax: Math.max(0, vatPortion),
          total,
          paid_amount: paidAmount,
          due_amount: dueAmount,
          payment_method: method,
          notes: notes.trim() || null,
          status: "completed",
        } as any)
        .select("*")
        .single();
      if (error) throw error;

      const itemsRows = lines.map((l) => ({
        sale_id: (sale as any).id,
        salesman_id: salesmanId,
        product_id: l.source === "warehouse" ? l.product_id : null,
        name: l.name,
        qty: l.qty,
        price: l.price,
        cost: l.cost ?? 0,
        line_total: l.qty * l.price,
      }));
      if (itemsRows.length) {
        const { error: itemsErr } = await supabase.from("salesman_sale_items").insert(itemsRows);
        if (itemsErr) console.warn("[salesman-sale] items insert warning", itemsErr);
      }

      /* ----- Personal Business side effects (isolated accounting) ----- */
      const personalLines = lines.filter((l) => l.source === "personal" && l.personal_product_id);
      if (personalLines.length) {
        const linesRows = personalLines.map((l) => {
          const cost = Number(l.cost ?? 0);
          const revenue = l.qty * l.price;
          const totalCost = l.qty * cost;
          return {
            sale_id: (sale as any).id,
            salesman_id: salesmanId,
            product_id: l.personal_product_id!,
            name: l.name,
            qty: l.qty,
            price: l.price,
            purchase_price: cost,
            revenue,
            cost: totalCost,
            profit: revenue - totalCost,
          };
        });
        const movRows = personalLines.map((l) => ({
          salesman_id: salesmanId,
          product_id: l.personal_product_id!,
          type: "sale",
          qty: -l.qty,
          unit_cost: Number(l.cost ?? 0),
          ref_type: "salesman_sales",
          ref_id: (sale as any).id,
          note: `Sale ${(sale as any).invoice_number}`,
          created_by: salesmanId,
        }));
        const [linesRes, movRes] = await Promise.all([
          (supabase as any).from("salesman_personal_sale_lines").insert(linesRows),
          (supabase as any).from("salesman_personal_stock_movements").insert(movRows),
        ]);
        if (linesRes.error) console.warn("[salesman-sale] personal lines insert warning", linesRes.error);
        if (movRes.error) console.warn("[salesman-sale] personal movements insert warning", movRes.error);
      }


      if (paidAmount > 0) {
        await supabase.from("salesman_payments").insert({
          salesman_id: salesmanId,
          sale_id: (sale as any).id,
          customer_id: customer.id,
          amount: paidAmount,
          method: paymentMethod,
          notes: `Sale ${(sale as any).invoice_number}`,
        });
      }

      return { sale: sale as any, after: opts?.after ?? "close", previousDue };
    },
    onSuccess: async ({ sale, after, previousDue }) => {
      toast.success(`Sale ${sale.invoice_number} completed`);
      qc.invalidateQueries({ queryKey: ["salesman-sales", salesmanId] });
      qc.invalidateQueries({ queryKey: ["salesman-sale-products", salesmanId] });
      qc.invalidateQueries({ queryKey: ["salesman-stock"] });
      qc.invalidateQueries({ queryKey: ["salesman-stock-summary"] });

      if (after === "share" || after === "print") {
        try {
          const { shareSalesmanB2BToCustomer, printSalesmanB2B, shortSalesmanInvoiceNo } =
            await import("@/lib/salesman-invoice-b2b/share");

          // Distribute the invoice-level discount pro-rata across items (excl. VAT).
          const grossEx = lines.map((l) => (l.qty * l.price) / 1.15);
          const grossExTotal = grossEx.reduce((s, v) => s + v, 0) || 1;
          const invItems = lines.map((l, i) => ({
            name: l.name,
            qty: l.qty,
            unit: "PCS",
            unitPriceExVat: l.price / 1.15,
            discount: Math.max(0, discount * (grossEx[i] / grossExTotal)),
            vatRate: 15,
          }));

          const invoice = {
            invoiceNumber: shortSalesmanInvoiceNo(sale.invoice_number),
            date: new Date(sale.created_at ?? Date.now()).toLocaleDateString(),
            timestamp: sale.created_at ?? new Date().toISOString(),
            paymentMethod: String(sale.payment_method ?? paymentMethod),
            notes: notes.trim() || undefined,
            customer: {
              name: sale.customer_name,
              vatNumber: custVat.trim(),
              crNumber: custCr.trim() || undefined,
              address: custAddr.trim() || undefined,
              mobile: sale.customer_mobile ?? undefined,
              email: custEmail.trim() || undefined,
            },
            items: invItems,
            paidAmount,
            previousDue,
            newDue: Math.max(0, previousDue + total - paidAmount),

          };
          if (after === "share") await shareSalesmanB2BToCustomer(invoice, sale.customer_mobile);
          else await printSalesmanB2B(invoice);
        } catch (e) {
          console.error("[salesman-sale] post-save action failed", e);
        }
      }
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e?.message ?? "Failed to save sale"),
  });


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="flex h-[100dvh] max-h-[100dvh] w-screen max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[92dvh] sm:max-w-2xl sm:rounded-2xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        {/* Header */}
        <DialogHeader className="border-b border-border/60 px-4 py-3 sm:px-5">
          <div className="flex items-center justify-between gap-2">
            <DialogTitle className="text-base font-semibold sm:text-lg">New Sale</DialogTitle>
            <Badge variant="outline" className="text-[10px] uppercase tracking-wide">Salesman</Badge>
          </div>
        </DialogHeader>

        {/* Customer picker — assigned customers only */}
        <div className="border-b border-border/60 bg-background px-4 py-2 sm:px-5" ref={customerRef}>
          <div className="relative">
            {customer ? (
              <button
                type="button"
                onClick={() => { setCustomer(null); setCustomerOpen(true); setCustomerSearch(""); }}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-primary/40 bg-primary/5 px-3 py-2 text-left"
              >
                <div className="flex min-w-0 items-center gap-2">
                  <div className="rounded-lg bg-primary/15 p-1.5">
                    <User2 className="h-4 w-4 text-primary" />
                  </div>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{customer.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {[customer.phone, customer.area].filter(Boolean).join(" · ") || "No contact info"}
                    </p>
                  </div>
                </div>
                <X className="h-4 w-4 shrink-0 text-muted-foreground" />
              </button>
            ) : (
              <>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={customerSearch}
                  onChange={(e) => { setCustomerSearch(e.target.value); setCustomerOpen(true); }}
                  onFocus={() => setCustomerOpen(true)}
                  placeholder="Select a customer (assigned only)"
                  className="h-10 rounded-xl pl-9"
                />
                {customerOpen && (
                  <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-72 overflow-y-auto rounded-xl border border-border/60 bg-popover p-1 shadow-lg">
                    {customersQuery.isLoading ? (
                      <p className="px-3 py-2 text-xs text-muted-foreground">Loading…</p>
                    ) : filteredCustomers.length === 0 ? (
                      <p className="px-3 py-4 text-center text-xs text-muted-foreground">
                        {customersQuery.data?.length === 0
                          ? "No customers assigned to you yet."
                          : "No match."}
                      </p>
                    ) : (
                      filteredCustomers.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          onClick={() => { setCustomer(c); setCustomerOpen(false); setCustomerSearch(""); }}
                          className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted"
                        >
                          <User2 className="mt-0.5 h-4 w-4 text-muted-foreground" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{c.name}</p>
                            <p className="truncate text-[11px] text-muted-foreground">
                              {[c.phone, c.area].filter(Boolean).join(" · ") || "—"}
                            </p>
                          </div>
                        </button>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Collapsible discount / notes */}
        <div className="border-b border-border/60 bg-muted/30 px-4 py-2 sm:px-5">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="flex w-full items-center justify-between gap-2 text-left"
          >
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                Sale options
              </p>
              <p className="truncate text-sm font-medium text-muted-foreground/70">
                {discount > 0 ? `Discount SAR ${discount.toFixed(2)}` : "Discount & notes"}
                {notes && " · note added"}
              </p>
            </div>
            {detailsOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
          {detailsOpen && (
            <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <Input
                placeholder={can("sp_allow_discount") ? `Discount (SAR)${num("sp_max_discount_pct") > 0 ? ` · max ${num("sp_max_discount_pct")}%` : ""}` : "Discount not permitted"}
                type="number"
                step="0.01"
                value={discount || ""}
                onChange={(e) => setDiscount(Number(e.target.value) || 0)}
                disabled={!can("sp_allow_discount")}
                className="h-9"
              />
              <Textarea
                placeholder="Notes"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="sm:col-span-2"
              />
            </div>
          )}
        </div>

        {/* Product search */}
        <div className="border-b border-border/60 px-4 py-2 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              ref={searchRef}
              placeholder="Search your stock…"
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
        </div>

        {/* Products */}
        <div className="flex-1 overflow-y-auto px-3 py-1 sm:px-5">
          {stockQuery.isLoading ? (
            <div className="space-y-1">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="h-14 animate-pulse rounded-xl bg-muted/50" />
              ))}
            </div>
          ) : filteredProducts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Package className="mb-2 h-10 w-10 text-muted-foreground/50" />
              <p className="text-sm text-muted-foreground">
                {stockQuery.data?.length === 0
                  ? "No stock. Ask admin to transfer products to you."
                  : trimmedSearch ? "No products match your search" : "No products found"}
              </p>
            </div>
          ) : (
            <div className={cn("space-y-1", lines.length > 0 ? "pb-16" : "pb-1")}>
              {filteredProducts.map((p) => {
                const inCart = lineMap.get(p.product_id);
                return (
                  <ProductRow
                    key={p.product_id}
                    product={p}
                    inCartQty={inCart?.qty ?? 0}
                    onAdd={() => addOrInc(p)}
                    onSetQty={(q) => setQty(p.product_id, q)}
                    allowManualQty={can("sp_allow_manual_qty_edit")}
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
            className="flex items-center justify-between gap-3 border-t border-border/60 bg-gradient-to-r from-primary to-primary-glow px-4 py-3 text-primary-foreground shadow-[var(--shadow-glow)] active:scale-[0.99] transition-transform sm:px-5"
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
                  {lines.length} item{lines.length !== 1 ? "s" : ""} · Qty {totalQty.toFixed(0)}
                </p>
                <p className="text-base font-bold">SAR {total.toFixed(2)}</p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 rounded-lg bg-background/15 px-3 py-1.5 text-xs font-semibold backdrop-blur-sm">
              Review
              <ChevronUp className="h-3.5 w-3.5" />
            </div>
          </button>
        ) : (
          <div className="border-t border-border/60 bg-muted/30 px-4 py-3 text-center text-xs text-muted-foreground sm:px-5">
            Tap a product to add it to the cart
          </div>
        )}
      </DialogContent>

      {/* Review cart drawer */}
      <Drawer open={cartOpen} onOpenChange={setCartOpen}>
        <DrawerContent className="flex h-[92dvh] max-h-[92dvh] flex-col p-0">
          <DrawerHeader className="shrink-0 border-b border-border/50 px-4 pb-2 pt-2 sm:px-5">
            <div className="flex items-center justify-between gap-2">
              <DrawerTitle className="flex items-center gap-2 text-sm">
                <ShoppingCart className="h-4 w-4 text-primary" />
                Review cart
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
                <p className="text-sm text-muted-foreground">Cart is empty</p>
              </div>
            ) : (
              <div className="space-y-1.5">
                {lines.map((l) => (
                  <CartItem
                    key={l.product_id}
                    line={l}
                    onQty={(q) => setQty(l.product_id, q)}
                    onPrice={(v) => setPrice(l.product_id, v)}
                    onRemove={() => removeLine(l.product_id)}
                    allowManualQty={can("sp_allow_manual_qty_edit")}
                    allowChangePrice={can("sp_allow_change_price")}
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
                className="mt-2 text-sm"
              />
            )}

            {/* Payment */}
            {lines.length > 0 && (
              <div className="mt-2 rounded-xl border border-border/50 bg-muted/20 p-2">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Payment</p>
                  <div className="flex gap-1">
                    <button type="button" onClick={() => setPaidStr(total.toFixed(2))} className="rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-medium hover:bg-muted">Paid full</button>
                    <button type="button" onClick={() => { setPaidStr(""); setPaymentMethod("due"); }} className="rounded-md border border-border bg-background px-2 py-0.5 text-[10px] font-medium hover:bg-muted">All due</button>
                  </div>
                </div>
                <div className="grid grid-cols-[1fr_1fr] gap-1.5">
                  <Input
                    type="number" step="0.01" inputMode="decimal"
                    placeholder="Paid (SAR)"
                    value={paidStr}
                    onChange={(e) => setPaidStr(e.target.value)}
                    className="h-9 text-sm font-semibold"
                  />
                  <Select value={paymentMethod} onValueChange={(v) => setPaymentMethod(v as PaymentMethod)} disabled={!can("sp_allow_change_payment_method")}>
                    <SelectTrigger className="h-9 text-sm"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="cash">Cash</SelectItem>
                      <SelectItem value="pos">POS</SelectItem>
                      <SelectItem value="bank">Bank</SelectItem>
                      <SelectItem value="due">Due (credit)</SelectItem>
                      <SelectItem value="mixed">Mixed</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px]">
                  <span className="text-muted-foreground">Due this sale</span>
                  <span className={cn("font-bold tabular-nums", dueAmount > 0 ? "text-rose-600" : "text-emerald-600")}>SAR {dueAmount.toFixed(2)}</span>
                </div>
              </div>
            )}

            {/* B2B Tax Invoice — customer info (required for Save & Share / Save & Print) */}
            {lines.length > 0 && (
              <div className="mt-2 rounded-xl border border-border/50 bg-muted/20 p-2">
                <button
                  type="button"
                  onClick={() => setB2bOpen((v) => !v)}
                  className="flex w-full items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                      B2B Tax Invoice · Customer Info
                    </p>
                    <p className="truncate text-[11px] text-muted-foreground/80">
                      {custVat.trim()
                        ? `VAT ${custVat.trim()}`
                        : "Required for Save & Share / Save & Print"}
                    </p>
                  </div>
                  {b2bOpen ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                </button>
                {b2bOpen && (
                  <div className="mt-2 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    <Input
                      placeholder="Customer VAT No. *"
                      value={custVat}
                      onChange={(e) => setCustVat(e.target.value)}
                      className="h-9 text-sm"
                    />
                    <Input
                      placeholder="Commercial Reg. (CR)"
                      value={custCr}
                      onChange={(e) => setCustCr(e.target.value)}
                      className="h-9 text-sm"
                    />
                    <Input
                      placeholder="Address"
                      value={custAddr}
                      onChange={(e) => setCustAddr(e.target.value)}
                      className="h-9 text-sm sm:col-span-2"
                    />
                    <Input
                      placeholder="Email"
                      type="email"
                      value={custEmail}
                      onChange={(e) => setCustEmail(e.target.value)}
                      className="h-9 text-sm sm:col-span-2"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Sticky bottom totals */}
          <div
            className="shrink-0 border-t border-border/60 bg-background/95 px-3 pt-2 backdrop-blur sm:px-5"
            style={{ paddingBottom: "calc(env(safe-area-inset-bottom, 0px) + 0.6rem)" }}
          >
            <div className="mb-1.5 flex items-end justify-between gap-3">
              <div className="min-w-0">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Total · VAT incl.</p>
                <p className="text-xl font-bold leading-tight tracking-tight tabular-nums">SAR {total.toFixed(2)}</p>
              </div>
              <div className="text-right text-[10px] leading-tight text-muted-foreground">
                <p>{lines.length} item{lines.length !== 1 ? "s" : ""} · {totalQty.toFixed(0)} qty</p>
                <p>VAT <span className="tabular-nums">{Math.max(0, vatPortion).toFixed(2)}</span>{discount > 0 && <> · −{discount.toFixed(0)}</>}</p>
                {estProfit !== 0 && can("sp_allow_view_profit") && (
                  <p className={cn("font-medium tabular-nums", estProfit >= 0 ? "text-emerald-600" : "text-rose-600")}>
                    P/L {estProfit >= 0 ? "+" : ""}{estProfit.toFixed(2)}
                  </p>
                )}
              </div>
            </div>

            {!customer && (
              <div className="mb-1.5 flex items-center gap-1.5 rounded-md border border-amber-500/40 bg-amber-500/10 px-2 py-1 text-[10.5px] font-medium text-amber-700 dark:text-amber-400">
                <span>⚠</span>
                <span className="truncate">Select a customer before completing the sale</span>
              </div>
            )}

            <Button
              variant="default"
              disabled={save.isPending || lines.length === 0 || !customer}
              onClick={() => save.mutate({ after: "close" })}
              className="h-11 w-full gap-1 bg-gradient-to-r from-primary to-primary-glow text-sm font-semibold shadow-md"
            >
              <CheckCircle2 className="h-4 w-4" />
              <span>{save.isPending ? "Saving…" : "Complete Sale"}</span>
            </Button>
            <div className="mt-1.5 grid grid-cols-2 gap-1.5">
              {can("sp_allow_share_invoice") && (
                <Button
                  variant="outline"
                  disabled={save.isPending || lines.length === 0 || !customer}
                  onClick={() => save.mutate({ after: "share" })}
                  className="h-10 gap-1 text-xs font-semibold"
                >
                  Save & Share
                </Button>
              )}
              {can("sp_allow_print_invoice") && (
                <Button
                  variant="outline"
                  disabled={save.isPending || lines.length === 0 || !customer}
                  onClick={() => save.mutate({ after: "print" })}
                  className="h-10 gap-1 text-xs font-semibold"
                >
                  Save & Print
                </Button>
              )}
            </div>
          </div>
        </DrawerContent>
      </Drawer>
    </Dialog>
  );
}

// ---------------------------------------------------------------------------
// Sub-components
// ---------------------------------------------------------------------------

function ProductRow({
  product, inCartQty, onAdd, onSetQty, allowManualQty = true,
}: {
  product: StockProduct;
  inCartQty: number;
  onAdd: () => void;
  onSetQty: (q: number) => void;
  allowManualQty?: boolean;
}) {
  const remaining = product.quantity - inCartQty;
  const canAdd = remaining > 0;
  const selected = inCartQty > 0;
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const editingQtyRef = useRef(false);
  const [qtyDraft, setQtyDraft] = useState<string>(String(inCartQty));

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
    if (!Number.isFinite(n) || n < 1) {
      setQtyDraft("1");
      onSetQty(1);
      return;
    }

    if (n > product.quantity) {
      toast.error(`Insufficient Stock — only ${product.quantity} available`);
      setQtyDraft(String(product.quantity));
      onSetQty(product.quantity);
      return;
    }

    setQtyDraft(String(n));
    onSetQty(n);
  };

  const commitQty = (raw: string) => {
    editingQtyRef.current = false;
    applyQtyDraft(raw, true);
  };

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => { if (canAdd) onAdd(); else toast.warning(`Only ${product.quantity} in your stock`); }}
      onKeyDown={(e) => { if ((e.key === "Enter" || e.key === " ") && canAdd) { e.preventDefault(); onAdd(); } }}
      className={cn(
        "relative flex items-center gap-3 rounded-xl border p-2.5 cursor-pointer select-none transition-colors active:scale-[0.995]",
        selected
          ? "border-primary bg-primary/10 ring-1 ring-primary/40 shadow-sm"
          : "border-border/40 bg-card hover:bg-muted/40",
        !canAdd && !selected && "opacity-60"
      )}
    >
      <div className={cn(
        "flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-lg",
        selected ? "bg-primary/15" : "bg-muted"
      )}>
        {product.image_url
          ? <img src={product.image_url} alt="" className="h-full w-full object-cover" />
          : <Package className={cn("h-5 w-5", selected ? "text-primary" : "text-muted-foreground/60")} />}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1.5">
          <p className={cn("truncate text-sm font-medium", selected && "text-primary")}>{product.name}</p>
          {product.source === "personal" && (
            <Badge variant="outline" className="h-4 shrink-0 rounded-full border-violet-500/30 bg-violet-500/10 px-1.5 text-[9px] font-medium leading-none text-violet-600 dark:text-violet-300">Personal</Badge>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground">
          SAR {product.price.toFixed(2)} · <span className={cn(remaining <= 0 && "text-rose-600 font-medium")}>Stock {product.quantity}</span>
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
            max={product.quantity}
            step={1}
            value={qtyDraft}
            readOnly={!allowManualQty}
            onChange={(e) => { if (allowManualQty) applyQtyDraft(e.target.value); }}
            onBlur={(e) => { if (allowManualQty) commitQty(e.target.value); }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (allowManualQty) window.requestAnimationFrame(() => qtyInputRef.current?.focus());
            }}
            onClick={(e) => { e.stopPropagation(); if (allowManualQty) { e.currentTarget.focus(); e.currentTarget.select(); } }}
            onFocus={(e) => { if (allowManualQty) { editingQtyRef.current = true; e.target.select(); } }}
            className="h-8 w-11 px-1 text-center text-sm font-semibold tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />
          <button
            type="button" onClick={() => onSetQty(inCartQty + 1)}
            disabled={remaining <= 0}
            className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
            aria-label="Increase"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <Button
          type="button" size="sm"
          onClick={(e) => { e.stopPropagation(); onAdd(); }}
          disabled={remaining <= 0}
          className="h-8 gap-1 rounded-lg px-2.5 text-xs"
        >
          <Plus className="h-3.5 w-3.5" /> Add
        </Button>
      )}
    </div>
  );
}



function CartItem({
  line, onQty, onPrice, onRemove, allowManualQty = true, allowChangePrice = true,
}: {
  line: Line;
  onQty: (q: number) => void;
  onPrice: (v: number) => void;
  onRemove: () => void;
  allowManualQty?: boolean;
  allowChangePrice?: boolean;
}) {
  const [qtyDraft, setQtyDraft] = useState<string>(String(line.qty));
  const qtyInputRef = useRef<HTMLInputElement | null>(null);
  const editingQtyRef = useRef(false);

  useEffect(() => {
    if (!editingQtyRef.current) setQtyDraft(String(line.qty));
  }, [line.qty]);

  const applyQtyDraft = (raw: string, commit = false) => {
    const cleaned = raw.replace(/[^\d]/g, "");
    if (cleaned === "") {
      setQtyDraft(commit ? "1" : "");
      onQty(1);
      return;
    }

    const n = parseInt(cleaned, 10);
    if (!Number.isFinite(n) || n < 1) {
      setQtyDraft("1");
      onQty(1);
      return;
    }

    if (n > line.stock) {
      toast.error(`Insufficient Stock — only ${line.stock} available`);
      setQtyDraft(String(line.stock));
      onQty(line.stock);
      return;
    }

    setQtyDraft(String(n));
    onQty(n);
  };

  const commitQty = (raw: string) => {
    editingQtyRef.current = false;
    applyQtyDraft(raw, true);
  };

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
            max={line.stock}
            step={1}
            data-vaul-no-drag
            value={qtyDraft}
            readOnly={!allowManualQty}
            onChange={(e) => { if (allowManualQty) applyQtyDraft(e.target.value); }}
            onBlur={(e) => { if (allowManualQty) commitQty(e.target.value); }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") { e.preventDefault(); (e.target as HTMLInputElement).blur(); }
            }}
            onPointerDown={(e) => {
              e.stopPropagation();
              if (allowManualQty) window.requestAnimationFrame(() => qtyInputRef.current?.focus());
            }}
            onClick={(e) => { e.stopPropagation(); if (allowManualQty) { e.currentTarget.focus(); e.currentTarget.select(); } }}
            onFocus={(e) => { if (allowManualQty) { editingQtyRef.current = true; e.target.select(); } }}
            className="h-7 w-14 px-1 text-center text-sm tabular-nums [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
          />

          <button
            type="button" onClick={() => onQty(line.qty + 1)}
            disabled={line.qty >= line.stock}
            className="flex h-7 w-7 items-center justify-center rounded-md bg-muted hover:bg-muted/70 disabled:opacity-40"
          >
            <Plus className="h-3 w-3" />
          </button>
          <Input
            type="number" step="0.01" inputMode="decimal"
            value={line.price}
            readOnly={!allowChangePrice}
            onChange={(e) => { if (allowChangePrice) onPrice(Number(e.target.value) || 0); }}
            className="h-7 w-20 px-1 text-right text-sm tabular-nums"
          />
        </div>
      </div>
      <div className="flex flex-col items-end gap-1">
        <p className="text-sm font-semibold tabular-nums">SAR {(line.qty * line.price).toFixed(2)}</p>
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
