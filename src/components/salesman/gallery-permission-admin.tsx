import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Images, ShieldAlert, ShieldCheck, ShieldX, User, Clock, Hash } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useActiveSalesmen, salesmanLabel } from "@/hooks/use-active-salesmen";
import { fetchAllPermissions } from "@/lib/salesman-gallery";

function fmt(ts: string | null | undefined) {
  if (!ts) return "Never";
  return new Date(ts).toLocaleString(undefined, {
    day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
  });
}

export function GalleryPermissionAdminTab() {
  const navigate = useNavigate();
  const { data: salesmen = [], isLoading } = useActiveSalesmen();

  const { data: perms = {} } = useQuery({
    queryKey: ["admin-gallery-permissions"],
    queryFn: fetchAllPermissions,
    refetchInterval: 30_000,
  });

  const { data: avatars = {} } = useQuery<Record<string, string | null>>({
    queryKey: ["gallery-permission-avatars"],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id,avatar_url");
      const m: Record<string, string | null> = {};
      for (const p of (data ?? []) as any[]) m[p.id] = p.avatar_url ?? null;
      return m;
    },
  });

  if (isLoading) {
    return <p className="px-1 py-6 text-sm text-muted-foreground">Loading salesmen…</p>;
  }
  if (!salesmen.length) {
    return <p className="px-1 py-6 text-sm text-muted-foreground">No active salesmen found.</p>;
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-2 px-1">
        <Images className="h-4 w-4 text-primary" />
        <p className="text-[12.5px] text-muted-foreground">
          Gallery permission status and synced photo counts per salesman.
        </p>
      </div>

      {salesmen.map((s) => {
        const avatar = avatars[s.id];
        const p = perms[s.id];
        const status = p?.status ?? "not_granted";
        return (
          <Card key={s.id} className="flex items-center gap-3 p-3">
            {avatar ? (
              <img
                src={avatar}
                alt={`${salesmanLabel(s)} profile photo`}
                className="h-11 w-11 shrink-0 rounded-full object-cover ring-1 ring-border"
                loading="lazy"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground ring-1 ring-border">
                <User className="h-5 w-5" />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-medium">{salesmanLabel(s)}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                {status === "granted" ? (
                  <Badge className="gap-1 bg-emerald-500/15 text-[10.5px] text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400">
                    <ShieldCheck className="h-3 w-3" /> Granted
                  </Badge>
                ) : status === "revoked" ? (
                  <Badge className="gap-1 bg-amber-500/15 text-[10.5px] text-amber-600 hover:bg-amber-500/15 dark:text-amber-400">
                    <ShieldX className="h-3 w-3" /> Revoked
                  </Badge>
                ) : (
                  <Badge variant="secondary" className="gap-1 text-[10.5px] text-muted-foreground">
                    <ShieldAlert className="h-3 w-3" /> Not Granted
                  </Badge>
                )}
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Hash className="h-3 w-3" />
                  {p?.total_photos ?? 0} photos
                </span>
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" />
                  {fmt(p?.last_sync_at)}
                </span>
              </div>
            </div>

            <Button
              size="sm"
              variant="outline"
              className="shrink-0 rounded-full"
              onClick={() =>
                navigate({
                  to: "/salesman-management/gallery/$salesmanId",
                  params: { salesmanId: s.id },
                })
              }
            >
              View Gallery
            </Button>
          </Card>
        );
      })}
    </div>
  );
}
