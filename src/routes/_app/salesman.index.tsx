import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import {
  ShoppingBag, HandCoins, AlertCircle, Wallet, Boxes, Target,
  Plus, UserPlus, PackagePlus, Receipt, Landmark, FileText,
  TrendingUp, Users, Sparkles, Bell, Inbox, Activity, ArrowUpRight, MapPin,
  Warehouse, ChevronRight,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { SAR_WHOLE } from "@/lib/format";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useSalesmanStats } from "@/lib/salesman-stats";
import { useSalesmanPermissions } from "@/hooks/use-salesman-permissions";
import { usePersonalStats } from "@/lib/personal-business";

export const Route = createFileRoute("/_app/salesman/")({
  component: SalesmanHome,
});

function SalesmanHome() {
  const { user } = useAuth();
  const uid = user?.id;

  /* Shared stats — same hook the Admin "Salesman Overview" page uses. */
  const stats = useSalesmanStats(uid);

  /* Profile (name / area only — not a stat). */
  const { data: profile } = useQuery({
    queryKey: ["salesman-profile", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("full_name, username, email, mobile, salesman_settings")
        .eq("id", uid!)
        .maybeSingle();
      return data as any;
    },
  });

  const areaAssigned = (profile?.salesman_settings as any)?.area ?? null;

  /* Recent activity feeds (display-only lists — not stats). */
  const { data: recentSales = [] } = useQuery({
    queryKey: ["salesman-home-recent-sales", uid],
    enabled: !!uid,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_sales")
        .select("id,total,customer_name,created_at,status,is_deleted")
        .eq("salesman_id", uid!).eq("is_deleted", false)
        .order("created_at", { ascending: false }).limit(5);
      return (data ?? []) as any[];
    },
  });
  const { data: recentPayments = [] } = useQuery({
    queryKey: ["salesman-home-recent-payments", uid],
    enabled: !!uid,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_payments")
        .select("id,amount,method,created_at")
        .eq("salesman_id", uid!)
        .order("created_at", { ascending: false }).limit(5);
      return (data ?? []) as any[];
    },
  });
  const { data: recentExpenses = [] } = useQuery({
    queryKey: ["salesman-home-recent-expenses", uid],
    enabled: !!uid,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_expenses")
        .select("id,amount,notes,created_at")
        .eq("salesman_id", uid!)
        .order("created_at", { ascending: false }).limit(5);
      return (data ?? []) as any[];
    },
  });
  const { data: recentDeposits = [] } = useQuery({
    queryKey: ["salesman-home-recent-deposits", uid],
    enabled: !!uid,
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_cash_deposits")
        .select("id,amount,method,created_at")
        .eq("salesman_id", uid!)
        .order("created_at", { ascending: false }).limit(5);
      return (data ?? []) as any[];
    },
  });

  const recent = useMemo(() => {
    const fmtTime = (iso?: string) =>
      iso ? new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "";
    return {
      sales: recentSales.map((s) => ({
        id: s.id, title: s.customer_name || "Walk-in",
        sub: fmtTime(s.created_at), amount: SAR_WHOLE(Number(s.total || 0)),
      })),
      collections: recentPayments.map((p) => ({
        id: p.id, title: (p.method ?? "cash").toString().toUpperCase(),
        sub: fmtTime(p.created_at), amount: SAR_WHOLE(Number(p.amount || 0)),
      })),
      expenses: recentExpenses.map((e) => ({
        id: e.id, title: e.notes || "Expense",
        sub: fmtTime(e.created_at), amount: SAR_WHOLE(Number(e.amount || 0)),
      })),
      deposits: recentDeposits.map((d) => ({
        id: d.id, title: (d.method ?? "cash").toString().toUpperCase(),
        sub: fmtTime(d.created_at), amount: SAR_WHOLE(Number(d.amount || 0)),
      })),
    };
  }, [recentSales, recentPayments, recentExpenses, recentDeposits]);

  const name = profile?.full_name || profile?.username || "Salesman";
  const initials = useMemo(
    () => name.split(" ").map((p: string) => p[0]).slice(0, 2).join("").toUpperCase() || "S",
    [name],
  );
  const today = new Date();
  const dateStr = today.toLocaleDateString(undefined, {
    weekday: "long", day: "numeric", month: "long", year: "numeric",
  });
  const greeting = (() => {
    const h = today.getHours();
    if (h < 12) return "Good morning";
    if (h < 17) return "Good afternoon";
    return "Good evening";
  })();

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-4">
      {/* Hero header */}
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/10 via-background to-background p-5 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-primary">
              <Sparkles className="h-3 w-3" /> {greeting}
            </p>
            <h1 className="truncate text-[19px] font-bold leading-tight">{name}</h1>
            <p className="text-[12.5px] text-muted-foreground">
              <span className="inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" />
                {areaAssigned || "Area not assigned yet"}
              </span>
            </p>
            <p className="text-[11.5px] text-muted-foreground/80">{dateStr}</p>
          </div>
          <Avatar className="h-14 w-14 border-2 border-primary/25 shadow-sm">
            <AvatarFallback className="bg-gradient-to-br from-primary to-primary/60 text-sm font-semibold text-primary-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
        </div>
      </Card>

      {/* Current Warehouse Due — mirrors Warehouse Settlement page */}
      <WarehouseDueCard due={stats.warehouseDue} />

      {/* Personal Business — isolated from warehouse accounting */}
      <PersonalBusinessCard uid={uid} />



      {/* Summary cards */}
      <section className="space-y-2.5">
        <SectionTitle icon={TrendingUp} title="Today's Summary" />
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <SummaryCard icon={ShoppingBag} label="Today Sales"      value={SAR_WHOLE(stats.todaySales)}      tone="blue" />
          <SummaryCard icon={HandCoins}   label="Today Collection" value={SAR_WHOLE(stats.todayCollection)} tone="green" />
          <SummaryCard icon={AlertCircle} label="Pending Due"      value={SAR_WHOLE(stats.pendingDue)}      tone="amber" />
          <SummaryCard icon={Wallet}      label="Cash In Hand"     value={SAR_WHOLE(stats.cashInHand)}      tone="violet" />
          <SummaryCard icon={Boxes}       label="Assigned Stock"   value={SAR_WHOLE(stats.stockValue)}      tone="rose" />
          <TargetCard  percent={stats.targetPct} />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <SummaryCard icon={TrendingUp} label="Monthly Sales" value={SAR_WHOLE(stats.monthlySales)} tone="blue" />
          <SummaryCard icon={Receipt}    label="Today Expense" value={SAR_WHOLE(stats.todayExpense)} tone="amber" />
          <SummaryCard icon={MapPin}     label="Visits Today"  value={String(stats.todayVisits)}     tone="primary" />
        </div>
      </section>

      {/* Quick actions */}
      <section className="space-y-2.5">
        <SectionTitle icon={Sparkles} title="Quick Actions" />
        <div className="grid grid-cols-3 gap-2.5">
          <QuickAction to="/salesman/sales"                icon={Plus}        label="New Sale" />
          <QuickAction to="/salesman/collections"          icon={HandCoins}   label="Collect Due" />
          <QuickAction to="/salesman/customers"            icon={UserPlus}    label="Add Customer" />
          <QuickAction to="/salesman/stock"                icon={PackagePlus} label="Request Stock" />
          <QuickAction to="/salesman/expenses"             icon={Receipt}     label="Add Expense" />
          <QuickAction to="/salesman/warehouse-settlement" icon={Landmark}    label="Cash Deposit" />
        </div>
      </section>

      {/* Today performance */}
      <section className="space-y-2.5">
        <SectionTitle icon={Activity} title="Today's Performance" />
        <Card className="grid grid-cols-2 gap-px overflow-hidden border-border/60 bg-border/60 sm:grid-cols-4">
          <PerfCell icon={FileText}   label="Invoices"      value={String(stats.todayInvoices)} />
          <PerfCell icon={Boxes}      label="Sold Qty"      value={String(stats.todaySoldQty)} />
          <PerfCell icon={HandCoins}  label="Collections"   value={String(stats.todayCollectionCount)} />
          <PerfCell icon={Users}      label="New Customers" value={String(stats.todayNewCustomers)} />
        </Card>
      </section>

      {/* Recent activities */}
      <section className="space-y-2.5">
        <SectionTitle icon={Activity} title="Recent Activities" />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <RecentList title="Latest Sales"       icon={ShoppingBag} items={recent.sales} />
          <RecentList title="Latest Collections" icon={HandCoins}   items={recent.collections} />
          <RecentList title="Latest Expenses"    icon={Receipt}     items={recent.expenses} />
          <RecentList title="Latest Deposits"    icon={Landmark}    items={recent.deposits} />
        </div>
      </section>

      {/* Notifications */}
      <section className="space-y-2.5">
        <SectionTitle icon={Bell} title="Notifications" />
        <Card className="border-border/60 p-6">
          <div className="flex flex-col items-center justify-center gap-2 text-center">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-muted">
              <Bell className="h-5 w-5 text-muted-foreground" />
            </div>
            <p className="text-[13px] font-medium">You're all caught up</p>
            <p className="max-w-[240px] text-[11.5px] text-muted-foreground">
              New stock, target updates, expense &amp; deposit approvals and admin announcements will appear here.
            </p>
          </div>
        </Card>
      </section>
    </div>
  );
}


