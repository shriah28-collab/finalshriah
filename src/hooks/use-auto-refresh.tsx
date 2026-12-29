import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { DATA_WRITTEN_EVENT } from "@/lib/data-written";

// Business tables other people may change; any change refreshes what is on screen.
const LIVE_TABLES = [
  "shop_entries", "shop_sales", "shop_purchases", "shop_products", "pos_payments", "pos_customers",
  "wholesale_expenses", "employee_expenses", "employee_entries", "company_transactions", "vault_documents",
  "vault_transactions", "daily_closings", "parties", "transactions", "sales_returns", "cash_handovers",
  "overview_entries", "pt_entries", "purchaser_companies", "price_compare_records", "shop_orders", "employees",
];

// Self-contained areas: their data is shown only by their own screens, so a change there refreshes only them,
// and changes elsewhere (sales, shop entries, …) leave them alone.
const AREAS: { tables: string[]; key: RegExp }[] = [
  { tables: ["vault_documents", "vault_transactions"], key: /^vault$/ },
  { tables: ["price_compare_records"], key: /^(price-compare|pc-)/ },
];

export function areaOf(table: string): number {
  return AREAS.findIndex((a) => a.tables.includes(table));
}

/** Whether a query must be re-fetched after others changed these areas (-1 = the general business data). */
export function needsRefresh(queryKey: readonly unknown[], changed: ReadonlySet<number>): boolean {
  const name = String(queryKey[0] ?? "");
  const own = AREAS.findIndex((a) => a.key.test(name));
  return changed.has(own);
}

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
    let pendingWhileHidden = false;
    // This device's own saves refresh quickly. Changes made by other people are batched: with many staff
    // entering data, refreshing every screen on every change made the whole app slow and heavy.
    let own = false;
    const changed = new Set<number>();
    const run = () => {
      last = Date.now();
      const all = own, areas = new Set(changed);
      own = false; changed.clear();
      void qc.invalidateQueries(all ? undefined : { predicate: (q) => needsRefresh(q.queryKey, areas) });
    };
    const refresh = (delay: number, minGap: number) => {
      if (typeof document !== "undefined" && document.hidden) { pendingWhileHidden = true; return; }
      clearTimeout(timer);
      timer = setTimeout(() => {
        const wait = minGap - (Date.now() - last);
        if (wait > 0) { timer = setTimeout(run, wait); return; }
        run();
      }, delay);
    };
    const onVisible = () => { if (!document.hidden && pendingWhileHidden) { pendingWhileHidden = false; refresh(300, 1500); } };
    document.addEventListener("visibilitychange", onVisible);
    const onWritten = () => { own = true; refresh(350, 1500); };
    window.addEventListener(DATA_WRITTEN_EVENT, onWritten);
    let channel: ReturnType<typeof supabase.channel> | undefined;
    try {
      channel = supabase.channel("erp-live-data");
      for (const table of LIVE_TABLES) channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, () => { changed.add(areaOf(table)); refresh(1500, 6000); });
      channel.subscribe();
    } catch { /* realtime is best-effort */ }
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(DATA_WRITTEN_EVENT, onWritten);
      if (channel) void supabase.removeChannel(channel);
    };
  }, [qc, enabled]);
}
