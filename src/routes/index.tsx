import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";

export const Route = createFileRoute("/")({
  head: () => ({ meta: [
    { title: "Workspace — Shriah ERP" }, { name: "description", content: "Your Shriah business workspace." },
    { property: "og:title", content: "Workspace — Shriah ERP" }, { property: "og:description", content: "Open your permitted Shriah workspace." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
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