import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Printer, FileDown, FileSpreadsheet, MapPin, Clock, Play, Pause,
  Users, Gauge, Route as RouteIcon, Navigation2, CalendarDays,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  useArchivedDay, ArchivedRouteMap, fmtDistance, fmtDuration,
} from "@/components/salesman/location-tab";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman-management/route-history/$salesmanId/$date")({
  component: RouteHistoryDetailPage,
});

type Ping = {
  lat: number; lng: number; captured_at: string;
  speed: number | null; accuracy: number | null;
};

function haversine(a: [number, number], b: [number, number]) {
  const R = 6371000, toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function RouteHistoryDetailPage() {
  const { salesmanId, date } = Route.useParams();
  const printRef = useRef<HTMLDivElement>(null);

  const { data: salesman } = useQuery({
    queryKey: ["profile", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("profiles")
        .select("id,name,email").eq("id", salesmanId).maybeSingle();
      return data as { id: string; name: string | null; email: string | null } | null;
    },
  });

  const { data: day, isFetching } = useArchivedDay(salesmanId, date);

  // Fetch raw pings for the day for detailed timeline (visits + speed)
  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-day-pings", salesmanId, date],
    queryFn: async () => {
      const from = new Date(`${date}T00:00:00`);
      const to = new Date(`${date}T23:59:59`);
      const { data } = await supabase
        .from("salesman_locations")
        .select("lat,lng,captured_at,speed,accuracy")
        .eq("user_id", salesmanId)
        .gte("captured_at", from.toISOString())
        .lte("captured_at", to.toISOString())
        .order("captured_at", { ascending: true })
        .limit(5000);
      return (data ?? []) as any;
    },
  });

  const { data: customers = [] } = useQuery({
    queryKey: ["sm-loc-customers", salesmanId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("salesman_customer_assignments")
        .select("id,customer_name,gps_lat,gps_lng,area,address_line")
        .eq("salesman_id", salesmanId)
        .not("gps_lat", "is", null);
      return (data ?? []) as Array<{
        id: string; customer_name: string; gps_lat: number; gps_lng: number;
        area: string | null; address_line: string | null;
      }>;
    },
  });

  const visits = useMemo(() => {
    const RADIUS = 100;
    const out: Array<{
      customerId: string; customerName: string; address: string | null;
      arrival: string; departure: string; duration: number;
      status: "visited" | "quick";
    }> = [];
    for (const c of customers) {
      let inZone = false, start = "", end = "";
      for (const p of pings) {
        const d = haversine([c.gps_lat, c.gps_lng], [p.lat, p.lng]);
        if (d <= RADIUS) {
          if (!inZone) { start = p.captured_at; inZone = true; }
          end = p.captured_at;
        } else if (inZone) {
          const dur = new Date(end).getTime() - new Date(start).getTime();
          out.push({ customerId: c.id, customerName: c.customer_name, address: c.address_line,
            arrival: start, departure: end, duration: dur, status: dur >= 3 * 60_000 ? "visited" : "quick" });
          inZone = false;
        }
      }
      if (inZone) {
        const dur = new Date(end).getTime() - new Date(start).getTime();
        out.push({ customerId: c.id, customerName: c.customer_name, address: c.address_line,
          arrival: start, departure: end, duration: dur, status: dur >= 3 * 60_000 ? "visited" : "quick" });
      }
    }
    return out.sort((a, b) => new Date(a.arrival).getTime() - new Date(b.arrival).getTime());
  }, [pings, customers]);

  const handlePrint = () => window.print();

  const handleExcel = () => {
    if (!day) return;
    const header = ["Metric", "Value"].join(",");
    const rows = [
      ["Date", day.route_date],
      ["Start", day.start_time ?? ""],
      ["End", day.end_time ?? ""],
      ["Total Distance (m)", String(day.total_distance_m)],
      ["Moving Time (ms)", String(day.moving_time_ms)],
      ["Idle Time (ms)", String(day.idle_time_ms)],
      ["Avg Speed (km/h)", day.avg_speed_kmh.toFixed(2)],
      ["Max Speed (km/h)", day.max_speed_kmh.toFixed(2)],
      ["Customers Visited", String(day.total_visits)],
      ["Stops", String(day.total_stops)],
      ["Total Pings", String(day.total_pings)],
    ].map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","));
    const visitsCsv = [
      "",
      "Visit Timeline",
      ["Customer", "Address", "Arrival", "Departure", "Duration (min)", "Status"].join(","),
      ...visits.map((v) =>
        [v.customerName, v.address ?? "", new Date(v.arrival).toLocaleString(),
          new Date(v.departure).toLocaleString(), (v.duration / 60_000).toFixed(1), v.status]
          .map((x) => `"${String(x).replace(/"/g, '""')}"`).join(",")
      ),
    ].join("\n");
    const csv = [header, ...rows, visitsCsv].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `route-${date}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-3 pb-24 md:p-5" ref={printRef}>
      {/* Header */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="ghost" size="icon" className="h-9 w-9">
          <Link to="/salesman-management/route-history/$salesmanId" params={{ salesmanId }}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Route Details · {salesman?.name || salesman?.email || "Salesman"}
          </p>
          <h1 className="truncate text-lg font-bold">
            {new Date(date).toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={handlePrint}><Printer className="mr-1.5 h-3.5 w-3.5" /> Print</Button>
          <Button size="sm" variant="outline" onClick={handlePrint}><FileDown className="mr-1.5 h-3.5 w-3.5" /> PDF</Button>
          <Button size="sm" variant="outline" onClick={handleExcel}><FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" /> Excel</Button>
        </div>
      </div>

      {isFetching ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Loading route…</Card>
      ) : !day ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">No route saved for this date.</Card>
      ) : (
        <>
          {/* Summary */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kpi icon={RouteIcon} label="Total Distance" value={fmtDistance(day.total_distance_m)} />
            <Kpi icon={Play} label="Moving Time" value={fmtDuration(day.moving_time_ms)} />
            <Kpi icon={Pause} label="Idle Time" value={fmtDuration(day.idle_time_ms)} />
            <Kpi icon={Gauge} label="Max Speed" value={`${day.max_speed_kmh.toFixed(1)} km/h`} />
            <Kpi icon={Navigation2} label="Avg Speed" value={`${day.avg_speed_kmh.toFixed(1)} km/h`} />
            <Kpi icon={Users} label="Customers Visited" value={String(day.total_visits)} />
            <Kpi icon={MapPin} label="Stops" value={String(day.total_stops)} />
            <Kpi icon={Clock} label="GPS Points" value={String(day.total_pings)} />
          </div>

          {/* Map + Replay */}
          {day.route_points?.length ? (
            <ArchivedRouteMap points={day.route_points} />
          ) : (
            <Card className="p-8 text-center text-sm text-muted-foreground">No GPS trail recorded.</Card>
          )}

          {/* Visit Timeline */}
          <Card className="p-0">
            <div className="border-b px-4 py-3 text-sm font-semibold">
              Customer Visit Timeline ({visits.length})
            </div>
            {visits.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">No customer visits detected.</p>
            ) : (
              <ol className="divide-y">
                {visits.map((v, i) => (
                  <li key={i} className="flex items-start gap-3 p-3">
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                      {i + 1}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold">{v.customerName}</p>
                        <Badge variant="outline" className={cn(
                          "text-[10px]",
                          v.status === "visited"
                            ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            : "border-amber-500/40 text-amber-700 dark:text-amber-300",
                        )}>
                          {v.status === "visited" ? "Visited" : "Quick Stop"}
                        </Badge>
                      </div>
                      {v.address && <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{v.address}</p>}
                      <p className="mt-1 text-[11px] text-muted-foreground">
                        <span className="text-foreground">{new Date(v.arrival).toLocaleTimeString()}</span>
                        {" → "}
                        <span className="text-foreground">{new Date(v.departure).toLocaleTimeString()}</span>
                        {" · Duration "}
                        <span className="text-foreground">{fmtDuration(v.duration)}</span>
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {/* Timeline start/end */}
          <Card className="grid grid-cols-1 gap-3 p-4 md:grid-cols-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Journey Start</p>
              <p className="mt-0.5 text-sm font-medium">
                {day.start_time ? new Date(day.start_time).toLocaleString() : "—"}
              </p>
              {day.first_lat != null && (
                <p className="text-[11px] text-muted-foreground">{day.first_lat.toFixed(5)}, {day.first_lng?.toFixed(5)}</p>
              )}
            </div>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Journey End</p>
              <p className="mt-0.5 text-sm font-medium">
                {day.end_time ? new Date(day.end_time).toLocaleString() : "—"}
              </p>
              {day.last_lat != null && (
                <p className="text-[11px] text-muted-foreground">{day.last_lat.toFixed(5)}, {day.last_lng?.toFixed(5)}</p>
              )}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function Kpi({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <Card className="flex items-center gap-3 p-3">
      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
        <p className="truncate text-sm font-semibold">{value}</p>
      </div>
    </Card>
  );
}
