import { useEffect, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { SV2_PAY_LABEL, sv2MapsUrl, sv2Time, type SV2Record } from "@/lib/shop-visit-v2";

type Row = SV2Record & { seq: number; gapLabel: string };

const STYLES = [
  { id: "classic", label: "Classic Map", url: "https://tiles.openfreemap.org/styles/liberty" },
  { id: "colour", label: "Colour Map", url: "https://tiles.openfreemap.org/styles/bright" },
  { id: "clean", label: "Clean Map", url: "https://tiles.openfreemap.org/styles/positron" },
  { id: "dark", label: "Dark Map", url: "https://tiles.openfreemap.org/styles/dark" },
] as const;

function esc(v: unknown) {
  return String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}

function popupHtml(r: Row, salesman: string, photo?: string) {
  const money = (n: unknown) => Number(n ?? 0).toFixed(2);
  const maps = sv2MapsUrl(r.lat, r.lng);
  const zero = r.is_zero_sale || Number(r.sale_amount) === 0;
  return `
<div style="min-width:200px;max-width:min(78vw,270px);font-size:12px;line-height:1.45;color:#0f172a">
  <div style="display:flex;align-items:center;gap:6px;margin-bottom:4px">
    <span style="background:#e11d48;color:#fff;width:20px;height:20px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:700">${r.seq}</span>
    <b style="font-size:13px">${esc(r.customer_name)}</b>
    ${zero ? `<span style="background:#f43f5e;color:#fff;border-radius:9999px;padding:1px 7px;font-size:10px;font-weight:700">No Sale</span>` : ""}
  </div>
  <div style="color:#64748b">${esc(salesman)}${r.shop_name ? " · " + esc(r.shop_name) : ""}</div>
  ${photo ? `<img src="${esc(photo)}" alt="" style="width:100%;max-height:140px;object-fit:cover;border-radius:8px;margin:6px 0"/>` : ""}
  <div><b>${money(r.sale_amount)} SAR</b> · ${esc(SV2_PAY_LABEL[r.payment_type ?? "cash"])}</div>
  <div>Cash ${money(r.cash_amount)} · Bank ${money(r.bank_amount)} · Credit ${money(r.credit_amount)}</div>
  ${r.notes ? `<div style="font-style:italic;color:#475569">“${esc(r.notes)}”</div>` : ""}
  <div style="color:#64748b;margin-top:4px">Photo ${esc(sv2Time(r.photo_captured_at))} · Submitted ${esc(sv2Time(r.submitted_at))}</div>
  <div style="color:#64748b">From previous shop: ${esc(r.gapLabel)}</div>
  <div style="color:#64748b">${esc(r.captured_address ?? "—")}</div>
  <div style="color:#64748b">GPS accuracy: ${r.gps_accuracy != null ? `${Number(r.gps_accuracy).toFixed(0)} m` : "—"}</div>
  ${maps ? `<a href="${esc(maps)}" target="_blank" rel="noreferrer" style="display:block;margin-top:6px;text-align:center;background:#2563eb;color:#fff;border-radius:8px;padding:7px 10px;font-weight:600;text-decoration:none">Open Exact Location in Google Maps</a>` : ""}
</div>`;
}

/** Admin Daily Map for Shop Visit V2 — MapLibre GL + OpenFreeMap (temporary style comparison). */
export function ShopVisitV2Map({
  rows,
  photoMap,
  salesmanName,
}: {
  rows: Row[];
  photoMap: Record<string, string>;
  salesmanName: (id: string) => string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const markersRef = useRef<any[]>([]);
  const libRef = useRef<any>(null);
  const fittedRef = useRef<string>("");
  const [styleId, setStyleId] = useState<(typeof STYLES)[number]["id"]>("classic");
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [styleVersion, setStyleVersion] = useState(0);
  const [attempt, setAttempt] = useState(0);

  const styleUrl = STYLES.find((s) => s.id === styleId)!.url;

  const valid = rows.filter(
    (r) => r.lat != null && r.lng != null && Number.isFinite(Number(r.lat)) && Number.isFinite(Number(r.lng)),
  );
  const skipped = rows.length - valid.length;
  const key = valid.map((r) => `${r.id}:${r.lat},${r.lng}`).join("|");

  // init once (per retry)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const mod = await import("maplibre-gl");
        const maplibregl: any = (mod as any).default ?? mod;
        if (cancelled || !ref.current || mapRef.current) return;
        libRef.current = maplibregl;
        const map = new maplibregl.Map({
          container: ref.current,
          style: styleUrl,
          center: [46.6753, 24.7136],
          zoom: 10,
          maxZoom: 20,
          attributionControl: { compact: true },
        });
        map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showCompass: true }), "top-right");
        map.addControl(new maplibregl.FullscreenControl(), "top-right");
        map.on("error", (e: any) => setErr(e?.error?.message ?? "Map failed to load"));
        map.on("style.load", () => {
          if (cancelled) return;
          setErr(null);
          setReady(true);
          setStyleVersion((v) => v + 1);
          setTimeout(() => map.resize(), 60);
        });
        mapRef.current = map;
      } catch (e: any) {
        if (!cancelled) setErr(e?.message ?? "Failed to load map library");
      }
    })();
    return () => {
      cancelled = true;
      markersRef.current.forEach((m) => m.remove());
      markersRef.current = [];
      mapRef.current?.remove();
      mapRef.current = null;
      setReady(false);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // switch base style only
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.getStyle?.()?.name !== undefined) {
      setReady(false);
      map.setStyle(styleUrl);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [styleId]);

  // keep size correct when tab becomes visible
  useEffect(() => {
    if (!ref.current || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => mapRef.current?.resize());
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  // render markers + line
  useEffect(() => {
    const map = mapRef.current;
    const maplibregl = libRef.current;
    if (!map || !maplibregl || !ready) return;

    markersRef.current.forEach((m) => m.remove());
    markersRef.current = [];
    if (map.getLayer("sv2-line")) map.removeLayer("sv2-line");
    if (map.getSource("sv2-line")) map.removeSource("sv2-line");

    if (!valid.length) return;

    const seen = new Map<string, number>();
    const coords: [number, number][] = [];

    valid.forEach((r) => {
      const lat = Number(r.lat);
      const lng = Number(r.lng);
      coords.push([lng, lat]);
      const k = `${lat.toFixed(5)},${lng.toFixed(5)}`;
      const n = seen.get(k) ?? 0;
      seen.set(k, n + 1);
      // slight display-only offset for overlapping pins
      const ang = (n * 2 * Math.PI) / 6;
      const off = n === 0 ? 0 : 0.00007 * Math.ceil(n / 6);
      const dLng = off * Math.cos(ang);
      const dLat = off * Math.sin(ang);

      const el = document.createElement("button");
      el.type = "button";
      el.className = "sv2-pin";
      el.textContent = String(r.seq);
      el.setAttribute("aria-label", `Visit ${r.seq} — ${r.customer_name}`);

      const popup = new maplibregl.Popup({ offset: 22, maxWidth: "300px", closeButton: true }).setHTML(
        popupHtml(r, salesmanName(r.salesman_id), photoMap[r.photo_url]),
      );
      const marker = new maplibregl.Marker({ element: el, anchor: "center" })
        .setLngLat([lng + dLng, lat + dLat])
        .setPopup(popup)
        .addTo(map);
      el.addEventListener("click", () => {
        markersRef.current.forEach((m) => m.getElement().classList.remove("sv2-pin-active"));
        el.classList.add("sv2-pin-active");
      });
      markersRef.current.push(marker);
    });

    if (coords.length > 1) {
      map.addSource("sv2-line", {
        type: "geojson",
        data: { type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: coords } },
      });
      map.addLayer({
        id: "sv2-line",
        type: "line",
        source: "sv2-line",
        layout: { "line-join": "round", "line-cap": "round" },
        paint: { "line-color": "#2563eb", "line-width": 4, "line-opacity": 0.9 },
      });
    }

    // fit only when the data changes, so style switches preserve centre/zoom
    if (fittedRef.current !== key) {
      fittedRef.current = key;
      if (coords.length === 1) {
        map.easeTo({ center: coords[0], zoom: 18, duration: 400 });
      } else {
        const b = coords.reduce(
          (acc: any, c) => acc.extend(c),
          new maplibregl.LngLatBounds(coords[0], coords[0]),
        );
        map.fitBounds(b, { padding: { top: 60, bottom: 60, left: 50, right: 60 }, maxZoom: 19, duration: 500 });
      }
    }
  }, [key, photoMap, ready, styleVersion]);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0">
          <p className="text-[13px] font-semibold">Choose Your Preferred Map Design</p>
          <p className="text-[11.5px] text-muted-foreground">
            These previews use the same visit locations and data. Only the map design is different.
          </p>
        </div>
        <Badge variant="outline" className="text-[9.5px] uppercase tracking-wider">Temporary Preview</Badge>
      </div>

      <div className="-mx-1 overflow-x-auto px-1">
        <div className="flex w-max gap-1 rounded-lg bg-muted/60 p-1">
          {STYLES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStyleId(s.id)}
              className={cn(
                "h-8 whitespace-nowrap rounded-md px-3 text-[12px] font-medium transition-colors",
                styleId === s.id ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-background/70",
              )}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11.5px] font-medium text-muted-foreground">
        Lines show visit order only, not the exact travelled route.
      </p>
      <style>{`
        .sv2-pin{width:34px;height:34px;border-radius:9999px;background:#e11d48;color:#fff;font-size:13px;font-weight:800;
          display:flex;align-items:center;justify-content:center;border:3px solid #fff;
          box-shadow:0 2px 8px rgba(0,0,0,.5);cursor:pointer;padding:0;line-height:1}
        .sv2-pin-active{background:#f59e0b;transform:scale(1.15)}
        .maplibregl-popup-content{border-radius:12px;padding:10px;background:#fff;color:#0f172a}
        .maplibregl-popup-tip{border-top-color:#fff;border-bottom-color:#fff}
      `}</style>
      <Card className="relative overflow-hidden rounded-xl">
        {err && (
          <div className="flex flex-wrap items-center gap-3 p-3">
            <p className="text-[12px] text-rose-500">{err}</p>
            <Button size="sm" variant="outline" className="h-8 text-[12px]" onClick={() => { setErr(null); setAttempt((a) => a + 1); }}>
              Retry
            </Button>
          </div>
        )}
        {!err && rows.length === 0 && (
          <p className="p-6 text-center text-[12.5px] text-muted-foreground">No visits for this day.</p>
        )}
        {!err && rows.length > 0 && valid.length === 0 && (
          <p className="p-6 text-center text-[12.5px] text-muted-foreground">No location data for this day.</p>
        )}
        <div className={valid.length && !err ? "relative" : "hidden"}>
          <div ref={ref} className="min-h-[58vh] w-full md:min-h-[600px]" style={{ maxWidth: "100%" }} />
          {!ready && (
            <div className="absolute inset-0 flex items-center justify-center bg-muted/60 text-[12px] text-muted-foreground">
              Loading map style…
            </div>
          )}
        </div>
      </Card>
      {skipped > 0 && (
        <p className="text-[11px] text-muted-foreground">{skipped} record(s) skipped — invalid coordinates.</p>
      )}
      <p className="text-[11px] text-muted-foreground">
        All four options are currently available for comparison. One final map style can be kept later without affecting
        Shop Visit records.
      </p>
    </div>
  );
}
