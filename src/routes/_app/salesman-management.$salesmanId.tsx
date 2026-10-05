import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  ArrowLeft, Phone, Mail, MapPin, ShieldAlert, Pencil, KeyRound, Ban,
  CheckCircle2, XCircle, Clock, Trash2, Package, TrendingUp, Wallet, AlertCircle,
  Users2, Boxes, Target, ArrowRightLeft, Plus, X, ShoppingBag, Send, ClipboardList,
  ChevronRight, Calendar as CalendarIcon, Receipt, Landmark, Activity,
  Award, Sparkles, Percent, Upload, Camera, FileText, Eye,
  Bell, Inbox, CheckCheck, Paperclip, Megaphone, AlertTriangle, Siren,
  HandCoins, Store as StoreIcon,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { GalleryPermissionAdminTab } from "@/components/salesman/gallery-permission-admin";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SARAmount } from "@/components/sar-amount";
import { PosSaleDetailsDialog } from "@/components/pos-sale-details-dialog";
import { SALES_PERMISSION_GROUPS } from "@/lib/sales-permissions";
import { Loader2 } from "lucide-react";
import { SalesmanSaleDetailsDialog } from "@/components/salesman-sale-details-dialog";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { getSignedAttachmentUrl } from "@/lib/attachment-url";
import { cn } from "@/lib/utils";
import { SAR_WHOLE } from "@/lib/format";
import { usePersonalProducts, usePersonalSaleLines, usePersonalStats } from "@/lib/personal-business";
import { useSalesmanStats } from "@/lib/salesman-stats";
import { InfoButton } from "@/components/info-button";
import { SalesmanLocationTab } from "@/components/salesman/location-tab";
import { ShopVisitV2AdminTab } from "@/components/salesman/shop-visit-v2-admin";

import { AdminStockRequests } from "@/components/admin-stock-requests";
import {
  setManagedUserDisabled, resetManagedUserPassword, deleteManagedUser,
} from "@/lib/user-management.functions";

export const Route = createFileRoute("/_app/salesman-management/$salesmanId")({
  component: SalesmanControlCenter,
});

// ================================================================
// Date range context (filter bar drives every tab)
// ================================================================

type RangePreset = "today" | "yesterday" | "week" | "month" | "custom";
type DateRange = { from: string; to: string; preset: RangePreset; label: string };

const RangeCtx = createContext<DateRange>({
  from: "", to: "", preset: "today", label: "Today",
});
const useRange = () => useContext(RangeCtx);

function computeRange(preset: RangePreset, custom?: { from: string; to: string }): DateRange {
  const now = new Date();
  const startOfDay = (d: Date) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x; };
  const endOfDay = (d: Date) => { const x = new Date(d); x.setHours(23, 59, 59, 999); return x; };
  if (preset === "yesterday") {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    return { from: startOfDay(y).toISOString(), to: endOfDay(y).toISOString(), preset, label: "Yesterday" };
  }
  if (preset === "week") {
    const s = new Date(now); s.setDate(s.getDate() - 6);
    return { from: startOfDay(s).toISOString(), to: endOfDay(now).toISOString(), preset, label: "This Week" };
  }
  if (preset === "month") {
    const s = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: startOfDay(s).toISOString(), to: endOfDay(now).toISOString(), preset, label: "This Month" };
  }
  if (preset === "custom" && custom?.from && custom?.to) {
    return {
      from: startOfDay(new Date(custom.from)).toISOString(),
      to: endOfDay(new Date(custom.to)).toISOString(),
      preset, label: `${custom.from} → ${custom.to}`,
    };
  }
  return { from: startOfDay(now).toISOString(), to: endOfDay(now).toISOString(), preset: "today", label: "Today" };
}

// ================================================================
// Page shell
// ================================================================

function SalesmanControlCenter() {
  const access = useUserAccess();
  const { salesmanId } = Route.useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const disableFn = useServerFn(setManagedUserDisabled);
  const resetFn = useServerFn(resetManagedUserPassword);
  const deleteFn = useServerFn(deleteManagedUser);

  const [pwdOpen, setPwdOpen] = useState(false);
  const [newPwd, setNewPwd] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [editProfileOpen, setEditProfileOpen] = useState(false);

  const [preset, setPreset] = useState<RangePreset>("today");
  const [customOpen, setCustomOpen] = useState(false);
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const range = useMemo(
    () => computeRange(preset, preset === "custom" ? { from: customFrom, to: customTo } : undefined),
    [preset, customFrom, customTo],
  );

  const { data: profile, isLoading } = useQuery({
    queryKey: ["salesman-profile", salesmanId],
    enabled: access.isAdmin && !!salesmanId,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id,full_name,email,mobile,username,employee_id,assigned_area,avatar_url,is_disabled,created_at,can_credit_sales,can_create_customers,max_discount_pct,salesman_settings")
        .eq("id", salesmanId).maybeSingle();
      if (error) throw error;
      return data as any;
    },
  });

  if (access.loading || isLoading) {
    return <p className="px-4 py-6 text-sm text-muted-foreground">Loading…</p>;
  }
  if (!access.isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <h1 className="font-display text-xl font-semibold">Access Restricted</h1>
      </div>
    );
  }
  if (!profile) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <p className="text-sm text-muted-foreground">Salesman not found.</p>
        <Button variant="outline" className="mt-4" onClick={() => navigate({ to: "/salesman-management" })}>Back</Button>
      </div>
    );
  }

  const initials = (profile.full_name || "S").split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase();

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["salesman-profile", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-sales", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-expenses", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-deposits", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-collections", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-stock", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-customers", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-products", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-target", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-activity", salesmanId] });
    qc.invalidateQueries({ queryKey: ["salesman-mgmt-users"] });
    qc.invalidateQueries({ queryKey: ["salesman-mgmt-kpis"] });
  };

  const toggleDisabled = async () => {
    try {
      await disableFn({ data: { user_id: salesmanId, disabled: !profile.is_disabled } } as any);
      toast.success(profile.is_disabled ? "Activated" : "Deactivated");
      invalidateAll();
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
  };

  return (
    <RangeCtx.Provider value={range}>
      <div className="mx-auto w-full max-w-5xl pb-20">
        {/* ============ Sticky Header ============ */}
        <div className="sticky top-0 z-30 -mx-2 mb-0 border-b border-border/60 bg-background/85 px-2 py-2.5 backdrop-blur">
          <div className="flex items-center gap-2">
            <Button size="icon" variant="ghost" onClick={() => navigate({ to: "/salesman-management" })}>
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="relative shrink-0">
              {profile.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="h-11 w-11 rounded-xl object-cover" />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary/25 to-primary/5 text-sm font-semibold text-primary">
                  {initials}
                </div>
              )}
              <span className={cn(
                "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background",
                profile.is_disabled ? "bg-amber-500" : "bg-emerald-500",
              )} />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[16px] font-semibold leading-tight">
                {profile.full_name || "Unnamed"}
              </p>
            </div>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="sm" variant="outline" className="gap-1">Actions <ChevronRight className="h-3 w-3 rotate-90" /></Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEditProfileOpen(true)}><Pencil className="mr-2 h-3.5 w-3.5" />Edit Profile</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setPwdOpen(true)}><KeyRound className="mr-2 h-3.5 w-3.5" />Reset Password</DropdownMenuItem>
                <DropdownMenuItem onClick={toggleDisabled}>
                  {profile.is_disabled
                    ? <><CheckCircle2 className="mr-2 h-3.5 w-3.5" />Activate</>
                    : <><Ban className="mr-2 h-3.5 w-3.5" />Deactivate</>}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem className="text-destructive" onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="mr-2 h-3.5 w-3.5" />Delete Account
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* ============ Sticky Filter Bar ============ */}
        <div className="sticky top-[64px] z-20 -mx-2 border-b border-border/60 bg-background/85 px-2 py-2 backdrop-blur">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
            {([
              ["today", "Today"], ["yesterday", "Yesterday"],
              ["week", "This Week"], ["month", "This Month"],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => setPreset(k)}
                className={cn(
                  "shrink-0 rounded-full border px-3 py-1 text-[12px] font-medium transition",
                  preset === k
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card text-muted-foreground hover:text-foreground",
                )}
              >{label}</button>
            ))}
            <button
              onClick={() => { setPreset("custom"); setCustomOpen(true); }}
              className={cn(
                "shrink-0 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-[12px] font-medium transition",
                preset === "custom"
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-card text-muted-foreground hover:text-foreground",
              )}
            >
              <CalendarIcon className="h-3 w-3" />
              {preset === "custom" && customFrom ? range.label : "Custom"}
            </button>
          </div>
        </div>

        {/* ============ Tabs (sticky, moved to top) ============ */}

        <Tabs defaultValue="overview" className="mt-0">
          <div className="sticky top-[104px] z-10 -mx-2 border-b border-border/60 bg-background/85 px-2 py-1 backdrop-blur">
            <div className="overflow-x-auto scrollbar-none">
              <TabsList className="inline-flex h-9 w-max gap-1 bg-transparent p-0">
                {TABS.map((t) => (
                  <TabsTrigger
                    key={t.value}
                    value={t.value}
                    className="h-8 rounded-full px-3 text-[12px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
                  >{t.label}</TabsTrigger>
                ))}
              </TabsList>
            </div>
          </div>

          <div className="mt-3 space-y-4">
            <TabsContent value="overview">
              <DashboardSummary salesmanId={salesmanId} />
              <div className="mt-4"><OverviewTab salesmanId={salesmanId} /></div>
            </TabsContent>
            <TabsContent value="sales"><SalesTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="expenses"><ExpensesTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="deposits"><WarehouseSettlementTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="stock"><StockTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="customers"><CustomersTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="target"><TargetTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="performance"><PerformanceTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="personal"><PersonalBusinessTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="location"><SalesmanLocationTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="shop-visit-v2"><ShopVisitV2AdminTab salesmanId={salesmanId} /></TabsContent>

            <TabsContent value="gallery-permission"><GalleryPermissionAdminTab /></TabsContent>
            <TabsContent value="notifications"><NotificationsTab salesmanId={salesmanId} /></TabsContent>
            <TabsContent value="settings"><SalesmanSettingsTab salesmanId={salesmanId} profile={profile} onSaved={invalidateAll} /></TabsContent>
            <TabsContent value="account">
              <AccountTab
                salesmanId={salesmanId}
                profile={profile}
                onResetPwd={() => setPwdOpen(true)}
                onToggle={toggleDisabled}
                onDelete={() => setDeleteOpen(true)}
              />
            </TabsContent>
          </div>
        </Tabs>


        {/* ============ Dialogs ============ */}
        {pwdOpen && (
          <Dialog open onOpenChange={setPwdOpen}>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader>
                <DialogTitle>Reset Password</DialogTitle>
                <DialogDescription>Set a new password for {profile.full_name}.</DialogDescription>
              </DialogHeader>
              <Input type="password" value={newPwd} onChange={(e) => setNewPwd(e.target.value)} placeholder="New password" />
              <DialogFooter>
                <Button variant="ghost" onClick={() => setPwdOpen(false)}>Cancel</Button>
                <Button
                  disabled={!newPwd}
                  onClick={async () => {
                    try {
                      await resetFn({ data: { user_id: salesmanId, new_password: newPwd } } as any);
                      toast.success("Password updated");
                      setPwdOpen(false); setNewPwd("");
                    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
                  }}
                >Update</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}

        {deleteOpen && (
          <AlertDialog open onOpenChange={setDeleteOpen}>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete {profile.full_name}?</AlertDialogTitle>
                <AlertDialogDescription>
                  Permanently removes this salesman account. Historical sales / collections remain intact.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={async (e) => {
                    e.preventDefault();
                    try {
                      await deleteFn({ data: { user_id: salesmanId } } as any);
                      toast.success("Deleted");
                      navigate({ to: "/salesman-management" });
                    } catch (er: any) { toast.error(er?.message ?? "Failed"); }
                  }}
                >Delete</AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        )}

        {editProfileOpen && (
          <EditProfileDialog profile={profile} onClose={() => setEditProfileOpen(false)} onSaved={() => { setEditProfileOpen(false); invalidateAll(); }} />
        )}

        {customOpen && (
          <Dialog open onOpenChange={setCustomOpen}>
            <DialogContent className="sm:max-w-sm">
              <DialogHeader><DialogTitle>Custom Date Range</DialogTitle></DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-[12px]">From</Label>
                  <Input type="date" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
                </div>
                <div className="space-y-1">
                  <Label className="text-[12px]">To</Label>
                  <Input type="date" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
                </div>
              </div>
              <DialogFooter>
                <Button variant="ghost" onClick={() => setCustomOpen(false)}>Cancel</Button>
                <Button
                  disabled={!customFrom || !customTo}
                  onClick={() => { setPreset("custom"); setCustomOpen(false); }}
                >Apply</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        )}
      </div>
    </RangeCtx.Provider>
  );
}

const TABS = [
  { value: "overview", label: "Overview" },
  { value: "sales", label: "Sales" },
  { value: "expenses", label: "Expenses" },
  { value: "deposits", label: "Warehouse Settlement" },
  { value: "stock", label: "Stock" },
  { value: "customers", label: "Customers" },
  { value: "target", label: "Target" },
  { value: "performance", label: "Performance" },
  { value: "personal", label: "Personal Business" },
  { value: "location", label: "Location" },
  { value: "shop-visit-v2", label: "Shop Visit V2" },

  { value: "gallery-permission", label: "Gallery Permission" },
  { value: "notifications", label: "Notifications" },
  { value: "settings", label: "Salesman Settings" },
  { value: "account", label: "Account Settings" },
];

// ================================================================
// Dashboard summary (12 cards, filter-aware)
// ================================================================

