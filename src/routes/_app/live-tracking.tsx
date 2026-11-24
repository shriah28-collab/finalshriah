import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, BarChart3, ChevronDown, Locate, Map as MapIcon, Maximize2, Pause, Play, Radio, X } from "lucide-react";
import { useBackClose } from "@/hooks/use-back-close";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { analyze, fmtDur, fmtTime, pointKmh, type Pt } from "@/lib/track-utils";

export const Route = createFileRoute("/_app/live-tracking")({
  component: LiveTrackingPage,
  head: () => ({ meta: [{ title: "Live Tracking" }] }),
});

type Row = { id: string; name: string; user_id: string };
type Track = { user_id: string; tracking_enabled: boolean; last_lat: number | null; last_lng: number | null; last_at: string | null; last_speed: number | null };
type Tab = "live" | "play" | "report" | "maps";

const TABS: { k: Tab; label: string; Icon: any }[] = [{ k: "live", label: "Live Now", Icon: Radio }, { k: "play", label: "Route Play", Icon: Play }, { k: "report", label: "Travel Report", Icon: BarChart3 }, { k: "maps", label: "Maps", Icon: MapIcon }];
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
const dayOf = (t: string) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
const ONLINE_MS = 3 * 60_000;
const DAY_COLORS = ["#2563eb", "#9333ea", "#ea580c", "#0891b2", "#db2777", "#65a30d", "#ca8a04"];
const SPEEDS = [1, 2, 4, 8];
const EMPTY: any[] = [];

function ago(t: string | null) {
  if (!t) return "never";
  const m = Math.round((Date.now() - new Date(t).getTime()) / 60000);
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  if (m < 1440) return `${Math.floor(m / 60)} h ${m % 60} min ago`;
  return new Date(t).toLocaleString();
}

function pill(text: string, bg = "#0f172a") {
  const e = document.createElement("div");
  e.textContent = text;
  e.style.cssText = `background:${bg};color:#fff;font:700 10px system-ui;padding:3px 8px;border-radius:10px;white-space:nowrap;transform:translateY(-16px);box-shadow:0 1px 3px rgba(0,0,0,.4)`;
  return e;
}
function dotEl(color: string, size = 14) {
  const e = document.createElement("div");
  e.style.cssText = `width:${size}px;height:${size}px;border-radius:50%;background:${color};border:2.5px solid #fff;box-shadow:0 0 4px rgba(0,0,0,.5)`;
  return e;
}

