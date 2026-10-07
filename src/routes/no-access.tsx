import { createFileRoute, Navigate, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, LogOut, RefreshCw } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";

export const Route = createFileRoute("/no-access")({
  head: () => ({ meta: [{ title: "No workspace assigned — ShRiAh ERP" }, { name: "description", content: "Your account has no pages assigned yet." }] }),
  component: NoAccessPage,
});

function NoAccessPage() {
  const nav = useNavigate();
  const qc = useQueryClient();
  const { user, loading: authLoading } = useAuth();
  const access = useUserAccess();
  const recheck = () => qc.invalidateQueries({ refetchType: "all" });
  // Always re-resolve access fresh here so a newly assigned role is picked up.
  useEffect(() => { if (user) recheck(); }, [user?.id]);
  const signOut = async () => { await supabase.auth.signOut(); nav({ to: "/login" }); };

  if (!authLoading && !user) return <Navigate to="/login" replace />;
  if (user && !access.loading && access.primaryRoute !== "/no-access") return <Navigate to={access.primaryRoute as any} replace />;
  if (authLoading || access.loading) return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Checking access…</div>;

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="font-display text-2xl font-bold">No workspace assigned</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account has no pages assigned yet. Please ask an admin to give you a role in
          <span className="font-medium text-foreground"> Rules By Ahsan</span> or page access in
          <span className="font-medium text-foreground"> Team &amp; Access</span>.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button onClick={recheck} className="gap-2"><RefreshCw className="h-4 w-4" /> Check again</Button>
          <Button onClick={signOut} variant="outline" className="gap-2"><LogOut className="h-4 w-4" /> Sign out</Button>
        </div>
      </div>
    </div>
  );
}