function DashboardSummary({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  // SHARED source of truth — same hook the Salesman → Home dashboard uses.
  const stats = useSalesmanStats(salesmanId, { from: range.from, to: range.to });

  const cards = [
    { label: "Total Sales", value: stats.rangeSales, icon: TrendingUp, tone: "emerald" as const },
    { label: "Total Collection", value: stats.rangeCollection, icon: Wallet, tone: "violet" as const },
    { label: "Total Expense", value: stats.rangeExpense, icon: Receipt, tone: "rose" as const },
    { label: "Cash Deposit", value: stats.rangeDeposit, icon: Landmark, tone: "sky" as const },
    { label: "Cash In Hand", value: stats.cashInHand, icon: Wallet, tone: "violet" as const, overall: true },
    { label: "Stock Value", value: stats.stockValue, icon: Package, tone: "amber" as const, overall: true },
    { label: "Gross Profit", value: stats.grossProfit, icon: TrendingUp, tone: "emerald" as const, info: "salesman_gross_profit" },
    { label: "Net Profit", value: stats.netProfit, icon: Award, tone: "teal" as const, info: "salesman_net_profit" },
    { label: "Pending Due", value: stats.pendingDue, icon: AlertCircle, tone: "amber" as const, overall: true },
    { label: "Pending Expense", value: stats.pendingExpense, icon: Clock, tone: "amber" as const, overall: true },
    { label: "Pending Deposit", value: stats.pendingDeposit, icon: Clock, tone: "amber" as const, overall: true },
  ];

  return (
    <div className="mt-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
        {cards.map((c) => <SummaryCard key={c.label} {...c} />)}
        <CountCard label="Assigned Customers" value={stats.customerCount} icon={Users2} tone="sky" />
        <CountCard label="Assigned Products" value={stats.productCount} icon={ShoppingBag} tone="violet" />
      </div>
    </div>
  );
}

function SummaryCard({ label, value, icon: Icon, tone, overall, info }: { label: string; value?: number; icon: any; tone: Tone; overall?: boolean; info?: string }) {
  return (
    <Card className="p-2.5">
      <div className={cn("flex items-center gap-1.5 text-[10px] uppercase tracking-wider", TONE_TEXT[tone])}>
        <Icon className="h-3 w-3" />{label}
        {overall && !info && <span className="ms-auto text-[9px] font-normal normal-case text-muted-foreground/70">overall</span>}
        {info && <span className="ms-auto"><InfoButton metric={info} size="xs" /></span>}
      </div>
      <div className="mt-1"><SARAmount value={value ?? 0} size="md" /></div>
    </Card>
  );
}


function CountCard({ label, value, icon: Icon, tone }: { label: string; value: number; icon: any; tone: Tone }) {
  return (
    <Card className="p-2.5">
      <div className={cn("flex items-center gap-1.5 text-[10px] uppercase tracking-wider", TONE_TEXT[tone])}>
        <Icon className="h-3 w-3" />{label}
      </div>
      <p className="mt-1 text-lg font-bold tabular-nums">{value}</p>
    </Card>
  );
}

type Tone = "emerald" | "violet" | "amber" | "sky" | "rose" | "teal";
const TONE_TEXT: Record<Tone, string> = {
  emerald: "text-emerald-600 dark:text-emerald-400",
  violet: "text-violet-600 dark:text-violet-400",
  amber: "text-amber-600 dark:text-amber-400",
  sky: "text-sky-600 dark:text-sky-400",
  rose: "text-rose-600 dark:text-rose-400",
  teal: "text-teal-600 dark:text-teal-400",
};

// ================================================================
// Overview tab
// ================================================================

function OverviewTab({ salesmanId }: { salesmanId: string }) {
  return (
    <div className="space-y-4">
      <Card className="p-3">
        <SectionHeader icon={Sparkles} title="Recent Activities" />
        <ActivityTimeline salesmanId={salesmanId} limit={20} />
      </Card>
    </div>
  );
}

// ================================================================
// Sales tab (READ-ONLY for admin)
// ================================================================

function SalesTab({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  const qc = useQueryClient();
  const [selected, setSelected] = useState<any | null>(null);
  const { data = [], isLoading } = useQuery({
    queryKey: ["sm-sales", salesmanId, range.from, range.to],
    queryFn: async () => {
      const { data } = await supabase
        .from("salesman_sales")
        .select("id, salesman_id, invoice_number, customer_id, customer_name, customer_mobile, subtotal, discount, tax, total, paid_amount, due_amount, status, payment_method, notes, items, created_at, txn_date")
        .eq("salesman_id", salesmanId)
        .gte("created_at", range.from).lte("created_at", range.to)
        .order("created_at", { ascending: false }).limit(200);
      return (data ?? []) as any[];
    },
  });

  useEffect(() => {
    const ch = supabase
      .channel(`sm-sales-watch-${salesmanId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_sales", filter: `salesman_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["sm-sales", salesmanId] }),
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [qc, salesmanId]);

  return (
    <Card className="p-3">
      <div className="mb-2 flex items-center justify-between">
        <SectionHeader icon={TrendingUp} title={`Invoices · ${range.label}`} />
        <p className="text-[10.5px] text-muted-foreground">View only</p>
      </div>
      {isLoading ? (
        <p className="py-4 text-center text-xs text-muted-foreground">Loading…</p>
      ) : data.length === 0 ? (
        <EmptyRow label="No invoices in this period" />
      ) : (
        <div className="space-y-1.5">
          {data.map((r: any) => {
            const paid = Number(r.paid_amount ?? 0);
            const total = Number(r.total ?? 0);
            const due = Number(r.due_amount ?? 0);
            const stKind: "paid" | "partial" | "due" =
              paid >= total && total > 0 ? "paid" : paid > 0 ? "partial" : "due";
            const tone =
              stKind === "paid" ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/20" :
              stKind === "partial" ? "bg-amber-500/10 text-amber-600 border-amber-500/20" :
              "bg-rose-500/10 text-rose-600 border-rose-500/20";
            return (
              <button
                key={r.id}
                onClick={() => setSelected(r)}
                className="flex w-full items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2 text-left hover:bg-muted/40"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    #{r.invoice_number || r.id.slice(0, 6)} · {r.customer_name ?? "—"}
                  </p>
                  <p className="text-[11px] text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()}
                    <span className="ms-2 capitalize">· {r.payment_method}</span>
                    {due > 0 && (
                      <span className="ms-2 text-amber-600 dark:text-amber-400">
                        Due: {SAR_WHOLE(due)}
                      </span>
                    )}
                  </p>
                </div>
                <div className="text-right">
                  <SARAmount value={total} size="sm" />
                  <p className="text-[10px] text-muted-foreground">
                    Paid {SAR_WHOLE(paid)}
                  </p>
                </div>
                <Badge variant="outline" className={`h-5 text-[10px] ${tone}`}>{stKind}</Badge>
                {r.status === "cancelled" && <Badge variant="secondary" className="h-5 text-[10px]">Cancelled</Badge>}
              </button>
            );
          })}
        </div>
      )}
      {selected && (
        <SalesmanSaleDetailsDialog open onOpenChange={(v) => !v && setSelected(null)} sale={selected} />
      )}
    </Card>
  );
}

// ================================================================
// Expenses tab (admin CRUD)
// ================================================================

function ExpensesTab({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  const qc = useQueryClient();
  const [editing, setEditing] = useState<any | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);

  const { data: categories = [] } = useQuery({
    queryKey: ["sm-expense-cats"],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_expense_categories" as any)
        .select("id,key,label,active").eq("active", true).order("sort_order").order("label");
      return (data ?? []) as any[];
    },
  });

  const { data = [], isLoading } = useQuery({
    queryKey: ["sm-expenses", salesmanId, range.from, range.to],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_expenses")
        .select("id,expense_date,category,amount,description,status,admin_notes,attachment_url,attachment_mime,created_at")
        .eq("salesman_id", salesmanId)
        .gte("expense_date", range.from.slice(0, 10)).lte("expense_date", range.to.slice(0, 10))
        .order("expense_date", { ascending: false }).limit(200);
      return (data ?? []) as any[];
    },
  });

  const invalidate = () => qc.invalidateQueries({ queryKey: ["sm-expenses", salesmanId] });

  const setStatus = async (id: string, status: "approved" | "rejected" | "pending", note?: string) => {
    const { error } = await supabase.from("salesman_expenses").update({ status, admin_notes: note ?? null }).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Marked ${status}`); invalidate();
    qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] });
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this expense?")) return;
    const { error } = await supabase.from("salesman_expenses").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted"); invalidate();
  };

  const buckets: Record<string, any[]> = { pending: [], approved: [], rejected: [] };
  for (const e of data) (buckets[e.status] ?? buckets.pending).push(e);

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <SectionHeader icon={Receipt} title={`Expenses · ${range.label}`} />
          <Button size="sm" className="gap-1.5" onClick={() => { setEditing(null); setDialogOpen(true); }}>
            <Plus className="h-3.5 w-3.5" /> New
          </Button>
        </div>
        {isLoading ? (
          <p className="py-3 text-center text-xs text-muted-foreground">Loading…</p>
        ) : data.length === 0 ? (
          <EmptyRow label="No expenses in this period" />
        ) : (
          <div className="space-y-3">
            {(["pending", "approved", "rejected"] as const).map((s) => (
              <div key={s}>
                <div className="mb-1 flex items-center gap-2">
                  <StatusBadge status={s} />
                  <span className="text-[10px] text-muted-foreground">{buckets[s].length}</span>
                </div>
                {buckets[s].length === 0 ? (
                  <EmptyRow label={`No ${s}`} small />
                ) : (
                  <div className="space-y-1.5">
                    {buckets[s].map((e) => (
                      <ExpenseRow
                        key={e.id} e={e}
                        onEdit={() => { setEditing(e); setDialogOpen(true); }}
                        onDelete={() => remove(e.id)}
                        onApprove={() => setStatus(e.id, "approved")}
                        onReject={() => {
                          const n = prompt("Rejection note (optional):") ?? undefined;
                          setStatus(e.id, "rejected", n);
                        }}
                      />
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>
      {dialogOpen && (
        <SalesmanExpenseDialog
          salesmanId={salesmanId}
          editing={editing}
          categories={categories}
          onClose={() => setDialogOpen(false)}
          onSaved={() => { setDialogOpen(false); invalidate(); qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] }); }}
        />
      )}
    </div>
  );
}

function ExpenseRow({ e, onEdit, onDelete, onApprove, onReject }: any) {
  return (
    <div className="flex items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium capitalize">{e.category}</p>
        <p className="text-[11px] text-muted-foreground">{e.expense_date}{e.description ? ` · ${e.description}` : ""}</p>
      </div>
      <SARAmount value={e.amount} size="sm" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="icon" variant="ghost" className="h-7 w-7"><ChevronRight className="h-4 w-4 rotate-90" /></Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {e.status !== "approved" && <DropdownMenuItem onClick={onApprove}><CheckCircle2 className="mr-2 h-3.5 w-3.5" />Approve</DropdownMenuItem>}
          {e.status !== "rejected" && <DropdownMenuItem onClick={onReject}><XCircle className="mr-2 h-3.5 w-3.5" />Reject</DropdownMenuItem>}
          <DropdownMenuItem onClick={onEdit}><Pencil className="mr-2 h-3.5 w-3.5" />Edit</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" onClick={onDelete}><Trash2 className="mr-2 h-3.5 w-3.5" />Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function SalesmanExpenseDialog({
  salesmanId, editing, categories, onClose, onSaved,
}: { salesmanId: string; editing: any; categories: any[]; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(editing?.expense_date ?? new Date().toISOString().slice(0, 10));
  const [category, setCategory] = useState(editing?.category ?? categories[0]?.key ?? "");
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">(editing?.status ?? "approved");
  const [file, setFile] = useState<File | null>(null);
  const [existingPath, setExistingPath] = useState<string | null>(editing?.attachment_url ?? null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: async () => {
      const amt = Number(amount);
      if (!amt || amt <= 0) throw new Error("Amount required");
      if (!category) throw new Error("Category required");
      let attachment_url = existingPath;
      let attachment_mime: string | null = editing?.attachment_mime ?? null;
      if (file) {
        setUploading(true);
        const ext = (file.name.split(".").pop() || "bin").toLowerCase();
        const path = `salesman-expenses/${salesmanId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type });
        setUploading(false);
        if (up.error) throw up.error;
        attachment_url = path; attachment_mime = file.type;
      }
      const payload: any = { expense_date: date, category, amount: amt, description: description.trim() || null, status, attachment_url, attachment_mime };
      if (editing) {
        const { error } = await supabase.from("salesman_expenses").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("salesman_expenses").insert({ ...payload, salesman_id: salesmanId });
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success(editing ? "Updated" : "Added"); onSaved(); },
    onError: (e: any) => { setUploading(false); toast.error(e?.message ?? "Failed"); },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? "Edit Expense" : "New Expense"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label className="text-[12px]">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-1"><Label className="text-[12px]">Amount *</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label className="text-[12px]">Category *</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
              <SelectContent>
                {categories.map((c: any) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select></div>
          <div className="space-y-1"><Label className="text-[12px]">Status</Label>
            <Select value={status} onValueChange={(v: any) => setStatus(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select></div>
          <Textarea placeholder="Description (optional)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <div>
            <Label className="text-[12px]">Attachment (optional)</Label>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setExistingPath(null); }} />
            <div className="mt-1 flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> {file ? file.name.slice(0, 22) : existingPath ? "Replace" : "Upload"}
              </Button>
              {(file || existingPath) && (
                <Button type="button" size="sm" variant="ghost" onClick={() => { setFile(null); setExistingPath(null); }}>Remove</Button>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending || uploading} onClick={() => save.mutate()}>
            {uploading ? "Uploading…" : editing ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================
// Warehouse Settlement tab
// Calculation model (never touches sales / profit / customer payments):
//   Warehouse Due = Σ Completed Transfer Value − Σ Approved Cash Deposit − Σ Received Stock Return Value
// ================================================================

type WSSub = "overview" | "transfer" | "deposit" | "return" | "ledger";

function WarehouseSettlementTab({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  const qc = useQueryClient();
  const [sub, setSub] = useState<WSSub>("overview");
  const [editingDep, setEditingDep] = useState<any | null>(null);
  const [depDlg, setDepDlg] = useState(false);
  const [viewTransfer, setViewTransfer] = useState<any | null>(null);
  const [viewReturn, setViewReturn] = useState<any | null>(null);

  const fromDate = range.from.slice(0, 10);
  const toDate = range.to.slice(0, 10);

  const transfersQ = useQuery({
    queryKey: ["ws-transfers", salesmanId, fromDate, toDate],
    queryFn: async () => {
      const { data, error } = await supabase.from("stock_transfers")
        .select("id, transfer_no, transfer_date, status, total_products, total_qty, total_value, remarks, accepted_at, items:stock_transfer_items(id, product_name, qty, unit, purchase_price, line_value)")
        .eq("salesman_id", salesmanId)
        .eq("status", "completed")
        .gte("transfer_date", fromDate).lte("transfer_date", toDate)
        .order("transfer_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const depositsQ = useQuery({
    queryKey: ["ws-deposits", salesmanId, fromDate, toDate],
    queryFn: async () => {
      const { data, error } = await supabase.from("salesman_cash_deposits")
        .select("id, deposit_date, amount, method, status, reference_number, notes, attachment_url, attachment_mime, created_at, reviewed_by, reviewed_at")
        .eq("salesman_id", salesmanId)
        .gte("deposit_date", fromDate).lte("deposit_date", toDate)
        .order("deposit_date", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const approverIds = useMemo(
    () => Array.from(new Set((depositsQ.data ?? []).map((d: any) => d.reviewed_by).filter(Boolean))),
    [depositsQ.data],
  );
  const approversQ = useQuery({
    queryKey: ["ws-approvers", approverIds],
    enabled: approverIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id, full_name").in("id", approverIds);
      const map: Record<string, string> = {};
      for (const p of (data ?? []) as any[]) map[p.id] = p.full_name || "Admin";
      return map;
    },
  });
  const approverMap = approversQ.data ?? {};

  const returnsQ = useQuery({
    queryKey: ["ws-returns", salesmanId, fromDate, toDate],
    queryFn: async () => {
      const { data, error } = await supabase.from("salesman_stock_returns")
        .select("id, created_at, updated_at, quantity, reason, status, notes, product:shop_products(id, name, purchase_price)")
        .eq("salesman_id", salesmanId)
        .eq("status", "received")
        .gte("created_at", range.from).lte("created_at", range.to)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []).map((r: any) => ({
        ...r,
        return_value: Number(r.quantity || 0) * Number(r.product?.purchase_price || 0),
      })) as any[];
    },
  });

  const returnsListQ = useQuery({
    queryKey: ["ws-returns-list", salesmanId, fromDate, toDate],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_stock_returns")
        .select("id, created_at, quantity, reason, status, notes, product:shop_products(id, name, purchase_price)")
        .eq("salesman_id", salesmanId)
        .gte("created_at", range.from).lte("created_at", range.to)
        .order("created_at", { ascending: false }).limit(300);
      return (data ?? []).map((r: any) => ({
        ...r,
        return_value: Number(r.quantity || 0) * Number(r.product?.purchase_price || 0),
      })) as any[];
    },
  });

  const invalidateAll = () => {
    qc.invalidateQueries({ queryKey: ["ws-transfers", salesmanId] });
    qc.invalidateQueries({ queryKey: ["ws-deposits", salesmanId] });
    qc.invalidateQueries({ queryKey: ["ws-returns", salesmanId] });
    qc.invalidateQueries({ queryKey: ["ws-returns-list", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-deposits", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] });
  };

  useEffect(() => {
    const ch = supabase.channel(`ws-${salesmanId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "stock_transfers", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_cash_deposits", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_stock_returns", filter: `salesman_id=eq.${salesmanId}` }, invalidateAll)
      .subscribe();
    return () => { supabase.removeChannel(ch); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [salesmanId]);

  const totals = useMemo(() => {
    const t = (transfersQ.data ?? []).reduce((s: number, r: any) => s + Number(r.total_value || 0), 0);
    const d = (depositsQ.data ?? []).filter((r: any) => r.status === "approved").reduce((s: number, r: any) => s + Number(r.amount || 0), 0);
    const rv = (returnsQ.data ?? []).reduce((s: number, r: any) => s + Number(r.return_value || 0), 0);
    return { transfer: t, deposit: d, return: rv, due: t - d - rv };
  }, [transfersQ.data, depositsQ.data, returnsQ.data]);

  const setDepositStatus = async (id: string, status: "approved" | "rejected" | "pending") => {
    const patch: any = { status };
    if (status === "approved" || status === "rejected") {
      const { data: u } = await supabase.auth.getUser();
      patch.reviewed_by = u.user?.id ?? null;
      patch.reviewed_at = new Date().toISOString();
    }
    const { error } = await supabase.from("salesman_cash_deposits").update(patch).eq("id", id);
    if (error) return toast.error(error.message);
    toast.success(`Marked ${status}`); invalidateAll();
  };
  const deleteDeposit = async (id: string) => {
    if (!confirm("Delete this deposit? This cannot be undone.")) return;
    const { error } = await supabase.from("salesman_cash_deposits").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Deleted"); invalidateAll();
  };

  const isAnyLoading = transfersQ.isLoading || depositsQ.isLoading || returnsQ.isLoading;

  return (
    <div className="space-y-3">
      <div className="sticky top-[148px] z-10 -mx-2 border-b border-border/60 bg-background/85 px-2 py-1 backdrop-blur">
        <div className="overflow-x-auto scrollbar-none">
          <div className="inline-flex gap-1">
            {([
              ["overview", "📊 Overview"],
              ["transfer", "📦 Transfer"],
              ["deposit", "💰 Cash Deposit"],
              ["return", "🔄 Stock Return"],
              ["ledger", "📒 Ledger"],
            ] as const).map(([k, label]) => (
              <button key={k} onClick={() => setSub(k)}
                className={cn(
                  "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-medium transition",
                  sub === k
                    ? "bg-primary text-primary-foreground"
                    : "bg-card text-muted-foreground hover:text-foreground border border-border",
                )}>{label}</button>
            ))}
          </div>
        </div>
      </div>

      {sub === "overview" && (
        <WSOverview totals={totals} loading={isAnyLoading} rangeLabel={range.label} />
      )}

      {sub === "transfer" && (
        <WSTransferList
          rows={transfersQ.data ?? []}
          loading={transfersQ.isLoading}
          rangeLabel={range.label}
          onView={setViewTransfer}
        />
      )}

      {sub === "deposit" && (
        <WSDepositList
          rows={depositsQ.data ?? []}
          loading={depositsQ.isLoading}
          rangeLabel={range.label}
          approverMap={approverMap}
          onNew={() => { setEditingDep(null); setDepDlg(true); }}
          onEdit={(d) => { setEditingDep(d); setDepDlg(true); }}
          onApprove={(id) => setDepositStatus(id, "approved")}
          onReject={(id) => setDepositStatus(id, "rejected")}
          onDelete={deleteDeposit}
        />
      )}

      {sub === "return" && (
        <WSReturnList
          rows={returnsListQ.data ?? []}
          loading={returnsListQ.isLoading}
          rangeLabel={range.label}
          onView={setViewReturn}
        />
      )}

      {sub === "ledger" && (
        <WSLedger
          totals={totals}
          transfers={transfersQ.data ?? []}
          deposits={(depositsQ.data ?? []).filter((d: any) => d.status === "approved")}
          returns={returnsQ.data ?? []}
          rangeLabel={range.label}
        />
      )}

      {depDlg && (
        <SalesmanDepositDialog
          salesmanId={salesmanId}
          editing={editingDep}
          onClose={() => setDepDlg(false)}
          onSaved={() => { setDepDlg(false); invalidateAll(); }}
        />
      )}

      {viewTransfer && <TransferViewDialog transfer={viewTransfer} onClose={() => setViewTransfer(null)} />}
      {viewReturn && <ReturnViewDialog row={viewReturn} onClose={() => setViewReturn(null)} />}
    </div>
  );
}

function dueTone(due: number, transfer: number) {
  if (due <= 0.01) return { label: "No Due", cls: "from-emerald-500/20 to-emerald-500/0 text-emerald-600 border-emerald-500/40" };
  const ratio = transfer > 0 ? due / transfer : 1;
  if (ratio > 0.5) return { label: "High Due", cls: "from-rose-500/20 to-rose-500/0 text-rose-600 border-rose-500/40" };
  return { label: "Partial Due", cls: "from-amber-500/20 to-amber-500/0 text-amber-600 border-amber-500/40" };
}

function WSKpi({ label, value, icon: Icon, tone, loading, strong }: {
  label: string; value: number; icon: any; tone: "sky"|"emerald"|"violet"|"amber"|"rose"; loading?: boolean; strong?: boolean;
}) {
  const cls =
    tone === "emerald" ? "from-emerald-500/15 to-emerald-500/0 text-emerald-600" :
    tone === "sky"     ? "from-sky-500/15 to-sky-500/0 text-sky-600" :
    tone === "violet"  ? "from-violet-500/15 to-violet-500/0 text-violet-600" :
    tone === "amber"   ? "from-amber-500/15 to-amber-500/0 text-amber-600" :
                         "from-rose-500/15 to-rose-500/0 text-rose-600";
  return (
    <Card className={cn("overflow-hidden border-border/60 bg-gradient-to-br p-3", cls)}>
      <div className="flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5" />
        <p className="text-[10px] font-medium uppercase tracking-wider opacity-90">{label}</p>
      </div>
      <p className={cn("mt-1 truncate font-bold text-foreground", strong ? "text-xl" : "text-base")}>
        {loading ? "…" : SAR_WHOLE(value)}
      </p>
    </Card>
  );
}

export function WSOverview({ totals, loading, rangeLabel }: { totals: any; loading: boolean; rangeLabel: string }) {
  const tone = dueTone(totals.due, totals.transfer);
  const dueTn: "emerald"|"amber"|"rose" =
    totals.due <= 0.01 ? "emerald"
    : totals.transfer > 0 && totals.due / totals.transfer > 0.5 ? "rose" : "amber";
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <WSKpi label="Warehouse Transfer" value={totals.transfer} icon={Package} tone="sky" loading={loading} />
        <WSKpi label="Cash Deposit" value={totals.deposit} icon={Landmark} tone="emerald" loading={loading} />
        <WSKpi label="Stock Return" value={totals.return} icon={ArrowRightLeft} tone="violet" loading={loading} />
        <WSKpi label="Warehouse Due" value={totals.due} icon={AlertCircle} tone={dueTn} loading={loading} strong />
      </div>

      <Card className={cn("overflow-hidden border bg-gradient-to-br p-4", tone.cls)}>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-[11px] uppercase tracking-wider opacity-80">Current Warehouse Due · {rangeLabel}</p>
            <p className="mt-1 text-3xl font-bold">{SAR_WHOLE(totals.due)}</p>
          </div>
          <Badge variant="outline" className="border-current bg-background/60">{tone.label}</Badge>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2 text-[11px]">
          <div className="rounded-lg bg-background/60 p-2">
            <p className="text-muted-foreground">Transfer</p>
            <p className="font-semibold text-foreground">{SAR_WHOLE(totals.transfer)}</p>
          </div>
          <div className="rounded-lg bg-background/60 p-2">
            <p className="text-muted-foreground">− Deposit</p>
            <p className="font-semibold text-foreground">{SAR_WHOLE(totals.deposit)}</p>
          </div>
          <div className="rounded-lg bg-background/60 p-2">
            <p className="text-muted-foreground">− Return</p>
            <p className="font-semibold text-foreground">{SAR_WHOLE(totals.return)}</p>
          </div>
        </div>
      </Card>

      <Card className="p-3">
        <p className="text-[11px] text-muted-foreground">
          Warehouse Settlement uses ONLY Stock Transfer, Cash Deposit and Stock Return.
          Sales, customer payments and profit are excluded by design.
        </p>
      </Card>
    </div>
  );
}

export function WSTransferList({ rows, loading, rangeLabel, onView }: {
  rows: any[]; loading: boolean; rangeLabel: string; onView: (r: any) => void;
}) {
  return (
    <Card className="p-3">
      <SectionHeader icon={Package} title={`Completed Stock Transfers · ${rangeLabel}`} />
      {loading ? <p className="py-4 text-center text-xs text-muted-foreground">Loading…</p>
        : rows.length === 0 ? <EmptyRow label="No completed transfers in this period" />
        : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-border/60 bg-card/40 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">#{r.transfer_no}</p>
                    <p className="text-[11px] text-muted-foreground">{r.transfer_date} · {r.total_products} items · {Number(r.total_qty).toFixed(0)} qty</p>
                  </div>
                  <div className="text-right">
                    <SARAmount value={r.total_value} size="sm" />
                    <Badge variant="outline" className="mt-1 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700">Completed</Badge>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => onView(r)}>
                    <Eye className="h-3 w-3" /> View
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => printHTML(renderTransferHTML(r))}>
                    <FileText className="h-3 w-3" /> Print
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => downloadPDF(renderTransferHTML(r), `Transfer-${r.transfer_no}.pdf`)}>
                    <Upload className="h-3 w-3 rotate-180" /> PDF
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
    </Card>
  );
}

export function WSDepositList({
  rows, loading, rangeLabel, approverMap, onNew, onEdit, onApprove, onReject, onDelete, admin = true,
}: {
  rows: any[]; loading: boolean; rangeLabel: string; approverMap: Record<string, string>;
  onNew: () => void; onEdit: (d: any) => void; onApprove: (id: string) => void; onReject: (id: string) => void; onDelete: (id: string) => void;
  admin?: boolean;
}) {

  const buckets: Record<string, any[]> = { pending: [], approved: [], rejected: [] };
  for (const d of rows) (buckets[d.status] ?? buckets.pending).push(d);
  return (
    <Card className="p-3">
      <div className="mb-2 flex items-center justify-between">
        <SectionHeader icon={Landmark} title={`Cash Deposits · ${rangeLabel}`} />
        <Button size="sm" className="gap-1.5" onClick={onNew}>
          <Plus className="h-3.5 w-3.5" /> New
        </Button>
      </div>
      {loading ? <p className="py-4 text-center text-xs text-muted-foreground">Loading…</p>
        : rows.length === 0 ? <EmptyRow label="No deposits in this period" />
        : (
          <div className="space-y-3">
            {(["pending", "approved", "rejected"] as const).map((s) => (
              <div key={s}>
                <div className="mb-1 flex items-center gap-2">
                  <StatusBadge status={s} />
                  <span className="text-[10px] text-muted-foreground">{buckets[s].length}</span>
                </div>
                {buckets[s].length === 0 ? <EmptyRow label={`No ${s}`} small />
                  : (
                    <div className="space-y-1.5">
                      {buckets[s].map((d) => (
                        <div key={d.id} className="rounded-lg border border-border/50 bg-card/40 p-3">
                          <div className="flex items-start gap-2">
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold capitalize">{d.method?.replace("_", " ") || "Cash"}</p>
                              <p className="text-[11px] text-muted-foreground">
                                {d.deposit_date}{d.reference_number ? ` · Ref ${d.reference_number}` : ""}
                              </p>
                              {d.status === "approved" && d.reviewed_by && (
                                <p className="text-[10px] text-emerald-700">Approved by {approverMap[d.reviewed_by] ?? "Admin"}</p>
                              )}
                              {d.attachment_url && (
                                <Badge variant="outline" className="mt-1 gap-1 border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-700">
                                  <Upload className="h-2.5 w-2.5" /> Attachment
                                </Badge>
                              )}
                            </div>
                            <div className="text-right">
                              <SARAmount value={d.amount} size="sm" />
                            </div>
                            {admin && (
                              <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                  <Button size="icon" variant="ghost" className="h-7 w-7"><ChevronRight className="h-4 w-4 rotate-90" /></Button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                  {d.status !== "approved" && <DropdownMenuItem onClick={() => onApprove(d.id)}><CheckCircle2 className="mr-2 h-3.5 w-3.5" />Approve</DropdownMenuItem>}
                                  {d.status !== "rejected" && <DropdownMenuItem onClick={() => onReject(d.id)}><XCircle className="mr-2 h-3.5 w-3.5" />Reject</DropdownMenuItem>}
                                  {d.status !== "approved" && <DropdownMenuItem onClick={() => onEdit(d)}><Pencil className="mr-2 h-3.5 w-3.5" />Edit</DropdownMenuItem>}
                                  <DropdownMenuSeparator />
                                  <DropdownMenuItem className="text-destructive" onClick={() => onDelete(d.id)}><Trash2 className="mr-2 h-3.5 w-3.5" />Delete</DropdownMenuItem>
                                </DropdownMenuContent>
                              </DropdownMenu>
                            )}

                          </div>
                        </div>
                      ))}
                    </div>
                  )}
              </div>
            ))}
          </div>
        )}
    </Card>
  );
}

export function WSReturnList({ rows, loading, rangeLabel, onView }: {
  rows: any[]; loading: boolean; rangeLabel: string; onView: (r: any) => void;
}) {
  const statusMap: Record<string, string> = {
    received: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700",
    pending:  "border-amber-500/40 bg-amber-500/10 text-amber-700",
    rejected: "border-rose-500/40 bg-rose-500/10 text-rose-700",
  };
  return (
    <Card className="p-3">
      <SectionHeader icon={ArrowRightLeft} title={`Stock Returns · ${rangeLabel}`} />
      {loading ? <p className="py-4 text-center text-xs text-muted-foreground">Loading…</p>
        : rows.length === 0 ? <EmptyRow label="No stock returns in this period" />
        : (
          <div className="space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="rounded-xl border border-border/60 bg-card/40 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">RTN-{String(r.id).slice(0, 6).toUpperCase()}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {new Date(r.created_at).toLocaleDateString()} · {r.product?.name ?? "Product"} · {Number(r.quantity).toFixed(0)} qty · {r.reason}
                    </p>
                  </div>
                  <div className="text-right">
                    <SARAmount value={r.return_value} size="sm" />
                    <Badge variant="outline" className={cn("mt-1 text-[10px] capitalize", statusMap[r.status] ?? "")}>{r.status}</Badge>
                  </div>
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => onView(r)}>
                    <Eye className="h-3 w-3" /> View
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => printHTML(renderReturnHTML(r))}>
                    <FileText className="h-3 w-3" /> Print
                  </Button>
                  <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => downloadPDF(renderReturnHTML(r), `Return-${String(r.id).slice(0,6)}.pdf`)}>
                    <Upload className="h-3 w-3 rotate-180" /> PDF
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
    </Card>
  );
}

type WSLedgerEntry = { date: string; type: "transfer" | "deposit" | "return"; ref: string; label: string; delta: number };

export function WSLedger({ totals, transfers, deposits, returns, rangeLabel }: {
  totals: any; transfers: any[]; deposits: any[]; returns: any[]; rangeLabel: string;
}) {
  const entries: WSLedgerEntry[] = useMemo(() => {
    const list: WSLedgerEntry[] = [];
    for (const t of transfers) list.push({
      date: t.transfer_date, type: "transfer", ref: t.transfer_no,
      label: "Stock Transfer Invoice", delta: Number(t.total_value || 0),
    });
    for (const d of deposits) list.push({
      date: d.deposit_date, type: "deposit", ref: d.reference_number || String(d.id).slice(0, 6).toUpperCase(),
      label: `Cash Deposit · ${(d.method || "cash").replace("_", " ")}`, delta: -Number(d.amount || 0),
    });
    for (const r of returns) list.push({
      date: (r.updated_at || r.created_at).slice(0, 10), type: "return",
      ref: `RTN-${String(r.id).slice(0, 6).toUpperCase()}`,
      label: `Stock Return · ${r.product?.name ?? "Product"}`, delta: -Number(r.return_value || 0),
    });
    list.sort((a, b) => a.date.localeCompare(b.date));
    return list;
  }, [transfers, deposits, returns]);

  let running = 0;
  const rows = entries.map((e) => { running += e.delta; return { ...e, balance: running }; });

  const exportCSV = () => {
    const csv = [
      ["Date", "Type", "Reference", "Description", "Amount (SAR)", "Running Balance (SAR)"],
      ...rows.map((r) => [r.date, r.type, r.ref, r.label, r.delta.toFixed(2), r.balance.toFixed(2)]),
    ].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = `warehouse-ledger-${Date.now()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Card className="p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <SectionHeader icon={Activity} title={`Warehouse Ledger · ${rangeLabel}`} />
        <div className="flex gap-1.5">
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => printHTML(renderLedgerHTML(rows, totals, rangeLabel))}>
            <FileText className="h-3 w-3" /> Print
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={() => downloadPDF(renderLedgerHTML(rows, totals, rangeLabel), `Warehouse-Ledger.pdf`)}>
            <Upload className="h-3 w-3 rotate-180" /> PDF
          </Button>
          <Button size="sm" variant="outline" className="h-7 gap-1 text-[11px]" onClick={exportCSV}>
            <Upload className="h-3 w-3 rotate-180" /> Excel
          </Button>
        </div>
      </div>

      {rows.length === 0 ? <EmptyRow label="No movements in this period" />
        : (
          <div className="space-y-1.5">
            {rows.map((r, i) => {
              const positive = r.delta > 0;
              const Icon = r.type === "transfer" ? Package : r.type === "deposit" ? Landmark : ArrowRightLeft;
              return (
                <div key={i} className="flex items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
                  <div className={cn("flex h-8 w-8 flex-none items-center justify-center rounded-lg",
                    positive ? "bg-sky-500/10 text-sky-600"
                    : r.type === "deposit" ? "bg-emerald-500/10 text-emerald-600"
                    : "bg-violet-500/10 text-violet-600",
                  )}>
                    <Icon className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{r.label}</p>
                    <p className="text-[11px] text-muted-foreground">{r.date} · Ref {r.ref}</p>
                  </div>
                  <div className="text-right">
                    <p className={cn("text-sm font-bold", positive ? "text-sky-600" : r.type === "deposit" ? "text-emerald-600" : "text-violet-600")}>
                      {positive ? "+" : "−"} {SAR_WHOLE(Math.abs(r.delta))}
                    </p>
                    <p className="text-[10px] text-muted-foreground">Bal {SAR_WHOLE(r.balance)}</p>
                  </div>
                </div>
              );
            })}
            <div className="mt-2 rounded-xl border border-border bg-gradient-to-br from-primary/10 to-primary/0 p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-muted-foreground">Current Warehouse Due</span>
                <span className="text-lg font-bold">{SAR_WHOLE(totals.due)}</span>
              </div>
            </div>
          </div>
        )}
    </Card>
  );
}

export function TransferViewDialog({ transfer, onClose }: { transfer: any; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>Transfer #{transfer.transfer_no}</DialogTitle></DialogHeader>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Date</span><span>{transfer.transfer_date}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Products</span><span>{transfer.total_products}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Qty</span><span>{Number(transfer.total_qty).toFixed(0)}</span></div>
          <div className="flex justify-between font-semibold"><span>Total Value</span><SARAmount value={transfer.total_value} size="sm" /></div>
          <div className="mt-2 divide-y divide-border/60 rounded-lg border border-border/60">
            {(transfer.items ?? []).map((it: any) => (
              <div key={it.id} className="flex items-center justify-between px-3 py-2 text-[12px]">
                <div className="min-w-0">
                  <p className="truncate">{it.product_name}</p>
                  <p className="text-[10px] text-muted-foreground">{Number(it.qty).toFixed(0)} {it.unit || ""} × {SAR_WHOLE(it.purchase_price)}</p>
                </div>
                <span className="font-medium">{SAR_WHOLE(it.line_value)}</span>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => printHTML(renderTransferHTML(transfer))}>Print</Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ReturnViewDialog({ row, onClose }: { row: any; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Stock Return</DialogTitle></DialogHeader>
        <div className="space-y-2 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Date</span><span>{new Date(row.created_at).toLocaleDateString()}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Product</span><span>{row.product?.name ?? "—"}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Quantity</span><span>{Number(row.quantity).toFixed(0)}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Reason</span><span className="capitalize">{row.reason}</span></div>
          <div className="flex justify-between"><span className="text-muted-foreground">Status</span><span className="capitalize">{row.status}</span></div>
          <div className="flex justify-between font-semibold"><span>Value</span><SARAmount value={row.return_value} size="sm" /></div>
          {row.notes && <p className="rounded-lg border border-border/60 bg-muted/40 p-2 text-[12px]">{row.notes}</p>}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => printHTML(renderReturnHTML(row))}>Print</Button>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ---- Print / PDF (browser print → Save as PDF) ----
function baseDocHTML(title: string, body: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
    <style>
      body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:24px;color:#111}
      h1{font-size:18px;margin:0 0 4px}
      .muted{color:#666;font-size:12px}
      table{width:100%;border-collapse:collapse;margin-top:12px;font-size:12px}
      th,td{border:1px solid #ddd;padding:6px 8px;text-align:left}
      th{background:#f5f5f5}
      .total{margin-top:12px;font-weight:700;text-align:right}
      .pos{color:#0369a1}.neg{color:#059669}.ret{color:#7c3aed}
    </style></head><body>${body}</body></html>`;
}
function printHTML(html: string) {
  const w = window.open("", "_blank", "width=900,height=1000");
  if (!w) return;
  w.document.write(html); w.document.close();
  setTimeout(() => { try { w.focus(); w.print(); } catch {} }, 350);
}
function downloadPDF(html: string, _filename: string) { printHTML(html); }
function renderTransferHTML(t: any) {
  const items = (t.items ?? []).map((it: any) =>
    `<tr><td>${it.product_name}</td><td>${Number(it.qty).toFixed(0)} ${it.unit || ""}</td><td>${Number(it.purchase_price).toFixed(2)}</td><td>${Number(it.line_value).toFixed(2)}</td></tr>`,
  ).join("");
  return baseDocHTML(`Transfer ${t.transfer_no}`, `
    <h1>Stock Transfer Invoice</h1>
    <div class="muted">#${t.transfer_no} · ${t.transfer_date}</div>
    <table><thead><tr><th>Product</th><th>Qty</th><th>Rate</th><th>Value</th></tr></thead><tbody>${items}</tbody></table>
    <p class="total">Total: SAR ${Number(t.total_value).toFixed(2)}</p>
  `);
}
function renderReturnHTML(r: any) {
  return baseDocHTML(`Return ${String(r.id).slice(0,6)}`, `
    <h1>Stock Return Invoice</h1>
    <div class="muted">${new Date(r.created_at).toLocaleDateString()}</div>
    <table><tbody>
      <tr><th>Product</th><td>${r.product?.name ?? ""}</td></tr>
      <tr><th>Quantity</th><td>${Number(r.quantity).toFixed(0)}</td></tr>
      <tr><th>Reason</th><td>${r.reason}</td></tr>
      <tr><th>Status</th><td>${r.status}</td></tr>
      <tr><th>Value</th><td>SAR ${Number(r.return_value).toFixed(2)}</td></tr>
    </tbody></table>
  `);
}
function renderLedgerHTML(rows: any[], totals: any, rangeLabel: string) {
  const body = rows.map((r) => {
    const cls = r.delta > 0 ? "pos" : r.type === "deposit" ? "neg" : "ret";
    const sign = r.delta > 0 ? "+" : "−";
    return `<tr><td>${r.date}</td><td>${r.ref}</td><td>${r.label}</td><td class="${cls}">${sign} ${Math.abs(r.delta).toFixed(2)}</td><td>${r.balance.toFixed(2)}</td></tr>`;
  }).join("");
  return baseDocHTML(`Warehouse Ledger`, `
    <h1>Warehouse Settlement · Ledger</h1>
    <div class="muted">${rangeLabel}</div>
    <table><thead><tr><th>Date</th><th>Ref</th><th>Description</th><th>Amount (SAR)</th><th>Running Balance</th></tr></thead>
    <tbody>${body}</tbody></table>
    <p class="total">Current Warehouse Due: SAR ${Number(totals.due).toFixed(2)}</p>
    <p class="muted">Transfer ${Number(totals.transfer).toFixed(2)} − Deposit ${Number(totals.deposit).toFixed(2)} − Return ${Number(totals.return).toFixed(2)}</p>
  `);
}


export function SalesmanDepositDialog({
  salesmanId, editing, onClose, onSaved,
}: { salesmanId: string; editing: any; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(editing?.deposit_date ?? new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState(editing ? String(editing.amount) : "");
  const [method, setMethod] = useState(editing?.method ?? "cash");
  const [reference, setReference] = useState(editing?.reference_number ?? "");
  const [notes, setNotes] = useState(editing?.notes ?? "");
  const [status, setStatus] = useState<"pending" | "approved" | "rejected">(editing?.status ?? "approved");
  const [file, setFile] = useState<File | null>(null);
  const [existingPath, setExistingPath] = useState<string | null>(editing?.attachment_url ?? null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const save = useMutation({
    mutationFn: async () => {
      const amt = Number(amount);
      if (!amt || amt <= 0) throw new Error("Amount required");
      let attachment_url = existingPath;
      let attachment_mime: string | null = editing?.attachment_mime ?? null;
      if (file) {
        setUploading(true);
        const ext = (file.name.split(".").pop() || "bin").toLowerCase();
        const path = `salesman-deposits/${salesmanId}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type });
        setUploading(false);
        if (up.error) throw up.error;
        attachment_url = path; attachment_mime = file.type;
      }
      const payload: any = {
        deposit_date: date, amount: amt, method,
        reference_number: reference.trim() || null,
        notes: notes.trim() || null, status,
        attachment_url, attachment_mime,
      };
      if (editing) {
        const { error } = await supabase.from("salesman_cash_deposits").update(payload).eq("id", editing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("salesman_cash_deposits").insert({ ...payload, salesman_id: salesmanId });
        if (error) throw error;
      }
    },
    onSuccess: () => { toast.success(editing ? "Updated" : "Added"); onSaved(); },
    onError: (e: any) => { setUploading(false); toast.error(e?.message ?? "Failed"); },
  });

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? "Edit Deposit" : "New Deposit"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label className="text-[12px]">Date</Label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            <div className="space-y-1"><Label className="text-[12px]">Amount *</Label>
              <Input type="number" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label className="text-[12px]">Method / Bank</Label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="cash">Cash</SelectItem>
                <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                <SelectItem value="cheque">Cheque</SelectItem>
                <SelectItem value="upi">UPI</SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select></div>
          <Input placeholder="Reference number (optional)" value={reference} onChange={(e) => setReference(e.target.value)} />
          <Textarea placeholder="Notes (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
          <div className="space-y-1"><Label className="text-[12px]">Status</Label>
            <Select value={status} onValueChange={(v: any) => setStatus(v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="approved">Approved</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select></div>
          <div>
            <Label className="text-[12px]">Attachment (optional)</Label>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden
              onChange={(e) => { setFile(e.target.files?.[0] ?? null); setExistingPath(null); }} />
            <div className="mt-1 flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="gap-1.5" onClick={() => fileRef.current?.click()}>
                <Upload className="h-3.5 w-3.5" /> {file ? file.name.slice(0, 22) : existingPath ? "Replace" : "Upload"}
              </Button>
              {(file || existingPath) && (
                <Button type="button" size="sm" variant="ghost" onClick={() => { setFile(null); setExistingPath(null); }}>Remove</Button>
              )}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={save.isPending || uploading} onClick={() => save.mutate()}>
            {uploading ? "Uploading…" : editing ? "Save" : "Add"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================
// Stock tab
// ================================================================

function StockTab({ salesmanId }: { salesmanId: string }) {
  const qc = useQueryClient();
  const [transferOpen, setTransferOpen] = useState(false);
  const [stockView, setStockView] = useState<"stock" | "requests">("stock");

  const stock = useQuery({
    queryKey: ["sm-stock", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_stock")
        .select("id, quantity, min_stock, product:shop_products(id, name, price, purchase_price, image_url)")
        .eq("salesman_id", salesmanId).order("updated_at", { ascending: false });
      return (data ?? []) as any[];
    },
  });
  const history = useQuery({
    queryKey: ["sm-stock-history", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_stock_movements")
        .select("id, quantity, movement_type, notes, created_at, product:shop_products(name)")
        .eq("salesman_id", salesmanId).order("created_at", { ascending: false }).limit(30);
      return (data ?? []) as any[];
    },
  });

  const rows = stock.data ?? [];
  const stockValue = rows.reduce((s: number, r: any) => s + Number(r.quantity ?? 0) * Number(r.product?.purchase_price ?? 0), 0);
  const low = rows.filter((r: any) => Number(r.min_stock ?? 0) > 0 && Number(r.quantity ?? 0) <= Number(r.min_stock ?? 0));

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <Card className="p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Current Stock</p>
          <p className="mt-1 text-lg font-bold tabular-nums">{rows.length}</p>
        </Card>
        <Card className="p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Stock Value</p>
          <div className="mt-1"><SARAmount value={stockValue} size="md" /></div>
        </Card>
        <Card className="p-3">
          <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Low Stock</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-amber-600 dark:text-amber-400">{low.length}</p>
        </Card>
      </div>

      <div className="grid grid-cols-3 gap-1 overflow-x-auto rounded-xl border border-border/60 bg-muted/40 p-1">
        <Button size="sm" variant="ghost" asChild className="h-8 whitespace-nowrap rounded-lg px-2 text-[12px]">
          <Link to="/salesman-management/stock-transfers/new" search={{ salesman: salesmanId }}>
            New Transfer Invoice
          </Link>
        </Button>
        <Button size="sm" variant="ghost" asChild className="h-8 whitespace-nowrap rounded-lg px-2 text-[12px]">
          <Link to="/salesman-management/stock-transfers">
            All Transfers
          </Link>
        </Button>
        <Button
          size="sm"
          variant={stockView === "requests" ? "secondary" : "ghost"}
          className="h-8 whitespace-nowrap rounded-lg px-2 text-[12px]"
          onClick={() => setStockView("requests")}
        >
          Requested Stock
        </Button>
      </div>

      {stockView === "requests" ? (
        <AdminStockRequests embedded />
      ) : (
        <>
          <Card className="p-3">
            <SectionHeader icon={Package} title="Current Stock" />
            {stock.isLoading ? (
              <p className="py-3 text-center text-xs text-muted-foreground">Loading…</p>
            ) : rows.length === 0 ? (
              <EmptyRow label="No stock assigned" />
            ) : (
              <div className="space-y-1.5">
                {rows.map((r: any) => (
                  <div key={r.id} className="flex items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
                    {r.product?.image_url ? (
                      <img src={r.product.image_url} className="h-9 w-9 rounded-lg object-cover" alt="" />
                    ) : (
                      <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted"><Package className="h-4 w-4 text-muted-foreground" /></div>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{r.product?.name ?? "—"}</p>
                      <p className="text-[11px] text-muted-foreground">
                        Qty: <span className="font-medium text-foreground">{Number(r.quantity ?? 0)}</span>
                        {Number(r.min_stock ?? 0) > 0 && Number(r.quantity ?? 0) <= Number(r.min_stock ?? 0) && (
                          <Badge variant="outline" className="ms-2 h-4 border-amber-500/40 text-[9px] text-amber-600 dark:text-amber-400">Low</Badge>
                        )}
                      </p>
                    </div>
                    <SARAmount value={Number(r.quantity ?? 0) * Number(r.product?.purchase_price ?? 0)} size="sm" />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="p-3">
            <SectionHeader icon={Activity} title="Stock Ledger" />
            {history.isLoading ? (
              <p className="py-3 text-center text-xs text-muted-foreground">Loading…</p>
            ) : (history.data ?? []).length === 0 ? (
              <EmptyRow label="No movements yet" />
            ) : (
              <div className="space-y-1">
                {(history.data ?? []).map((h: any) => (
                  <div key={h.id} className="flex items-center gap-2 rounded-lg bg-muted/30 px-3 py-2 text-[12px]">
                    <Badge variant="outline" className={cn(
                      "h-5 text-[10px] capitalize",
                      h.movement_type === "received" && "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
                      h.movement_type === "sold" && "border-sky-500/40 text-sky-600 dark:text-sky-400",
                      h.movement_type === "returned" && "border-amber-500/40 text-amber-600 dark:text-amber-400",
                      h.movement_type === "adjustment" && "border-violet-500/40 text-violet-600 dark:text-violet-400",
                    )}>{h.movement_type}</Badge>
                    <span className="min-w-0 flex-1 truncate">{h.product?.name ?? "—"}</span>
                    <span className="font-medium tabular-nums">{Number(h.quantity ?? 0)}</span>
                    <span className="text-muted-foreground">{new Date(h.created_at).toLocaleDateString()}</span>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </>
      )}

      {transferOpen && (
        <StockTransferDialog
          salesmanId={salesmanId}
          onClose={() => setTransferOpen(false)}
          onDone={() => {
            setTransferOpen(false);
            qc.invalidateQueries({ queryKey: ["sm-stock", salesmanId] });
            qc.invalidateQueries({ queryKey: ["sm-stock-history", salesmanId] });
            qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] });
          }}
        />
      )}
    </div>
  );
}

function StockTransferDialog({ salesmanId, onClose, onDone }: { salesmanId: string; onClose: () => void; onDone: () => void }) {
  const [productId, setProductId] = useState<string | null>(null);
  const [productName, setProductName] = useState("");
  const [productStock, setProductStock] = useState(0);
  const [qty, setQty] = useState("");
  const [notes, setNotes] = useState("");
  const [search, setSearch] = useState("");
  const [showList, setShowList] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmNeg, setConfirmNeg] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["stock-transfer-products", search],
    enabled: showList,
    queryFn: async () => {
      let q = supabase.from("shop_products_safe").select("id,name,stock").eq("is_deleted", false).limit(20).order("name");
      if (search.trim()) q = q.ilike("name", `%${search.trim()}%`);
      const { data } = await q;
      return data ?? [];
    },
  });

  const doTransfer = async () => {
    const n = Number(qty);
    if (!productId) return;
    const pid = productId;
    setBusy(true);

    try {
      const { data: existing } = await supabase.from("salesman_stock")
        .select("id, quantity").eq("salesman_id", salesmanId).eq("product_id", productId).maybeSingle();
      if (existing) {
        const { error } = await supabase.from("salesman_stock").update({ quantity: Number(existing.quantity ?? 0) + n }).eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("salesman_stock").insert({ salesman_id: salesmanId, product_id: productId, quantity: n });
        if (error) throw error;
      }
      // Deduct from warehouse — negative allowed.
      await supabase.from("shop_products").update({ stock: productStock - n }).eq("id", productId);
      await supabase.from("salesman_stock_movements").insert({
        salesman_id: salesmanId, product_id: productId, quantity: n, movement_type: "received", notes: notes || null,
      });
      toast.success(productStock - n < 0 ? "Stock transferred (warehouse negative)" : "Stock transferred");
      onDone();
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
    finally { setBusy(false); setConfirmNeg(false); }
  };

  const submit = () => {
    const n = Number(qty);
    if (!productId) return toast.error("Select a product");
    if (!(n > 0)) return toast.error("Enter quantity");
    if (n > productStock) { setConfirmNeg(true); return; }
    void doTransfer();
  };


  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transfer Stock</DialogTitle>
          <DialogDescription>Allocate warehouse stock to this salesman.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label className="text-[12px]">Product *</Label>
            {productId ? (
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/30 px-3 py-2">
                <div>
                  <p className="text-sm font-medium">{productName}</p>
                  <p className="text-[11px] text-muted-foreground">Warehouse stock: {productStock}</p>
                </div>
                <Button size="sm" variant="ghost" onClick={() => { setProductId(null); setShowList(true); }}>Change</Button>
              </div>
            ) : (
              <div>
                <Input placeholder="Search product…" value={search} onFocus={() => setShowList(true)} onChange={(e) => { setSearch(e.target.value); setShowList(true); }} />
                {showList && (
                  <div className="mt-1 max-h-52 space-y-1 overflow-y-auto rounded-lg border border-border/60 bg-card p-1">
                    {(products as any[]).map((p) => (
                      <button
                        key={p.id}
                        onClick={() => { setProductId(p.id); setProductName(p.name); setProductStock(Number(p.stock ?? 0)); setShowList(false); setSearch(""); }}
                        className="flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-sm hover:bg-muted"
                      >
                        <span className="truncate">{p.name}</span>
                        <span className="text-[11px] text-muted-foreground">Stock: {Number(p.stock ?? 0)}</span>
                      </button>
                    ))}
                    {products.length === 0 && <p className="p-2 text-center text-xs text-muted-foreground">No products</p>}
                  </div>
                )}
              </div>
            )}
          </div>
          <div className="space-y-1">
            <Label className="text-[12px]">Transfer Qty *</Label>
            <Input type="number" min="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </div>
          <div className="space-y-1">
            <Label className="text-[12px]">Notes</Label>
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={submit} disabled={busy}>{busy ? "Transferring…" : "Transfer"}</Button>
        </DialogFooter>
      </DialogContent>
      {confirmNeg && (
        <AlertDialog open onOpenChange={(v) => !v && setConfirmNeg(false)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle className="flex items-center gap-2">
                <AlertCircle className="h-5 w-5 text-amber-500" /> Warning
              </AlertDialogTitle>
              <AlertDialogDescription>
                Main Warehouse stock will become negative
                ({productStock} → {productStock - Number(qty || 0)}). Do you want to continue?
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={(e) => { e.preventDefault(); void doTransfer(); }}>
                Transfer Anyway
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </Dialog>
  );
}


// ================================================================
// Customers tab
// ================================================================

function CustomersTab({ salesmanId }: { salesmanId: string }) {
  const qc = useQueryClient();
  const [assignOpen, setAssignOpen] = useState(false);
  const { data = [], isLoading } = useQuery({
    queryKey: ["sm-customers", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_customer_assignments")
        .select("id, party_id, shop_name, area, parties:party_id(id, name, phone)")
        .eq("salesman_id", salesmanId).order("created_at", { ascending: false });
      return (data ?? []) as any[];
    },
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["sm-customers", salesmanId] });
    qc.invalidateQueries({ queryKey: ["sm-summary", salesmanId] });
  };
  const remove = async (id: string) => {
    if (!confirm("Remove this customer from the salesman?")) return;
    const { error } = await supabase.from("salesman_customer_assignments").delete().eq("id", id);
    if (error) return toast.error(error.message);
    toast.success("Removed"); invalidate();
  };

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <SectionHeader icon={Users2} title={`Assigned Customers (${data.length})`} />
          <Button size="sm" className="gap-1.5" onClick={() => setAssignOpen(true)}>
            <Plus className="h-3.5 w-3.5" /> Assign
          </Button>
        </div>
        {isLoading ? (
          <p className="py-3 text-center text-xs text-muted-foreground">Loading…</p>
        ) : data.length === 0 ? (
          <EmptyRow label="No customers assigned yet" />
        ) : (
          <div className="space-y-1.5">
            {data.map((row: any) => (
              <div key={row.id} className="flex items-center gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{row.parties?.name ?? "—"}</p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    {[row.parties?.phone, row.shop_name, row.area].filter(Boolean).join(" • ") || "—"}
                  </p>
                </div>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:text-destructive" onClick={() => remove(row.id)}>
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </Card>
      {assignOpen && (
        <AssignCustomerDialog salesmanId={salesmanId} onClose={() => setAssignOpen(false)} onDone={() => { setAssignOpen(false); invalidate(); }} />
      )}
    </div>
  );
}

function AssignCustomerDialog({ salesmanId, onClose, onDone }: { salesmanId: string; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState("");
  const { data = [] } = useQuery({
    queryKey: ["assign-cust-search", q],
    queryFn: async () => {
      let query = supabase.from("parties").select("id,name,phone").limit(30).order("name");
      if (q.trim()) query = query.ilike("name", `%${q.trim()}%`);
      const { data } = await query;
      return data ?? [];
    },
  });
  const { data: existing = [] } = useQuery({
    queryKey: ["assign-cust-existing", salesmanId],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_customer_assignments").select("party_id").eq("salesman_id", salesmanId);
      return ((data ?? []) as any[]).map((r) => r.party_id);
    },
  });
  const existingSet = new Set(existing);
  const assign = async (partyId: string) => {
    const { error } = await supabase.from("salesman_customer_assignments").insert({ salesman_id: salesmanId, party_id: partyId });
    if (error) return toast.error(error.message);
    toast.success("Assigned"); onDone();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[85vh] overflow-hidden sm:max-w-md">
        <DialogHeader><DialogTitle>Assign Customer</DialogTitle></DialogHeader>
        <Input placeholder="Search customer…" value={q} onChange={(e) => setQ(e.target.value)} />
        <div className="mt-2 max-h-[50vh] space-y-1 overflow-y-auto">
          {(data as any[]).map((p) => {
            const already = existingSet.has(p.id);
            return (
              <button
                key={p.id} disabled={already} onClick={() => assign(p.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2 text-left transition",
                  already ? "opacity-50" : "hover:bg-muted",
                )}
              >
                <div>
                  <p className="text-sm font-medium">{p.name}</p>
                  <p className="text-[11px] text-muted-foreground">{p.phone || "—"}</p>
                </div>
                {already ? <Badge variant="secondary" className="h-5 text-[10px]">Assigned</Badge> : <Plus className="h-4 w-4 text-muted-foreground" />}
              </button>
            );
          })}
          {data.length === 0 && <p className="py-6 text-center text-xs text-muted-foreground">No customers found.</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================
// Target tab
// ================================================================

function TargetTab({ salesmanId }: { salesmanId: string }) {
  const qc = useQueryClient();
  const monthKey = new Date().toISOString().slice(0, 7);
  const [editOpen, setEditOpen] = useState(false);

  const { data: target } = useQuery({
    queryKey: ["sm-target", salesmanId, monthKey],
    queryFn: async () => {
      const { data } = await supabase.from("salesman_targets")
        .select("sales_target,collection_target,new_customers_target")
        .eq("salesman_id", salesmanId).eq("month", monthKey).maybeSingle();
      return (data as any) ?? { sales_target: 0, collection_target: 0, new_customers_target: 0 };
    },
  });

  // Month achievement.
  const { data: achieved } = useQuery({
    queryKey: ["sm-target-achieved", salesmanId, monthKey],
    queryFn: async () => {
      const start = new Date(); start.setDate(1); start.setHours(0, 0, 0, 0);
      const iso = start.toISOString();
      const [salesR, collR] = await Promise.all([
        supabase.from("shop_sales").select("total_amount").eq("created_by", salesmanId).eq("is_deleted", false).neq("status", "cancelled").gte("created_at", iso),
        supabase.from("pos_payments").select("amount").eq("created_by", salesmanId).eq("kind", "payment_in").gte("created_at", iso),
      ]);
      return {
        sales: ((salesR.data ?? []) as any[]).reduce((s, r) => s + Number(r.total_amount ?? 0), 0),
        collection: ((collR.data ?? []) as any[]).reduce((s, r) => s + Number(r.amount ?? 0), 0),
      };
    },
  });

  const reset = async () => {
    if (!confirm("Reset this month's target to zero?")) return;
    const { error } = await supabase.from("salesman_targets").upsert({
      salesman_id: salesmanId, month: monthKey,
      sales_target: 0, collection_target: 0, new_customers_target: 0,
    }, { onConflict: "salesman_id,month" });
    if (error) return toast.error(error.message);
    toast.success("Reset"); qc.invalidateQueries({ queryKey: ["sm-target", salesmanId] });
  };

  const salesPct = (target?.sales_target ?? 0) > 0 ? Math.min(100, ((achieved?.sales ?? 0) / target!.sales_target) * 100) : 0;
  const collPct = (target?.collection_target ?? 0) > 0 ? Math.min(100, ((achieved?.collection ?? 0) / target!.collection_target) * 100) : 0;

  return (
    <div className="space-y-3">
      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <SectionHeader icon={Target} title="Monthly Target" />
          <div className="flex gap-1">
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />{target?.sales_target || target?.collection_target ? "Edit" : "Create"}
            </Button>
            <Button size="sm" variant="ghost" onClick={reset}>Reset</Button>
          </div>
        </div>
        <div className="space-y-4">
          <ProgressRow label="Sales Target" achieved={achieved?.sales ?? 0} target={target?.sales_target ?? 0} pct={salesPct} />
          <ProgressRow label="Collection Target" achieved={achieved?.collection ?? 0} target={target?.collection_target ?? 0} pct={collPct} />
          <div>
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <span className="font-medium">New Customers</span>
              <span className="text-muted-foreground">Target: {target?.new_customers_target ?? 0}</span>
            </div>
          </div>
        </div>
      </Card>
      {editOpen && (
        <TargetDialog salesmanId={salesmanId} monthKey={monthKey} current={target} onClose={() => setEditOpen(false)} onSaved={() => { setEditOpen(false); qc.invalidateQueries({ queryKey: ["sm-target", salesmanId] }); }} />
      )}
    </div>
  );
}

function TargetDialog({ salesmanId, monthKey, current, onClose, onSaved }: any) {
  const [s, setS] = useState(String(current?.sales_target ?? ""));
  const [c, setC] = useState(String(current?.collection_target ?? ""));
  const [n, setN] = useState(String(current?.new_customers_target ?? ""));
  const save = async () => {
    const { error } = await supabase.from("salesman_targets").upsert({
      salesman_id: salesmanId, month: monthKey,
      sales_target: Number(s) || 0,
      collection_target: Number(c) || 0,
      new_customers_target: Number(n) || 0,
    }, { onConflict: "salesman_id,month" });
    if (error) return toast.error(error.message);
    toast.success("Target saved"); onSaved();
  };
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>Monthly Target ({monthKey})</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label className="text-[12px]">Sales Target (SAR)</Label>
            <Input type="number" value={s} onChange={(e) => setS(e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-[12px]">Collection Target (SAR)</Label>
            <Input type="number" value={c} onChange={(e) => setC(e.target.value)} /></div>
          <div className="space-y-1"><Label className="text-[12px]">New Customers Target</Label>
            <Input type="number" value={n} onChange={(e) => setN(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================
// Performance tab
// ================================================================

function PerformanceTab({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  const { data } = useQuery({
    queryKey: ["sm-perf", salesmanId, range.from, range.to],
    queryFn: async () => {
      const [salesR, collR, expR, custR] = await Promise.all([
        supabase.from("shop_sales").select("total_amount,customer_id").eq("created_by", salesmanId).eq("is_deleted", false).neq("status", "cancelled").gte("created_at", range.from).lte("created_at", range.to),
        supabase.from("pos_payments").select("amount").eq("created_by", salesmanId).eq("kind", "payment_in").gte("created_at", range.from).lte("created_at", range.to),
        supabase.from("salesman_expenses").select("amount").eq("salesman_id", salesmanId).eq("status", "approved").gte("expense_date", range.from.slice(0, 10)).lte("expense_date", range.to.slice(0, 10)),
        supabase.from("salesman_customer_assignments").select("id,created_at").eq("salesman_id", salesmanId).gte("created_at", range.from).lte("created_at", range.to),
      ]);
      const sales = (salesR.data ?? []) as any[];
      const totalSales = sales.reduce((s, r) => s + Number(r.total_amount ?? 0), 0);
      const invoiceCount = sales.length;
      const uniqueCust = new Set(sales.map((s) => s.customer_id).filter(Boolean)).size;
      const totalColl = ((collR.data ?? []) as any[]).reduce((s, r) => s + Number(r.amount ?? 0), 0);
      const totalExp = ((expR.data ?? []) as any[]).reduce((s, r) => s + Number(r.amount ?? 0), 0);
      const newCust = ((custR.data ?? []) as any[]).length;
      const aov = invoiceCount ? totalSales / invoiceCount : 0;
      const expenseRatio = totalSales ? (totalExp / totalSales) * 100 : 0;
      const collectionRatio = totalSales ? Math.min(100, (totalColl / totalSales) * 100) : 0;
      const profitContribution = totalSales - totalExp;
      // Score: weighted collection + AOV normalization + expense penalty
      const score = Math.round(
        Math.max(0, Math.min(100,
          collectionRatio * 0.5 +
          (invoiceCount > 0 ? 30 : 0) +
          (newCust * 5) -
          expenseRatio * 0.3,
        )),
      );
      return { totalSales, invoiceCount, uniqueCust, totalColl, totalExp, newCust, aov, expenseRatio, collectionRatio, profitContribution, score };
    },
  });

  const grade =
    (data?.score ?? 0) >= 80 ? { label: "Excellent", tone: "emerald" } :
    (data?.score ?? 0) >= 60 ? { label: "Good", tone: "sky" } :
    (data?.score ?? 0) >= 40 ? { label: "Average", tone: "amber" } :
    { label: "Needs Improvement", tone: "rose" };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">Performance Score · {range.label}</p>
        <div className="mt-1 flex items-baseline gap-3">
          <span className="text-4xl font-bold tracking-tight">{data?.score ?? 0}%</span>
          <Badge variant="outline" className={cn(
            "h-6",
            grade.tone === "emerald" && "border-emerald-500/40 text-emerald-600 dark:text-emerald-400",
            grade.tone === "sky" && "border-sky-500/40 text-sky-600 dark:text-sky-400",
            grade.tone === "amber" && "border-amber-500/40 text-amber-600 dark:text-amber-400",
            grade.tone === "rose" && "border-rose-500/40 text-rose-600 dark:text-rose-400",
          )}>{grade.label}</Badge>
        </div>
        <Progress value={data?.score ?? 0} className="mt-3 h-2" />
      </Card>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <PerfCard label="Sales Performance" value={SAR_WHOLE(data?.totalSales ?? 0)} />
        <PerfCard label="Collection" value={SAR_WHOLE(data?.totalColl ?? 0)} />
        <PerfCard label="Collection Ratio" value={`${(data?.collectionRatio ?? 0).toFixed(1)}%`} />
        <PerfCard label="Avg Order Value" value={SAR_WHOLE(data?.aov ?? 0)} />
        <PerfCard label="Invoice Count" value={String(data?.invoiceCount ?? 0)} />
        <PerfCard label="Customer Growth" value={String(data?.newCust ?? 0)} />
        <PerfCard label="Expense Ratio" value={`${(data?.expenseRatio ?? 0).toFixed(1)}%`} />
        <PerfCard label="Profit Contribution" value={SAR_WHOLE(data?.profitContribution ?? 0)} />
        <PerfCard label="Unique Customers" value={String(data?.uniqueCust ?? 0)} />
      </div>
    </div>
  );
}

function PerfCard({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3">
      <p className="text-[10.5px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

// ================================================================
// Salesman Settings tab
// ================================================================

// ---- Dynamic salesman settings schema (stored on profiles.salesman_settings JSONB) ----

type FieldType = "toggle" | "number";
type Field = { key: string; label: string; hint?: string; type: FieldType; default: any };
type Group = { title: string; fields: Field[] };

const SETTINGS_GROUPS: Group[] = [
  { title: "General", fields: [
    { key: "active",              label: "Active",               type: "toggle", default: true },
    { key: "allow_login",         label: "Allow Login",          type: "toggle", default: true },
    { key: "allow_sales",         label: "Allow Sales",          type: "toggle", default: true },
    { key: "allow_collections",   label: "Allow Collections",    type: "toggle", default: true },
    { key: "allow_expenses",      label: "Allow Expenses",       type: "toggle", default: true },
    { key: "allow_cash_deposit",  label: "Allow Cash Deposit",   type: "toggle", default: true },
    { key: "allow_customer_create", label: "Allow Customer Creation", type: "toggle", default: true },
    { key: "allow_product_view",  label: "Allow Product View",   type: "toggle", default: true },
  ]},
  { title: "Product & Sales — Visibility", fields: [
    { key: "vis_purchase_price",  label: "Show Purchase Price",       type: "toggle", default: false },
    { key: "vis_product_cost",    label: "Show Product Cost",         type: "toggle", default: false },
    { key: "vis_profit_margin",   label: "Show Current Profit Margin", type: "toggle", default: false },
    { key: "vis_available_stock", label: "Show Available Stock",      type: "toggle", default: true },
    { key: "vis_warehouse_stock", label: "Show Warehouse Stock",      type: "toggle", default: false },
    { key: "vis_product_image",   label: "Show Product Image",        type: "toggle", default: true },
    { key: "vis_product_barcode", label: "Show Product Barcode",      type: "toggle", default: true },
    { key: "vis_product_sku",     label: "Show Product SKU",          type: "toggle", default: true },
  ]},
  { title: "Sales Rules", fields: [
    { key: "allow_sale_when_zero_stock", label: "Allow Sale when Salesman Stock = 0", hint: "If OFF, block sale with 'Insufficient Stock'.", type: "toggle", default: false },
    { key: "allow_negative_stock_sale",  label: "Allow Negative Stock Sale", hint: "Salesman stock may go negative; recorded in ledger.", type: "toggle", default: false },
    { key: "allow_sale_above_available", label: "Allow Sale Above Available Stock", type: "toggle", default: false },
    { key: "allow_sale_below_cost",      label: "Allow Sale Below Purchase Price", hint: "If OFF, block sale below purchase price.", type: "toggle", default: false },
    { key: "warn_sale_below_cost",       label: "Warn Before Selling Below Purchase Price", hint: "Soft warning; admin decides.", type: "toggle", default: true },
    { key: "allow_manual_price_change",  label: "Allow Manual Price Change", type: "toggle", default: false },
    { key: "allow_discount",             label: "Allow Manual Discount", type: "toggle", default: true },
    { key: "max_discount_pct",           label: "Maximum Discount %",    type: "number", default: 10 },
    { key: "require_customer_selection", label: "Require Customer Selection Before Sale", type: "toggle", default: true },
    { key: "allow_walkin_customer",      label: "Allow Walk-in Customer", type: "toggle", default: false },
    { key: "allow_backdated_sales",      label: "Allow Backdated Sale",   type: "toggle", default: false },
    { key: "require_sale_note",          label: "Require Sale Note",      type: "toggle", default: false },
  ]},
  { title: "Invoice Rules", fields: [
    { key: "inv_allow_edit",       label: "Allow Invoice Edit",      type: "toggle", default: false },
    { key: "inv_allow_delete",     label: "Allow Invoice Delete",    type: "toggle", default: false },
    { key: "inv_allow_cancel",     label: "Allow Invoice Cancel",    type: "toggle", default: false },
    { key: "inv_allow_print",      label: "Allow Invoice Print",     type: "toggle", default: true },
    { key: "inv_allow_duplicate_print", label: "Allow Duplicate Print", type: "toggle", default: true },
    { key: "inv_auto_print",       label: "Auto Print After Sale",   type: "toggle", default: false },
    { key: "inv_show_profit",      label: "Show Profit on Invoice",  type: "toggle", default: false },
  ]},
  { title: "Payment Rules", fields: [
    { key: "allow_credit_sale",         label: "Allow Credit Sale",              type: "toggle", default: true },
    { key: "max_credit_amount",         label: "Maximum Credit Amount", hint: "0 = Unlimited", type: "number", default: 0 },
    { key: "max_due_days",              label: "Maximum Due Days",               type: "number", default: 30 },
    { key: "require_collection_before_credit", label: "Require Collection Before New Credit Sale", type: "toggle", default: false },
  ]},
  { title: "Stock Rules", fields: [
    { key: "allow_stock_return",       label: "Allow Stock Return",        type: "toggle", default: true },
    { key: "allow_stock_transfer",     label: "Allow Stock Transfer",      type: "toggle", default: true },
    { key: "allow_negative_stock_transfer", label: "Allow Negative Stock Transfer", type: "toggle", default: false },
    { key: "allow_stock_adjustment",   label: "Allow Manual Stock Adjustment", type: "toggle", default: false },
    { key: "show_stock_value",         label: "Show Stock Value",          type: "toggle", default: true },
    { key: "show_purchase_cost_stock", label: "Show Purchase Cost in Stock", type: "toggle", default: false },
  ]},
  { title: "Customer Permissions", fields: [
    { key: "cust_create",     label: "Create Customer",     type: "toggle", default: true },
    { key: "cust_edit",       label: "Edit Customer",       type: "toggle", default: true },
    { key: "cust_deactivate", label: "Deactivate Customer", type: "toggle", default: false },
  ]},
  { title: "Expense Permissions", fields: [
    { key: "allow_expense_entry",    label: "Allow Expense Entry",     type: "toggle", default: true },
    { key: "max_expense_per_day",    label: "Maximum Expense Per Day", type: "number", default: 0 },
    { key: "expense_approval_required", label: "Expense Approval Required", type: "toggle", default: true },
    { key: "expense_attachment_required", label: "Attachment Required",    type: "toggle", default: false },
  ]},
  { title: "Cash Deposit Permissions", fields: [
    { key: "allow_deposit_entry",       label: "Allow Cash Deposit Entry", type: "toggle", default: true },
    { key: "deposit_approval_required", label: "Deposit Approval Required", type: "toggle", default: true },
    { key: "deposit_attachment_optional", label: "Attachment Optional",     type: "toggle", default: true },
  ]},
  { title: "Target Settings", fields: [
    { key: "monthly_sales_target",  label: "Monthly Sales Target", type: "number", default: 0 },
    { key: "collection_target",     label: "Collection Target",    type: "number", default: 0 },
    { key: "customer_target",       label: "Customer Target",      type: "number", default: 0 },
    { key: "warning_threshold_pct", label: "Warning Threshold %",  type: "number", default: 50 },
  ]},
  { title: "Security Rules", fields: [
    { key: "sec_multi_device_login", label: "Allow Login From Multiple Devices", type: "toggle", default: false },
    { key: "sec_force_gps_sale",     label: "Force GPS During Sale",             type: "toggle", default: false },
    { key: "sec_require_customer_location", label: "Require Customer Location",  type: "toggle", default: false },
    { key: "sec_require_customer_signature", label: "Require Customer Signature", type: "toggle", default: false },
    { key: "sec_require_barcode_scan", label: "Require Product Scan (Barcode)",  type: "toggle", default: false },
    { key: "sec_allow_offline_sales",  label: "Allow Offline Sales",             type: "toggle", default: false },
  ]},
  { title: "Location Tracking", fields: [
    { key: "loc_enabled",           label: "Enable Location Tracking",      type: "toggle", default: true },
    { key: "loc_background",        label: "Enable Background Tracking",    type: "toggle", default: true },
    { key: "loc_interval_seconds",  label: "Auto Sync Interval (seconds)",  type: "number", default: 90 },
    { key: "loc_admin_can_track",   label: "Allow Admin Live Tracking",     type: "toggle", default: true },
    { key: "loc_show_last_seen",    label: "Show Last Seen",                type: "toggle", default: true },
    { key: "loc_history_days",      label: "Save Location History (days)",  type: "number", default: 90 },
  ]},
  { title: "Notification Settings", fields: [
    { key: "notify_low_stock",       label: "Notify Low Stock",        type: "toggle", default: true },
    { key: "notify_target_missed",   label: "Notify Target Missed",    type: "toggle", default: true },
    { key: "notify_large_discount",  label: "Notify Large Discount",   type: "toggle", default: true },
    { key: "notify_pending_deposit", label: "Notify Pending Deposit",  type: "toggle", default: true },
    { key: "notify_pending_expense", label: "Notify Pending Expense",  type: "toggle", default: true },
  ]},
];

function initialSettings(profile: any): Record<string, any> {
  const s = (profile?.salesman_settings ?? {}) as Record<string, any>;
  const merged: Record<string, any> = {};
  SETTINGS_GROUPS.forEach((g) => g.fields.forEach((f) => {
    merged[f.key] = s[f.key] !== undefined ? s[f.key] : f.default;
  }));
  // Bridge legacy columns → new keys so admins see the current live value.
  if (s.max_discount_pct === undefined && profile?.max_discount_pct != null) merged.max_discount_pct = Number(profile.max_discount_pct);
  if (s.allow_credit_sale === undefined && profile?.can_credit_sales != null) merged.allow_credit_sale = !!profile.can_credit_sales;
  if (s.cust_create === undefined && profile?.can_create_customers != null) merged.cust_create = !!profile.can_create_customers;
  if (s.active === undefined) merged.active = !profile?.is_disabled;
  return merged;
}

function SalesmanSettingsTab({ salesmanId, profile, onSaved }: { salesmanId: string; profile: any; onSaved: () => void }) {
  const [area, setArea] = useState(profile.assigned_area ?? "");
  const [values, setValues] = useState<Record<string, any>>(() => initialSettings(profile));
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState<Record<string, boolean>>({ General: true });
  const initial = useMemo(() => initialSettings(profile), [profile]);

  const setField = (k: string, v: any) => setValues((s) => ({ ...s, [k]: v }));

  const save = async () => {
    setSaving(true);
    try {
      // Persist to profiles + mirror the legacy columns so existing feature code keeps working.
      const { error } = await (supabase as any).from("profiles").update({
        assigned_area: area.trim() || null,
        salesman_settings: values,
        can_credit_sales: !!values.allow_credit_sale,
        can_create_customers: !!values.cust_create,
        max_discount_pct: Number(values.max_discount_pct) || 0,
      }).eq("id", salesmanId);
      if (error) throw error;

      // Audit — record every field that actually changed.
      const { data: sessionRes } = await supabase.auth.getUser();
      const changedBy = sessionRes?.user?.id;
      const rows = SETTINGS_GROUPS.flatMap((g) => g.fields)
        .filter((f) => JSON.stringify(initial[f.key]) !== JSON.stringify(values[f.key]))
        .map((f) => ({
          salesman_id: salesmanId,
          changed_by: changedBy,
          setting_key: f.key,
          old_value: initial[f.key] as any,
          new_value: values[f.key] as any,
        }));
      if (rows.length && changedBy) {
        await (supabase as any).from("salesman_settings_audit").insert(rows);
      }
      toast.success("Settings saved"); onSaved();
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
    finally { setSaving(false); }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4">
        <SectionHeader icon={MapPin} title="Assigned Area" />
        <Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Al Aziziyah, Makkah" />
      </Card>

      <SalesPermissionsSection salesmanId={salesmanId} profile={profile} onSaved={onSaved} />


      {SETTINGS_GROUPS.map((group) => {
        const isOpen = open[group.title] ?? false;
        return (
          <Card key={group.title} className="overflow-hidden">
            <button
              onClick={() => setOpen((s) => ({ ...s, [group.title]: !isOpen }))}
              className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-muted/30"
            >
              <span className="text-[13px] font-semibold">{group.title}</span>
              <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
            </button>
            {isOpen && (
              <div className="space-y-2 border-t border-border/50 px-4 py-3">
                {group.fields.map((f) => (
                  <div key={f.key} className="flex items-center justify-between gap-3 rounded-lg border border-border/40 bg-card/40 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{f.label}</p>
                      {f.hint && <p className="text-[11px] text-muted-foreground">{f.hint}</p>}
                    </div>
                    {f.type === "toggle" ? (
                      <Switch checked={!!values[f.key]} onCheckedChange={(v) => setField(f.key, v)} />
                    ) : (
                      <Input
                        type="number"
                        className="w-24"
                        value={String(values[f.key] ?? 0)}
                        onChange={(e) => setField(f.key, e.target.value === "" ? 0 : Number(e.target.value))}
                      />
                    )}
                  </div>
                ))}
              </div>
            )}
          </Card>
        );
      })}

      <div className="sticky bottom-2 z-10 flex justify-end">
        <Button onClick={save} disabled={saving} className="shadow-lg">
          {saving ? "Saving…" : "Save Settings"}
        </Button>
      </div>

      <SettingsAuditLog salesmanId={salesmanId} />
    </div>
  );
}

function SettingsAuditLog({ salesmanId }: { salesmanId: string }) {
  const { data = [] } = useQuery({
    queryKey: ["sm-settings-audit", salesmanId],
    queryFn: async () => {
      const { data } = await (supabase as any)
        .from("salesman_settings_audit")
        .select("id, setting_key, old_value, new_value, created_at, changed_by")
        .eq("salesman_id", salesmanId)
        .order("created_at", { ascending: false })
        .limit(50);
      return (data ?? []) as any[];
    },
  });

  const fmt = (v: any) => {
    if (v === null || v === undefined) return "—";
    if (typeof v === "boolean") return v ? "On" : "Off";
    return String(v);
  };

  return (
    <Card className="p-4">
      <SectionHeader icon={Activity} title={`Audit Log (${data.length})`} />
      {data.length === 0 ? (
        <p className="py-3 text-center text-xs text-muted-foreground">No changes recorded yet.</p>
      ) : (
        <div className="space-y-1.5">
          {data.map((r: any) => (
            <div key={r.id} className="rounded-lg border border-border/40 bg-card/40 px-3 py-2 text-[12px]">
              <div className="flex items-center justify-between">
                <span className="font-medium">{r.setting_key}</span>
                <span className="text-muted-foreground">{new Date(r.created_at).toLocaleString()}</span>
              </div>
              <div className="mt-0.5 text-muted-foreground">
                {fmt(r.old_value)} → <span className="text-foreground">{fmt(r.new_value)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ================================================================
// Account Settings tab
// ================================================================

function AccountTab({ salesmanId, profile, onResetPwd, onToggle, onDelete }: { salesmanId: string; profile: any; onResetPwd: () => void; onToggle: () => void; onDelete: () => void }) {
  const [allowDelete, setAllowDelete] = useState(!!profile?.salesman_settings?.allow_delete_account);
  const [busy, setBusy] = useState(false);

  const savePermission = async (v: boolean) => {
    setAllowDelete(v);
    try {
      const next = { ...(profile.salesman_settings ?? {}), allow_delete_account: v };
      await (supabase as any).from("profiles").update({ salesman_settings: next }).eq("id", salesmanId);
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
  };

  const forceLogout = async () => {
    setBusy(true);
    try {
      // Bump a token that the salesman client checks on load / focus.
      const next = { ...(profile.salesman_settings ?? {}), force_logout_at: new Date().toISOString() };
      const { error } = await (supabase as any).from("profiles").update({ salesman_settings: next }).eq("id", salesmanId);
      if (error) throw error;
      toast.success("Force logout signal sent");
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
    finally { setBusy(false); }
  };

  return (
    <div className="space-y-3">
      <Card className="p-4 space-y-2">
        <SectionHeader icon={KeyRound} title="Profile Information" />
        <InfoRow k="Full name" v={profile.full_name || "—"} />
        <InfoRow k="Username" v={profile.username || "—"} />
        <InfoRow k="Mobile" v={profile.mobile || "—"} />
        <InfoRow k="Email" v={profile.email && !profile.email.endsWith("@users.local") ? profile.email : "—"} />
        <InfoRow k="Employee ID" v={profile.employee_id || "—"} />
        <InfoRow k="Account created" v={profile.created_at ? new Date(profile.created_at).toLocaleString() : "—"} />
        <InfoRow k="Status" v={profile.is_disabled ? "Inactive" : "Active"} />
      </Card>

      <Card className="p-4 space-y-2">
        <SectionHeader icon={ShieldAlert} title="Account Controls" />
        <Button variant="outline" className="w-full justify-start gap-2" onClick={onResetPwd}>
          <KeyRound className="h-4 w-4" /> Reset Password
        </Button>
        <Button variant="outline" className="w-full justify-start gap-2" onClick={onToggle}>
          {profile.is_disabled
            ? <><CheckCircle2 className="h-4 w-4" />Activate Account</>
            : <><Ban className="h-4 w-4" />Deactivate Account</>}
        </Button>
        <Button variant="outline" className="w-full justify-start gap-2" onClick={forceLogout} disabled={busy}>
          <XCircle className="h-4 w-4" /> Force Logout
        </Button>

        <div className="mt-2 flex items-center justify-between gap-3 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
          <div>
            <p className="text-sm font-medium">Delete Account (Permission)</p>
            <p className="text-[11px] text-muted-foreground">Allow permanent deletion of this account</p>
          </div>
          <Switch checked={allowDelete} onCheckedChange={savePermission} />
        </div>

        <Button
          variant="outline"
          className="w-full justify-start gap-2 text-destructive hover:text-destructive"
          onClick={onDelete}
          disabled={!allowDelete}
        >
          <Trash2 className="h-4 w-4" /> Delete Account
        </Button>
      </Card>
    </div>
  );
}


function InfoRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 py-1.5 last:border-0">
      <span className="text-[12px] text-muted-foreground">{k}</span>
      <span className="text-sm font-medium">{v}</span>
    </div>
  );
}

// ================================================================
// Edit Profile dialog
// ================================================================

function EditProfileDialog({ profile, onClose, onSaved }: { profile: any; onClose: () => void; onSaved: () => void }) {
  const [fullName, setFullName] = useState(profile.full_name ?? "");
  const [mobile, setMobile] = useState(profile.mobile ?? "");
  const [empId, setEmpId] = useState(profile.employee_id ?? "");
  const [area, setArea] = useState(profile.assigned_area ?? "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const { error } = await supabase.from("profiles").update({
        full_name: fullName.trim() || null,
        mobile: mobile.trim() || null,
        employee_id: empId.trim() || null,
        assigned_area: area.trim() || null,
      }).eq("id", profile.id);
      if (error) throw error;
      toast.success("Profile updated"); onSaved();
    } catch (e: any) { toast.error(e?.message ?? "Failed"); }
    finally { setSaving(false); }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>Edit Profile</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1"><Label className="text-[12px]">Full Name</Label>
            <Input value={fullName} onChange={(e) => setFullName(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1"><Label className="text-[12px]">Employee ID</Label>
              <Input value={empId} onChange={(e) => setEmpId(e.target.value)} /></div>
            <div className="space-y-1"><Label className="text-[12px]">Mobile</Label>
              <Input value={mobile} onChange={(e) => setMobile(e.target.value)} /></div>
          </div>
          <div className="space-y-1"><Label className="text-[12px]">Area</Label>
            <Input value={area} onChange={(e) => setArea(e.target.value)} /></div>
        </div>
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ================================================================
// Shared helpers
// ================================================================

function SectionHeader({ icon: Icon, title }: { icon: any; title: string }) {
  return (
    <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      <Icon className="h-3 w-3" />{title}
    </div>
  );
}

function EmptyRow({ label, small }: { label: string; small?: boolean }) {
  return (
    <div className={cn(
      "rounded-lg border border-dashed border-border/60 text-center text-muted-foreground",
      small ? "px-3 py-2 text-[11px]" : "px-3 py-4 text-[12px]",
    )}>{label}</div>
  );
}

function ProgressRow({ label, achieved, target, pct }: { label: string; achieved: number; target: number; pct: number }) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[12px]">
        <span className="font-medium">{label}</span>
        <span className="text-muted-foreground">
          <SARAmount value={achieved} size="sm" /> / <SARAmount value={target} size="sm" />
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-muted">
        <div
          className={cn(
            "h-full rounded-full transition-all",
            pct >= 80 ? "bg-emerald-500" : pct >= 50 ? "bg-sky-500" : pct >= 25 ? "bg-amber-500" : "bg-rose-500",
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  );
}

function StatusBadge({ status }: { status: "pending" | "approved" | "rejected" }) {
  const map = {
    pending: { label: "Pending", cls: "border-amber-500/40 text-amber-600 dark:text-amber-400", Icon: Clock },
    approved: { label: "Approved", cls: "border-emerald-500/40 text-emerald-600 dark:text-emerald-400", Icon: CheckCircle2 },
    rejected: { label: "Rejected", cls: "border-rose-500/40 text-rose-600 dark:text-rose-400", Icon: XCircle },
  } as const;
  const it = map[status];
  const Icon = it.Icon;
  return <Badge variant="outline" className={cn("h-5 gap-1 text-[10px]", it.cls)}><Icon className="h-3 w-3" />{it.label}</Badge>;
}

// ================================================================
// Activity timeline (shared between Overview and other tabs)
// ================================================================

function ActivityTimeline({ salesmanId, limit = 40 }: { salesmanId: string; limit?: number }) {
  const range = useRange();
  const { data = [], isLoading } = useQuery({
    queryKey: ["sm-activity", salesmanId, range.from, range.to],
    queryFn: async () => {
      const [sales, colls, exps, deps, moves] = await Promise.all([
        supabase.from("shop_sales").select("id, invoice_number, total_amount, created_at, customer:parties!customer_id(name)").eq("created_by", salesmanId).eq("is_deleted", false).gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(15),
        supabase.from("pos_payments").select("id, amount, created_at, customer:parties!customer_id(name)").eq("created_by", salesmanId).eq("kind", "payment_in").gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(15),
        supabase.from("salesman_expenses").select("id, amount, status, description, created_at, category").eq("salesman_id", salesmanId).gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(15),
        supabase.from("salesman_cash_deposits").select("id, amount, status, created_at").eq("salesman_id", salesmanId).gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(15),
        supabase.from("salesman_stock_movements").select("id, movement_type, quantity, created_at, product:shop_products(name)").eq("salesman_id", salesmanId).gte("created_at", range.from).lte("created_at", range.to).order("created_at", { ascending: false }).limit(15),
      ]);
      const items: any[] = [];
      for (const r of (sales.data ?? []) as any[]) items.push({ id: `s-${r.id}`, icon: TrendingUp, tone: "emerald", label: "Sale created", detail: `#${r.invoice_number ?? ""} · ${r.customer?.name ?? "—"}`, amount: Number(r.total_amount ?? 0), at: r.created_at });
      for (const r of (colls.data ?? []) as any[]) items.push({ id: `c-${r.id}`, icon: Wallet, tone: "violet", label: "Collection received", detail: r.customer?.name ?? "—", amount: Number(r.amount ?? 0), at: r.created_at });
      for (const r of (exps.data ?? []) as any[]) items.push({ id: `e-${r.id}`, icon: Receipt, tone: r.status === "approved" ? "emerald" : r.status === "rejected" ? "rose" : "amber", label: `Expense ${r.status}`, detail: r.category || r.description || "—", amount: Number(r.amount ?? 0), at: r.created_at });
      for (const r of (deps.data ?? []) as any[]) items.push({ id: `d-${r.id}`, icon: Send, tone: r.status === "approved" ? "emerald" : r.status === "rejected" ? "rose" : "amber", label: `Deposit ${r.status}`, amount: Number(r.amount ?? 0), at: r.created_at });
      for (const r of (moves.data ?? []) as any[]) items.push({ id: `m-${r.id}`, icon: Package, tone: "sky", label: r.movement_type === "returned" ? "Stock returned" : "Stock movement", detail: `${r.product?.name ?? "—"} · Qty ${Number(r.quantity ?? 0)}`, at: r.created_at });
      items.sort((a, b) => (a.at < b.at ? 1 : -1));
      return items.slice(0, limit);
    },
  });

  const toneMap: Record<string, string> = {
    emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
    amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
    rose: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
    sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  };

  if (isLoading) return <p className="py-4 text-center text-xs text-muted-foreground">Loading activity…</p>;
  if (data.length === 0) return <EmptyRow label="No activity in this period" />;

  return (
    <div className="relative space-y-2 ps-6">
      <div className="absolute inset-y-1 start-[10px] w-px bg-border" />
      {data.map((a: any) => {
        const Icon = a.icon;
        return (
          <div key={a.id} className="relative">
            <div className={cn("absolute -start-6 top-2 flex h-5 w-5 items-center justify-center rounded-full ring-2 ring-background", toneMap[a.tone])}>
              <Icon className="h-2.5 w-2.5" />
            </div>
            <div className="flex items-start justify-between gap-2 rounded-lg border border-border/50 bg-card/40 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium">{a.label}</p>
                {a.detail && <p className="truncate text-[11px] text-muted-foreground">{a.detail}</p>}
                <p className="mt-0.5 text-[10.5px] text-muted-foreground/70">{new Date(a.at).toLocaleString()}</p>
              </div>
              {a.amount != null && <SARAmount value={a.amount} size="sm" />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ================================================================
// Notifications tab — per-salesman inbox + admin dashboard
// ================================================================

const NOTIF_TYPE_META: Record<string, { label: string; icon: any }> = {
  announcement: { label: "Announcement", icon: Megaphone },
  notice:       { label: "Notice",       icon: AlertTriangle },
  target:       { label: "Target",       icon: Target },
  stock:        { label: "Stock",        icon: Package },
  cash:         { label: "Cash",         icon: HandCoins },
  route:        { label: "Route",        icon: MapPin },
  visit:        { label: "Visit",        icon: StoreIcon },
  message:      { label: "Message",      icon: FileText },
  congrats:     { label: "Congrats",     icon: Sparkles },
  emergency:    { label: "Emergency",    icon: Siren },
  info:         { label: "Info",         icon: Bell },
};

const NOTIF_PRIORITY_TONE: Record<string, string> = {
  low:      "bg-slate-500/15 text-slate-600 border-slate-500/30",
  normal:   "bg-sky-500/15 text-sky-600 border-sky-500/30",
  high:     "bg-orange-500/15 text-orange-600 border-orange-500/30",
  critical: "bg-rose-500/15 text-rose-600 border-rose-500/30",
};

function NotificationsTab({ salesmanId }: { salesmanId: string }) {
  const range = useRange();
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const [priorityFilter, setPriorityFilter] = useState<string>("all");
  const [readFilter, setReadFilter] = useState<"all" | "read" | "unread">("all");
  const [preview, setPreview] = useState<any | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["salesman-notifications-admin", salesmanId, range.from, range.to],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salesman_notifications")
        .select("*")
        .eq("user_id", salesmanId)
        .gte("created_at", range.from)
        .lte("created_at", range.to)
        .order("created_at", { ascending: false })
        .limit(500);
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  // Realtime refresh
  useEffect(() => {
    const ch = supabase
      .channel(`notif-admin-${salesmanId}`)
      .on("postgres_changes",
        { event: "*", schema: "public", table: "salesman_notifications", filter: `user_id=eq.${salesmanId}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-notifications-admin", salesmanId] })
      )
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [salesmanId, qc]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((n) => {
      if (priorityFilter !== "all" && n.priority !== priorityFilter) return false;
      if (readFilter === "read" && !n.is_read) return false;
      if (readFilter === "unread" && n.is_read) return false;
      if (needle) {
        const hay = `${n.title ?? ""} ${n.message ?? ""} ${n.type ?? ""}`.toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });
  }, [rows, q, priorityFilter, readFilter]);

  // Stats — sent today / read / unread / scheduled (across full inbox in range)
  const todayISO = new Date().toISOString().slice(0, 10);
  const stats = useMemo(() => {
    const sentToday = rows.filter((n) => (n.created_at ?? "").slice(0, 10) === todayISO && n.status !== "scheduled").length;
    const read = rows.filter((n) => n.is_read).length;
    const unread = rows.filter((n) => !n.is_read && n.status !== "scheduled").length;
    const scheduled = rows.filter((n) => n.status === "scheduled").length;
    return { sentToday, read, unread, scheduled };
  }, [rows, todayISO]);

  const del = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("salesman_notifications").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deleted");
      qc.invalidateQueries({ queryKey: ["salesman-notifications-admin", salesmanId] });
    },
  });

  return (
    <div className="space-y-3">
      {/* Summary cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCardMini icon={Send} tone="bg-primary/15 text-primary" label="Sent Today" value={stats.sentToday} />
        <StatCardMini icon={CheckCheck} tone="bg-emerald-500/15 text-emerald-600" label="Read" value={stats.read} />
        <StatCardMini icon={Inbox} tone="bg-amber-500/15 text-amber-600" label="Unread" value={stats.unread} />
        <StatCardMini icon={CalendarIcon} tone="bg-violet-500/15 text-violet-600" label="Scheduled" value={stats.scheduled} />
      </div>

      {/* Send button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold">
          <Bell className="h-4 w-4 text-primary" /> Inbox — {range.label}
        </div>
        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="outline">
            <Link to="/salesman-management/notifications/templates">
              <FileText className="mr-1.5 h-3.5 w-3.5" /> Templates
            </Link>
          </Button>
          <Button asChild size="sm">
            <Link to="/salesman-management/notifications/compose" search={{ to: salesmanId }}>
              <Plus className="mr-1.5 h-3.5 w-3.5" /> Send Notification
            </Link>
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="p-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search title / message…"
            className="h-8 max-w-xs text-xs"
          />
          <Select value={priorityFilter} onValueChange={setPriorityFilter}>
            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All priorities</SelectItem>
              <SelectItem value="low">Low</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="high">High</SelectItem>
              <SelectItem value="critical">Critical</SelectItem>
            </SelectContent>
          </Select>
          <Select value={readFilter} onValueChange={(v) => setReadFilter(v as any)}>
            <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="unread">Unread</SelectItem>
              <SelectItem value="read">Read</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </Card>

      {/* List */}
      <div className="space-y-2">
        {isLoading && <Card className="p-6 text-center text-xs text-muted-foreground">Loading…</Card>}
        {!isLoading && filtered.length === 0 && (
          <Card className="flex flex-col items-center gap-2 border-dashed p-8 text-center">
            <Inbox className="h-8 w-8 text-muted-foreground" />
            <p className="text-sm font-semibold">No notifications</p>
            <p className="text-xs text-muted-foreground">Try changing filters or send one.</p>
          </Card>
        )}
        {filtered.map((n) => {
          const meta = NOTIF_TYPE_META[n.type] ?? NOTIF_TYPE_META.info;
          const Icon = meta.icon;
          const tone = NOTIF_PRIORITY_TONE[n.priority] ?? NOTIF_PRIORITY_TONE.normal;
          return (
            <Card
              key={n.id}
              className={cn("cursor-pointer p-3 transition hover:bg-muted/40", !n.is_read && "border-primary/40 bg-primary/[0.04]")}
              onClick={() => setPreview(n)}
            >
              <div className="flex items-start gap-3">
                <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", tone)}>
                  <Icon className="h-4 w-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className={cn("truncate text-sm", !n.is_read ? "font-semibold" : "font-medium")}>{n.title}</p>
                    <Badge variant="outline" className={cn("h-4 px-1.5 text-[9px] uppercase", tone)}>{n.priority}</Badge>
                    <Badge variant="outline" className="h-4 px-1.5 text-[9px]">{meta.label}</Badge>
                    {n.status === "scheduled" && (
                      <Badge className="h-4 bg-violet-600 px-1.5 text-[9px] text-white">Scheduled</Badge>
                    )}
                    {n.ack_required && (
                      <Badge className={cn("h-4 px-1.5 text-[9px]", n.ack_at ? "bg-emerald-600 text-white" : "bg-amber-600 text-white")}>
                        {n.ack_at ? "Acknowledged" : "Ack needed"}
                      </Badge>
                    )}
                    {n.attachment_url && <Paperclip className="h-3 w-3 text-muted-foreground" />}
                  </div>
                  {n.message && <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">{n.message}</p>}
                  <div className="mt-1 flex flex-wrap items-center gap-3 text-[10.5px] text-muted-foreground">
                    <span>{new Date(n.scheduled_at ?? n.created_at).toLocaleString()}</span>
                    {n.is_read
                      ? <span className="text-emerald-600">Read {n.read_at ? new Date(n.read_at).toLocaleString() : ""}</span>
                      : <span className="text-amber-600">Unread</span>}
                  </div>
                </div>
                <Button
                  size="icon" variant="ghost" className="h-7 w-7 shrink-0"
                  onClick={(e) => { e.stopPropagation(); del.mutate(n.id); }}
                >
                  <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                </Button>
              </div>
            </Card>
          );
        })}
      </div>

      {/* Preview dialog */}
      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          {preview && (
            <>
              <DialogHeader>
                <DialogTitle className="text-left">{preview.title}</DialogTitle>
                <DialogDescription className="text-left">
                  {new Date(preview.scheduled_at ?? preview.created_at).toLocaleString()}
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1.5">
                  <Badge className={NOTIF_PRIORITY_TONE[preview.priority] ?? NOTIF_PRIORITY_TONE.normal}>
                    {preview.priority}
                  </Badge>
                  <Badge variant="outline">{(NOTIF_TYPE_META[preview.type] ?? NOTIF_TYPE_META.info).label}</Badge>
                  <Badge variant={preview.is_read ? "secondary" : "default"}>
                    {preview.is_read ? "Read" : "Unread"}
                  </Badge>
                  {preview.ack_required && (
                    <Badge className={preview.ack_at ? "bg-emerald-600 text-white" : "bg-amber-600 text-white"}>
                      {preview.ack_at ? "Acknowledged" : "Ack required"}
                    </Badge>
                  )}
                </div>
                {preview.message && <p className="whitespace-pre-wrap text-sm">{preview.message}</p>}
                {preview.attachment_url && (
                  <a href={preview.attachment_url} target="_blank" rel="noreferrer"
                    className="flex items-center gap-2 rounded-lg border border-border/60 bg-muted/30 p-2 text-xs hover:bg-muted/50">
                    <Paperclip className="h-3.5 w-3.5" />
                    <span className="truncate">{preview.attachment_name ?? "Attachment"}</span>
                    <Eye className="ml-auto h-3.5 w-3.5" />
                  </a>
                )}
                <div className="rounded-lg bg-muted/40 p-2 text-[11px] text-muted-foreground">
                  {preview.read_at && <div>📖 Read: {new Date(preview.read_at).toLocaleString()}</div>}
                  {preview.ack_at && <div>✅ Acknowledged: {new Date(preview.ack_at).toLocaleString()}</div>}
                  {preview.delivered_at && <div>📬 Delivered: {new Date(preview.delivered_at).toLocaleString()}</div>}
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function StatCardMini({ icon: Icon, tone, label, value }: { icon: any; tone: string; label: string; value: number | string }) {
  return (
    <Card className="p-2.5">
      <div className="flex items-center gap-2">
        <div className={cn("flex h-8 w-8 items-center justify-center rounded-lg", tone)}>
          <Icon className="h-4 w-4" />
        </div>
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-muted-foreground">{label}</div>
          <div className="text-lg font-bold leading-tight">{value}</div>
        </div>
      </div>
    </Card>
  );
}

// ================================================================
// Sales Permissions — auto-save section for the new 33 permissions
// ================================================================
function SalesPermissionsSection({
  salesmanId, profile, onSaved,
}: { salesmanId: string; profile: any; onSaved: () => void }) {
  const qc = useQueryClient();
  const initial: Record<string, any> = useMemo(() => {
    const s = (profile?.salesman_settings ?? {}) as Record<string, any>;
    const merged: Record<string, any> = {};
    SALES_PERMISSION_GROUPS.forEach((g) => g.fields.forEach((f) => {
      merged[f.key] = s[f.key] !== undefined ? s[f.key] : f.default;
    }));
    return merged;
  }, [profile]);

  const [values, setValues] = useState<Record<string, any>>(initial);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({ Pricing: true });

  useEffect(() => { setValues(initial); }, [initial]);

  async function persist(key: string, next: any) {
    setSavingKey(key);
    const prev = values[key];
    setValues((s) => ({ ...s, [key]: next }));
    try {
      const currentSettings = (profile?.salesman_settings ?? {}) as Record<string, any>;
      const merged = { ...currentSettings, ...values, [key]: next };
      const { error } = await (supabase as any).from("profiles")
        .update({ salesman_settings: merged }).eq("id", salesmanId);
      if (error) throw error;

      const { data: sessionRes } = await supabase.auth.getUser();
      const changedBy = sessionRes?.user?.id;
      if (changedBy && JSON.stringify(prev) !== JSON.stringify(next)) {
        await (supabase as any).from("salesman_settings_audit").insert([{
          salesman_id: salesmanId, changed_by: changedBy,
          setting_key: key, old_value: prev, new_value: next,
        }]);
      }
      qc.invalidateQueries({ queryKey: ["salesman-permissions", salesmanId] });
      onSaved();
    } catch (e: any) {
      setValues((s) => ({ ...s, [key]: prev }));
      toast.error(e?.message ?? "Failed to save");
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <Card className="overflow-hidden border-primary/30">
      <div className="border-b border-border/50 bg-primary/5 px-4 py-3">
        <p className="text-[13px] font-semibold">Sales Permissions</p>
        <p className="text-[11px] text-muted-foreground">
          Changes save automatically and apply immediately to the salesman.
        </p>
      </div>
      <div className="space-y-2 p-3">
        {SALES_PERMISSION_GROUPS.map((group) => {
          const isOpen = open[group.title] ?? false;
          return (
            <div key={group.title} className="overflow-hidden rounded-lg border border-border/50">
              <button
                onClick={() => setOpen((s) => ({ ...s, [group.title]: !isOpen }))}
                className="flex w-full items-center justify-between px-3 py-2 text-left hover:bg-muted/30"
              >
                <span className="text-[12.5px] font-semibold">{group.title}</span>
                <ChevronRight className={cn("h-4 w-4 transition-transform", isOpen && "rotate-90")} />
              </button>
              {isOpen && (
                <div className="space-y-2 border-t border-border/50 bg-card/40 px-3 py-2">
                  {group.fields.map((f) => (
                    <div key={f.key} className="flex items-center justify-between gap-3 rounded-md border border-border/40 bg-background/40 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{f.label}</p>
                        {f.hint && <p className="text-[11px] text-muted-foreground">{f.hint}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        {savingKey === f.key && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                        {f.type === "toggle" ? (
                          <Switch
                            checked={!!values[f.key]}
                            disabled={savingKey === f.key}
                            onCheckedChange={(v) => persist(f.key, v)}
                          />
                        ) : (
                          <Input
                            type="number"
                            className="w-24"
                            value={String(values[f.key] ?? 0)}
                            disabled={savingKey === f.key}
                            onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value === "" ? 0 : Number(e.target.value) }))}
                            onBlur={(e) => {
                              const v = e.target.value === "" ? 0 : Number(e.target.value);
                              if (v !== initial[f.key]) void persist(f.key, v);
                            }}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </Card>
  );
}

/* ================================================================
   Personal Business tab (admin view — read-only monitoring)
   ================================================================ */
function PersonalBusinessTab({ salesmanId }: { salesmanId: string }) {

  const { data: products = [], isLoading: pLoading } = usePersonalProducts(salesmanId);
  const { data: lines = [], isLoading: lLoading } = usePersonalSaleLines(salesmanId);
  const stats = usePersonalStats(salesmanId);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Card className="p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Products</p><p className="mt-1 text-lg font-semibold tabular-nums">{stats.totalProducts}</p></Card>
        <Card className="p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Stock Qty</p><p className="mt-1 text-lg font-semibold tabular-nums">{stats.currentStockQty}</p></Card>
        <Card className="p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Sales</p><p className="mt-1 text-lg font-semibold tabular-nums">{SAR_WHOLE(stats.totalSales)}</p></Card>
        <Card className="p-3"><p className="text-[11px] uppercase tracking-wide text-muted-foreground">Profit</p><p className="mt-1 text-lg font-semibold tabular-nums text-emerald-600">{SAR_WHOLE(stats.totalProfit)}</p></Card>
      </div>

      <Card className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">Personal Products</p>
          <Badge variant="outline" className="border-violet-500/30 bg-violet-500/10 text-[10px] text-violet-600 dark:text-violet-300">Isolated</Badge>
        </div>
        {pLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : products.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No personal products yet.</p>
        ) : (
          <div className="divide-y divide-border/60">
            {products.map((p) => (
              <div key={p.id} className="flex items-center gap-3 py-2">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                  {p.image_url ? <img src={p.image_url} alt="" className="h-full w-full object-cover" /> : <Package className="h-4 w-4 text-muted-foreground" />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="text-[11px] text-muted-foreground tabular-nums">
                    Stock {p.current_stock} · Buy {SAR_WHOLE(p.purchase_price)} · Sell {SAR_WHOLE(p.selling_price)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card className="p-3">
        <p className="mb-2 text-sm font-semibold">Recent Personal Sales</p>
        {lLoading ? (
          <p className="text-xs text-muted-foreground">Loading…</p>
        ) : lines.length === 0 ? (
          <p className="py-6 text-center text-xs text-muted-foreground">No sales yet.</p>
        ) : (
          <div className="divide-y divide-border/60">
            {lines.slice(0, 40).map((l) => (
              <div key={l.id} className="flex items-center justify-between gap-2 py-2 text-xs">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">{l.name}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    Qty {l.qty} · {new Date(l.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="text-right tabular-nums">
                  <p className="font-semibold">{SAR_WHOLE(l.revenue)}</p>
                  <p className="text-[10.5px] text-emerald-600">+{SAR_WHOLE(l.profit)}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
