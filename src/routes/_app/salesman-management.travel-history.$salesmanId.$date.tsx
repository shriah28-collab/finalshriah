import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Printer, FileDown, FileSpreadsheet, Route as RouteIcon,
  Play, Pause, Gauge, Navigation2, Users, Clock, MapPin,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useArchivedDay, fmtDistance, fmtDuration } from "@/components/salesman/location-tab";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman-management/travel-history/$salesmanId/$date")({
  component: TravelHistoryDetailPage,
});

type Ping = {
  lat: number; lng: number; captured_at: string;
  speed: number | null;
};

function haversine(a: [number, number], b: [number, number]) {
  const R = 6371000, toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]), dLng = toRad(b[1] - a[1]);
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function TravelHistoryDetailPage() {
  const { salesmanId, date } = Route.useParams();

  const { data: salesman } = useQuery({
    queryKey: ["profile", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("profiles")
        .select("id,name,email").eq("id", salesmanId).maybeSingle();
      return data as { id: string; name: string | null; email: string | null } | null;
    },
  });

  const { data: day, isFetching } = useArchivedDay(salesmanId, date);

  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-day-pings-travel", salesmanId, date],
    queryFn: async () => {
      const from = new Date(`${date}T00:00:00`);
      const to = new Date(`${date}T23:59:59`);
      const { data } = await supabase
        .from("salesman_locations")
        .select("lat,lng,captured_at,speed")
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
        .select("id,customer_name,gps_lat,gps_lng")
        .eq("salesman_id", salesmanId)
        .not("gps_lat", "is", null);
      return (data ?? []) as Array<{ id: string; customer_name: string; gps_lat: number; gps_lng: number }>;
    },
  });

  // Bucket distance/speed into hourly bins for the sparkline
  const hourly = useMemo(() => {
    const bins: { hour: number; distance: number; moving: number; idle: number }[] =
      Array.from({ length: 24 }, (_, i) => ({ hour: i, distance: 0, moving: 0, idle: 0 }));
    for (let i = 1; i < pings.length; i++) {
      const prev = pings[i - 1], cur = pings[i];
      const d = haversine([prev.lat, prev.lng], [cur.lat, cur.lng]);
      const dt = new Date(cur.captured_at).getTime() - new Date(prev.captured_at).getTime();
      const h = new Date(cur.captured_at).getHours();
      bins[h].distance += d;
      if (dt > 0 && dt < 5 * 60_000) {
        if (d > 5) bins[h].moving += dt; else bins[h].idle += dt;
      }
    }
    return bins;
  }, [pings]);

  const maxDist = Math.max(1, ...hourly.map((b) => b.distance));

  const visitedNames = useMemo(() => {
    const set = new Map<string, string>();
    for (const c of customers) {
      for (const p of pings) {
        if (haversine([c.gps_lat, c.gps_lng], [p.lat, p.lng]) <= 100) {
          set.set(c.id, c.customer_name); break;
        }
      }
    }
    return Array.from(set.values());
  }, [pings, customers]);

  const timeline = useMemo(() => {
    // Movement segments (moving / idle transitions)
    const out: { type: "move" | "stop"; start: string; end: string; distance: number }[] = [];
    let cur: { type: "move" | "stop"; start: string; end: string; distance: number } | null = null;
    for (let i = 1; i < pings.length; i++) {
      const prev = pings[i - 1], p = pings[i];
      const d = haversine([prev.lat, prev.lng], [p.lat, p.lng]);
      const dt = new Date(p.captured_at).getTime() - new Date(prev.captured_at).getTime();
      if (dt <= 0 || dt > 5 * 60_000) continue;
      const type: "move" | "stop" = d > 5 ? "move" : "stop";
      if (!cur || cur.type !== type) {
        if (cur) out.push(cur);
        cur = { type, start: prev.captured_at, end: p.captured_at, distance: d };
      } else {
        cur.end = p.captured_at;
        cur.distance += d;
      }
    }
    if (cur) out.push(cur);
    return out.filter((s) => new Date(s.end).getTime() - new Date(s.start).getTime() >= 60_000);
  }, [pings]);

  const handlePrint = () => window.print();

  const handleExcel = () => {
    if (!day) return;
    const rows = [
      ["Metric", "Value"],
      ["Date", day.route_date],
      ["Start", day.start_time ?? ""],
      ["End", day.end_time ?? ""],
      ["Distance (m)", String(day.total_distance_m)],
      ["Moving Time (ms)", String(day.moving_time_ms)],
      ["Idle Time (ms)", String(day.idle_time_ms)],
      ["Avg Speed (km/h)", day.avg_speed_kmh.toFixed(2)],
      ["Max Speed (km/h)", day.max_speed_kmh.toFixed(2)],
      ["Visits", String(day.total_visits)],
      ["Stops", String(day.total_stops)],
      ["GPS Pings", String(day.total_pings)],
      [],
      ["Hour", "Distance (m)", "Moving (min)", "Idle (min)"],
      ...hourly.map((b) => [
        String(b.hour).padStart(2, "0") + ":00",
        b.distance.toFixed(0),
        (b.moving / 60_000).toFixed(1),
        (b.idle / 60_000).toFixed(1),
      ]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `travel-${date}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  const workingHours = day ? (day.moving_time_ms + day.idle_time_ms) : 0;

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-3 pb-24 md:p-5">
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Button asChild variant="ghost" size="icon" className="h-9 w-9">
          <Link to="/salesman-management/travel-history/$salesmanId" params={{ salesmanId }}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Travel Report · {salesman?.name || salesman?.email || "Salesman"}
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
        <Card className="p-8 text-center text-sm text-muted-foreground">Loading report…</Card>
      ) : !day ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">No travel report for this date.</Card>
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Kpi icon={RouteIcon} label="Total Distance" value={fmtDistance(day.total_distance_m)} />
            <Kpi icon={Play} label="Moving Time" value={fmtDuration(day.moving_time_ms)} />
            <Kpi icon={Pause} label="Idle Time" value={fmtDuration(day.idle_time_ms)} />
            <Kpi icon={Clock} label="Working Hours" value={fmtDuration(workingHours)} />
            <Kpi icon={Navigation2} label="Avg Speed" value={`${day.avg_speed_kmh.toFixed(1)} km/h`} />
            <Kpi icon={Gauge} label="Max Speed" value={`${day.max_speed_kmh.toFixed(1)} km/h`} />
            <Kpi icon={Users} label="Customers Visited" value={String(day.total_visits)} />
            <Kpi icon={MapPin} label="Stops" value={String(day.total_stops)} />
          </div>

          {/* Distance Graph */}
          <Card className="p-4">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-semibold">Distance by Hour</p>
              <p className="text-[11px] text-muted-foreground">Peak: {fmtDistance(maxDist)}</p>
            </div>
            <div className="flex h-40 items-end gap-1">
              {hourly.map((b) => (
                <div key={b.hour} className="group flex flex-1 flex-col items-center gap-1">
                  <div
                    className={cn("w-full rounded-t bg-primary/70 transition group-hover:bg-primary",
                      b.distance === 0 && "bg-muted")}
                    style={{ height: `${(b.distance / maxDist) * 100}%`, minHeight: b.distance > 0 ? 2 : 0 }}
                    title={`${b.hour}:00 · ${fmtDistance(b.distance)}`}
                  />
                  <span className="text-[9px] text-muted-foreground">{b.hour}</span>
                </div>
              ))}
            </div>
          </Card>

          {/* Movement Timeline */}
          <Card className="p-0">
            <div className="border-b px-4 py-3 text-sm font-semibold">Movement Timeline ({timeline.length})</div>
            {timeline.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">No movement segments detected.</p>
            ) : (
              <ol className="divide-y">
                {timeline.map((s, i) => (
                  <li key={i} className="flex items-start gap-3 p-3">
                    <Badge variant="outline" className={cn(
                      "shrink-0 text-[10px]",
                      s.type === "move"
                        ? "border-sky-500/40 text-sky-700 dark:text-sky-300"
                        : "border-amber-500/40 text-amber-700 dark:text-amber-300",
                    )}>
                      {s.type === "move" ? "Moving" : "Idle"}
                    </Badge>
                    <div className="flex-1 text-[11px] text-muted-foreground">
                      <span className="text-foreground">{new Date(s.start).toLocaleTimeString()}</span>
                      {" → "}
                      <span className="text-foreground">{new Date(s.end).toLocaleTimeString()}</span>
                      {" · "}Duration <span className="text-foreground">{fmtDuration(new Date(s.end).getTime() - new Date(s.start).getTime())}</span>
                      {s.type === "move" && <>{" · "}Distance <span className="text-foreground">{fmtDistance(s.distance)}</span></>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {/* Visit Summary */}
          <Card className="p-0">
            <div className="border-b px-4 py-3 text-sm font-semibold">
              Visit Summary ({visitedNames.length})
            </div>
            {visitedNames.length === 0 ? (
              <p className="p-8 text-center text-xs text-muted-foreground">No customers visited on this day.</p>
            ) : (
              <ul className="flex flex-wrap gap-2 p-3">
                {visitedNames.map((n, i) => (
                  <Badge key={i} variant="secondary" className="text-[11px]">{n}</Badge>
                ))}
              </ul>
            )}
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