/* ---------- helpers ---------- */

function PersonalBusinessCard({ uid }: { uid: string | undefined }) {
  const { can } = useSalesmanPermissions();
  const stats = usePersonalStats(uid);
  if (!can("sp_allow_personal_business")) return null;
  return (
    <Link to="/salesman/personal-products" className="block">
      <Card className="relative overflow-hidden border border-violet-500/30 p-4 shadow-sm transition hover:shadow-md active:scale-[0.99]">
        <div className="absolute inset-0 bg-gradient-to-br from-violet-500/15 to-fuchsia-500/0 opacity-80" />
        <div className="relative flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-background/80 text-violet-600 shadow-sm dark:text-violet-300">
            <Sparkles className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Personal Business</p>
              <Badge variant="outline" className="h-4 rounded-full border-violet-500/30 bg-violet-500/10 px-1.5 text-[9px] font-medium text-violet-600 dark:text-violet-300">Isolated</Badge>
            </div>
            <p className="mt-0.5 truncate text-[20px] font-bold tabular-nums text-violet-700 dark:text-violet-300">
              {SAR_WHOLE(stats.totalProfit)} <span className="text-[11px] font-medium text-muted-foreground">profit</span>
            </p>
            <p className="text-[11px] text-muted-foreground">
              {stats.totalProducts} products · Stock {stats.currentStockQty} · Sales {SAR_WHOLE(stats.totalSales)}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>
      </Card>
    </Link>
  );
}


