import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  TrendingUp, ShoppingBag, HandCoins, UserPlus, Trophy, Star, Award, ChevronDown,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/salesman/performance")({
  component: SalesmanPerformancePage,
});

type Range = { from: string; to: string; label: string };

const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0,0,0,0); return x; };
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;

function useRange(kind: "this" | "last" | "custom", customFrom: string, customTo: string): Range {
  return useMemo(() => {
    const now = new Date();
    if (kind === "this") {
      const from = new Date(now.getFullYear(), now.getMonth(), 1);
      const to = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      return { from: from.toISOString(), to: to.toISOString(), label: "This Month" };
    }
    if (kind === "last") {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const to = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: from.toISOString(), to: to.toISOString(), label: "Last Month" };
    }
    const f = customFrom ? new Date(customFrom) : startOfDay(now);
    const t = customTo ? new Date(customTo) : new Date();
    return { from: f.toISOString(), to: t.toISOString(), label: "Custom" };
  }, [kind, customFrom, customTo]);
}

function SalesmanPerformancePage() {
  const { user } = useAuth();
  const access = useUserAccess();
  const isAdmin = access.isAdmin || access.isSuperAdmin;
  const [kind, setKind] = useState<"this" | "last" | "custom">("this");
  const [cFrom, setCFrom] = useState("");
  const [cTo, setCTo] = useState("");
  const range = useRange(kind, cFrom, cTo);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/10 via-background to-background p-4">
        <div className="flex items-center gap-2">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/15 text-primary">
            <TrendingUp className="h-5 w-5" />
          </div>
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary">Performance</p>
            <p className="text-sm font-semibold">{range.label}</p>
          </div>
        </div>

        <Tabs value={kind} onValueChange={(v) => setKind(v as any)} className="mt-3">
          <TabsList className="grid grid-cols-3">
            <TabsTrigger value="this">This Month</TabsTrigger>
            <TabsTrigger value="last">Last Month</TabsTrigger>
            <TabsTrigger value="custom">Custom</TabsTrigger>
          </TabsList>
          <TabsContent value="custom" className="mt-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">From</Label>
                <Input type="date" value={cFrom} onChange={(e) => setCFrom(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">To</Label>
                <Input type="date" value={cTo} onChange={(e) => setCTo(e.target.value)} />
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </Card>

      <MyPerformance userId={user?.id} range={range} />

      {isAdmin && <Leaderboard range={range} />}
    </div>
  );
}

function MyPerformance({ userId, range }: { userId?: string; range: Range }) {
  const { data: stats } = useQuery({
    queryKey: ["salesman-performance", userId, range.from, range.to],
    enabled: !!userId,
    queryFn: async () => {
      const todayStart = startOfDay(new Date()).toISOString();
      const [salesToday, salesRange, collToday, collRange, custRange, target] = await Promise.all([
        supabase.from("salesman_sales").select("total").eq("salesman_id", userId!).eq("is_deleted", false).gte("created_at", todayStart),
        supabase.from("salesman_sales").select("total, id").eq("salesman_id", userId!).eq("is_deleted", false).gte("created_at", range.from).lt("created_at", range.to),
        supabase.from("pos_payments").select("amount").eq("created_by", userId!).eq("kind", "payment_in").gte("created_at", todayStart),
        supabase.from("pos_payments").select("amount, id").eq("created_by", userId!).eq("kind", "payment_in").gte("created_at", range.from).lt("created_at", range.to),
        supabase.from("salesman_customer_assignments").select("id", { count: "exact", head: true }).eq("salesman_id", userId!).gte("created_at", range.from).lt("created_at", range.to),
        supabase.from("salesman_targets").select("*").eq("salesman_id", userId!).eq("month", monthKey(new Date())).maybeSingle(),
      ]);
      const sum = (rows: any[], k: string) => (rows ?? []).reduce((a, r) => a + Number(r[k] || 0), 0);
      return {
        todaySales: sum(salesToday.data ?? [], "total"),
        rangeSales: sum(salesRange.data ?? [], "total"),
        salesCount: (salesRange.data ?? []).length,
        todayColl: sum(collToday.data ?? [], "amount"),
        rangeColl: sum(collRange.data ?? [], "amount"),
        collCount: (collRange.data ?? []).length,
        newCust: custRange.count ?? 0,
        target: target.data,
      };
    },
  });

  const t = stats?.target;
  const salesPct = t?.sales_target ? Math.min(100, (stats!.rangeSales / Number(t.sales_target)) * 100) : 0;
  const collPct = t?.collection_target ? Math.min(100, (stats!.rangeColl / Number(t.collection_target)) * 100) : 0;
  const custPct = t?.new_customers_target ? Math.min(100, (stats!.newCust / Number(t.new_customers_target)) * 100) : 0;
  const score = t ? Math.round((salesPct + collPct + custPct) / 3) : 0;

  const grade = score >= 90 ? { label: "Excellent", color: "bg-emerald-600" }
             : score >= 70 ? { label: "Good", color: "bg-sky-600" }
             : score >= 50 ? { label: "Average", color: "bg-amber-600" }
             : { label: "Needs Improvement", color: "bg-rose-600" };

  return (
    <>
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-amber-500/10 via-background to-background p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Performance Score</p>
            <p className="mt-1 text-4xl font-bold tabular-nums">{score}%</p>
          </div>
          <Badge className={cn("text-white", grade.color)}>
            <Star className="mr-1 h-3 w-3" /> {grade.label}
          </Badge>
        </div>
        {t ? (
          <div className="mt-3 space-y-2">
            <MiniProgress label="Sales" value={salesPct} />
            <MiniProgress label="Collection" value={collPct} />
            <MiniProgress label="New Customers" value={custPct} />
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted-foreground">Set a monthly target to see your performance score.</p>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <StatCard icon={ShoppingBag} label="Today Sales" value={SAR_WHOLE(stats?.todaySales ?? 0)} color="text-emerald-600" />
        <StatCard icon={ShoppingBag} label={range.label + " Sales"} value={SAR_WHOLE(stats?.rangeSales ?? 0)} color="text-emerald-600" />
        <StatCard icon={HandCoins} label="Today Collection" value={SAR_WHOLE(stats?.todayColl ?? 0)} color="text-sky-600" />
        <StatCard icon={HandCoins} label={range.label + " Collection"} value={SAR_WHOLE(stats?.rangeColl ?? 0)} color="text-sky-600" />
        <StatCard icon={UserPlus} label="New Customers" value={String(stats?.newCust ?? 0)} color="text-violet-600" />
        <StatCard icon={Award} label="Total Invoices" value={String(stats?.salesCount ?? 0)} color="text-amber-600" />
      </div>
    </>
  );
}

function MiniProgress({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted-foreground">{label}</span>
        <span className="font-semibold tabular-nums">{value.toFixed(0)}%</span>
      </div>
      <Progress value={value} className="h-1.5" />
    </div>
  );
}

function StatCard({ icon: Icon, label, value, color }: { icon: any; label: string; value: string; color: string }) {
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-start gap-2">
        <Icon className={cn("h-4 w-4 mt-0.5", color)} />
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
          <p className="mt-0.5 text-sm font-semibold tabular-nums truncate">{value}</p>
        </div>
      </div>
    </Card>
  );
}

function Leaderboard({ range }: { range: Range }) {
  const [sortBy, setSortBy] = useState<"sales" | "collection" | "target">("sales");

  const { data: rows = [] } = useQuery({
    queryKey: ["leaderboard", range.from, range.to],
    queryFn: async () => {
      const { data: roles } = await supabase.from("user_roles").select("user_id").eq("role", "salesman");
      const ids = (roles ?? []).map((r: any) => r.user_id);
      if (!ids.length) return [];
      const [profiles, sales, pays, targets] = await Promise.all([
        supabase.from("profiles").select("id, full_name, username").in("id", ids),
        supabase.from("salesman_sales").select("total, salesman_id").in("salesman_id", ids).eq("is_deleted", false).gte("created_at", range.from).lt("created_at", range.to),
        supabase.from("pos_payments").select("amount, created_by").in("created_by", ids).eq("kind", "payment_in").gte("created_at", range.from).lt("created_at", range.to),
        supabase.from("salesman_targets").select("*").in("salesman_id", ids).eq("month", monthKey(new Date())),
      ]);
      const salesMap = new Map<string, number>();
      (sales.data ?? []).forEach((r: any) => salesMap.set(r.salesman_id, (salesMap.get(r.salesman_id) ?? 0) + Number(r.total || 0)));
      const collMap = new Map<string, number>();
      (pays.data ?? []).forEach((r: any) => collMap.set(r.created_by, (collMap.get(r.created_by) ?? 0) + Number(r.amount || 0)));
      const tMap = new Map<string, any>();
      (targets.data ?? []).forEach((t: any) => tMap.set(t.salesman_id, t));
      return (profiles.data ?? []).map((p: any) => {
        const s = salesMap.get(p.id) ?? 0;
        const c = collMap.get(p.id) ?? 0;
        const t = tMap.get(p.id);
        const salesPct = t?.sales_target ? Math.min(100, (s / Number(t.sales_target)) * 100) : 0;
        const collPct = t?.collection_target ? Math.min(100, (c / Number(t.collection_target)) * 100) : 0;
        return { id: p.id, name: p.full_name || p.username || "—", sales: s, collection: c, achievement: (salesPct + collPct) / 2 };
      });
    },
  });

  const sorted = [...rows].sort((a, b) =>
    sortBy === "sales" ? b.sales - a.sales
    : sortBy === "collection" ? b.collection - a.collection
    : b.achievement - a.achievement
  );

  return (
    <Card className="border-border/60 p-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-500" />
          <p className="text-sm font-semibold">Leaderboard</p>
        </div>
        <div className="flex gap-1">
          {(["sales","collection","target"] as const).map((k) => (
            <Button key={k} size="sm" variant={sortBy === k ? "default" : "outline"}
              onClick={() => setSortBy(k)} className="h-7 text-[11px] capitalize">
              {k === "target" ? "Achievement" : k}
            </Button>
          ))}
        </div>
      </div>

      <div className="mt-3 space-y-2">
        {sorted.length === 0 && <p className="text-xs text-muted-foreground">No salesmen data.</p>}
        {sorted.map((r, i) => (
          <div key={r.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-card/50 p-2.5">
            <div className={cn(
              "flex h-8 w-8 items-center justify-center rounded-full text-xs font-bold",
              i === 0 ? "bg-amber-500 text-white" : i === 1 ? "bg-slate-400 text-white" : i === 2 ? "bg-amber-700 text-white" : "bg-muted text-muted-foreground"
            )}>{i + 1}</div>
            <div className="flex-1 min-w-0">
              <p className="truncate text-sm font-semibold">{r.name}</p>
              <p className="text-[11px] text-muted-foreground tabular-nums">
                Sales {SAR_WHOLE(r.sales)} · Coll {SAR_WHOLE(r.collection)}
              </p>
            </div>
            <Badge variant="secondary" className="tabular-nums">{r.achievement.toFixed(0)}%</Badge>
          </div>
        ))}
      </div>
    </Card>
  );
}
