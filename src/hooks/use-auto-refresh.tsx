import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DATA_WRITTEN_EVENT } from "@/lib/data-written";

// Business tables other people may change; any change refreshes what is on screen.
const LIVE_TABLES = [
  "shop_entries", "shop_sales", "shop_purchases", "shop_products", "pos_payments", "pos_customers",
  "wholesale_expenses", "employee_expenses", "employee_entries", "company_transactions", "vault_documents",
  "vault_transactions", "daily_closings", "parties", "transactions", "sales_returns", "cash_handovers",
  "overview_entries", "pt_entries", "price_compare_records", "shop_orders", "employees",
];

/**
 * Keeps every screen current without a manual refresh:
 *  - after this device saves anything, all on-screen data is re-fetched;
 *  - when someone else saves, the same happens a moment later (Supabase realtime).
 * Only queries that are currently displayed are re-fetched; others are marked stale.
 */
export function useAutoRefresh(enabled = true) {
  const qc = useQueryClient();
  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    const refresh = (delay: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        // At most one global refresh every 1.5s (guards against any refetch -> write -> refetch loop).
        const wait = 1500 - (Date.now() - last);
        if (wait > 0) { timer = setTimeout(() => { last = Date.now(); void qc.invalidateQueries(); }, wait); return; }
        last = Date.now();
        void qc.invalidateQueries();
      }, delay);
    };
    const onWritten = () => refresh(350);
    window.addEventListener(DATA_WRITTEN_EVENT, onWritten);
    let channel: ReturnType<typeof supabase.channel> | undefined;
    try {
      channel = supabase.channel("erp-live-data");
      for (const table of LIVE_TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => refresh(1200));
      channel.subscribe();
    } catch { /* realtime is best-effort */ }
    return () => {
      clearTimeout(timer);
      window.removeEventListener(DATA_WRITTEN_EVENT, onWritten);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [qc, enabled]);
}
