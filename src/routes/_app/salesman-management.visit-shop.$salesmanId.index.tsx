import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, MapPin, ShieldCheck, ShieldAlert, Camera, Search, ExternalLink } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { getVisitPhotoUrl } from "@/lib/shop-visit";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman-management/visit-shop/$salesmanId/")({
  component: VisitShopAdminList,
});

type Range = "today" | "yesterday" | "weekly" | "monthly";

function rangeToDates(r: Range): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  if (r === "yesterday") start.setDate(start.getDate() - 1);
  if (r === "weekly") start.setDate(start.getDate() - 7);
  if (r === "monthly") start.setDate(start.getDate() - 30);
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  if (r === "yesterday") end.setDate(end.getDate() - 1);
  return { from: start.toISOString(), to: end.toISOString() };
}

function VisitPhoto({ path }: { path: string }) {
  const { data: url } = useQuery({
    queryKey: ["visit-photo", path],
    staleTime: 60 * 60_000,
    queryFn: () => getVisitPhotoUrl(path),
  });
  return url ? (
    <img src={url} alt="" className="h-full w-full object-cover" loading="lazy" />
  ) : (
    <div className="flex h-full w-full items-center justify-center bg-muted">
      <Camera className="h-5 w-5 text-muted-foreground" />
    </div>
  );
}

function VisitShopAdminList() {
  const { salesmanId } = Route.useParams();
  const [range, setRange] = useState<Range>("today");
  const [status, setStatus] = useState<string>("all");
  const [q, setQ] = useState("");

  const { from, to } = useMemo(() => rangeToDates(range), [range]);

  const { data: visits = [], isLoading } = useQuery({
    queryKey: ["admin-visits", salesmanId, from, to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("shop_visits")
        .select("*")
        .eq("salesman_id", salesmanId)
        .gte("visited_at", from).lte("visited_at", to)
        .order("visited_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });

  const filtered = useMemo(() => {
    return visits.filter((v: any) => {
      if (status !== "all" && v.status !== status) return false;
      const n = q.trim().toLowerCase();
      if (n && !v.customer_name?.toLowerCase().includes(n)) return false;
      return true;
    });
  }, [visits, status, q]);

  const stats = useMemo(() => {
    const total = visits.length;
    const verified = visits.filter((v: any) => v.status === "verified").length;
    const suspicious = visits.filter((v: any) => v.status === "suspicious").length;
    return { total, verified, suspicious };
  }, [visits]);

  return (
    <div className="mx-auto max-w-5xl space-y-4 px-4 py-4">
      <div className="flex items-center gap-2">
        <Link
          to="/salesman-management/$salesmanId"
          params={{ salesmanId }}
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/60 hover:bg-muted"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div>
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            Location
          </p>
          <h1 className="text-lg font-semibold">Shop Visits</h1>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Total visits</p>
          <p className="mt-1 text-2xl font-semibold">{stats.total}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Photos</p>
          <p className="mt-1 text-2xl font-semibold">{stats.total}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Verified</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-500">{stats.verified}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Suspicious</p>
          <p className="mt-1 text-2xl font-semibold text-amber-500">{stats.suspicious}</p>
        </Card>
      </div>

      {/* Filters */}
      <Card className="flex flex-wrap items-end gap-2 p-3">
        <div className="min-w-[120px]">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Range</label>
          <Select value={range} onValueChange={(v) => setRange(v as Range)}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="today">Today</SelectItem>
              <SelectItem value="yesterday">Yesterday</SelectItem>
              <SelectItem value="weekly">Last 7 days</SelectItem>
              <SelectItem value="monthly">Last 30 days</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-[120px]">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Status</label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="verified">Verified</SelectItem>
              <SelectItem value="suspicious">Suspicious</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="min-w-[200px] flex-1">
          <label className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Search</label>
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Customer name" className="h-9 pl-9" />
          </div>
        </div>
      </Card>

      {/* Visit cards */}
      {isLoading ? (
        <p className="py-10 text-center text-sm text-muted-foreground">Loading…</p>
      ) : filtered.length === 0 ? (
        <p className="py-10 text-center text-sm text-muted-foreground">No visits in this range.</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((v: any) => (
            <Card key={v.id} className="overflow-hidden">
              <div className="relative aspect-video w-full bg-muted">
                <VisitPhoto path={v.photo_url} />
                <Badge
                  className={cn(
                    "absolute right-2 top-2 border-0 text-[10px]",
                    v.status === "verified" ? "bg-emerald-500 text-white" : "bg-amber-500 text-white",
                  )}
                >
                  {v.status === "verified" ? (
                    <><ShieldCheck className="mr-1 h-3 w-3" /> Verified</>
                  ) : (
                    <><ShieldAlert className="mr-1 h-3 w-3" /> Suspicious</>
                  )}
                </Badge>
              </div>
              <div className="space-y-1.5 p-3">
                <p className="truncate text-sm font-semibold">{v.customer_name}</p>
                <p className="text-[11px] text-muted-foreground">
                  {new Date(v.visited_at).toLocaleString()}
                </p>
                <p className="line-clamp-2 text-[11px] text-muted-foreground">
                  <MapPin className="mr-1 inline h-3 w-3" />
                  {v.address ?? `${v.lat.toFixed(4)}, ${v.lng.toFixed(4)}`}
                </p>
                <div className="flex gap-1.5 pt-1">
                  <Button asChild size="sm" variant="outline" className="h-7 flex-1 text-[11px]">
                    <Link
                      to="/salesman-management/visit-shop/$salesmanId/$visitId"
                      params={{ salesmanId, visitId: v.id }}
                    >
                      Details
                    </Link>
                  </Button>
                  <Button asChild size="sm" variant="outline" className="h-7 w-7 p-0">
                    <a
                      href={`https://www.google.com/maps?q=${v.lat},${v.lng}`}
                      target="_blank" rel="noreferrer"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
