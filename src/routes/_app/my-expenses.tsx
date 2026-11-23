import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { cn } from "@/lib/utils";
import { AllEmployeeWalletPage } from "@/components/employee-wallet-all";
import { MyWalletPage } from "@/components/employee-wallet-mine";

// One Wallet page for everyone.
//  • Admin / Manager → all employees' wallets (verify, filters, export, categories),
//    plus a "My Wallet" tab when their own login is linked to an employee record.
//  • Everyone else   → only their own wallet (unchanged behaviour).
// Data access is still enforced by the database (RLS), not by this page.
export const Route = createFileRoute("/_app/my-expenses")({
  component: WalletPage,
  head: () => ({ meta: [
    { title: "Wallet — Shriah ERP" },
    { name: "description", content: "Employee wallet deposits and expenses." },
  ] }),
});

function WalletPage() {
  const { user } = useAuth();
  const { isAdmin, isManager } = useUserAccess();
  const isReviewer = isAdmin || isManager;
  const [tab, setTab] = useState<"all" | "mine">("all");

  const { data: ownEmployee } = useQuery({
    queryKey: ["my-employee-link", user?.id],
    enabled: !!user?.id && isReviewer,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employees")
        .select("id, name, shop_name")
        .eq("user_id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data as { id: string; name: string; shop_name: string | null } | null;
    },
  });

  if (!isReviewer) return <MyWalletPage />;
  if (!ownEmployee) return <AllEmployeeWalletPage />;

  return (
    <div className="space-y-3">
      <div className="mobile-page-stack !pb-0">
        <div className="flex gap-1.5">
          {([["all", "All employees"], ["mine", "My Wallet"]] as const).map(([k, label]) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                tab === k ? "border-primary bg-primary/10 text-primary" : "border-border/60 text-muted-foreground hover:border-primary/40",
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {tab === "all" ? <AllEmployeeWalletPage /> : <MyWalletPage />}
    </div>
  );
}
