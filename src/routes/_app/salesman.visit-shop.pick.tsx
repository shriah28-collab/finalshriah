import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Search, MapPin, Phone, Store, Navigation2,
  UserPlus, Loader2, Hash, CheckCircle2, Star, Clock, Wallet,
} from "lucide-react";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { getCurrentFix, haversineMeters } from "@/lib/shop-visit";
import { toast } from "sonner";

const searchSchema = z.object({
  q: z.string().optional(),
  newShop: z.boolean().optional(),
});

export const Route = createFileRoute("/_app/salesman/visit-shop/pick")({
  validateSearch: (s) => searchSchema.parse(s),
  component: PickCustomerPage,
});

type Row = {
  id: string;
  party_id: string;
  name: string;
  shop_name: string | null;
  area: string | null;
  phone: string | null;
  gps_lat: number | null;
  gps_lng: number | null;
  outstanding: number;
  distance?: number | null;
  lastVisitAt?: string | null;
  visitCount?: number;
};

type Chip = "nearby" | "recent" | "favorites" | "all";

const FAV_KEY = "visit-shop-favs";

function shortCode(id: string) {
  return "C-" + id.replace(/-/g, "").slice(0, 6).toUpperCase();
}

function relativeDay(iso?: string | null) {
  if (!iso) return null;
  const d = new Date(iso);
  const diff = (Date.now() - d.getTime()) / 86_400_000;
  if (diff < 1) return "today";
  if (diff < 2) return "yesterday";
  if (diff < 7) return `${Math.floor(diff)}d ago`;
  if (diff < 30) return `${Math.floor(diff / 7)}w ago`;
  return d.toLocaleDateString();
}

function loadFavs(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(FAV_KEY) ?? "[]")); }
  catch { return new Set(); }
}

