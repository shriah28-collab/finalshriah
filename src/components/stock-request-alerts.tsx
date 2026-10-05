import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";

/**
 * Admin-only realtime listener for new Salesman Stock Requests.
 * - Mounts once inside the admin layout.
 * - On INSERT into salesman_stock_requests, shows a toast (grouped per submission).
 * - Invalidates admin queries so the Stock Requests page count updates live.
 */
export function StockRequestAlerts() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const seen = useRef<Set<string>>(new Set());
  const enabled = access.isAdmin || access.isManager || access.roles.includes("super_admin");

  useEffect(() => {
    if (!enabled) return;
    const channel = supabase
      .channel("admin-salesman-stock-requests")
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "salesman_stock_requests" },
        async (payload) => {
          const row: any = payload.new;
          if (!row) return;
          // Group by (salesman_id + created_at) so a multi-line request only toasts once.
          const key = `${row.salesman_id}::${row.created_at}`;
          if (seen.current.has(key)) {
            qc.invalidateQueries({ queryKey: ["admin-stock-requests"] });
            return;
          }
          seen.current.add(key);

          let salesmanName = "A salesman";
          try {
            const { data } = await supabase
              .from("profiles")
              .select("full_name, email")
              .eq("id", row.salesman_id)
              .maybeSingle();
            if (data) salesmanName = data.full_name || data.email || salesmanName;
          } catch { /* noop */ }

          toast.message("📦 New Stock Request", {
            description: `${salesmanName} has requested stock.`,
            duration: 6000,
            action: {
              label: "Review",
              onClick: () => {
                try { window.location.href = `/salesman-management/${row.salesman_id}`; } catch { /* noop */ }
              },
            },
          });

          if (typeof window !== "undefined" && "Notification" in window && Notification.permission === "granted") {
            try {
              const n = new Notification("New Stock Request", {
                body: `${salesmanName} has requested stock.`,
                tag: `stock-req-${key}`,
                icon: "/favicon.ico",
              });
              n.onclick = () => { try { window.focus(); } catch { /* noop */ } n.close(); };
            } catch { /* noop */ }
          }

          qc.invalidateQueries({ queryKey: ["admin-stock-requests"] });
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, [enabled, qc]);

  return null;
}
