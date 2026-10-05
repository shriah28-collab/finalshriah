import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";

export const Route = createFileRoute("/")({
  component: RoleBasedHome,
});

function RoleBasedHome() {
  const { user, loading: authLoading } = useAuth();
  const access = useUserAccess();

  if (authLoading) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Restoring session…</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace />;
  }

  if (access.loading) {
    return <div className="flex min-h-screen items-center justify-center text-muted-foreground">Loading workspace…</div>;
  }

  return <Navigate to={access.primaryRoute as any} replace />;
}