import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Target, TrendingUp, HandCoins, UserPlus, Calendar, Settings2, Save, Sparkles,
  Award, Percent, Gift, AlertTriangle, Bell, History, Wallet, Plus, Trash2,
  CheckCircle2, Clock, XCircle, Receipt, Package, Layers, ChevronRight, BarChart3,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { SAR_WHOLE } from "@/lib/format";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/target")({
  component: SalesmanTargetPage,
});

// ------------------------- helpers -------------------------

type Preset = "today" | "weekly" | "monthly" | "quarterly" | "yearly" | "custom";
type Range = { from: Date; to: Date; label: string; monthKey: string };

const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

function computeRange(preset: Preset, custom?: { from: string; to: string }): Range {
  const now = new Date();
  const start = new Date(now); start.setHours(0, 0, 0, 0);
  const end = new Date(now); end.setHours(23, 59, 59, 999);
  if (preset === "weekly") {
    const s = new Date(start); s.setDate(s.getDate() - 6);
    return { from: s, to: end, label: "This Week", monthKey: monthKey(now) };
  }
  if (preset === "monthly") {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    const e = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59);
    return { from: s, to: e, label: "This Month", monthKey: monthKey(now) };
  }
  if (preset === "quarterly") {
    const q = Math.floor(now.getMonth() / 3);
    const s = new Date(now.getFullYear(), q * 3, 1);
    const e = new Date(now.getFullYear(), q * 3 + 3, 0, 23, 59, 59);
    return { from: s, to: e, label: "This Quarter", monthKey: monthKey(now) };
  }
  if (preset === "yearly") {
    const s = new Date(now.getFullYear(), 0, 1);
    const e = new Date(now.getFullYear(), 11, 31, 23, 59, 59);
    return { from: s, to: e, label: "This Year", monthKey: monthKey(now) };
  }
  if (preset === "custom" && custom?.from && custom?.to) {
    const f = new Date(custom.from); f.setHours(0, 0, 0, 0);
    const t = new Date(custom.to); t.setHours(23, 59, 59, 999);
    return { from: f, to: t, label: `${custom.from} → ${custom.to}`, monthKey: monthKey(f) };
  }
  return { from: start, to: end, label: "Today", monthKey: monthKey(now) };
}

type Tier = { pct: number; bonus: number };

const REWARD_OPTIONS = [
  { id: "bonus", label: "Bonus", icon: Wallet },
  { id: "commission", label: "Commission", icon: Percent },
  { id: "gift", label: "Gift", icon: Gift },
  { id: "coupon", label: "Coupon", icon: Receipt },
  { id: "leave", label: "Extra Leave", icon: Calendar },
  { id: "badge", label: "Recognition Badge", icon: Award },
] as const;

// ------------------------- page -------------------------

