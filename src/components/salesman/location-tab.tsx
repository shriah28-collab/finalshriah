import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  MapPin, RefreshCw, ExternalLink, Wifi, Clock, ShieldAlert,
  Route as RouteIcon, Play, Pause, RotateCcw, Navigation2, Battery,
  Gauge, Users, CalendarDays, Lock, History as HistoryIcon,
  ChevronDown, Car, Signal, Camera, ArrowRight,
} from "lucide-react";
import {
  Collapsible, CollapsibleContent, CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

// ================================================================
// Location Tab — full GPS management dashboard for one salesman.
// Consolidates Live Status, Visit Detection, Route Replay, Travel
// Report, and Location History into a single tab.
// ================================================================

type StatusRow = {
  user_id: string;
  lat: number | null;
  lng: number | null;
  accuracy: number | null;
  speed: number | null;
  battery: number | null;
  address: string | null;
  permission_state: string;
  tracking_enabled: boolean;
  last_seen_at: string | null;
  updated_at: string;
};

type Ping = {
  id: string;
  user_id: string;
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  battery: number | null;
  captured_at: string;
};

type Live = "online" | "idle" | "offline" | "disabled";

type Range = "today" | "yesterday" | "weekly" | "monthly" | "custom";

const LIVE_CLASS: Record<Live, string> = {
  online: "bg-emerald-500",
  idle: "bg-amber-500",
  offline: "bg-rose-500",
  disabled: "bg-muted-foreground",
};

const LIVE_LABEL: Record<Live, string> = {
  online: "Online", idle: "Idle", offline: "Offline", disabled: "No Permission",
};

function computeLive(row?: StatusRow | null): Live {
  if (!row) return "offline";
  if (row.permission_state !== "granted" || !row.tracking_enabled) return "disabled";
  if (!row.last_seen_at) return "offline";
  const ageMs = Date.now() - new Date(row.last_seen_at).getTime();
  if (ageMs < 3 * 60_000) return "online";
  if (ageMs < 10 * 60_000) return "idle";
  return "offline";
}

function relTime(iso: string | null | undefined): string {
  if (!iso) return "never";
  const sec = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return `${sec}s ago`;
  const min = Math.round(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hr = Math.round(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.round(hr / 24);
  return `${d}d ago`;
}

function haversine(a: [number, number], b: [number, number]): number {
  const R = 6371000;
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(b[0] - a[0]);
  const dLng = toRad(b[1] - a[1]);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a[0])) * Math.cos(toRad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

function rangeToDates(r: Range, custom: { from: string; to: string }): { from: Date; to: Date } {
  const now = new Date();
  const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (r === "today") return { from: startOfDay(now), to: now };
  if (r === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const start = startOfDay(y);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    return { from: start, to: end };
  }
  if (r === "weekly") {
    const from = new Date(now); from.setDate(from.getDate() - 7);
    return { from, to: now };
  }
  if (r === "monthly") {
    const from = new Date(now); from.setMonth(from.getMonth() - 1);
    return { from, to: now };
  }
  const from = custom.from ? new Date(custom.from) : startOfDay(now);
  const to = custom.to ? new Date(custom.to) : now;
  return { from, to };
}

function fmtDistance(m: number): string {
  if (!isFinite(m) || m <= 0) return "0 m";
  return m >= 1000 ? `${(m / 1000).toFixed(2)} km` : `${Math.round(m)} m`;
}

function fmtDuration(ms: number): string {
  if (!isFinite(ms) || ms <= 0) return "0m";
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min}m`;
  const hr = Math.floor(min / 60);
  const rest = min % 60;
  return rest ? `${hr}h ${rest}m` : `${hr}h`;
}

function loadLeaflet(): Promise<any> {
  return new Promise((resolve, reject) => {
    if ((window as any).L) return resolve((window as any).L);
    if (!document.querySelector('link[data-leaflet="1"]')) {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
      link.setAttribute("data-leaflet", "1");
      document.head.appendChild(link);
    }
    const s = document.createElement("script");
    s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
    s.async = true;
    s.onload = () => resolve((window as any).L);
    s.onerror = () => reject(new Error("Leaflet failed to load"));
    document.head.appendChild(s);
  });
}

// ================================================================
// Public entry — mounts inside the salesman detail page.
// ================================================================
export function SalesmanLocationTab({ salesmanId }: { salesmanId: string }) {
  const [sub, setSub] = useState<"live" | "visits" | "shop-visits" | "replay" | "report" | "history">("live");
  const [range, setRange] = useState<Range>("today");
  const [custom, setCustom] = useState({ from: "", to: "" });

  const { from, to } = useMemo(() => rangeToDates(range, custom), [range, custom]);

  return (
    <div className="space-y-4">
      {/* Sub-tabs */}
      <Tabs value={sub} onValueChange={(v) => setSub(v as any)}>
        <div className="-mx-1 overflow-x-auto no-scrollbar">
          <TabsList className="inline-flex h-9 w-max gap-1 bg-muted/60 p-1">
            {[
              ["live", "Live Status", Wifi],
              ["visits", "Visits", Users],
              ["shop-visits", "Shop Visits", Camera],
              ["replay", "Route Replay", Play],
              ["report", "Travel Report", Gauge],
              ["history", "Pings", Clock],
            ].map(([v, l, Icon]: any) => (
              <TabsTrigger
                key={v}
                value={v}
                className="h-7 gap-1.5 rounded-md px-3 text-[12px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
              >
                <Icon className="h-3.5 w-3.5" /> {l}
              </TabsTrigger>
            ))}
          </TabsList>
        </div>


        {/* Range selector for Visits / Pings (Replay & Report render their own toolbar) */}
        {(sub === "visits" || sub === "history") && (
          <Card className="mt-3 flex flex-wrap items-end gap-3 p-3">
            <div className="w-40">
              <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Range</label>
              <Select value={range} onValueChange={(v) => setRange(v as Range)}>
                <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="today">Today</SelectItem>
                  <SelectItem value="yesterday">Yesterday</SelectItem>
                  <SelectItem value="weekly">Last 7 days</SelectItem>
                  <SelectItem value="monthly">Last 30 days</SelectItem>
                  <SelectItem value="custom">Custom</SelectItem>
                </SelectContent>
              </Select>
            </div>
            {range === "custom" && (
              <>
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">From</label>
                  <Input type="datetime-local" value={custom.from}
                    onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">To</label>
                  <Input type="datetime-local" value={custom.to}
                    onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
                </div>
              </>
            )}
          </Card>
        )}

        <TabsContent value="live" className="mt-3">
          <LiveStatusView salesmanId={salesmanId} />
        </TabsContent>
        <TabsContent value="visits" className="mt-3">
          <VisitsView salesmanId={salesmanId} from={from} to={to} />
        </TabsContent>
        <TabsContent value="shop-visits" className="mt-3">
          <Card className="flex items-center justify-between gap-3 p-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <Camera className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold">Shop Visits (Proof of Visit)</p>
                <p className="text-[11.5px] text-muted-foreground">
                  Photos, GPS, and verification for every field visit.
                </p>
              </div>
            </div>
            <Button asChild size="sm">
              <Link
                to="/salesman-management/visit-shop/$salesmanId"
                params={{ salesmanId }}
              >
                Open <ArrowRight className="ml-1 h-3.5 w-3.5" />
              </Link>
            </Button>
          </Card>
        </TabsContent>
        <TabsContent value="replay" className="mt-3">
          <RouteReplayView
            salesmanId={salesmanId}
            range={range} setRange={setRange} custom={custom} setCustom={setCustom}
            from={from} to={to}
          />
        </TabsContent>
        <TabsContent value="report" className="mt-3">
          <TravelReportView
            salesmanId={salesmanId}
            range={range} setRange={setRange} custom={custom} setCustom={setCustom}
            from={from} to={to}
          />
        </TabsContent>
        <TabsContent value="history" className="mt-3">
          <HistoryView salesmanId={salesmanId} from={from} to={to} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ================================================================
// LIVE STATUS
// ================================================================
function LiveStatusView({ salesmanId }: { salesmanId: string }) {
  const qc = useQueryClient();

  const { data: status, refetch, isFetching } = useQuery<StatusRow | null>({
    queryKey: ["sm-loc-status", salesmanId],
    refetchInterval: 30_000,
    staleTime: 15_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_location_status")
        .select("*")
        .eq("user_id", salesmanId)
        .maybeSingle();
      return (data ?? null) as any;
    },
  });

  // realtime updates
  useEffect(() => {
    const ch = supabase
      .channel(`sm-loc-status-${salesmanId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_location_status", filter: `user_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["sm-loc-status", salesmanId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc]);

  // tick for relative time
  const [, setNow] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setNow((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);

  // Today's distance (from pings)
  const { data: todayPings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-loc-today", salesmanId],
    refetchInterval: 60_000,
    queryFn: async () => {
      const from = new Date(); from.setHours(0, 0, 0, 0);
      const { data } = await supabase
        .from("salesman_locations")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("captured_at", from.toISOString())
        .order("captured_at", { ascending: true })
        .limit(5000);
      return (data ?? []) as any;
    },
  });

  const todayDistance = useMemo(() => {
    let d = 0;
    for (let i = 1; i < todayPings.length; i++) {
      d += haversine([todayPings[i - 1].lat, todayPings[i - 1].lng], [todayPings[i].lat, todayPings[i].lng]);
    }
    return d;
  }, [todayPings]);

  const live = computeLive(status);

  const gmapsUrl = status?.lat != null && status?.lng != null
    ? `https://www.google.com/maps/search/?api=1&query=${status.lat},${status.lng}`
    : null;

  return (
    <div className="space-y-4">
      {/* Status hero */}
      <Card className={cn(
        "flex flex-wrap items-center gap-4 p-4",
        live === "online" && "bg-emerald-500/5 border-emerald-500/30",
        live === "idle" && "bg-amber-500/5 border-amber-500/30",
        live === "offline" && "bg-rose-500/5 border-rose-500/30",
        live === "disabled" && "bg-muted/40",
      )}>
        <div className="flex items-center gap-3">
          <div className="relative">
            <span className={cn("block h-3 w-3 rounded-full ring-4 ring-background", LIVE_CLASS[live])} />
            {live === "online" && (
              <span className="absolute inset-0 h-3 w-3 animate-ping rounded-full bg-emerald-500 opacity-75" />
            )}
          </div>
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Live Status</p>
            <p className="text-lg font-bold leading-tight">{LIVE_LABEL[live]}</p>
          </div>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <Button size="sm" variant="outline" onClick={() => refetch()} disabled={isFetching}>
            <RefreshCw className={cn("mr-1.5 h-3.5 w-3.5", isFetching && "animate-spin")} /> Refresh
          </Button>
          {gmapsUrl && (
            <Button size="sm" variant="outline" asChild>
              <a href={gmapsUrl} target="_blank" rel="noreferrer">
                <ExternalLink className="mr-1.5 h-3.5 w-3.5" /> Open in Maps
              </a>
            </Button>
          )}
        </div>
      </Card>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <KpiTile
          icon={Clock}
          label="Last Seen"
          value={relTime(status?.last_seen_at ?? null)}
        />
        <KpiTile
          icon={RefreshCw}
          label="Last Sync"
          value={relTime(status?.updated_at ?? null)}
        />
        <KpiTile
          icon={Gauge}
          label="Current Speed"
          value={status?.speed != null ? `${(status.speed * 3.6).toFixed(1)} km/h` : "—"}
        />
        <KpiTile
          icon={Battery}
          label="Battery"
          value={status?.battery != null ? `${status.battery}%` : "—"}
        />
        <KpiTile
          icon={Navigation2}
          label="Accuracy"
          value={status?.accuracy != null ? `±${Math.round(status.accuracy)} m` : "—"}
        />
        <KpiTile
          icon={RouteIcon}
          label="Today Distance"
          value={fmtDistance(todayDistance)}
          className="md:col-span-2"
        />
        <KpiTile
          icon={MapPin}
          label="Coordinates"
          value={status?.lat != null && status?.lng != null
            ? `${status.lat.toFixed(5)}, ${status.lng.toFixed(5)}`
            : "—"}
        />
      </div>

      {/* Current location card + mini map */}
      <Card className="overflow-hidden">
        <div className="border-b px-4 py-3">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Current Location</p>
          <p className="mt-0.5 text-sm font-medium line-clamp-2">
            {status?.address ||
              (status?.lat != null && status?.lng != null
                ? `${status.lat.toFixed(5)}, ${status.lng.toFixed(5)}`
                : "No location captured yet.")}
          </p>
        </div>
        {status?.lat != null && status?.lng != null ? (
          <SingleMap lat={status.lat} lng={status.lng} live={live} />
        ) : (
          <div className="flex h-[280px] items-center justify-center bg-muted/40 text-center text-xs text-muted-foreground">
            <div>
              <ShieldAlert className="mx-auto mb-2 h-6 w-6" />
              Waiting for the salesman to share their location…
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}

function KpiTile({
  icon: Icon, label, value, className,
}: { icon: any; label: string; value: string; className?: string }) {
  return (
    <Card className={cn("flex items-center gap-3 p-3", className)}>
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

function SingleMap({ lat, lng, live }: { lat: number; lng: number; live: Live }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);

  useEffect(() => {
    if (!el) return;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el) return;
      const map = L.map(el).setView([lat, lng], 15);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap",
        maxZoom: 19,
      }).addTo(map);
      const color = live === "online" ? "#10b981" : live === "idle" ? "#f59e0b" : live === "offline" ? "#f43f5e" : "#6b7280";
      const icon = L.divIcon({
        className: "",
        html: `<span style="display:block;width:20px;height:20px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.4);"></span>`,
        iconSize: [20, 20],
        iconAnchor: [10, 10],
      });
      markerRef.current = L.marker([lat, lng], { icon }).addTo(map);
      mapRef.current = map;
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el]);

  useEffect(() => {
    if (mapRef.current && markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
      mapRef.current.setView([lat, lng]);
    }
  }, [lat, lng]);

  return <div ref={setEl} className="h-[300px] w-full" style={{ background: "hsl(var(--muted))" }} />;
}

// ================================================================
// CUSTOMER VISITS
// ================================================================
function VisitsView({ salesmanId, from, to }: { salesmanId: string; from: Date; to: Date }) {
  const [radius, setRadius] = useState(80);

  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-loc-pings", salesmanId, from.toISOString(), to.toISOString()],
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_locations")
        .select("*")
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
        .select("id,customer_name,gps_lat,gps_lng,address_line")
        .eq("salesman_id", salesmanId)
        .not("gps_lat", "is", null)
        .not("gps_lng", "is", null);
      return (data ?? []) as Array<{
        id: string; customer_name: string; gps_lat: number; gps_lng: number; address_line: string | null;
      }>;
    },
  });

  const visits = useMemo(() => {
    // For each customer, find contiguous ping windows within `radius`.
    const results: Array<{
      customerId: string; customerName: string; address: string | null;
      arrival: string; departure: string; duration: number; pings: number;
      minDistance: number; status: "visited" | "quick";
    }> = [];
    if (!pings.length || !customers.length) return results;

    for (const c of customers) {
      let inZone = false;
      let start = "";
      let end = "";
      let count = 0;
      let minD = Infinity;
      for (const p of pings) {
        const d = haversine([c.gps_lat, c.gps_lng], [p.lat, p.lng]);
        if (d <= radius) {
          if (!inZone) { start = p.captured_at; inZone = true; count = 0; minD = Infinity; }
          end = p.captured_at;
          count++;
          minD = Math.min(minD, d);
        } else if (inZone) {
          const dur = new Date(end).getTime() - new Date(start).getTime();
          results.push({
            customerId: c.id, customerName: c.customer_name, address: c.address_line,
            arrival: start, departure: end, duration: dur, pings: count,
            minDistance: minD, status: dur >= 3 * 60_000 ? "visited" : "quick",
          });
          inZone = false;
        }
      }
      if (inZone) {
        const dur = new Date(end).getTime() - new Date(start).getTime();
        results.push({
          customerId: c.id, customerName: c.customer_name, address: c.address_line,
          arrival: start, departure: end, duration: dur, pings: count,
          minDistance: minD, status: dur >= 3 * 60_000 ? "visited" : "quick",
        });
      }
    }

    results.sort((a, b) => new Date(a.arrival).getTime() - new Date(b.arrival).getTime());
    return results;
  }, [pings, customers, radius]);

  const visitedIds = new Set(visits.filter((v) => v.status === "visited").map((v) => v.customerId));
  const missed = customers.filter((c) => !visitedIds.has(c.id));

  return (
    <div className="space-y-4">
      <Card className="flex flex-wrap items-end gap-4 p-3">
        <div>
          <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Detection Radius (m)</label>
          <div className="flex items-center gap-2">
            <Input
              type="number"
              value={radius}
              onChange={(e) => setRadius(Math.max(20, Math.min(500, Number(e.target.value) || 80)))}
              className="w-24 h-9"
              min={20}
              max={500}
            />
            <span className="text-xs text-muted-foreground">min 3 min to count as "Visited"</span>
          </div>
        </div>
        <div className="ml-auto flex flex-wrap gap-4 text-xs">
          <Stat label="Assigned" value={String(customers.length)} />
          <Stat label="Visited" value={String(visitedIds.size)} tone="text-emerald-600" />
          <Stat label="Missed" value={String(missed.length)} tone="text-rose-600" />
          <Stat label="Quick Stops" value={String(visits.filter((v) => v.status === "quick").length)} tone="text-amber-600" />
        </div>
      </Card>

      {customers.length === 0 && (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No assigned customers with saved GPS coordinates.
        </Card>
      )}

      {visits.length > 0 && (
        <Card className="p-0">
          <div className="border-b px-4 py-3 text-sm font-semibold">Detected Visits ({visits.length})</div>
          <ol className="divide-y">
            {visits.map((v, i) => (
              <li key={i} className="flex flex-wrap items-start gap-3 p-3">
                <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[11px] font-bold text-primary">
                  {i + 1}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-semibold">{v.customerName}</p>
                    <Badge variant="outline" className={cn(
                      "text-[10px]",
                      v.status === "visited" && "border-emerald-500/40 text-emerald-700 dark:text-emerald-300",
                      v.status === "quick" && "border-amber-500/40 text-amber-700 dark:text-amber-300",
                    )}>
                      {v.status === "visited" ? "Visited" : "Quick Stop"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted-foreground line-clamp-1">{v.address || "—"}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    <span className="text-foreground">{new Date(v.arrival).toLocaleTimeString()}</span>
                    {" → "}
                    <span className="text-foreground">{new Date(v.departure).toLocaleTimeString()}</span>
                    {" · "}
                    Duration <span className="text-foreground">{fmtDuration(v.duration)}</span>
                    {" · "}
                    Distance <span className="text-foreground">{Math.round(v.minDistance)}m</span>
                  </p>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}

      {missed.length > 0 && (
        <Card className="p-0">
          <div className="border-b px-4 py-3 text-sm font-semibold text-rose-600">Missed Customers ({missed.length})</div>
          <ul className="divide-y">
            {missed.map((c) => (
              <li key={c.id} className="flex items-center gap-3 p-3">
                <div className="flex h-8 w-8 items-center justify-center rounded-full bg-rose-500/10 text-rose-600">
                  <Users className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.customer_name}</p>
                  <p className="truncate text-[11px] text-muted-foreground">{c.address_line || "—"}</p>
                </div>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${c.gps_lat},${c.gps_lng}`}
                  target="_blank" rel="noreferrer"
                  className="text-xs text-primary hover:underline"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: string }) {
  return (
    <div>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={cn("text-base font-bold leading-none", tone)}>{value}</p>
    </div>
  );
}

// ================================================================
// ROUTE REPLAY
// ================================================================
type ViewRangeProps = {
  range: Range;
  setRange: (r: Range) => void;
  custom: { from: string; to: string };
  setCustom: (c: { from: string; to: string }) => void;
};

function RouteReplayView({
  salesmanId, from, to, range, setRange, custom, setCustom,
}: { salesmanId: string; from: Date; to: Date } & ViewRangeProps) {
  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-loc-pings", salesmanId, from.toISOString(), to.toISOString()],
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_locations")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("captured_at", from.toISOString())
        .lte("captured_at", to.toISOString())
        .order("captured_at", { ascending: true })
        .limit(5000);
      return (data ?? []) as any;
    },
  });

  return (
    <div className="space-y-3">
      <RangeToolbar
        historyLabel="Route History"
        historyHref={`/salesman-management/route-history/${salesmanId}`}
        range={range} setRange={setRange} custom={custom} setCustom={setCustom}
      />
      <LiveRouteReplay pings={pings} />
    </div>
  );
}

function LiveRouteReplay({ pings }: { pings: Ping[] }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const mapRef = useRef<any>(null);
  const lineRef = useRef<any>(null);
  const cursorRef = useRef<any>(null);

  useEffect(() => {
    if (!el) return;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el) return;
      const center: [number, number] = pings.length ? [pings[0].lat, pings[0].lng] : [24.7136, 46.6753];
      const map = L.map(el).setView(center, pings.length ? 13 : 5);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: "© OpenStreetMap", maxZoom: 19,
      }).addTo(map);
      mapRef.current = map;
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
      lineRef.current = null; cursorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el]);

  useEffect(() => {
    const L = (window as any).L;
    if (!mapRef.current || !L) return;
    if (lineRef.current) { mapRef.current.removeLayer(lineRef.current); lineRef.current = null; }
    if (cursorRef.current) { mapRef.current.removeLayer(cursorRef.current); cursorRef.current = null; }
    if (!pings.length) return;
    const latlngs = pings.map((p) => [p.lat, p.lng] as [number, number]);
    lineRef.current = L.polyline(latlngs, { color: "#94a3b8", weight: 3, opacity: 0.5, dashArray: "4,6" }).addTo(mapRef.current);
    L.marker(latlngs[0]).addTo(mapRef.current).bindTooltip("Start");
    L.marker(latlngs[latlngs.length - 1]).addTo(mapRef.current).bindTooltip("End");
    mapRef.current.fitBounds(lineRef.current.getBounds().pad(0.2));
    cursorRef.current = L.circleMarker(latlngs[0], {
      radius: 8, color: "#0ea5e9", fillColor: "#0ea5e9", fillOpacity: 1, weight: 3,
    }).addTo(mapRef.current);
    setIdx(0);
  }, [pings]);

  useEffect(() => {
    if (!playing || !pings.length) return;
    const interval = Math.max(50, 400 / speed);
    const t = setInterval(() => {
      setIdx((i) => {
        const n = i + 1;
        if (n >= pings.length) { setPlaying(false); return pings.length - 1; }
        return n;
      });
    }, interval);
    return () => clearInterval(t);
  }, [playing, speed, pings.length]);

  useEffect(() => {
    if (!cursorRef.current || !pings[idx]) return;
    cursorRef.current.setLatLng([pings[idx].lat, pings[idx].lng]);
    const L = (window as any).L;
    if (L && mapRef.current) {
      if ((cursorRef.current as any)._trail) mapRef.current.removeLayer((cursorRef.current as any)._trail);
      const trail = L.polyline(pings.slice(0, idx + 1).map((p) => [p.lat, p.lng]),
        { color: "#0ea5e9", weight: 4, opacity: 0.9 }).addTo(mapRef.current);
      (cursorRef.current as any)._trail = trail;
    }
  }, [idx, pings]);

  const current = pings[idx];
  const progress = pings.length ? Math.round(((idx + 1) / pings.length) * 100) : 0;

  return (
    <>
      <Card ref={setEl as any} className="h-[420px] w-full overflow-hidden" style={{ background: "hsl(var(--muted))" }} />
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant={playing ? "secondary" : "default"} onClick={() => setPlaying((p) => !p)} disabled={!pings.length}>
            {playing ? <Pause className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
            {playing ? "Pause" : "Play"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setIdx(0); setPlaying(false); }} disabled={!pings.length}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
          <div className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">Speed</span>
            {[1, 2, 4, 8].map((s) => (
              <Button key={s} size="sm" variant={speed === s ? "default" : "outline"}
                className="h-7 px-2 text-[11px]" onClick={() => setSpeed(s)}>{s}×</Button>
            ))}
          </div>
          <div className="ml-auto text-xs text-muted-foreground">
            {pings.length ? (
              <>
                Frame <span className="font-semibold text-foreground">{idx + 1}</span> / {pings.length} ·{" "}
                {current ? new Date(current.captured_at).toLocaleTimeString() : "—"}
              </>
            ) : "No location data for this range."}
          </div>
        </div>
        <input
          type="range" min={0} max={Math.max(0, pings.length - 1)} value={idx}
          onChange={(e) => { setIdx(Number(e.target.value)); setPlaying(false); }}
          className="mt-3 w-full accent-primary"
          disabled={!pings.length}
        />
        <div className="mt-1 flex justify-between text-[10px] text-muted-foreground">
          <span>{pings.length ? new Date(pings[0].captured_at).toLocaleTimeString() : "—"}</span>
          <span>{progress}%</span>
          <span>{pings.length ? new Date(pings[pings.length - 1].captured_at).toLocaleTimeString() : "—"}</span>
        </div>
      </Card>
    </>
  );
}

// ================================================================
// TRAVEL REPORT
// ================================================================
function TravelReportView({
  salesmanId, from, to, range, setRange, custom, setCustom,
}: { salesmanId: string; from: Date; to: Date } & ViewRangeProps) {
  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-loc-pings", salesmanId, from.toISOString(), to.toISOString()],
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_locations")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("captured_at", from.toISOString())
        .lte("captured_at", to.toISOString())
        .order("captured_at", { ascending: true })
        .limit(5000);
      return (data ?? []) as any;
    },
  });

  const report = useMemo(() => {
    let distance = 0, moving = 0, idle = 0, maxSpeed = 0;
    const speeds: number[] = [];
    for (let i = 1; i < pings.length; i++) {
      const prev = pings[i - 1], cur = pings[i];
      const d = haversine([prev.lat, prev.lng], [cur.lat, cur.lng]);
      const dt = new Date(cur.captured_at).getTime() - new Date(prev.captured_at).getTime();
      distance += d;
      if (dt > 0 && dt < 5 * 60_000) {
        if (d > 5) { moving += dt; speeds.push((d / dt) * 1000); }
        else idle += dt;
        if (cur.speed != null) maxSpeed = Math.max(maxSpeed, cur.speed);
      }
    }
    const avgSpeed = speeds.length ? speeds.reduce((a, b) => a + b, 0) / speeds.length : 0;
    return {
      distance, moving, idle,
      maxKmh: maxSpeed * 3.6, avgKmh: avgSpeed * 3.6,
      first: pings[0], last: pings[pings.length - 1],
    };
  }, [pings]);

  const { data: customers = [] } = useQuery({
    queryKey: ["sm-loc-customers", salesmanId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("salesman_customer_assignments")
        .select("id,gps_lat,gps_lng")
        .eq("salesman_id", salesmanId)
        .not("gps_lat", "is", null);
      return (data ?? []) as Array<{ id: string; gps_lat: number; gps_lng: number }>;
    },
  });

  const visitedCount = useMemo(() => {
    if (!pings.length || !customers.length) return 0;
    const set = new Set<string>();
    for (const c of customers) {
      for (const p of pings) {
        if (haversine([c.gps_lat, c.gps_lng], [p.lat, p.lng]) <= 100) { set.add(c.id); break; }
      }
    }
    return set.size;
  }, [pings, customers]);

  return (
    <div className="space-y-3">
      <RangeToolbar
        historyLabel="Travel History"
        historyHref={`/salesman-management/travel-history/${salesmanId}`}
        range={range} setRange={setRange} custom={custom} setCustom={setCustom}
      />

      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <KpiTile icon={RouteIcon} label="Total Distance" value={fmtDistance(report.distance)} />
        <KpiTile icon={Play} label="Moving Time" value={fmtDuration(report.moving)} />
        <KpiTile icon={Pause} label="Idle Time" value={fmtDuration(report.idle)} />
        <KpiTile icon={Gauge} label="Max Speed" value={`${report.maxKmh.toFixed(1)} km/h`} />
        <KpiTile icon={Navigation2} label="Avg Speed" value={`${report.avgKmh.toFixed(1)} km/h`} />
        <KpiTile icon={Users} label="Customers Visited" value={String(visitedCount)} />
        <KpiTile icon={Clock} label="Total Pings" value={String(pings.length)} />
        <KpiTile icon={MapPin} label="Coverage" value={pings.length ? `${Math.round(report.distance / Math.max(pings.length, 1))}m/ping` : "—"} />
      </div>

      <CurrentLiveStatusCard salesmanId={salesmanId} />
    </div>
  );
}

// ================================================================
// CURRENT LIVE STATUS (Travel Report card)
// ================================================================
function useReverseGeocode(lat: number | null | undefined, lng: number | null | undefined) {
  return useQuery({
    queryKey: ["revgeo", lat?.toFixed(4), lng?.toFixed(4)],
    enabled: lat != null && lng != null,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const r = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}&zoom=16&addressdetails=1`,
        { headers: { "Accept-Language": "en" } },
      );
      if (!r.ok) throw new Error("geocode failed");
      const j = await r.json();
      const a = j.address ?? {};
      const line1 = [a.neighbourhood, a.suburb, a.city_district, a.district].filter(Boolean)[0]
        ?? a.road ?? "";
      const line2 = [a.city ?? a.town ?? a.village ?? a.municipality, a.country]
        .filter(Boolean).join(", ");
      return { line1, line2, full: j.display_name as string };
    },
  });
}

function CurrentLiveStatusCard({ salesmanId }: { salesmanId: string }) {
  const qc = useQueryClient();
  const { data: status, refetch, isFetching } = useQuery<StatusRow | null>({
    queryKey: ["sm-loc-status", salesmanId],
    refetchInterval: 30_000,
    staleTime: 15_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_location_status")
        .select("*").eq("user_id", salesmanId).maybeSingle();
      return (data ?? null) as any;
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`sm-loc-status-tr-${salesmanId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_location_status", filter: `user_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["sm-loc-status", salesmanId] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc]);

  const [, tick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => tick((n) => n + 1), 15_000);
    return () => clearInterval(t);
  }, []);

  const live = computeLive(status);
  const ageMs = status?.last_seen_at ? Date.now() - new Date(status.last_seen_at).getTime() : Infinity;
  const isMoving = live === "online" && (status?.speed ?? 0) > 1.4; // >5 km/h
  const displayLive: Live | "moving" = isMoving ? "moving" : live;

  const LABEL: Record<string, string> = {
    moving: "Moving", online: "Idle", idle: "Idle",
    offline: "Offline", disabled: "Permission Disabled",
  };
  const DOT: Record<string, string> = {
    moving: "bg-emerald-500", online: "bg-amber-500", idle: "bg-amber-500",
    offline: "bg-rose-500", disabled: "bg-muted-foreground",
  };
  const RING: Record<string, string> = {
    moving: "ring-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
    online: "ring-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    idle: "ring-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300",
    offline: "ring-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300",
    disabled: "ring-muted-foreground/30 bg-muted text-muted-foreground",
  };

  const speedKmh = isMoving ? ((status?.speed ?? 0) * 3.6) : 0;
  const geo = useReverseGeocode(status?.lat ?? null, status?.lng ?? null);

  const lastSeen = status?.last_seen_at ?? status?.updated_at ?? null;
  const lastRel = (() => {
    if (!lastSeen) return "No update yet";
    const s = Math.max(0, Math.round((Date.now() - new Date(lastSeen).getTime()) / 1000));
    if (s < 10) return "Just now";
    if (s < 60) return `${s} seconds ago`;
    const m = Math.round(s / 60);
    if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
    const h = Math.round(m / 60);
    if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
    return `${Math.round(h / 24)} day(s) ago`;
  })();

  const hasCoords = status?.lat != null && status?.lng != null;
  const gmapsHref = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${status!.lat},${status!.lng}`
    : "#";

  const addressPrimary = status?.address
    ?? (geo.data ? [geo.data.line1, geo.data.line2].filter(Boolean).join(", ") : "")
    ?? "";
  const addressLine1 = geo.data?.line1 || status?.address?.split(",")[0] || "";
  const addressLine2 = geo.data?.line2
    || status?.address?.split(",").slice(1).join(",").trim()
    || "";

  const netType: string = (() => {
    const c: any = typeof navigator !== "undefined" ? (navigator as any).connection : null;
    if (!c?.effectiveType) return "—";
    const t = String(c.effectiveType).toLowerCase();
    if (t.includes("wifi")) return "WiFi";
    if (["4g", "5g", "3g", "2g"].some((x) => t.includes(x))) return `Mobile (${t.toUpperCase()})`;
    return t.toUpperCase();
  })();

  return (
    <Card className="overflow-hidden p-0">
      <div className="space-y-4 p-4 sm:p-5">
        {/* Status pill */}
        <div className={cn(
          "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold ring-1",
          RING[displayLive],
        )}>
          <span className="relative flex h-2.5 w-2.5">
            {displayLive === "moving" && (
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            )}
            <span className={cn("relative inline-flex h-2.5 w-2.5 rounded-full", DOT[displayLive])} />
          </span>
          Current Status · {LABEL[displayLive]}
        </div>

        {/* Speed + Last Update */}
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Car className="h-3.5 w-3.5" /> Current Speed
            </div>
            <p className="mt-1 text-2xl font-bold tabular-nums">
              {speedKmh.toFixed(0)}
              <span className="ml-1 text-sm font-medium text-muted-foreground">km/h</span>
            </p>
          </div>
          <div className="rounded-xl border bg-muted/30 p-3">
            <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Clock className="h-3.5 w-3.5" /> Last Update
            </div>
            <p className="mt-1 truncate text-base font-semibold">{lastRel}</p>
          </div>
        </div>

        {/* Address */}
        <div className="rounded-xl border bg-muted/30 p-3">
          <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            <MapPin className="h-3.5 w-3.5" /> Current Address
          </div>
          {!hasCoords ? (
            <p className="mt-1 text-sm text-muted-foreground">No location available.</p>
          ) : geo.isLoading && !status?.address ? (
            <p className="mt-1 text-sm text-muted-foreground">Resolving address…</p>
          ) : addressPrimary ? (
            <div className="mt-1 leading-snug">
              {addressLine1 && <p className="text-sm font-semibold">{addressLine1}</p>}
              {addressLine2 && <p className="text-sm text-muted-foreground">{addressLine2}</p>}
              {!addressLine1 && !addressLine2 && (
                <p className="text-sm font-semibold">{addressPrimary}</p>
              )}
            </div>
          ) : (
            <p className="mt-1 text-sm font-mono text-muted-foreground">
              {status!.lat!.toFixed(5)}, {status!.lng!.toFixed(5)}
            </p>
          )}
        </div>

        {/* Buttons */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <Button asChild disabled={!hasCoords} variant="default" className="h-10 gap-2">
            <a href={gmapsHref} target="_blank" rel="noreferrer">
              <MapPin className="h-4 w-4" /> Open in Google Maps
            </a>
          </Button>
          <Button
            variant="outline" className="h-10 gap-2"
            disabled={isFetching}
            onClick={() => {
              refetch();
              qc.invalidateQueries({ queryKey: ["revgeo"] });
              toast.success("Refreshing location…");
            }}
          >
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            Refresh Location
          </Button>
        </div>

        {/* More Details */}
        <Collapsible>
          <CollapsibleTrigger className="group flex w-full items-center justify-between rounded-lg border bg-background px-3 py-2 text-sm font-medium hover:bg-muted/50">
            <span>More Details</span>
            <ChevronDown className="h-4 w-4 transition group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-2 space-y-1.5 rounded-lg border bg-muted/20 p-3 text-xs">
            <DetailRow label="Latitude" value={status?.lat != null ? status.lat.toFixed(6) : "—"} />
            <DetailRow label="Longitude" value={status?.lng != null ? status.lng.toFixed(6) : "—"} />
            <DetailRow label="GPS Accuracy" value={status?.accuracy != null ? `±${Math.round(status.accuracy)} m` : "—"} />
            <DetailRow label="Battery" value={status?.battery != null ? `${status.battery}%` : "—"} icon={Battery} />
            <DetailRow label="Network Type" value={netType} icon={Signal} />
            <DetailRow label="Device Last Seen" value={lastSeen ? new Date(lastSeen).toLocaleString() : "—"} />
            {geo.data?.full && (
              <DetailRow label="Full Address" value={geo.data.full} />
            )}
          </CollapsibleContent>
        </Collapsible>
      </div>
    </Card>
  );
}

function DetailRow({ label, value, icon: Icon }: { label: string; value: string; icon?: any }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="flex items-center gap-1.5 text-muted-foreground">
        {Icon && <Icon className="h-3.5 w-3.5" />}{label}
      </span>
      <span className="truncate text-right font-medium">{value}</span>
    </div>
  );
}

// Toolbar rendered at the top of Route Replay / Travel Report pages.
function RangeToolbar({
  historyLabel, historyHref, range, setRange, custom, setCustom,
}: {
  historyLabel: string;
  historyHref: string;
} & ViewRangeProps) {
  return (
    <Card className="flex flex-wrap items-end gap-3 p-3">
      <Button asChild type="button" size="sm" variant="outline" className="h-9 gap-1.5">
        <Link to={historyHref}>
          <HistoryIcon className="h-3.5 w-3.5" /> {historyLabel}
        </Link>
      </Button>
      <div className="w-40">
        <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Date Range</label>
        <Select value={range} onValueChange={(v) => setRange(v as Range)}>
          <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="today">Today</SelectItem>
            <SelectItem value="yesterday">Yesterday</SelectItem>
            <SelectItem value="weekly">Last 7 days</SelectItem>
            <SelectItem value="monthly">Last 30 days</SelectItem>
            <SelectItem value="custom">Custom</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {range === "custom" && (
        <>
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">From</label>
            <Input type="datetime-local" value={custom.from}
              onChange={(e) => setCustom({ ...custom, from: e.target.value })} className="h-9" />
          </div>
          <div>
            <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">To</label>
            <Input type="datetime-local" value={custom.to}
              onChange={(e) => setCustom({ ...custom, to: e.target.value })} className="h-9" />
          </div>
        </>
      )}
    </Card>
  );
}


// Hoist the Travel Report sheet's mount up to include Route Replay's too — we mount
// it inline where it's used to avoid managing multiple open flags at the parent.
// (RouteReplayView renders its own sheet below.)


// ================================================================
// LOCATION HISTORY
// ================================================================
function HistoryView({ salesmanId, from, to }: { salesmanId: string; from: Date; to: Date }) {
  const { data: pings = [] } = useQuery<Ping[]>({
    queryKey: ["sm-loc-pings", salesmanId, from.toISOString(), to.toISOString()],
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_locations")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("captured_at", from.toISOString())
        .lte("captured_at", to.toISOString())
        .order("captured_at", { ascending: false })
        .limit(2000);
      return (data ?? []) as any;
    },
  });

  return (
    <Card className="p-0">
      <div className="border-b px-4 py-3 text-sm font-semibold">All Pings ({pings.length})</div>
      <div className="max-h-[520px] overflow-auto">
        {pings.length === 0 ? (
          <p className="py-10 text-center text-xs text-muted-foreground">No location data for this range.</p>
        ) : (
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-muted/60 backdrop-blur">
              <tr className="text-left text-muted-foreground">
                <th className="px-3 py-2 font-medium">Time</th>
                <th className="px-3 py-2 font-medium">Coords</th>
                <th className="px-3 py-2 font-medium">Accuracy</th>
                <th className="px-3 py-2 font-medium">Speed</th>
                <th className="px-3 py-2 font-medium">Battery</th>
                <th className="px-3 py-2 font-medium">Map</th>
              </tr>
            </thead>
            <tbody>
              {pings.map((p) => (
                <tr key={p.id} className="border-t hover:bg-muted/30">
                  <td className="px-3 py-1.5 whitespace-nowrap">{new Date(p.captured_at).toLocaleString()}</td>
                  <td className="px-3 py-1.5 font-mono">{p.lat.toFixed(5)}, {p.lng.toFixed(5)}</td>
                  <td className="px-3 py-1.5">{p.accuracy != null ? `±${Math.round(p.accuracy)} m` : "—"}</td>
                  <td className="px-3 py-1.5">{p.speed != null ? `${(p.speed * 3.6).toFixed(1)} km/h` : "—"}</td>
                  <td className="px-3 py-1.5">{p.battery != null ? `${p.battery}%` : "—"}</td>
                  <td className="px-3 py-1.5">
                    <a
                      href={`https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lng}`}
                      target="_blank" rel="noreferrer"
                      className="text-primary hover:underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </Card>
  );
}

// ================================================================
// ROUTE HISTORY — browse any archived day and replay it
// ================================================================
type DailyRoute = {
  id: string;
  user_id: string;
  route_date: string;
  start_time: string | null;
  end_time: string | null;
  first_lat: number | null;
  first_lng: number | null;
  last_lat: number | null;
  last_lng: number | null;
  total_distance_m: number;
  moving_time_ms: number;
  idle_time_ms: number;
  max_speed_kmh: number;
  avg_speed_kmh: number;
  total_visits: number;
  total_visit_duration_ms: number;
  total_stops: number;
  total_pings: number;
  route_points: Array<{ lat: number; lng: number; t: string; sp?: number | null }>;
  is_locked: boolean;
  locked_at: string | null;
};

type HistRange = "today" | "yesterday" | "last7" | "last30" | "this_month" | "prev_month" | "date" | "range";

function histRangeToDates(r: HistRange, one: string, from: string, to: string): { from: string; to: string } {
  const now = new Date();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (r === "today") return { from: fmt(start), to: fmt(start) };
  if (r === "yesterday") { const y = new Date(start); y.setDate(y.getDate() - 1); return { from: fmt(y), to: fmt(y) }; }
  if (r === "last7") { const f = new Date(start); f.setDate(f.getDate() - 6); return { from: fmt(f), to: fmt(start) }; }
  if (r === "last30") { const f = new Date(start); f.setDate(f.getDate() - 29); return { from: fmt(f), to: fmt(start) }; }
  if (r === "this_month") { const f = new Date(now.getFullYear(), now.getMonth(), 1); return { from: fmt(f), to: fmt(start) }; }
  if (r === "prev_month") {
    const f = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const t = new Date(now.getFullYear(), now.getMonth(), 0);
    return { from: fmt(f), to: fmt(t) };
  }
  if (r === "date") return { from: one || fmt(start), to: one || fmt(start) };
  return { from: from || fmt(start), to: to || fmt(start) };
}

function useArchivedDay(salesmanId: string, date: string | null) {
  const qc = useQueryClient();
  return useQuery<DailyRoute | null>({
    enabled: !!date,
    queryKey: ["sm-daily-route", salesmanId, date],
    queryFn: async () => {
      const { data: existing } = await (supabase as any)
        .from("salesman_daily_routes")
        .select("*")
        .eq("user_id", salesmanId)
        .eq("route_date", date!)
        .maybeSingle();
      if (existing && (existing.is_locked || existing.total_pings > 0)) return existing as DailyRoute;
      // Self-heal: materialise on the fly
      const { data: made, error } = await (supabase as any).rpc("archive_salesman_day", {
        _user_id: salesmanId, _date: date,
      });
      if (error) throw error;
      qc.invalidateQueries({ queryKey: ["sm-daily-routes-range", salesmanId] });
      return (made ?? existing ?? null) as DailyRoute | null;
    },
  });
}

function useArchivedRange(salesmanId: string, from: string, to: string) {
  return useQuery<DailyRoute[]>({
    queryKey: ["sm-daily-routes-range", salesmanId, from, to],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("salesman_daily_routes")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("route_date", from)
        .lte("route_date", to)
        .order("route_date", { ascending: false });
      return (data ?? []) as DailyRoute[];
    },
  });
}

function ArchivedRouteMap({ points }: { points: DailyRoute["route_points"] }) {
  const [el, setEl] = useState<HTMLDivElement | null>(null);
  const [idx, setIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(2);
  const mapRef = useRef<any>(null);
  const lineRef = useRef<any>(null);
  const cursorRef = useRef<any>(null);

  useEffect(() => { setIdx(0); setPlaying(false); }, [points]);

  useEffect(() => {
    if (!el) return;
    let cancelled = false;
    loadLeaflet().then((L) => {
      if (cancelled || !el) return;
      const center: [number, number] = points.length ? [points[0].lat, points[0].lng] : [24.7136, 46.6753];
      const map = L.map(el).setView(center, points.length ? 13 : 5);
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { attribution: "© OpenStreetMap", maxZoom: 19 }).addTo(map);
      mapRef.current = map;
    }).catch(() => {});
    return () => {
      cancelled = true;
      if (mapRef.current) { mapRef.current.remove(); mapRef.current = null; }
      lineRef.current = null; cursorRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [el]);

  useEffect(() => {
    const L = (window as any).L;
    if (!mapRef.current || !L) return;
    if (lineRef.current) { mapRef.current.removeLayer(lineRef.current); lineRef.current = null; }
    if (cursorRef.current) {
      if ((cursorRef.current as any)._trail) mapRef.current.removeLayer((cursorRef.current as any)._trail);
      mapRef.current.removeLayer(cursorRef.current); cursorRef.current = null;
    }
    if (!points.length) return;
    const latlngs = points.map((p) => [p.lat, p.lng] as [number, number]);
    lineRef.current = L.polyline(latlngs, { color: "#94a3b8", weight: 3, opacity: 0.5, dashArray: "4,6" }).addTo(mapRef.current);
    L.marker(latlngs[0]).addTo(mapRef.current).bindTooltip("Start");
    L.marker(latlngs[latlngs.length - 1]).addTo(mapRef.current).bindTooltip("End");
    mapRef.current.fitBounds(lineRef.current.getBounds().pad(0.2));
    cursorRef.current = L.circleMarker(latlngs[0], {
      radius: 8, color: "#0ea5e9", fillColor: "#0ea5e9", fillOpacity: 1, weight: 3,
    }).addTo(mapRef.current);
  }, [points]);

  useEffect(() => {
    if (!playing || !points.length) return;
    const interval = Math.max(30, 400 / speed);
    const t = setInterval(() => {
      setIdx((i) => {
        const n = i + 1;
        if (n >= points.length) { setPlaying(false); return points.length - 1; }
        return n;
      });
    }, interval);
    return () => clearInterval(t);
  }, [playing, speed, points.length]);

  useEffect(() => {
    if (!cursorRef.current || !points[idx]) return;
    cursorRef.current.setLatLng([points[idx].lat, points[idx].lng]);
    const L = (window as any).L;
    if (L && mapRef.current) {
      if ((cursorRef.current as any)._trail) mapRef.current.removeLayer((cursorRef.current as any)._trail);
      const trail = L.polyline(points.slice(0, idx + 1).map((p) => [p.lat, p.lng]),
        { color: "#0ea5e9", weight: 4, opacity: 0.9 }).addTo(mapRef.current);
      (cursorRef.current as any)._trail = trail;
    }
  }, [idx, points]);

  const current = points[idx];

  return (
    <>
      <Card ref={setEl as any} className="h-[420px] w-full overflow-hidden" style={{ background: "hsl(var(--muted))" }} />
      <Card className="p-3">
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant={playing ? "secondary" : "default"} onClick={() => setPlaying((p) => !p)} disabled={!points.length}>
            {playing ? <Pause className="mr-1.5 h-3.5 w-3.5" /> : <Play className="mr-1.5 h-3.5 w-3.5" />}
            {playing ? "Pause" : "Play"}
          </Button>
          <Button size="sm" variant="outline" onClick={() => { setIdx(0); setPlaying(false); }} disabled={!points.length}>
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" /> Reset
          </Button>
          <div className="flex items-center gap-1 text-xs">
            <span className="text-muted-foreground">Speed</span>
            {[1, 2, 4, 8, 16].map((s) => (
              <Button key={s} size="sm" variant={speed === s ? "default" : "outline"}
                className="h-7 px-2 text-[11px]" onClick={() => setSpeed(s)}>{s}×</Button>
            ))}
          </div>
          <div className="ml-auto text-xs text-muted-foreground">
            {points.length ? (
              <>Frame <span className="font-semibold text-foreground">{idx + 1}</span> / {points.length} · {current ? new Date(current.t).toLocaleTimeString() : "—"}</>
            ) : "No archived points."}
          </div>
        </div>
        <input type="range" min={0} max={Math.max(0, points.length - 1)} value={idx}
          onChange={(e) => { setIdx(Number(e.target.value)); setPlaying(false); }}
          className="mt-3 w-full accent-primary" disabled={!points.length} />
      </Card>
    </>
  );
}


// HistorySheet removed — Route/Travel History are now dedicated pages.
export { useArchivedDay, useArchivedRange, histRangeToDates, ArchivedRouteMap, fmtDistance, fmtDuration };
export type { DailyRoute, HistRange };

