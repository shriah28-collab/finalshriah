import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, ExternalLink, Battery, Wifi, Clock, ShieldCheck, ShieldAlert, Camera } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { getVisitPhotoUrl } from "@/lib/shop-visit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman-management/visit-shop/$salesmanId/$visitId")({
  component: VisitDetailPage,
});

function VisitDetailPage() {
  const { salesmanId, visitId } = Route.useParams();

  const { data: v, isLoading } = useQuery({
    queryKey: ["visit-detail", visitId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_visits")
        .select("*")
        .eq("id", visitId).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const { data: photoUrl } = useQuery({
    queryKey: ["visit-photo", v?.photo_url],
    enabled: !!v?.photo_url,
    staleTime: 60 * 60_000,
    queryFn: () => getVisitPhotoUrl(v!.photo_url),
  });

  const { data: neighbors = [] } = useQuery({
    queryKey: ["visit-neighbors", v?.id],
    enabled: !!v,
    queryFn: async () => {
      const { data } = await supabase
        .from("shop_visits")
        .select("id, customer_name, visited_at")
        .eq("salesman_id", salesmanId)
        .order("visited_at", { ascending: true });
      return data ?? [];
    },
  });

  if (isLoading) return <p className="p-8 text-center text-sm text-muted-foreground">Loading…</p>;
  if (!v) return <p className="p-8 text-center text-sm text-muted-foreground">Visit not found.</p>;

  const idx = neighbors.findIndex((n: any) => n.id === v.id);
  const prev = idx > 0 ? neighbors[idx - 1] : null;
  const next = idx >= 0 && idx < neighbors.length - 1 ? neighbors[idx + 1] : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <div className="flex items-center gap-2">
        <Link
          to="/salesman-management/visit-shop/$salesmanId"
          params={{ salesmanId }}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/60 hover:bg-muted"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            Visit
          </p>
          <h1 className="truncate text-lg font-semibold">{v.customer_name}</h1>
        </div>
        <Badge
          className={cn(
            "border-0",
            v.status === "verified" ? "bg-emerald-500 text-white" : "bg-amber-500 text-white",
          )}
        >
          {v.status === "verified" ? <ShieldCheck className="mr-1 h-3 w-3" /> : <ShieldAlert className="mr-1 h-3 w-3" />}
          {v.status}
        </Badge>
      </div>

      <Card className="overflow-hidden">
        {photoUrl ? (
          <img src={photoUrl} alt="Shop" className="w-full max-h-[520px] object-contain bg-black" />
        ) : (
          <div className="flex aspect-video items-center justify-center bg-muted">
            <Camera className="h-8 w-8 text-muted-foreground" />
          </div>
        )}
      </Card>

      <div className="grid gap-2 sm:grid-cols-2">
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Visit time</p>
          <p className="text-sm font-medium"><Clock className="mr-1 inline h-3.5 w-3.5" />{new Date(v.visited_at).toLocaleString()}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Device time</p>
          <p className="text-sm font-medium">{v.device_time ? new Date(v.device_time).toLocaleString() : "—"}</p>
        </Card>
        <Card className="p-3 sm:col-span-2">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Address</p>
          <p className="text-sm"><MapPin className="mr-1 inline h-3.5 w-3.5" />{v.address ?? `${v.lat.toFixed(5)}, ${v.lng.toFixed(5)}`}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">GPS accuracy</p>
          <p className="text-sm font-medium">{v.gps_accuracy ? `±${Math.round(v.gps_accuracy)} m` : "—"}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Battery</p>
          <p className="text-sm font-medium"><Battery className="mr-1 inline h-3.5 w-3.5" />{v.battery_pct != null ? `${v.battery_pct}%` : "—"}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Network</p>
          <p className="text-sm font-medium capitalize"><Wifi className="mr-1 inline h-3.5 w-3.5" />{v.network_status ?? "—"}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Coordinates</p>
          <p className="text-sm font-mono">{v.lat.toFixed(5)}, {v.lng.toFixed(5)}</p>
        </Card>
      </div>

      <Button asChild variant="outline" className="w-full">
        <a href={`https://www.google.com/maps?q=${v.lat},${v.lng}`} target="_blank" rel="noreferrer">
          <ExternalLink className="mr-2 h-4 w-4" /> Open in Google Maps
        </a>
      </Button>

      {v.notes && (
        <Card className="p-3">
          <p className="mb-1 text-[10px] uppercase tracking-wider text-muted-foreground">Notes</p>
          <p className="whitespace-pre-wrap text-sm">{v.notes}</p>
        </Card>
      )}

      {v.suspicious_reasons?.length ? (
        <Card className="border-amber-500/40 bg-amber-500/5 p-3">
          <p className="mb-1 text-[10px] font-semibold uppercase tracking-wider text-amber-600">Flagged reasons</p>
          <ul className="list-inside list-disc text-sm">
            {v.suspicious_reasons.map((r: string) => <li key={r}>{r.replace(/_/g, " ")}</li>)}
          </ul>
        </Card>
      ) : null}

      <div className="grid grid-cols-2 gap-2">
        {prev ? (
          <Button asChild variant="outline" className="justify-start">
            <Link to="/salesman-management/visit-shop/$salesmanId/$visitId" params={{ salesmanId, visitId: prev.id }}>
              ← {prev.customer_name}
            </Link>
          </Button>
        ) : <div />}
        {next ? (
          <Button asChild variant="outline" className="justify-end">
            <Link to="/salesman-management/visit-shop/$salesmanId/$visitId" params={{ salesmanId, visitId: next.id }}>
              {next.customer_name} →
            </Link>
          </Button>
        ) : <div />}
      </div>
    </div>
  );
}