function LiveTrackingPage() {
  const { isAdmin } = useUserAccess();
  const { user: me } = useAuth();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [tab, setTab] = useState<Tab>("live");
  const [sel, setSel] = useState<string | null>(null);
  const [date, setDate] = useState(today());
  const [week, setWeek] = useState(false);

  const { data: emps = EMPTY as Row[] } = useQuery({
    queryKey: ["track_emps"], enabled: isAdmin,
    queryFn: async () => {
      // Everyone with a login (employees, managers, admins — including the viewer), not only employee records.
      const { data } = await (supabase as any).rpc("emp_track_people");
      return ((data ?? []) as { user_id: string; name: string }[]).map((x) => ({ id: x.user_id, user_id: x.user_id, name: x.name })) as Row[];
    },
  });
  const { data: tracks = EMPTY as Track[] } = useQuery({
    queryKey: ["emp_tracking_all"], enabled: isAdmin, refetchInterval: 15_000,
    queryFn: async () => ((await (supabase as any).from("emp_tracking").select("*")).data ?? []) as Track[],
  });
  const tmap = useMemo(() => new Map(tracks.map((t) => [t.user_id, t])), [tracks]);

  useEffect(() => {
    if (!sel && emps.length) setSel((emps.find((e) => tmap.get(e.user_id)?.tracking_enabled) ?? emps.find((e) => e.user_id === me?.id) ?? emps[0]).user_id);
  }, [emps, tmap, sel, me?.id]);

  useEffect(() => {
    if (!isAdmin) return;
    const ch = supabase.channel("emp-tracking-live").on("postgres_changes", { event: "*", schema: "public", table: "emp_tracking" }, () => qc.invalidateQueries({ queryKey: ["emp_tracking_all"] })).subscribe();
    return () => { void supabase.removeChannel(ch); };
  }, [isAdmin, qc]);

  const { data: route = EMPTY as Pt[] } = useQuery({
    queryKey: ["emp_route", sel, date, week], enabled: isAdmin && !!sel && tab !== "live",
    refetchInterval: tab !== "play" && (week || date === today()) ? 20_000 : false,
    queryFn: async () => {
      const day0 = new Date(`${date}T00:00:00+03:00`).getTime();
      const from = new Date(week ? day0 - 6 * 86400000 : day0).toISOString();
      const to = new Date(day0 + 86400000).toISOString();
      const all: Pt[] = [];
      for (let page = 0; page < 40; page++) {
        const { data } = await (supabase as any).from("emp_locations").select("lat,lng,speed,recorded_at").eq("user_id", sel).gte("recorded_at", from).lt("recorded_at", to).order("recorded_at").range(page * 1000, page * 1000 + 999);
        all.push(...((data ?? []) as Pt[]));
        if (!data || data.length < 1000) break;
      }
      return all;
    },
  });
  const report = useMemo(() => analyze(route), [route]);
  const days = useMemo(() => {
    const m = new Map<string, Pt[]>();
    for (const p of route) { const k = dayOf(p.recorded_at); (m.get(k) ?? m.set(k, []).get(k)!).push(p); }
    return [...m.entries()].map(([d, pts], i) => ({ d, pts, color: DAY_COLORS[i % DAY_COLORS.length] }));
  }, [route]);

  // ---- playback ----
  const [playing, setPlaying] = useState(false);
  const [idx, setIdx] = useState(0);
  const [factor, setFactor] = useState(1);
  useEffect(() => { setIdx(0); setPlaying(false); }, [sel, date, week, tab]);
  useEffect(() => {
    if (!playing || route.length < 2) return;
    const rate = Math.max(6, route.length / 40) * factor;
    const t = setInterval(() => setIdx((i) => { const n = i + rate * 0.1; if (n >= route.length - 1) { setPlaying(false); return route.length - 1; } return n; }), 100);
    return () => clearInterval(t);
  }, [playing, factor, route.length]);
  const cur = route[Math.min(Math.floor(idx), route.length - 1)];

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
  const playMarker = useRef<any>(null);
  const [mver, setMver] = useState(0);
  const [full, setFull] = useState(false);
  useBackClose(full, (o) => { if (!o) setFull(false); });
  useEffect(() => { if (!full) return; const k = (e: KeyboardEvent) => e.key === "Escape" && setFull(false); window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, [full]);
  const fitKey = useRef("");
  const fitBox = useRef<any>(null);
  const userMoved = useRef(false);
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
        container: box.current, center: [46.7, 24.7], zoom: 9,
        style: { version: 8, sources: { osm: { type: "raster", tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"], tileSize: 256, attribution: "© OpenStreetMap" } }, layers: [{ id: "osm", type: "raster", source: "osm" }] },
      });
      map.addControl(new lib.NavigationControl({ showCompass: false }), "top-right");
      const mark = (e: any) => { if (e?.originalEvent) userMoved.current = true; };
      map.on("dragstart", mark); map.on("zoomstart", mark);
      // Whenever the frame changes size (tab switch, address bar, rotation) keep the route inside it.
      const ro = new ResizeObserver(() => {
        map.resize();
        if (!userMoved.current && fitBox.current && box.current && box.current.clientHeight > 0) map.fitBounds(fitBox.current, { padding: 50, maxZoom: 16, duration: 0 });
      });
      ro.observe(box.current);
      (map as any).__ro = ro;
      map.on("load", () => {
        const empty = { type: "FeatureCollection", features: [] };
        map.addSource("route", { type: "geojson", data: empty });
        map.addSource("prog", { type: "geojson", data: empty });
        map.addLayer({ id: "route-solid", type: "line", source: "route", filter: ["==", ["get", "style"], "solid"], paint: { "line-color": ["get", "color"], "line-width": 4, "line-opacity": 0.8 }, layout: { "line-cap": "round", "line-join": "round" } });
        map.addLayer({ id: "route-dots", type: "line", source: "route", filter: ["==", ["get", "style"], "dots"], paint: { "line-color": ["get", "color"], "line-width": 4, "line-dasharray": [0.1, 2] }, layout: { "line-cap": "round", "line-join": "round" } });
        map.addLayer({ id: "prog", type: "line", source: "prog", paint: { "line-color": "#2563eb", "line-width": 7 }, layout: { "line-cap": "round", "line-join": "round" } });
        mapRef.current = map; setReady(true);
      });
    })();
    return () => { dead = true; (mapRef.current as any)?.__ro?.disconnect(); mapRef.current?.remove(); mapRef.current = null; setReady(false); };
  }, [isAdmin]);

  useEffect(() => { if (ready) setTimeout(() => mapRef.current?.resize(), 50); }, [tab, ready]);

  // static layer: markers + lines per tab
  useEffect(() => {
    const map = mapRef.current, lib = libRef.current;
    if (!ready || !map || !lib) return;
    markers.current.forEach((m) => m.remove()); markers.current = [];
    playMarker.current = null;
    const bounds = new lib.LngLatBounds(); let any = false;
    const add = (lng: number, lat: number, el: HTMLElement, popup?: string) => {
      const m = new lib.Marker({ element: el }).setLngLat([lng, lat]);
      if (popup) m.setPopup(new lib.Popup({ offset: 12 }).setText(popup));
      m.addTo(map); markers.current.push(m); bounds.extend([lng, lat]); any = true;
    };
    const feats: any[] = [];
    if (tab === "live") {
      for (const r of emps) {
        const t = tmap.get(r.user_id);
        if (!t?.tracking_enabled || t.last_lat == null || t.last_lng == null) continue;
        const online = !!t.last_at && Date.now() - new Date(t.last_at).getTime() < ONLINE_MS;
        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex;flex-direction:column;align-items:center";
        wrap.append(pill(`${r.name} · ${t.last_at ? fmtTime(t.last_at) : ""}`, online ? "#0f172a" : "#475569"), dotEl(online ? "#2563eb" : "#9ca3af", 16));
        wrap.firstElementChild!.setAttribute("style", (wrap.firstElementChild as HTMLElement).style.cssText + ";transform:none;margin-bottom:3px");
        add(t.last_lng, t.last_lat, wrap, `${r.name} · ${ago(t.last_at)}`);
      }
    } else {
      const style = tab === "maps" ? "dots" : "solid";
      for (const x of days) if (x.pts.length > 1) feats.push({ type: "Feature", properties: { color: tab === "play" ? "#94a3b8" : x.color, style }, geometry: { type: "LineString", coordinates: x.pts.map((p) => [p.lng, p.lat]) } });
      for (const p of route) bounds.extend([p.lng, p.lat]);
      if (route.length) any = true;
      for (const s of report.stops) {
        const wrap = document.createElement("div");
        wrap.style.cssText = "display:flex;flex-direction:column;align-items:center";
        if (tab === "maps") { const pl = pill(`${fmtTime(s.start)} · ${fmtDur(s.seconds)}`); pl.style.transform = "none"; pl.style.marginBottom = "3px"; wrap.append(pl); }
        wrap.append(dotEl("#f59e0b", 14));
        add(s.lng, s.lat, wrap, `Stopped ${fmtDur(s.seconds)} (${fmtTime(s.start)}–${fmtTime(s.end)})`);
      }
      if (route.length) {
        const a = route[0], b = route[route.length - 1];
        add(a.lng, a.lat, dotEl("#16a34a", 16), `Start ${fmtTime(a.recorded_at)}`);
        if (tab !== "play" && route.length > 1) add(b.lng, b.lat, dotEl("#2563eb", 18), `Now/End ${fmtTime(b.recorded_at)}`);
        if (tab === "play") {
          const m = new lib.Marker({ element: dotEl("#f97316", 24) }).setLngLat([a.lng, a.lat]).addTo(map);
          markers.current.push(m); playMarker.current = m;
        }
      }
    }
    (map.getSource("route") as any)?.setData({ type: "FeatureCollection", features: feats });
    (map.getSource("prog") as any)?.setData({ type: "FeatureCollection", features: [] });
    // Fit the view once per selection (tab/person/period). Background refreshes must never move the map.
    if (tab === "play") setMver((v) => v + 1); // markers were rebuilt: re-sync the playback marker/line
    const key = `${tab}|${sel}|${date}|${week}`;
    if (any && fitKey.current !== key) {
      fitKey.current = key;
      fitBox.current = bounds;
      userMoved.current = false;
      map.resize(); // container size changes with the tab; refresh map size before fitting
      map.fitBounds(bounds, { padding: 50, maxZoom: 16, duration: 0 });
    }
  }, [ready, tab, route, days, report, emps, tmap, week, sel, date]);

  // playback layer
  useEffect(() => {
    const map = mapRef.current;
    if (!ready || !map || tab !== "play" || !route.length || !playMarker.current) return;
    const i = Math.min(Math.floor(idx), route.length - 1);
    const p = route[i];
    playMarker.current.setLngLat([p.lng, p.lat]);
    (map.getSource("prog") as any)?.setData({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: route.slice(0, i + 1).map((q) => [q.lng, q.lat]) } });
    if (playing && !map.getBounds().contains([p.lng, p.lat])) map.panTo([p.lng, p.lat]);
  }, [idx, ready, tab, route, playing, mver]);

  if (!isAdmin) return <div className="p-6 text-sm text-muted-foreground">Admin only.</div>;
  const nowMs = Date.now();
  const online = emps.filter((e) => { const t = tmap.get(e.user_id); return t?.tracking_enabled && t.last_at && nowMs - new Date(t.last_at).getTime() < ONLINE_MS; }).length;
  const tracked = emps.filter((e) => tmap.get(e.user_id)?.tracking_enabled).length;
  const selEmp = emps.find((e) => e.user_id === sel);
  const curKmh = cur ? pointKmh(route, Math.min(Math.floor(idx), route.length - 1)) : null;

  const selTrack = sel ? tmap.get(sel) : undefined;
  const selOnline = !!selTrack?.tracking_enabled && !!selTrack.last_at && nowMs - new Date(selTrack.last_at).getTime() < ONLINE_MS;
  const selKmh = selTrack?.last_speed != null ? selTrack.last_speed * 3.6 : null;
  const selStatus = !selTrack?.tracking_enabled ? "Tracking off" : selOnline ? `${selKmh != null && selKmh > 3 ? "Moving" : "Stopped"}${selKmh != null ? ` · ${Math.round(selKmh)} km/h` : ""} · ${fmtTime(selTrack.last_at!)}` : `Offline · ${ago(selTrack.last_at)}`;
  const recenter = () => { const m = mapRef.current; if (!m || !fitBox.current) return; userMoved.current = false; m.resize(); m.fitBounds(fitBox.current, { padding: 50, maxZoom: 16, duration: 300 }); };
  const periodLabel = week ? "7 days" : date;
  const iconBtn = "grid h-9 w-9 place-items-center rounded-xl bg-white text-slate-700 shadow-md active:scale-95";

  return (
    <div className="space-y-3 pb-2">
      <div className="flex items-center gap-2.5">
        <Button variant="outline" size="icon" className="h-10 w-10 rounded-xl" aria-label="Back" onClick={() => nav({ to: "/employees" })}><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold leading-none">Live Tracking</h1>
          <p className="mt-1 text-[11px] font-semibold text-green-600">● {online} online · {tracked} tracked</p>
        </div>
      </div>

      <Select value={sel ?? undefined} onValueChange={setSel}>
        <SelectTrigger className="h-auto w-full rounded-2xl bg-card px-3 py-2 [&>svg]:hidden" aria-label="Select person">
          <span className="flex w-full items-center gap-3 text-left">
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-blue-600 to-violet-600 text-sm font-extrabold text-white">{(selEmp?.name ?? "?").slice(0, 1).toUpperCase()}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{selEmp ? `${selEmp.name}${selEmp.user_id === me?.id ? " (You)" : ""}` : "Select person"}</span>
              <span className="block truncate text-[11px] font-normal text-muted-foreground">{selEmp ? selStatus : "Choose who to track"}</span>
            </span>
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
          </span>
        </SelectTrigger>
        <SelectContent>
          {emps.map((e) => <SelectItem key={e.user_id} value={e.user_id}>{e.name}{e.user_id === me?.id ? " (You)" : ""}{tmap.get(e.user_id)?.tracking_enabled ? "" : " (off)"}</SelectItem>)}
        </SelectContent>
      </Select>

      <div role="tablist" className="grid grid-cols-4 gap-0.5 rounded-2xl border bg-card p-1">
        {TABS.map(({ k, label, Icon }) => (
          <button key={k} role="tab" aria-selected={tab === k} aria-label={label} onClick={() => setTab(k)} className={cn("flex flex-col items-center gap-0.5 rounded-xl px-1 py-1.5 text-[10.5px] font-bold leading-tight", tab === k ? "bg-primary text-primary-foreground shadow" : "text-muted-foreground")}>
            <Icon className="h-4 w-4" />{({ live: "Live", play: "Play", report: "Report", maps: "Maps" } as Record<Tab, string>)[k]}
          </button>
        ))}
      </div>

      {/* One map shared by every tab. Same size on all tabs; the fullscreen option only changes this wrapper. */}
      <div className={cn(full ? "fixed inset-0 z-[60] bg-background [&_.maplibregl-ctrl-top-right]:!top-[calc(env(safe-area-inset-top)+4.25rem)]" : "relative h-[320px] w-full shrink-0 overflow-hidden rounded-3xl border shadow-md")}>
        <div ref={box} className="absolute inset-0" style={{ position: "absolute", inset: 0 }} />
        {full ? (
          <>
            <div className="pointer-events-none absolute left-3 right-3 top-3 z-10 flex items-center gap-2" style={{ paddingTop: "env(safe-area-inset-top)" }}>
              <div className="pointer-events-auto min-w-0 flex-1 rounded-2xl bg-white px-3 py-2 text-slate-800 shadow-md">
                <b className="text-[13px]">{selEmp?.name ?? "Live"}</b> <span className="text-[11px] text-slate-500">· {TABS.find((t) => t.k === tab)?.label}{tab !== "live" ? ` · ${periodLabel}` : ""}</span>
              </div>
              <button className="pointer-events-auto grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-slate-900 text-white shadow-lg active:scale-95" aria-label="Exit full screen" onClick={() => setFull(false)}><X className="h-5 w-5" /></button>
            </div>
            <div className="pointer-events-none absolute bottom-4 left-3 right-3 z-10 flex items-center justify-between rounded-2xl bg-white px-4 py-3 text-xs text-slate-800 shadow-lg" style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
              {tab === "live" ? (<><Stat l="Online" v={String(online)} /><Stat l="Tracked" v={String(tracked)} /></>) : (<>
                <Stat l="Distance" v={`${report.distanceKm.toFixed(1)} km`} /><Stat l="Stops" v={String(report.stops.length)} />
                <Stat l="Start" v={route[0] ? fmtTime(route[0].recorded_at) : "—"} /><Stat l={tab === "play" && cur ? "Now" : "End"} v={tab === "play" && cur ? fmtTime(cur.recorded_at) : route.length ? fmtTime(route[route.length - 1].recorded_at) : "—"} />
              </>)}
            </div>
          </>
        ) : (
          <>
            <div className="absolute left-2.5 top-2.5 flex flex-col gap-2">
              <button className={iconBtn} aria-label="Full screen" onClick={() => setFull(true)}><Maximize2 className="h-4 w-4" /></button>
              <button className={iconBtn} aria-label="Recenter" onClick={recenter}><Locate className="h-4 w-4" /></button>
            </div>
            {tab !== "live" && <div className="pointer-events-none absolute bottom-2.5 left-2.5 rounded-xl bg-white/95 px-2.5 py-1.5 text-[10px] font-bold text-slate-700 shadow"><span className="text-green-600">●</span> Start <span className="text-amber-500">●</span> Stop <span className="text-blue-600">●</span> Now</div>}
          </>
        )}
        {full && <button className={cn(iconBtn, "absolute bottom-24 left-3 z-10")} aria-label="Recenter" onClick={recenter}><Locate className="h-4 w-4" /></button>}
      </div>

      {tab !== "live" && (
        <div className="flex flex-wrap items-center gap-1.5">
          <Button size="sm" className="h-8 rounded-full px-4" variant={week ? "outline" : "default"} onClick={() => setWeek(false)}>Day</Button>
          <Button size="sm" className="h-8 rounded-full px-4" variant={week ? "default" : "outline"} onClick={() => setWeek(true)}>7 days</Button>
          <Input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value || today())} className="h-8 w-auto rounded-full" aria-label={week ? "Last day of range" : "Day"} />
        </div>
      )}

      {tab === "live" && (
        <div className="space-y-2">
          {emps.length === 0 && <p className="text-sm text-muted-foreground">No employee with a login yet.</p>}
          {emps.map((r) => {
            const t = tmap.get(r.user_id); const on = !!t?.tracking_enabled;
            const isOn = on && !!t?.last_at && nowMs - new Date(t.last_at).getTime() < ONLINE_MS;
            const kmh = t?.last_speed != null ? t.last_speed * 3.6 : null;
            return (
              <div key={r.id} className="flex items-center gap-3 rounded-xl border bg-card p-3">
                <button className="flex min-w-0 flex-1 items-center gap-3 text-left" onClick={() => { setSel(r.user_id); setTab("maps"); }} aria-label={`Show map of ${r.name}`}>
                  <span className={cn("h-3 w-3 shrink-0 rounded-full", isOn ? "bg-blue-500" : "bg-gray-400")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold">{r.name}{r.user_id === me?.id ? " (You)" : ""}</span>
                    <span className="block text-xs text-muted-foreground">{!on ? "Tracking off" : isOn ? (kmh != null && kmh > 3 ? "Moving" : "Stopped") : `Offline · last seen ${ago(t?.last_at ?? null)}`}</span>
                  </span>
                  {on && t?.last_at && <span className="text-right text-xs"><b className="block">{fmtTime(t.last_at)}</b><span className="text-muted-foreground">{kmh != null ? `${Math.round(kmh)} km/h` : "—"}</span></span>}
                </button>
                <Switch checked={on} onCheckedChange={(v) => toggle(r, v)} aria-label={`Track ${r.name}`} />
              </div>
            );
          })}
        </div>
      )}

      {tab === "play" && (
        <div className="space-y-3 rounded-2xl border bg-card p-3.5">
          {route.length < 2 ? <p className="text-sm text-muted-foreground">No route for this period{selEmp ? ` (${selEmp.name})` : ""}.</p> : (
            <>
              <div className="flex items-center gap-3">
                <Button size="icon" className="h-12 w-12 rounded-full" aria-label={playing ? "Pause" : "Play"} onClick={() => { if (idx >= route.length - 1) setIdx(0); setPlaying((p) => !p); }}>{playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}</Button>
                <div>
                  <p className="text-lg font-extrabold leading-tight">{cur ? fmtTime(cur.recorded_at) : "—"}{week && cur ? <span className="ml-2 text-xs font-medium text-muted-foreground">{dayOf(cur.recorded_at).slice(5)}</span> : null}</p>
                  <p className="text-[11px] text-muted-foreground">{curKmh != null ? `${Math.round(curKmh)} km/h` : "—"} · {fmtTime(route[0].recorded_at)} → {fmtTime(route[route.length - 1].recorded_at)}</p>
                </div>
              </div>
              <input type="range" min={0} max={route.length - 1} step={1} value={Math.floor(idx)} onChange={(e) => { setPlaying(false); setIdx(Number(e.target.value)); }} className="w-full accent-blue-600" aria-label="Route position" />
              <div className="grid grid-cols-4 gap-2">
                {SPEEDS.map((s) => <Button key={s} size="sm" variant={factor === s ? "default" : "outline"} className="rounded-lg" onClick={() => setFactor(s)}>{s}x</Button>)}
              </div>
              <p className="text-[11px] text-muted-foreground"><span className="text-amber-500">●</span> = stopped 1 min or more</p>
            </>
          )}
        </div>
      )}

      {tab === "report" && (
        route.length === 0 ? <p className="text-sm text-muted-foreground">No data for this period.</p> : (
          <div className="grid grid-cols-2 gap-2">
            {[
              ["Total Distance", report.distanceKm.toFixed(1), "km"], ["Max Speed", String(Math.round(report.maxKmh)), "km/h"],
              ["Average Speed", String(Math.round(report.avgKmh)), "km/h"], ["Points", report.points.toLocaleString(), ""],
              ["Moving", fmtDur(report.movingSec), ""], ["Stopped", fmtDur(report.stoppedSec), ""],
            ].map(([l, v, u]) => (
              <div key={l} className="rounded-xl border bg-card p-3"><p className="text-[10px] text-muted-foreground">{l}</p><p className="text-xl font-extrabold">{v}<span className="ml-1 text-[11px] font-medium">{u}</span></p></div>
            ))}
            {week && days.length > 0 && (
              <div className="col-span-2 flex flex-wrap gap-2 pt-1 text-xs">
                {days.map((x) => <span key={x.d} className="inline-flex items-center gap-1 rounded-full border px-2 py-1"><i className="h-2 w-2 rounded-full" style={{ background: x.color }} />{x.d.slice(5)} · {(analyze(x.pts).distanceKm).toFixed(1)} km</span>)}
              </div>
            )}
          </div>
        )
      )}

      {tab === "maps" && (
        <div className="overflow-hidden rounded-2xl border bg-card">
          {route.length === 0 ? <p className="p-3 text-sm text-muted-foreground">No route for this period.</p> : (
            <>
              <TimelineRow color="#16a34a" title="Start" time={fmtTime(route[0].recorded_at)} note={week ? dayOf(route[0].recorded_at).slice(5) : ""} />
              {report.stops.map((s, i) => <TimelineRow key={i} color="#f59e0b" title={`Stop ${i + 1}`} time={fmtTime(s.start)} note={`stopped ${fmtDur(s.seconds)}`} />)}
              <TimelineRow color="#2563eb" title={date === today() ? "Now" : "End"} time={fmtTime(route[route.length - 1].recorded_at)} note="" last />
            </>
          )}
        </div>
      )}
    </div>
  );
}

function TimelineRow({ color, title, time, note, last }: { color: string; title: string; time: string; note: string; last?: boolean }) {
  return (
    <div className={cn("flex items-center gap-3 px-3 py-2.5", !last && "border-b")}>
      <i className="h-3 w-3 shrink-0 rounded-full" style={{ background: color }} />
      <b className="flex-1 text-sm">{title}</b>
      <span className="text-xs text-muted-foreground">{note}</span>
      <b className="text-sm">{time}</b>
    </div>
  );
}

function Stat({ l, v }: { l: string; v: string }) {
  return <div><div className="text-[10px] text-slate-500">{l}</div><b>{v}</b></div>;
}
