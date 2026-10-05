import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ShieldAlert, LogOut } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/no-access")({
  component: NoAccessPage,
});

function NoAccessPage() {
  const nav = useNavigate();
  const signOut = async () => {
    await supabase.auth.signOut();
    nav({ to: "/login" });
  };
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
          <ShieldAlert className="h-7 w-7" />
        </span>
        <h1 className="font-display text-2xl font-bold">No workspace assigned</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Your account has no pages assigned yet. Please ask an admin to grant
          access from <span className="font-medium text-foreground">Team &amp; Access</span>.
        </p>
        <Button onClick={signOut} variant="outline" className="mt-6 gap-2">
          <LogOut className="h-4 w-4" /> Sign out
        </Button>
      </div>
    </div>
  );
}
