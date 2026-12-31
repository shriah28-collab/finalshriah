import { countsInCustomerBalance, unallocatedPaymentAmount } from "@/lib/customer-advances";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { fetchCompanyOpening } from "@/hooks/use-company-opening";
import { fetchAllRows } from "@/lib/fetch-all-rows";

/**
 * SINGLE SOURCE OF TRUTH for "Wholesale Value".
 *
 * Used by:
 *   - Wholesale Dashboard (Wholesale Value summary card)
 *   - Home / Summary page (Wholesale Current Value card)
 *   - Reports / Overview page (Warehouse breakdown)
 *
 * All three views MUST read from this hook so the numbers stay identical
 * regardless of which page the user is on. Do not re-implement this
 * calculation elsewhere.
 */
export const OPENING_BALANCE = 175_000; // fallback only; live value comes from get_company_opening()

export type WholesaleFinancials = {
  /** false = cost prices are hidden from this user: stock value and everything built on it is unknown, show "—". */
  costVisible: boolean;
  currentStock: number;
  receivable: number;
  warehouseValue: number;   // === Wholesale Value === currentStock + receivable
  convertedToCash: number;
  openingBalance: number;
  openingDue: number;
  salesDue: number;
  paidIn: number;
  /** Separate component — never subtracted from revenue or Wholesale Value. */
  wholesaleExpenses: number;
  /** Converted-to-cash minus Wholesale expenses. */
  netAfterExpenses: number;
};

export function useWholesaleFinancials(enabled = true) {
  return useQuery<WholesaleFinancials>({
    queryKey: ["wh-financials"],
    enabled,
    staleTime: Infinity,
    gcTime: 10 * 60_000,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const OPENING = await fetchCompanyOpening();
      const [costView, products, customers, sales, payments, expenses] = await Promise.all([
        (supabase as any).rpc("can_view_cost"),
        fetchAllRows(() => supabase.from("shop_products_safe").select("id,stock,purchase_price,price").eq("is_deleted", false)),
        fetchAllRows(() => supabase.from("pos_customers").select("opening_due").eq("is_deleted", false)),
        fetchAllRows(() => supabase.from("shop_sales" as any).select("due_amount").eq("is_deleted", false).neq("status", "cancelled")),
        fetchAllRows(() => supabase.from("pos_payments" as any).select("amount,allocated_amount,kind,shop_sales!pos_payments_sale_id_fkey(is_deleted)")),
        fetchAllRows(() => supabase.from("wholesale_expenses" as any).select("amount").eq("is_deleted", false)),
      ]);

      for (const result of [costView, products, customers, sales, payments, expenses]) {
        if (result.error) throw new Error(result.error.message ?? 'Could not load complete wholesale data');
      }

      // Current Stock = Σ(remaining qty × purchase/cost rate). Never use sale price.
      const currentStock = (products.data ?? []).reduce((s: number, p: any) => {
        const qty = Math.max(0, Number(p.stock ?? 0));
        const cost = Math.max(0, Number(p.purchase_price ?? 0));
        return s + qty * cost;
      }, 0);

      const openingDue = (customers.data ?? []).reduce(
        (s: number, r: any) => s + Number(r.opening_due ?? 0),
        0,
      );
      const dueSum = (sales.data ?? []).reduce(
        (s: number, r: any) => s + Number(r.due_amount ?? 0),
        0,
      );
      const paidIn = ((payments.data ?? []) as any[])
        .filter(countsInCustomerBalance)
        .reduce((s: number, r: any) => s + unallocatedPaymentAmount(r), 0);
      const receivable = Math.max(0, openingDue + dueSum - paidIn);

      const warehouseValue = currentStock + receivable;
      const convertedToCash = OPENING - warehouseValue;
      const wholesaleExpenses = ((expenses.data ?? []) as any[]).reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);

      return {
        costVisible: costView.data === true,
        currentStock,
        receivable,
        warehouseValue,
        convertedToCash,
        openingBalance: OPENING,
        openingDue,
        salesDue: dueSum,
        paidIn,
        wholesaleExpenses,
        netAfterExpenses: convertedToCash - wholesaleExpenses,
      };
    },
  });
}