function SalesmanTargetPage() {
  const { user } = useAuth();
  const access = useUserAccess();
  const isAdmin = access.isAdmin || access.isSuperAdmin;
  const qc = useQueryClient();

  const [preset, setPreset] = useState<Preset>("monthly");
  const [custom, setCustom] = useState({ from: "", to: "" });
  const range = useMemo(() => computeRange(preset, custom), [preset, custom]);

  const [editOpen, setEditOpen] = useState(false);
  const [selectedSalesman, setSelectedSalesman] = useState<string>(user?.id ?? "");

  const { data: salesmen = [] } = useQuery({
    queryKey: ["all-salesmen"],
    enabled: isAdmin,
    queryFn: async () => {
      const { data: roleRows } = await supabase.from("user_roles").select("user_id").eq("role", "salesman");
      const ids = (roleRows ?? []).map((r: any) => r.user_id);
      if (!ids.length) return [];
      const { data: profiles } = await supabase
        .from("profiles").select("id, full_name, username").in("id", ids);
      return profiles ?? [];
    },
  });

  const viewingId = isAdmin ? selectedSalesman : user?.id;

  const { data: target } = useQuery({
    queryKey: ["salesman-target", viewingId, range.monthKey],
    enabled: !!viewingId,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_targets")
        .select("*")
        .eq("salesman_id", viewingId!)
        .eq("month", range.monthKey)
        .maybeSingle();
      return data as any;
    },
  });

  const { data: history = [] } = useQuery({
    queryKey: ["salesman-target-history", viewingId],
    enabled: !!viewingId,
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_targets")
        .select("*")
        .eq("salesman_id", viewingId!)
        .order("month", { ascending: false })
        .limit(24);
      return (data ?? []) as any[];
    },
  });

  const fromISO = range.from.toISOString();
  const toISO = range.to.toISOString();

  const { data: achieved } = useQuery({
    queryKey: ["salesman-achieved-v2", viewingId, fromISO, toISO, JSON.stringify(target?.conditions ?? {})],
    enabled: !!viewingId,
    queryFn: async () => {
      const cond = (target?.conditions as any) ?? { paid_only: true, exclude_cancelled: true, exclude_returned: true, exclude_deleted: true };
      let sq = supabase
        .from("salesman_sales")
        .select("id,total,paid_amount,due_amount,status")
        .eq("salesman_id", viewingId!)
        .gte("created_at", fromISO).lte("created_at", toISO);
      if (cond.exclude_deleted) sq = sq.eq("is_deleted", false);
      if (cond.exclude_cancelled) sq = sq.neq("status", "cancelled");
      const [sales, pays, custs] = await Promise.all([
        sq,
        supabase.from("pos_payments").select("amount").eq("created_by", viewingId!).eq("kind", "payment_in").gte("created_at", fromISO).lte("created_at", toISO),
        supabase.from("salesman_customer_assignments").select("id", { count: "exact", head: true }).eq("salesman_id", viewingId!).gte("created_at", fromISO).lte("created_at", toISO),
      ]);
      const rows = (sales.data ?? []) as any[];
      const salesAmt = rows.reduce((a, r) => a + Number(cond.paid_only ? (r.paid_amount ?? 0) : (r.total ?? 0)), 0);
      const invoiceCount = rows.length;
      return {
        sales: salesAmt,
        collection: (pays.data ?? []).reduce((a: number, r: any) => a + Number(r.amount || 0), 0),
        newCustomers: custs.count ?? 0,
        invoiceCount,
      };
    },
  });

  // ---- derived metrics for hero ----
  const tType = (target?.target_type ?? "sales_amount") as string;
  const tPrimary =
    tType === "collection" ? Number(target?.collection_target ?? 0) :
    tType === "new_customers" ? Number(target?.new_customers_target ?? 0) :
    tType === "invoice_count" ? Number(target?.invoice_count_target ?? 0) :
    tType === "product_qty" ? Number(target?.product_qty_target ?? 0) :
    Number(target?.sales_target ?? 0);

  const aPrimary =
    tType === "collection" ? (achieved?.collection ?? 0) :
    tType === "new_customers" ? (achieved?.newCustomers ?? 0) :
    tType === "invoice_count" ? (achieved?.invoiceCount ?? 0) :
    tType === "product_qty" ? 0 :
    (achieved?.sales ?? 0);

  const isMoney = tType === "collection" || tType === "sales_amount";
  const fmt = (v: number) => (isMoney ? SAR_WHOLE(v) : String(Math.round(v)));

  const pct = tPrimary > 0 ? (aPrimary / tPrimary) * 100 : 0;
  const remaining = Math.max(0, tPrimary - aPrimary);

  // bonus computation
  const bonusType = (target?.bonus_type ?? "fixed") as "fixed" | "percentage";
  const bonusValue = Number(target?.bonus_value ?? 0);
  const bonusMode = (target?.bonus_calc_mode ?? "fixed_on_reach") as "total_sales" | "after_target" | "fixed_on_reach";
  const tiers = (target?.bonus_tiers ?? []) as Tier[];

  const tierRate = useMemo(() => {
    if (!tiers.length) return null;
    const sorted = [...tiers].sort((a, b) => b.pct - a.pct);
    const hit = sorted.find(t => pct >= t.pct);
    return hit ?? null;
  }, [tiers, pct]);

  const expectedBonus = useMemo(() => {
    if (tierRate && isMoney) return (aPrimary * tierRate.bonus) / 100;
    if (bonusMode === "fixed_on_reach") return pct >= 100 ? bonusValue : 0;
    if (!isMoney) return 0;
    if (bonusMode === "total_sales") {
      return bonusType === "fixed" ? bonusValue : (aPrimary * bonusValue) / 100;
    }
    // after_target
    const over = Math.max(0, aPrimary - tPrimary);
    return bonusType === "fixed" ? (over > 0 ? bonusValue : 0) : (over * bonusValue) / 100;
  }, [tierRate, bonusMode, bonusType, bonusValue, aPrimary, tPrimary, pct, isMoney]);

  const commissionType = (target?.commission_type ?? "percentage") as string;
  const commissionValue = Number(target?.commission_value ?? 0);
  const commissionApplies = (target?.commission_applies_on ?? "total_sales") as "total_sales" | "after_target";
  const currentCommission = useMemo(() => {
    if (!isMoney) return 0;
    const base = commissionApplies === "after_target" ? Math.max(0, aPrimary - tPrimary) : aPrimary;
    if (commissionType === "percentage") return (base * commissionValue) / 100;
    if (commissionType === "fixed") return pct >= 100 ? commissionValue : 0;
    if (commissionType === "per_invoice") return (achieved?.invoiceCount ?? 0) * commissionValue;
    return 0;
  }, [commissionType, commissionValue, commissionApplies, aPrimary, tPrimary, isMoney, pct, achieved]);

  // days remaining / projection
  const totalDays = Math.max(1, Math.ceil((range.to.getTime() - range.from.getTime()) / 86400000));
  const daysElapsed = Math.max(1, Math.ceil((Date.now() - range.from.getTime()) / 86400000));
  const daysRemaining = Math.max(0, totalDays - daysElapsed);
  const projected = daysElapsed > 0 ? (aPrimary / daysElapsed) * totalDays : 0;

  return (
    <div className="mx-auto max-w-4xl space-y-4 px-4 py-4 pb-24">
      {/* Header */}
      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-primary/15 via-primary/5 to-background p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-primary">
              Target & Incentive Management
            </p>
            <h2 className="mt-1 text-lg font-bold">{range.label}</h2>
            <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
              <Sparkles className="h-3.5 w-3.5" /> Fully configurable bonus, commission & rewards
            </p>
          </div>
          {isAdmin && (
            <Button size="sm" onClick={() => setEditOpen(true)} className="shrink-0">
              <Settings2 className="mr-1.5 h-3.5 w-3.5" />
              Configure
            </Button>
          )}
        </div>

        {isAdmin && (
          <div className="mt-4">
            <Label className="text-xs">Viewing salesman</Label>
            <Select value={selectedSalesman} onValueChange={setSelectedSalesman}>
              <SelectTrigger className="mt-1"><SelectValue placeholder="Select salesman" /></SelectTrigger>
              <SelectContent>
                {salesmen.map((s: any) => (
                  <SelectItem key={s.id} value={s.id}>{s.full_name || s.username}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
      </Card>

      {/* Filters */}
      <Card className="p-3">
        <div className="flex flex-wrap gap-1.5">
          {(["today", "weekly", "monthly", "quarterly", "yearly", "custom"] as Preset[]).map(p => (
            <Button key={p} size="sm" variant={preset === p ? "default" : "outline"}
              className="h-8 px-3 text-xs capitalize" onClick={() => setPreset(p)}>
              {p}
            </Button>
          ))}
        </div>
        {preset === "custom" && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Input type="date" value={custom.from} onChange={(e) => setCustom(c => ({ ...c, from: e.target.value }))} />
            <Input type="date" value={custom.to} onChange={(e) => setCustom(c => ({ ...c, to: e.target.value }))} />
          </div>
        )}
      </Card>

      {/* Progress ring hero */}
      <Card className="p-5">
        <div className="flex items-center gap-4">
          <ProgressRing pct={Math.min(200, pct)} />
          <div className="min-w-0 flex-1">
            <p className="text-xs text-muted-foreground">Current Target ({tType.replace("_", " ")})</p>
            <p className="text-2xl font-bold tabular-nums">{fmt(tPrimary)}</p>
            <p className="mt-1 text-xs">
              Achieved <span className="font-semibold">{fmt(aPrimary)}</span> · Remaining <span className="font-semibold">{fmt(remaining)}</span>
            </p>
          </div>
        </div>
        <Progress value={Math.min(100, pct)} className="mt-4 h-2.5" />
        {pct >= 100 && (
          <Badge className="mt-3 bg-emerald-600 text-white">
            <CheckCircle2 className="mr-1 h-3 w-3" /> Target Achieved
          </Badge>
        )}
      </Card>

      {/* KPI grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <KpiCard icon={Wallet} label="Expected Bonus" value={SAR_WHOLE(expectedBonus)} tint="from-amber-500/15 to-amber-500/5" iconColor="text-amber-600" />
        <KpiCard icon={Percent} label="Commission" value={SAR_WHOLE(currentCommission)} tint="from-violet-500/15 to-violet-500/5" iconColor="text-violet-600" />
        <KpiCard icon={Clock} label="Days Remaining" value={String(daysRemaining)} tint="from-sky-500/15 to-sky-500/5" iconColor="text-sky-600" />
        <KpiCard icon={BarChart3} label="Projected" value={fmt(projected)} tint="from-emerald-500/15 to-emerald-500/5" iconColor="text-emerald-600" />
      </div>

      {/* All target types breakdown */}
      <div className="space-y-3">
        <TargetCard icon={TrendingUp} label="Sales Amount" target={Number(target?.sales_target ?? 0)} achieved={achieved?.sales ?? 0} money color="from-emerald-500/15 to-emerald-500/5" iconColor="text-emerald-600" />
        <TargetCard icon={HandCoins} label="Collection" target={Number(target?.collection_target ?? 0)} achieved={achieved?.collection ?? 0} money color="from-sky-500/15 to-sky-500/5" iconColor="text-sky-600" />
        <TargetCard icon={UserPlus} label="New Customers" target={Number(target?.new_customers_target ?? 0)} achieved={achieved?.newCustomers ?? 0} color="from-violet-500/15 to-violet-500/5" iconColor="text-violet-600" />
        <TargetCard icon={Receipt} label="Invoice Count" target={Number(target?.invoice_count_target ?? 0)} achieved={achieved?.invoiceCount ?? 0} color="from-orange-500/15 to-orange-500/5" iconColor="text-orange-600" />
        <TargetCard icon={Package} label="Product Quantity" target={Number(target?.product_qty_target ?? 0)} achieved={0} color="from-rose-500/15 to-rose-500/5" iconColor="text-rose-600" />
      </div>

      {/* Rule accordions (read-only view for salesman) */}
      <Card className="p-2">
        <Accordion type="multiple" className="w-full">
          <AccordionItem value="bonus">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-amber-600" /> Bonus Rules</span></AccordionTrigger>
            <AccordionContent className="px-3">
              <RuleRow label="Bonus Type" value={bonusType === "fixed" ? "Fixed Amount" : "Percentage"} />
              <RuleRow label="Bonus Value" value={bonusType === "fixed" ? SAR_WHOLE(bonusValue) : `${bonusValue}%`} />
              <RuleRow label="Calculation" value={bonusMode === "total_sales" ? "On Total Sales" : bonusMode === "after_target" ? "On Sales After Target" : "Fixed on Reaching Target"} />
              {tiers.length > 0 && (
                <div className="mt-2 rounded-md border border-border/60 p-2">
                  <p className="mb-1 text-[11px] font-semibold uppercase text-muted-foreground">Multi-level tiers</p>
                  {[...tiers].sort((a, b) => a.pct - b.pct).map((t, i) => (
                    <div key={i} className="flex items-center justify-between py-0.5 text-xs">
                      <span>≥ {t.pct}%</span><span className="font-semibold">Bonus {t.bonus}%</span>
                    </div>
                  ))}
                </div>
              )}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="commission">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Percent className="h-4 w-4 text-violet-600" /> Commission Rules</span></AccordionTrigger>
            <AccordionContent className="px-3">
              <RuleRow label="Commission Type" value={commissionType.replace("_", " ")} />
              <RuleRow label="Value" value={commissionType === "percentage" ? `${commissionValue}%` : SAR_WHOLE(commissionValue)} />
              <RuleRow label="Applies On" value={commissionApplies === "after_target" ? "Sales After Target" : "Total Sales"} />
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="conditions">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Layers className="h-4 w-4 text-primary" /> Target Conditions</span></AccordionTrigger>
            <AccordionContent className="px-3">
              {Object.entries((target?.conditions ?? {}) as Record<string, any>).map(([k, v]) => (
                <RuleRow key={k} label={k.replace(/_/g, " ")} value={v ? "Yes" : "No"} />
              ))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="rewards">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Gift className="h-4 w-4 text-pink-600" /> Reward Types</span></AccordionTrigger>
            <AccordionContent className="px-3 flex flex-wrap gap-1.5">
              {((target?.reward_types ?? []) as string[]).map(r => <Badge key={r} variant="secondary" className="capitalize">{r}</Badge>)}
              {(!target?.reward_types || (target?.reward_types as string[]).length === 0) && <span className="text-xs text-muted-foreground">No rewards configured</span>}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="penalty">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4 text-red-600" /> Penalty Rules</span></AccordionTrigger>
            <AccordionContent className="px-3">
              {Object.entries((target?.penalty_rules ?? {}) as Record<string, any>).map(([k, v]) => (
                <RuleRow key={k} label={k.replace(/_/g, " ")} value={v ? "Yes" : "No"} />
              ))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="notifications">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Bell className="h-4 w-4 text-sky-600" /> Notification Milestones</span></AccordionTrigger>
            <AccordionContent className="px-3 flex flex-wrap gap-1.5">
              {((target?.notification_thresholds ?? []) as number[]).map(n => (
                <Badge key={n} variant={pct >= n ? "default" : "outline"} className="tabular-nums">{n}%</Badge>
              ))}
            </AccordionContent>
          </AccordionItem>

          <AccordionItem value="payment">
            <AccordionTrigger className="px-3 text-sm"><span className="flex items-center gap-2"><Wallet className="h-4 w-4 text-emerald-600" /> Bonus Payment</span></AccordionTrigger>
            <AccordionContent className="px-3">
              <RuleRow label="Status" value={<StatusBadge status={target?.bonus_status ?? "pending"} />} />
              <RuleRow label="Paid Amount" value={SAR_WHOLE(Number(target?.bonus_paid_amount ?? 0))} />
              <RuleRow label="Payment Date" value={target?.bonus_payment_date ?? "—"} />
              <RuleRow label="Reference #" value={target?.bonus_payment_ref ?? "—"} />
              {isAdmin && (
                <PayBonusInline target={target} expectedBonus={expectedBonus} onSaved={() => qc.invalidateQueries({ queryKey: ["salesman-target"] })} />
              )}
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </Card>

      {/* History */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <History className="h-4 w-4 text-muted-foreground" />
          <h3 className="text-sm font-semibold">Target History</h3>
        </div>
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground">No previous targets.</p>
        ) : (
          <div className="space-y-2">
            {history.map(h => (
              <div key={h.id} className="flex items-center justify-between rounded-md border border-border/60 p-2 text-xs">
                <div>
                  <p className="font-semibold">{h.month}</p>
                  <p className="text-muted-foreground capitalize">{String(h.target_type ?? "sales_amount").replace("_", " ")}</p>
                </div>
                <div className="text-right">
                  <p className="tabular-nums">{SAR_WHOLE(Number(h.sales_target ?? 0))}</p>
                  <p className="text-muted-foreground">Bonus {SAR_WHOLE(Number(h.bonus_paid_amount ?? 0))}</p>
                </div>
                <StatusBadge status={h.bonus_status ?? "pending"} />
              </div>
            ))}
          </div>
        )}
      </Card>

      {!target && !isAdmin && (
        <Card className="flex flex-col items-center gap-2 border-dashed border-border/60 p-8 text-center">
          <Target className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm font-semibold">No target set for this period</p>
          <p className="text-xs text-muted-foreground">Your admin hasn't assigned a target yet.</p>
        </Card>
      )}

      {isAdmin && viewingId && (
        <ConfigureTargetDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          salesmanId={viewingId}
          month={range.monthKey}
          existing={target}
        />
      )}
    </div>
  );
}

// ------------------------- small UI pieces -------------------------

function ProgressRing({ pct }: { pct: number }) {
  const r = 34, c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(200, pct));
  const off = c - (Math.min(100, p) / 100) * c;
  const stroke = p >= 100 ? "hsl(var(--primary))" : p >= 75 ? "#10b981" : p >= 50 ? "#f59e0b" : "#ef4444";
  return (
    <div className="relative h-20 w-20 shrink-0">
      <svg viewBox="0 0 80 80" className="h-20 w-20 -rotate-90">
        <circle cx="40" cy="40" r={r} strokeWidth="7" className="fill-none stroke-muted" />
        <circle cx="40" cy="40" r={r} strokeWidth="7" fill="none" stroke={stroke}
          strokeDasharray={c} strokeDashoffset={off} strokeLinecap="round" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center text-sm font-bold">{Math.round(p)}%</div>
    </div>
  );
}

function KpiCard({ icon: Icon, label, value, tint, iconColor }: any) {
  return (
    <Card className={cn("p-3 bg-gradient-to-br", tint)}>
      <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg bg-background/70", iconColor)}>
        <Icon className="h-4 w-4" />
      </div>
      <p className="mt-2 text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-sm font-bold tabular-nums">{value}</p>
    </Card>
  );
}

function TargetCard({ icon: Icon, label, target, achieved, money, color, iconColor }: {
  icon: any; label: string; target: number; achieved: number; money?: boolean; color: string; iconColor: string;
}) {
  const pct = target > 0 ? Math.min(100, (achieved / target) * 100) : 0;
  const remaining = Math.max(0, target - achieved);
  const fmt = (v: number) => (money ? SAR_WHOLE(v) : String(Math.round(v)));

  return (
    <Card className={cn("overflow-hidden border-border/60 p-4", target > 0 && `bg-gradient-to-br ${color}`)}>
      <div className="flex items-center gap-3">
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-xl bg-background/70", iconColor)}>
          <Icon className="h-5 w-5" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs font-medium text-muted-foreground">{label}</p>
          <p className="text-base font-semibold">Target {fmt(target)}</p>
        </div>
        {pct >= 100 && <Badge className="bg-emerald-600 text-white">Done</Badge>}
      </div>
      <div className="mt-3 space-y-1.5">
        <Progress value={pct} className="h-2.5" />
        <div className="flex items-center justify-between text-[11px] tabular-nums">
          <span className="text-muted-foreground">Achieved <span className="font-semibold text-foreground">{fmt(achieved)}</span></span>
          <span className="font-semibold">{pct.toFixed(0)}%</span>
          <span className="text-muted-foreground">Left <span className="font-semibold text-foreground">{fmt(remaining)}</span></span>
        </div>
      </div>
    </Card>
  );
}

function RuleRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-1.5 text-xs capitalize last:border-none">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-semibold">{value}</span>
    </div>
  );
}

function StatusBadge({ status }: { status: string }) {
  if (status === "paid") return <Badge className="bg-emerald-600 text-white"><CheckCircle2 className="mr-1 h-3 w-3" />Paid</Badge>;
  if (status === "approved") return <Badge className="bg-sky-600 text-white">Approved</Badge>;
  if (status === "rejected") return <Badge variant="destructive"><XCircle className="mr-1 h-3 w-3" />Rejected</Badge>;
  return <Badge variant="secondary"><Clock className="mr-1 h-3 w-3" />Pending</Badge>;
}

function PayBonusInline({ target, expectedBonus, onSaved }: { target: any; expectedBonus: number; onSaved: () => void }) {
  const [amount, setAmount] = useState(String(target?.bonus_paid_amount || Math.round(expectedBonus)));
  const [ref, setRef] = useState(target?.bonus_payment_ref || "");
  const [status, setStatus] = useState(target?.bonus_status || "pending");

  const save = useMutation({
    mutationFn: async () => {
      if (!target?.id) throw new Error("Save target first");
      const { error } = await supabase.from("salesman_targets").update({
        bonus_status: status,
        bonus_paid_amount: Number(amount) || 0,
        bonus_payment_ref: ref || null,
        bonus_payment_date: status === "paid" ? new Date().toISOString().slice(0, 10) : null,
      }).eq("id", target.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Payment updated"); onSaved(); },
    onError: (e: any) => toast.error(e.message),
  });

  return (
    <div className="mt-3 space-y-2 rounded-md border border-border/60 p-2">
      <div className="grid grid-cols-2 gap-2">
        <div><Label className="text-[10px]">Status</Label>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-8 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="approved">Approved</SelectItem>
              <SelectItem value="paid">Paid</SelectItem>
              <SelectItem value="rejected">Rejected</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div><Label className="text-[10px]">Amount</Label>
          <Input className="h-8 text-xs" value={amount} onChange={e => setAmount(e.target.value)} type="number" />
        </div>
      </div>
      <div><Label className="text-[10px]">Reference #</Label>
        <Input className="h-8 text-xs" value={ref} onChange={e => setRef(e.target.value)} placeholder="TRX / cheque no." />
      </div>
      <Button size="sm" className="w-full" onClick={() => save.mutate()} disabled={save.isPending}>
        <Save className="mr-1.5 h-3.5 w-3.5" /> Update Payment
      </Button>
    </div>
  );
}

// ------------------------- Configure dialog -------------------------

function ConfigureTargetDialog({
  open, onOpenChange, salesmanId, month, existing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  salesmanId: string;
  month: string;
  existing: any;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();

  const [targetType, setTargetType] = useState<string>(existing?.target_type ?? "sales_amount");
  const [periodType, setPeriodType] = useState<string>(existing?.period_type ?? "monthly");

  const [sales, setSales] = useState(String(existing?.sales_target ?? 0));
  const [coll, setColl] = useState(String(existing?.collection_target ?? 0));
  const [cust, setCust] = useState(String(existing?.new_customers_target ?? 0));
  const [invCount, setInvCount] = useState(String(existing?.invoice_count_target ?? 0));
  const [prodQty, setProdQty] = useState(String(existing?.product_qty_target ?? 0));

  const [bonusType, setBonusType] = useState<string>(existing?.bonus_type ?? "fixed");
  const [bonusValue, setBonusValue] = useState(String(existing?.bonus_value ?? 0));
  const [bonusMode, setBonusMode] = useState<string>(existing?.bonus_calc_mode ?? "fixed_on_reach");
  const [tiers, setTiers] = useState<Tier[]>((existing?.bonus_tiers as Tier[]) ?? []);

  const [commType, setCommType] = useState<string>(existing?.commission_type ?? "percentage");
  const [commValue, setCommValue] = useState(String(existing?.commission_value ?? 0));
  const [commApplies, setCommApplies] = useState<string>(existing?.commission_applies_on ?? "total_sales");

  const [cond, setCond] = useState<Record<string, boolean>>(
    (existing?.conditions as Record<string, boolean>) ?? {
      paid_only: true, exclude_cancelled: true, exclude_returned: true, exclude_deleted: true,
    },
  );
  const [rewards, setRewards] = useState<string[]>((existing?.reward_types as string[]) ?? ["bonus"]);
  const [penalty, setPenalty] = useState<Record<string, boolean>>(
    (existing?.penalty_rules as Record<string, boolean>) ?? {
      warning: true, reduce_commission: false, no_bonus: true, manager_approval: false,
    },
  );
  const [thresholds, setThresholds] = useState<string>(
    ((existing?.notification_thresholds as number[]) ?? [25, 50, 75, 90, 100, 110, 125, 150]).join(","),
  );

  const toggleReward = (id: string) =>
    setRewards(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);

  const save = useMutation({
    mutationFn: async () => {
      const payload: any = {
        salesman_id: salesmanId,
        month,
        target_type: targetType,
        period_type: periodType,
        sales_target: Number(sales) || 0,
        collection_target: Number(coll) || 0,
        new_customers_target: Number(cust) || 0,
        invoice_count_target: Number(invCount) || 0,
        product_qty_target: Number(prodQty) || 0,
        bonus_type: bonusType,
        bonus_value: Number(bonusValue) || 0,
        bonus_calc_mode: bonusMode,
        bonus_tiers: tiers,
        commission_type: commType,
        commission_value: Number(commValue) || 0,
        commission_applies_on: commApplies,
        conditions: cond,
        reward_types: rewards,
        penalty_rules: penalty,
        notification_thresholds: thresholds.split(",").map(x => Number(x.trim())).filter(x => !Number.isNaN(x)),
        created_by: user?.id,
        updated_at: new Date().toISOString(),
      };
      const { error } = await supabase.from("salesman_targets").upsert(payload, { onConflict: "salesman_id,month" });
      if (error) throw error;

      await supabase.from("salesman_notifications").insert({
        user_id: salesmanId,
        title: existing ? "Target Updated" : "New Target Assigned",
        message: `Your ${month} target has been ${existing ? "updated" : "configured"} with new bonus & commission rules.`,
        type: "target",
        priority: "high",
        created_by: user?.id,
      });
    },
    onSuccess: () => {
      toast.success("Target configuration saved");
      qc.invalidateQueries({ queryKey: ["salesman-target"] });
      qc.invalidateQueries({ queryKey: ["salesman-target-history"] });
      onOpenChange(false);
    },
    onError: (e: any) => toast.error(e.message || "Failed to save"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary" /> Configure Target & Incentives
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="targets">
          <TabsList className="grid w-full grid-cols-5">
            <TabsTrigger value="targets" className="text-xs">Targets</TabsTrigger>
            <TabsTrigger value="bonus" className="text-xs">Bonus</TabsTrigger>
            <TabsTrigger value="commission" className="text-xs">Commission</TabsTrigger>
            <TabsTrigger value="rules" className="text-xs">Rules</TabsTrigger>
            <TabsTrigger value="alerts" className="text-xs">Alerts</TabsTrigger>
          </TabsList>

          {/* Targets */}
          <TabsContent value="targets" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Primary Type</Label>
                <Select value={targetType} onValueChange={setTargetType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="sales_amount">Sales Amount</SelectItem>
                    <SelectItem value="collection">Collection Amount</SelectItem>
                    <SelectItem value="new_customers">New Customers</SelectItem>
                    <SelectItem value="invoice_count">Invoice Count</SelectItem>
                    <SelectItem value="product_qty">Product Quantity</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Period</Label>
                <Select value={periodType} onValueChange={setPeriodType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="monthly">Monthly</SelectItem>
                    <SelectItem value="quarterly">Quarterly</SelectItem>
                    <SelectItem value="yearly">Yearly</SelectItem>
                    <SelectItem value="custom">Custom</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label className="text-xs">Sales Target (SAR)</Label><Input type="number" value={sales} onChange={e => setSales(e.target.value)} /></div>
              <div><Label className="text-xs">Collection Target (SAR)</Label><Input type="number" value={coll} onChange={e => setColl(e.target.value)} /></div>
              <div><Label className="text-xs">New Customers</Label><Input type="number" value={cust} onChange={e => setCust(e.target.value)} /></div>
              <div><Label className="text-xs">Invoice Count</Label><Input type="number" value={invCount} onChange={e => setInvCount(e.target.value)} /></div>
              <div className="col-span-2"><Label className="text-xs">Product Quantity</Label><Input type="number" value={prodQty} onChange={e => setProdQty(e.target.value)} /></div>
            </div>
          </TabsContent>

          {/* Bonus */}
          <TabsContent value="bonus" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Bonus Type</Label>
                <Select value={bonusType} onValueChange={setBonusType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="fixed">Fixed Amount</SelectItem>
                    <SelectItem value="percentage">Percentage</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">{bonusType === "fixed" ? "Amount (SAR)" : "Percent (%)"}</Label>
                <Input type="number" value={bonusValue} onChange={e => setBonusValue(e.target.value)} />
              </div>
            </div>
            <div>
              <Label className="text-xs">Calculation Rule</Label>
              <Select value={bonusMode} onValueChange={setBonusMode}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="total_sales">On Total Sales</SelectItem>
                  <SelectItem value="after_target">Only on Sales After Target</SelectItem>
                  <SelectItem value="fixed_on_reach">Fixed Bonus on Reaching Target</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="rounded-md border border-border/60 p-2">
              <div className="mb-2 flex items-center justify-between">
                <Label className="text-xs font-semibold">Multi-Level Bonus Tiers</Label>
                <Button size="sm" variant="outline" onClick={() => setTiers(t => [...t, { pct: 100, bonus: 1 }])}>
                  <Plus className="h-3 w-3" />
                </Button>
              </div>
              {tiers.length === 0 && <p className="text-[11px] text-muted-foreground">No tiers. Add levels like 100%→1%, 125%→2%, 150%→3%.</p>}
              {tiers.map((t, i) => (
                <div key={i} className="mb-1.5 flex items-center gap-2">
                  <Input type="number" value={t.pct} onChange={e => setTiers(arr => arr.map((x, j) => j === i ? { ...x, pct: Number(e.target.value) } : x))} placeholder="Achieve %" className="h-8" />
                  <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  <Input type="number" value={t.bonus} onChange={e => setTiers(arr => arr.map((x, j) => j === i ? { ...x, bonus: Number(e.target.value) } : x))} placeholder="Bonus %" className="h-8" />
                  <Button size="icon" variant="ghost" onClick={() => setTiers(arr => arr.filter((_, j) => j !== i))}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              ))}
            </div>
          </TabsContent>

          {/* Commission */}
          <TabsContent value="commission" className="space-y-3">
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-xs">Commission Type</Label>
                <Select value={commType} onValueChange={setCommType}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="percentage">Percentage</SelectItem>
                    <SelectItem value="fixed">Fixed</SelectItem>
                    <SelectItem value="per_invoice">Per Invoice</SelectItem>
                    <SelectItem value="per_product">Per Product</SelectItem>
                    <SelectItem value="per_category">Per Category</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Value</Label>
                <Input type="number" value={commValue} onChange={e => setCommValue(e.target.value)} />
              </div>
            </div>
            <div>
              <Label className="text-xs">Applies On</Label>
              <Select value={commApplies} onValueChange={setCommApplies}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="total_sales">Total Sales</SelectItem>
                  <SelectItem value="after_target">Sales After Target</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </TabsContent>

          {/* Rules */}
          <TabsContent value="rules" className="space-y-3">
            <div className="rounded-md border border-border/60 p-2">
              <Label className="text-xs font-semibold">Target Conditions</Label>
              {[
                ["paid_only", "Count only Paid Invoices"],
                ["exclude_cancelled", "Ignore Cancelled Invoices"],
                ["exclude_returned", "Ignore Returned Products"],
                ["exclude_deleted", "Ignore Deleted Invoices"],
              ].map(([k, label]) => (
                <div key={k} className="flex items-center justify-between py-1 text-xs">
                  <span>{label}</span>
                  <Switch checked={!!cond[k]} onCheckedChange={v => setCond(p => ({ ...p, [k]: v }))} />
                </div>
              ))}
            </div>

            <div className="rounded-md border border-border/60 p-2">
              <Label className="text-xs font-semibold">Reward Types</Label>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {REWARD_OPTIONS.map(r => {
                  const on = rewards.includes(r.id);
                  return (
                    <button key={r.id} type="button" onClick={() => toggleReward(r.id)}
                      className={cn("flex items-center gap-2 rounded-md border p-2 text-xs transition",
                        on ? "border-primary bg-primary/10" : "border-border/60")}>
                      <r.icon className="h-3.5 w-3.5" /> {r.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="rounded-md border border-border/60 p-2">
              <Label className="text-xs font-semibold">Penalty Rules (target missed)</Label>
              {[
                ["warning", "Show Warning"],
                ["reduce_commission", "Reduce Commission"],
                ["no_bonus", "No Bonus"],
                ["manager_approval", "Manager Approval Required"],
              ].map(([k, label]) => (
                <div key={k} className="flex items-center justify-between py-1 text-xs">
                  <span>{label}</span>
                  <Switch checked={!!penalty[k]} onCheckedChange={v => setPenalty(p => ({ ...p, [k]: v }))} />
                </div>
              ))}
            </div>
          </TabsContent>

          {/* Alerts */}
          <TabsContent value="alerts" className="space-y-3">
            <div>
              <Label className="text-xs">Notification Milestones (%)</Label>
              <Input value={thresholds} onChange={e => setThresholds(e.target.value)} placeholder="25,50,75,90,100,110,125,150" />
              <p className="mt-1 text-[11px] text-muted-foreground">Comma separated. Salesman is notified when achievement crosses each %.</p>
            </div>
          </TabsContent>
        </Tabs>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={() => save.mutate()} disabled={save.isPending}>
            <Save className="mr-1.5 h-4 w-4" /> Save Configuration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