function WarehouseDueCard({ due }: { due: number }) {
  const isCredit = due < 0;
  const isZero = Math.round(due) === 0;
  const amount = SAR_WHOLE(Math.abs(due));
  const label = isZero ? "Warehouse Due" : isCredit ? "Warehouse Credit" : "Warehouse Due";
  const tone = isZero
    ? "from-muted/40 to-muted/0 text-muted-foreground border-border/60"
    : isCredit
      ? "from-emerald-500/15 to-emerald-500/0 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
      : "from-orange-500/15 to-orange-500/0 text-orange-600 dark:text-orange-400 border-orange-500/30";
  return (
    <Link to="/salesman/warehouse-settlement" className="block">
      <Card className={cn("relative overflow-hidden border p-4 shadow-sm transition hover:shadow-md active:scale-[0.99]", tone.split(" ").slice(-1)[0])}>
        <div className={cn("absolute inset-0 bg-gradient-to-br opacity-70", tone.split(" ").slice(0, 2).join(" "))} />
        <div className="relative flex items-center gap-3">
          <div className={cn("flex h-11 w-11 items-center justify-center rounded-2xl bg-background/80 shadow-sm", tone.split(" ").slice(2, 4).join(" "))}>
            <Warehouse className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
              Current {label}
            </p>
            <p className={cn("mt-0.5 truncate text-[20px] font-bold tabular-nums", tone.split(" ").slice(2, 4).join(" "))}>
              {isZero ? SAR_WHOLE(0) : amount}
            </p>
          </div>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </div>
      </Card>
    </Link>
  );
}


function SectionTitle({ icon: Icon, title }: { icon: React.ComponentType<{ className?: string }>; title: string }) {
  return (
    <div className="flex items-center gap-1.5 px-0.5">
      <Icon className="h-3.5 w-3.5 text-muted-foreground" />
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">{title}</h2>
    </div>
  );
}

