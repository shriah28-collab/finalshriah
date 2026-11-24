import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { ArrowLeft, MapPin, Navigation } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/live-tracking")({
  component: LiveTrackingPage,
  head: () => ({ meta: [{ title: "Live Tracking" }] }),
});

type Row = { id: string; name: string; user_id: string };
type Track = { user_id: string; tracking_enabled: boolean; last_lat: number | null; last_lng: number | null; last_at: string | null; last_speed: number | null };
type Pt = { lat: number; lng: number; recorded_at: string };

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
const ONLINE_MS = 3 * 60_000;
const DAY_COLORS = ["#2563eb", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#ca8a04"];

function km(pts: Pt[]) {
  const R = 6371, r = Math.PI / 180; let d = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
    d += 2 * R * Math.asin(Math.sqrt(h));
  }
  return d;
}
function ago(t: string | null) {
  if (!t) return "never";
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ago`;
  return new Date(t).toLocaleString();
}

function LiveTrackingPage() {
  const { isAdmin } = useUserAccess();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [sel, setSel] = useState<string | null>(null);
  const [date, setDate] = useState(today());
  const [week, setWeek] = useState(false);

  const { data: emps = [] } = useQuery({
    queryKey: ["track_emps"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data } = await (supabase as any).from("employees").select("id,name,user_id").not("user_id", "is", null).eq("is_deleted", false).order("name");
      return (data ?? []) as Row[];
    },
  });
  const { data: tracks = [] } = useQuery({
    queryKey: ["emp_tracking_all"],
    enabled: isAdmin,
    refetchInterval: 15_000,
    queryFn: async () => ((await (supabase as any).from("emp_tracking").select("*")).data ?? []) as Track[],
  });
  const tmap = useMemo(() => new Map(tracks.map((t) => [t.user_id, t])), [tracks]);

  useEffect(() => {
    if (!isAdmin) return;
    const ch = supabase.channel("emp-tracking-live").on("postgres_changes", { event: "*", schema: "public", table: "emp_tracking" }, () => qc.invalidateQueries({ queryKey: ["emp_tracking_all"] })).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [isAdmin, qc]);

  const { data: route = [] } = useQuery({
    queryKey: ["emp_route", sel, date, week],
    enabled: isAdmin && !!sel,
    refetchInterval: week || date === today() ? 20_000 : false,
    queryFn: async () => {
      const day0 = new Date(`${date}T00:00:00+03:00`).getTime();
      const from = new Date(week ? day0 - 6 * 86400000 : day0).toISOString();
      const to = new Date(day0 + 86400000).toISOString();
      const all: Pt[] = [];
      for (let page = 0; page < 40; page++) {
        const { data } = await (supabase as any).from("emp_locations").select("lat,lng,recorded_at").eq("user_id", sel).gte("recorded_at", from).lt("recorded_at", to).order("recorded_at").range(page * 1000, page * 1000 + 999);
        all.push(...((data ?? []) as Pt[]));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });

  const dayOf = (t: string) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
  const days = useMemo(() => {
    const m = new Map<string, Pt[]>();
    for (const p of route) { const k = dayOf(p.recorded_at); (m.get(k) ?? m.set(k, []).get(k)!).push(p); }
    return [...m.entries()].map(([d, pts], i) => ({ d, pts, color: DAY_COLORS[i % DAY_COLORS.length] }));
  }, [route]);

  async function toggle(r: Row, on: boolean) {
    const { error } = await (supabase as any).from("emp_tracking").upsert({ user_id: r.user_id, tracking_enabled: on, updated_at: new Date().toISOString() });
    if (error) return toast.error(error.message);
    toast.success(on ? `Tracking on: ${r.name}` : `Tracking off: ${r.name}`);
    qc.invalidateQueries({ queryKey: ["emp_tracking_all"] });
  }

  // ---- map ----
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const libRef = useRef<any>(null);
  const markers = useRef<any[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!isAdmin) return;
    let dead = false;
    (async () => {
      const ml: any = await import("maplibre-gl");
      await import("maplibre-gl/dist/maplibre-gl.css");
      if (dead || !box.current) return;
      const lib = ml.default ?? ml;
      libRef.current = lib;
      const map = new lib.Map({
        container: box.current,
        center: [46.7, 24.7], zoom: 9,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap" } }, layers: [{ id: "osm", type: "raster", source: "osm" }] },
      });
      map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
      map.on("load", () => {
        map.addSource("route", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "route", type: "line", source: "route", paint: { "line-color": ["get", "color"], "line-width": 4 }, layout: { "line-cap": "round", "line-join": "round" } });
        mapRef.current = map; setReady(true);
      });
    })();
    return () => { dead = true; mapRef.current?.remove(); mapRef.current = null; setReady(false); };
  }, [isAdmin]);

  useEffect(() => {
    const map = mapRef.current, lib = libRef.current;
    if (!ready || !map || !lib) return;
    markers.current.forEach((m) => m.remove()); markers.current = [];
    const dot = (color: string, size = 14) => { const e = document.createElement("div"); e.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.5)`; return e; };
    const bounds = new lib.LngLatBounds(); let any = false;
    const add = (lng: number, lat: number, el: HTMLElement, label: string) => { markers.current.push(new lib.Marker({ element: el }).setLngLat([lng, lat]).setPopup(new lib.Popup({ offset: 10 }).setText(label)).addTo(map)); bounds.extend([lng, lat]); any = true; };
    const feats = sel ? days.filter((x) => x.pts.length > 1).map((x) => ({ type: "Feature", properties: { color: x.color }, geometry: { type: "LineString", coordinates: x.pts.map((p) => [p.lng, p.lat]) } })) : [];
    (map.getSource("route") as any)?.setData({ type: "FeatureCollection", features: feats });
    if (sel && route.length) {
      const a = route[0], b = route[route.length - 1];
      add(a.lng, a.lat, dot("#16a34a"), `Start ${new Date(a.recorded_at).toLocaleTimeString()}`);
      if (route.length > 1) add(b.lng, b.lat, dot("#dc2626"), `End ${new Date(b.recorded_at).toLocaleTimeString()}`);
      route.forEach((p) => bounds.extend([p.lng, p.lat]));
    }
    for (const r of emps) {
      const t = tmap.get(r.user_id);
      if (!t?.tracking_enabled || t.last_lat == null || t.last_lng == null) continue;
      if (sel && sel !== r.user_id) continue;
      const online = t.last_at && Date.now() - new Date(t.last_at).getTime() < ONLINE_MS;
      add(t.last_lng, t.last_lat, dot(online ? "#2563eb" : "#6b7280", 18), `${r.name} · ${ago(t.last_at)}`);
    }
    if (any) map.fitBounds(bounds, { padding: 50, maxZoom: 16, duration: 500 });
  }, [ready, route, days, emps, tmap, sel]);

  if (!isAdmin) return <div className="p-6 text-sm text-muted-foreground">Admin only.</div>;
  const selEmp = emps.find((e) => e.user_id === sel);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" aria-label="Back" onClick={() => nav({ to: "/employees" })}><ArrowLeft className="h-4 w-4" /></Button>
        <h1 className="text-xl font-bold leading-none">Live Tracking</h1>
      </div>

      <div ref={box} className="h-[42vh] min-h-[260px] w-full overflow-hidden rounded-2xl border" />

      {sel && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border bg-card p-3 text-sm">
          <b className="mr-auto">{selEmp?.name}</b>
          <Button size="sm" variant={week ? "outline" : "default"} onClick={() => setWeek(false)}>Day</Button>
          <Button size="sm" variant={week ? "default" : "outline"} onClick={() => setWeek(true)}>7 days</Button>
          <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} className="h-9 w-auto" aria-label={week ? "Last day of the 7-day range" : "Day"} />
          <span className="text-muted-foreground">{route.length} points · {km(route).toFixed(1)} km</span>
          <Button size="sm" variant="ghost" onClick={() => setSel(null)}>Show all</Button>
          {week && days.length > 0 && (
            <div className="flex w-full flex-wrap gap-2 pt-1 text-xs">
              {days.map((x) => (
                <span key={x.d} className="inline-flex items-center gap-1 rounded-full border px-2 py-1"><i className="h-2 w-2 rounded-full" style={{ background: x.color }} />{x.d.slice(5)} · {km(x.pts).toFixed(1)} km</span>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        {emps.length === 0 && <p className="text-sm text-muted-foreground">No employee with a login yet.</p>}
        {emps.map((r) => {
          const t = tmap.get(r.user_id);
          const on = !!t?.tracking_enabled;
          const online = on && t?.last_at && Date.now() - new Date(t.last_at).getTime() < ONLINE_MS;
          return (
            <div key={r.id} className={cn("flex items-center gap-3 rounded-xl border bg-card p-3", sel === r.user_id && "ring-2 ring-primary")}>
              <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => setSel(r.user_id)} aria-label={`Show route of ${r.name}`}>
                <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-full", online ? "bg-blue-500/15 text-blue-600" : "bg-muted text-muted-foreground")}>{online ? <Navigation className="h-4 w-4" /> : <MapPin className="h-4 w-4" />}</span>
                <span className="min-w-0">
                  <span className="block truncate text-sm font-semibold">{r.name}</span>
                  <span className="block text-xs text-muted-foreground">{!on ? "Tracking off" : online ? "Online now" : `Last seen ${ago(t?.last_at ?? null)}`}</span>
                </span>
              </button>
              <Switch checked={on} onCheckedChange={(v) => toggle(r, v)} aria-label={`Track ${r.name}`} />
            </div>
          );
        })}
      </div>
    </div>
  );
}