function PickCustomerPage() {
  const nav = useNavigate();
  const { user } = useAuth();
  const { q: qParam, newShop } = Route.useSearch();
  const [q, setQ] = useState(qParam ?? "");
  const [chip, setChip] = useState<Chip>("all");
  const [newName, setNewName] = useState("");
  const [creating, setCreating] = useState(Boolean(newShop));
  const [fix, setFix] = useState<{ lat: number; lng: number } | null>(null);
  const [favs, setFavs] = useState<Set<string>>(() => (typeof window !== "undefined" ? loadFavs() : new Set()));

  useEffect(() => {
    getCurrentFix().then((f) => setFix({ lat: f.lat, lng: f.lng })).catch(() => {});
  }, []);

  function toggleFav(id: string) {
    setFavs((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      try { localStorage.setItem(FAV_KEY, JSON.stringify([...next])); } catch {}
      return next;
    });
  }

  // Active assigned customers only
  const { data: baseRows = [], isLoading } = useQuery({
    queryKey: ["visit-pick-assigned", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Row[]> => {
      const { data, error } = await supabase
        .from("salesman_customer_assignments")
        .select("id, party_id, shop_name, area, gps_lat, gps_lng, status, parties:party_id(id,name,phone,opening_due,opening_advance)")
        .eq("salesman_id", user!.id)
        .eq("status", "active");
      if (error) throw error;
      return ((data ?? []) as any[])
        .filter((r) => r.parties)
        .map((r) => ({
          id: r.id,
          party_id: r.party_id,
          name: r.parties.name,
          shop_name: r.shop_name,
          area: r.area,
          phone: r.parties.phone,
          gps_lat: r.gps_lat != null ? Number(r.gps_lat) : null,
          gps_lng: r.gps_lng != null ? Number(r.gps_lng) : null,
          outstanding: Number(r.parties.opening_due ?? 0) - Number(r.parties.opening_advance ?? 0),
        }));
    },
  });

  // Last-visit + visit-count map (last 90 days for frequency)
  const { data: visitMap = {} } = useQuery({
    queryKey: ["visit-pick-history", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const since = new Date(Date.now() - 90 * 86_400_000).toISOString();
      const { data, error } = await supabase
        .from("shop_visits")
        .select("customer_id, visited_at")
        .eq("salesman_id", user!.id)
        .gte("visited_at", since)
        .not("customer_id", "is", null)
        .order("visited_at", { ascending: false });
      if (error) throw error;
      const map: Record<string, { last: string; count: number }> = {};
      for (const v of (data ?? []) as any[]) {
        const k = v.customer_id;
        if (!map[k]) map[k] = { last: v.visited_at, count: 0 };
        map[k].count += 1;
      }
      return map;
    },
  });

  const rows = useMemo<Row[]>(() => {
    return baseRows.map((r) => {
      const h = (visitMap as any)[r.party_id];
      const distance = fix && r.gps_lat != null && r.gps_lng != null
        ? haversineMeters([fix.lat, fix.lng], [r.gps_lat, r.gps_lng])
        : null;
      return { ...r, distance, lastVisitAt: h?.last ?? null, visitCount: h?.count ?? 0 };
    });
  }, [baseRows, visitMap, fix]);

  // Auto-select if exactly one assigned active customer
  useEffect(() => {
    if (isLoading || creating) return;
    if (rows.length === 1) returnWith(rows[0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoading, rows.length]);

  function returnWith(r: Row) {
    nav({
      to: "/salesman/visit-shop",
      search: {
        customerId: r.party_id,
        customerName: r.name,
        shopName: r.shop_name ?? undefined,
        area: r.area ?? undefined,
        phone: r.phone ?? undefined,
        lat: r.gps_lat ?? undefined,
        lng: r.gps_lng ?? undefined,
      } as any,
    });
  }

  function useNewShop() {
    const n = newName.trim();
    if (!n) { toast.error("Enter shop name"); return; }
    nav({
      to: "/salesman/visit-shop",
      search: { customerName: n, isNew: true } as any,
    });
  }

  const counts = useMemo(() => ({
    all: rows.length,
    nearby: rows.filter((r) => r.distance != null && r.distance <= 1000).length,
    recent: rows.filter((r) => r.lastVisitAt).length,
    favorites: rows.filter((r) => favs.has(r.party_id)).length,
  }), [rows, favs]);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    let list = rows;
    if (chip === "nearby") list = list.filter((r) => r.distance != null && r.distance <= 1000);
    if (chip === "recent") list = list.filter((r) => r.lastVisitAt);
    if (chip === "favorites") list = list.filter((r) => favs.has(r.party_id));
    if (n) {
      list = list.filter((r) =>
        r.name?.toLowerCase().includes(n) ||
        r.shop_name?.toLowerCase().includes(n) ||
        r.phone?.toLowerCase().includes(n) ||
        r.area?.toLowerCase().includes(n) ||
        shortCode(r.party_id).toLowerCase().includes(n),
      );
    }
    // Smart sort: distance → recent → frequent → alpha
    return [...list].sort((a, b) => {
      const ad = a.distance ?? Infinity;
      const bd = b.distance ?? Infinity;
      if (ad !== bd) return ad - bd;
      const at = a.lastVisitAt ? new Date(a.lastVisitAt).getTime() : 0;
      const bt = b.lastVisitAt ? new Date(b.lastVisitAt).getTime() : 0;
      if (at !== bt) return bt - at;
      if ((a.visitCount ?? 0) !== (b.visitCount ?? 0)) return (b.visitCount ?? 0) - (a.visitCount ?? 0);
      return (a.name ?? "").localeCompare(b.name ?? "");
    });
  }, [rows, chip, q, favs]);

  const chips: { id: Chip; label: string; count: number }[] = [
    { id: "nearby", label: "Nearby", count: counts.nearby },
    { id: "recent", label: "Recent", count: counts.recent },
    { id: "favorites", label: "Favorites", count: counts.favorites },
    { id: "all", label: "All", count: counts.all },
  ];

  return (
    <div className="mx-auto max-w-xl space-y-3 px-4 py-4">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Link
          to="/salesman/visit-shop"
          className="flex h-9 w-9 items-center justify-center rounded-full border border-border/60 hover:bg-muted"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Visit Shop · Step 1
          </p>
          <h1 className="text-base font-semibold">Select Customer</h1>
        </div>
        {fix && (
          <Badge variant="outline" className="gap-1 text-[10px]">
            <MapPin className="h-3 w-3" /> GPS
          </Badge>
        )}
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search name, mobile, code or area…"
          className="h-11 rounded-xl pl-9"
          autoFocus
        />
      </div>

      {/* Chips */}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
        {chips.map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => setChip(c.id)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-[11px] font-medium transition-colors",
              chip === c.id
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border/60 bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {c.label} <span className="opacity-70">{c.count}</span>
          </button>
        ))}
      </div>

      {/* Count strip */}
      <div className="flex items-center justify-between px-1 text-[11px] text-muted-foreground">
        <span>{isLoading ? "Loading…" : `${filtered.length} of ${rows.length}`}</span>
        <button
          type="button"
          onClick={() => setCreating((v) => !v)}
          className="font-medium text-primary hover:underline"
        >
          {creating ? "Close" : "+ New Shop (Not Found)"}
        </button>
      </div>

      {/* New shop compact panel */}
      {creating && (
        <div className="flex gap-2 rounded-xl border border-dashed border-border/60 bg-muted/20 p-2">
          <Input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Temporary shop name"
            className="h-10"
            autoFocus
            onKeyDown={(e) => { if (e.key === "Enter") useNewShop(); }}
          />
          <Button type="button" onClick={useNewShop} className="shrink-0">
            <UserPlus className="mr-1 h-4 w-4" /> Use
          </Button>
        </div>
      )}

      {/* Customer list */}
      {isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-border/60 bg-card p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
            <Search className="h-5 w-5 text-muted-foreground" />
          </div>
          <p className="text-sm font-semibold">No assigned customers.</p>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Ask your admin to assign customers, or record a new shop visit.
          </p>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="mt-3 text-[12px] font-medium text-primary hover:underline"
          >
            + New Shop (Customer Not Found)
          </button>
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-border/60 bg-card p-8 text-center">
          <p className="text-sm font-semibold">No matches</p>
          <p className="mt-1 text-[12px] text-muted-foreground">Try a different search or filter.</p>
        </div>
      ) : (
        <div className="space-y-1.5">
          {filtered.map((r) => {
            const fav = favs.has(r.party_id);
            const lastRel = relativeDay(r.lastVisitAt);
            return (
              <div
                key={r.id}
                className="group flex items-start gap-3 rounded-xl border border-border/60 bg-card p-3 transition-all hover:border-primary/40 hover:bg-primary/5"
              >
                <button
                  type="button"
                  onClick={() => returnWith(r)}
                  className="flex min-w-0 flex-1 items-start gap-3 text-left"
                >
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/20 to-primary/5 text-sm font-semibold text-primary">
                    {r.name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[13.5px] font-semibold leading-tight">{r.name}</p>
                      <Badge
                        variant="outline"
                        className="h-4 gap-0.5 border-emerald-500/40 px-1.5 text-[9px] font-medium text-emerald-600 dark:text-emerald-400"
                      >
                        <CheckCircle2 className="h-2.5 w-2.5" /> Active
                      </Badge>
                    </div>
                    {r.shop_name && (
                      <p className="flex items-center gap-1 truncate text-[11px] text-muted-foreground">
                        <Store className="h-3 w-3 shrink-0" /> {r.shop_name}
                      </p>
                    )}
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1 font-mono opacity-80">
                        <Hash className="h-2.5 w-2.5" /> {shortCode(r.party_id)}
                      </span>
                      {r.phone && (
                        <span className="inline-flex items-center gap-1">
                          <Phone className="h-3 w-3" /> {r.phone}
                        </span>
                      )}
                      {r.area && (
                        <span className="inline-flex items-center gap-1">
                          <MapPin className="h-3 w-3" /> {r.area}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pt-0.5 text-[11px]">
                      {r.outstanding > 0 ? (
                        <span className="inline-flex items-center gap-1 font-medium text-rose-600 dark:text-rose-400">
                          <Wallet className="h-3 w-3" /> Due {r.outstanding.toLocaleString()}
                        </span>
                      ) : r.outstanding < 0 ? (
                        <span className="inline-flex items-center gap-1 font-medium text-emerald-600 dark:text-emerald-400">
                          <Wallet className="h-3 w-3" /> Advance {Math.abs(r.outstanding).toLocaleString()}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Wallet className="h-3 w-3" /> Settled
                        </span>
                      )}
                      {lastRel && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Clock className="h-3 w-3" /> {lastRel}
                        </span>
                      )}
                    </div>
                  </div>
                </button>
                <div className="flex flex-col items-end gap-1">
                  {r.distance != null && (
                    <div className="rounded-lg border border-border/60 bg-muted/30 px-2 py-1 text-right">
                      <p className="text-[9px] font-semibold uppercase tracking-wide text-muted-foreground">Distance</p>
                      <p
                        className={cn(
                          "flex items-center justify-end gap-0.5 text-[11px] font-bold tabular-nums",
                          r.distance <= 200 ? "text-emerald-600 dark:text-emerald-400" : "text-foreground",
                        )}
                      >
                        <Navigation2 className="h-2.5 w-2.5" />
                        {r.distance < 1000 ? `${Math.round(r.distance)} m` : `${(r.distance / 1000).toFixed(1)} km`}
                      </p>
                    </div>
                  )}
                  <button
                    type="button"
                    onClick={(e) => { e.stopPropagation(); toggleFav(r.party_id); }}
                    className={cn(
                      "flex h-7 w-7 items-center justify-center rounded-full border transition-colors",
                      fav
                        ? "border-amber-400 bg-amber-50 text-amber-500 dark:bg-amber-500/10"
                        : "border-border/60 text-muted-foreground hover:text-foreground",
                    )}
                    aria-label={fav ? "Unfavorite" : "Favorite"}
                  >
                    <Star className={cn("h-3.5 w-3.5", fav && "fill-amber-400")} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