const TONES = {
  blue:   "from-blue-500/15 to-blue-500/0 text-blue-600 dark:text-blue-400",
  green:  "from-emerald-500/15 to-emerald-500/0 text-emerald-600 dark:text-emerald-400",
  amber:  "from-amber-500/15 to-amber-500/0 text-amber-600 dark:text-amber-400",
  violet: "from-violet-500/15 to-violet-500/0 text-violet-600 dark:text-violet-400",
  rose:   "from-rose-500/15 to-rose-500/0 text-rose-600 dark:text-rose-400",
  primary:"from-primary/15 to-primary/0 text-primary",
} as const;

function SummaryCard({
  icon: Icon, label, value, tone,
}: {
  icon: React.ComponentType<{ className?: string }>;
  label: string; value: string; tone: keyof typeof TONES;
}) {
  return (
    <Card className="relative overflow-hidden border-border/60 p-3">
      <div className={cn("absolute inset-0 bg-gradient-to-br opacity-70", TONES[tone].split(" ").slice(0, 2).join(" "))} />
      <div className="relative space-y-2">
        <div className={cn("flex h-8 w-8 items-center justify-center rounded-xl bg-background/80 shadow-sm", TONES[tone].split(" ").slice(2).join(" "))}>
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className="mt-0.5 truncate text-[15px] font-bold tabular-nums">{value}</p>
        </div>
      </div>
    </Card>
  );
}

function TargetCard({ percent }: { percent: number }) {
  return (
    <Card className="relative overflow-hidden border-border/60 p-3">
      <div className="absolute inset-0 bg-gradient-to-br from-primary/15 to-primary/0 opacity-70" />
      <div className="relative space-y-2">
        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-background/80 text-primary shadow-sm">
          <Target className="h-4 w-4" />
        </div>
        <div>
          <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">Monthly Target</p>
          <p className="mt-0.5 text-[15px] font-bold tabular-nums">{percent}%</p>
        </div>
        <Progress value={percent} className="h-1.5" />
      </div>
    </Card>
  );
}

function QuickAction({ to, icon: Icon, label }: { to: string; icon: React.ComponentType<{ className?: string }>; label: string }) {
  return (
    <Button
      asChild
      variant="outline"
      className="group h-auto flex-col gap-1.5 rounded-2xl border-border/60 bg-card px-2 py-3 hover:border-primary/40 hover:bg-primary/5"
    >
      <Link to={to}>
        <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-primary/10 text-primary transition-transform group-hover:scale-105">
          <Icon className="h-4 w-4" />
        </span>
        <span className="text-[11.5px] font-medium leading-tight">{label}</span>
      </Link>
    </Button>
  );
}

function PerfCell({
  icon: Icon, label, value,
}: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2.5 bg-background p-3">
      <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-muted text-foreground">
        <Icon className="h-4 w-4" />
      </span>
      <div className="min-w-0">
        <p className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="text-[15px] font-bold tabular-nums">{value}</p>
      </div>
    </div>
  );
}

type RecentItem = { id: string | number; title: string; sub: string; amount: string };

function RecentList({ title, icon: Icon, items }: { title: string; icon: React.ComponentType<{ className?: string }>; items: RecentItem[] }) {
  return (
    <Card className="border-border/60 p-3.5">
      <div className="mb-2 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="h-3.5 w-3.5" />
          </span>
          <p className="text-[12.5px] font-semibold">{title}</p>
        </div>
        <Badge variant="secondary" className="rounded-full px-2 py-0 text-[10px] font-medium">
          Last {items.length || 5}
        </Badge>
      </div>
      {items.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border/60 bg-muted/20 px-3 py-6 text-center">
          <Inbox className="h-4 w-4 text-muted-foreground/60" />
          <p className="text-[11.5px] font-medium text-muted-foreground">No records yet</p>
          <p className="text-[10.5px] text-muted-foreground/70 inline-flex items-center gap-1">
            Appears once activity begins <ArrowUpRight className="h-3 w-3" />
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border/50 rounded-xl border border-border/50">
          {items.map((it) => (
            <li key={it.id} className="flex items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-[12px] font-medium">{it.title}</p>
                <p className="text-[10.5px] text-muted-foreground">{it.sub}</p>
              </div>
              <p className="text-[12px] font-semibold tabular-nums">{it.amount}</p>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
