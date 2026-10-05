import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft, Search, MapPin, Clock, Play, Pause, Users, Route as RouteIcon,
  ChevronRight, CalendarDays,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  useArchivedRange, histRangeToDates, fmtDistance, fmtDuration,
  type DailyRoute, type HistRange,
} from "@/components/salesman/location-tab";
import { useActiveSalesmen, salesmanLabel } from "@/hooks/use-active-salesmen";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman-management/route-history/$salesmanId/")({
  component: RouteHistoryListPage,
});

function RouteHistoryListPage() {
  const { salesmanId } = Route.useParams();
  const navigate = useNavigate();

  const [search, setSearch] = useState("");
  const [range, setRange] = useState<HistRange>("last30");
  const [oneDate, setOneDate] = useState("");
  const [fromD, setFromD] = useState("");
  const [toD, setToD] = useState("");
  const [area, setArea] = useState<string>("all");

  const { from, to } = useMemo(
    () => histRangeToDates(range, oneDate, fromD, toD),
    [range, oneDate, fromD, toD],
  );

  const { data: salesmen = [], isLoading: loadingSalesmen } = useActiveSalesmen();

  // Auto-select first salesman if URL points to a non-active id (or single-salesman case redirects consistently).
  useEffect(() => {
    if (loadingSalesmen || salesmen.length === 0) return;
    const exists = salesmen.some((s) => s.id === salesmanId);
    if (!exists) {
      navigate({
        to: "/salesman-management/route-history/$salesmanId",
        params: { salesmanId: salesmen[0].id },
        replace: true,
      });
    }
  }, [loadingSalesmen, salesmen, salesmanId, navigate]);

  const salesman = useMemo(
    () => salesmen.find((s) => s.id === salesmanId) ?? null,
    [salesmen, salesmanId],
  );

  const { data: assignments = [] } = useQuery({
    queryKey: ["sm-assignments", salesmanId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("salesman_customer_assignments")
        .select("customer_name, area")
        .eq("salesman_id", salesmanId);
      return (data ?? []) as Array<{ customer_name: string; area: string | null }>;
    },
  });

  const areas = useMemo(() => {
    const s = new Set<string>();
    assignments.forEach((a) => a.area && s.add(a.area));
    return Array.from(s).sort();
  }, [assignments]);

  const { data: days = [], isFetching } = useArchivedRange(salesmanId, from, to);

  const filteredDays = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return days;
    return days.filter((d) =>
      new Date(d.route_date).toLocaleDateString().toLowerCase().includes(q),
    );
  }, [days, search]);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 p-3 pb-24 md:p-5">
      {/* Header */}
      <div className="flex items-center gap-2">
        <Button asChild variant="ghost" size="icon" className="h-9 w-9">
          <Link to="/salesman-management/$salesmanId" params={{ salesmanId }}>
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            Route History
          </p>
          <h1 className="truncate text-lg font-bold">
            {salesman ? salesmanLabel(salesman) : loadingSalesmen ? "Loading…" : "No active salesman"}
          </h1>
        </div>
      </div>

      {!loadingSalesmen && salesmen.length === 0 && (
        <Card className="p-8 text-center text-sm text-muted-foreground">
          No active Salesman found.
        </Card>
      )}

      {/* Filters */}
      <fieldset disabled={salesmen.length === 0} className="contents">
      <Card className="space-y-3 p-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by date…"
            className="h-10 pl-9"
          />
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Date Range</label>
            <Select value={range} onValueChange={(v) => setRange(v as HistRange)}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="last7">Last 7 days</SelectItem>
                <SelectItem value="last30">Last 30 days</SelectItem>
                <SelectItem value="this_month">This month</SelectItem>
                <SelectItem value="prev_month">Previous month</SelectItem>
                <SelectItem value="date">Custom date</SelectItem>
                <SelectItem value="range">Custom range</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Salesman</label>
            <Select
              value={salesmanId}
              onValueChange={(v) =>
                navigate({ to: "/salesman-management/route-history/$salesmanId", params: { salesmanId: v } })
              }
            >
              <SelectTrigger className="h-9"><SelectValue placeholder="Choose" /></SelectTrigger>
              <SelectContent>
                {salesmen.map((s) => (
                  <SelectItem key={s.id} value={s.id}>{salesmanLabel(s)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Area</label>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All areas</SelectItem>
                {areas.map((a) => <SelectItem key={a} value={a}>{a}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">Customer</label>
            <Select defaultValue="all">
              <SelectTrigger className="h-9"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All customers</SelectItem>
                {assignments.map((a) => (
                  <SelectItem key={a.customer_name} value={a.customer_name}>{a.customer_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
        {range === "date" && (
          <Input type="date" value={oneDate} onChange={(e) => setOneDate(e.target.value)} className="h-9 max-w-xs" />
        )}
        {range === "range" && (
          <div className="grid grid-cols-2 gap-2 md:max-w-md">
            <Input type="date" value={fromD} onChange={(e) => setFromD(e.target.value)} className="h-9" />
            <Input type="date" value={toD} onChange={(e) => setToD(e.target.value)} className="h-9" />
          </div>
        )}
      </Card>

      {/* Cards */}
      {isFetching ? (
        <Card className="p-8 text-center text-sm text-muted-foreground">Loading history…</Card>
      ) : filteredDays.length === 0 ? (
        <Card className="p-10 text-center text-sm text-muted-foreground">
          No saved routes in this range.
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {filteredDays.map((d) => <RouteHistoryCard key={d.id} d={d} salesmanId={salesmanId} />)}
        </div>
      )}
      </fieldset>
    </div>
  );
}

function RouteHistoryCard({ d, salesmanId }: { d: DailyRoute; salesmanId: string }) {
  const status: { label: string; tone: string } =
    d.total_visits > 0
      ? { label: `${d.total_visits} visit${d.total_visits === 1 ? "" : "s"}`, tone: "border-emerald-500/40 text-emerald-700 dark:text-emerald-300" }
      : d.total_distance_m > 0
        ? { label: "Traveled", tone: "border-sky-500/40 text-sky-700 dark:text-sky-300" }
        : { label: "No activity", tone: "border-muted-foreground/30 text-muted-foreground" };

  return (
    <Link
      to="/salesman-management/route-history/$salesmanId/$date"
      params={{ salesmanId, date: d.route_date }}
      className="block"
    >
      <Card className="group cursor-pointer p-4 transition hover:border-primary/40 hover:shadow-md">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <CalendarDays className="h-4 w-4 text-primary" />
              <p className="truncate text-base font-semibold">
                {new Date(d.route_date).toLocaleDateString(undefined, {
                  weekday: "short", year: "numeric", month: "short", day: "numeric",
                })}
              </p>
            </div>
            <p className="mt-1 text-[11px] text-muted-foreground">
              {d.start_time ? new Date(d.start_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
              {" → "}
              {d.end_time ? new Date(d.end_time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—"}
            </p>
          </div>
          <Badge variant="outline" className={cn("shrink-0 text-[10px]", status.tone)}>{status.label}</Badge>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 text-[12px]">
          <Row icon={RouteIcon} label="Distance" value={fmtDistance(d.total_distance_m)} />
          <Row icon={Play} label="Moving" value={fmtDuration(d.moving_time_ms)} />
          <Row icon={Pause} label="Idle" value={fmtDuration(d.idle_time_ms)} />
          <Row icon={Users} label="Visits" value={String(d.total_visits)} />
          <Row icon={MapPin} label="Stops" value={String(d.total_stops)} />
          <Row icon={Clock} label="Pings" value={String(d.total_pings)} />
        </div>
        <div className="mt-3 flex items-center justify-end text-xs text-primary opacity-0 transition group-hover:opacity-100">
          Open <ChevronRight className="ml-1 h-3.5 w-3.5" />
        </div>
      </Card>
    </Link>
  );
}

function Row({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2">
      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      <span className="text-muted-foreground">{label}:</span>
      <span className="ml-auto font-medium">{value}</span>
    </div>
  );
}
