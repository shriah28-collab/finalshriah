import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  UserPlus, Search, ShieldAlert, MapPin, Truck, Phone, Package, TrendingUp,
  Wallet, AlertCircle, Banknote, ChevronRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { SalesmanStockRequestSection } from "@/components/salesman/stock-request-settings";
import { ModuleSettingsSheet } from "@/components/module-settings-sheet";
import { Settings2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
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
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { SARAmount } from "@/components/sar-amount";
import { cn } from "@/lib/utils";
import { sortShops } from "@/lib/shop-order";
import {
  listManagedUsers, createManagedUser, updateManagedUser,
  setManagedUserDisabled, resetManagedUserPassword, deleteManagedUser,
} from "@/lib/user-management.functions";

export const Route = createFileRoute("/_app/salesman-management/")({
  component: SalesmanManagementListPage,
  head: () => ({ meta: [
    { title: "Salesman Management — Shriah ERP" },
    { name: "description", content: "Manage salesmen, stock requests, customers and performance." },
    { property: "og:title", content: "Salesman Management — Shriah ERP" },
    { property: "og:description", content: "Salesmen, stock requests, customers and performance." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
});

// ---------- Types ----------

type Shop = { id: string; name: string };

type Salesman = {
  id: string;
  email: string;
  full_name: string;
  is_disabled: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  shop_ids: string[];
  username?: string | null;
  mobile?: string | null;
  employee_id?: string | null;
  assigned_area?: string | null;
  avatar_url?: string | null;
};

type SalesmanKpis = {
  stockValue: number;
  todaySales: number;
  todayCollection: number;
  pendingDue: number;
  cashInHand: number;
};

// ---------- Page ----------

function SalesmanManagementListPage() {
  const access = useUserAccess();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const listFn = useServerFn(listManagedUsers);
  const disableFn = useServerFn(setManagedUserDisabled);

  const { data: mgd, isLoading, refetch } = useQuery({
    queryKey: ["salesman-mgmt-users"],
    enabled: access.isAdmin,
    queryFn: () => listFn(),
  });

  const { data: profileMap = {} } = useQuery<Record<string, any>>({
    queryKey: ["salesman-mgmt-profiles"],
    enabled: access.isAdmin,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id,username,mobile,employee_id,assigned_area,avatar_url");
      const m: Record<string, any> = {};
      for (const p of data ?? []) m[(p as any).id] = p;
      return m;
    },
  });

  const { data: shops = [] } = useQuery<Shop[]>({
    queryKey: ["shops-for-salesman-mgmt"],
    queryFn: async () => {
      const r = await supabase.from("shops").select("id,name").eq("is_deleted", false);
      return sortShops((r.data ?? []) as any[]) as Shop[];
    },
  });

  const salesmen: Salesman[] = useMemo(() => {
    const all = (mgd?.users ?? []) as any[];
    return all
      .filter((u) => Array.isArray(u.roles) && u.roles.includes("salesman"))
      .map((u) => {
        const p = profileMap[u.id] ?? {};
        return {
          ...u,
          username: p.username ?? null,
          mobile: p.mobile ?? null,
          employee_id: p.employee_id ?? null,
          assigned_area: p.assigned_area ?? null,
          avatar_url: p.avatar_url ?? null,
        } as Salesman;
      });
  }, [mgd, profileMap]);

  // Batched KPI query for all salesmen (efficient for 2-10 salesmen).
  const salesmenIds = salesmen.map((s) => s.id).sort().join(",");
  const { data: kpiMap = {} } = useQuery<Record<string, SalesmanKpis>>({
    queryKey: ["salesman-mgmt-kpis", salesmenIds],
    enabled: access.isAdmin && salesmen.length > 0,
    staleTime: 60_000,
    queryFn: async () => {
      const ids = salesmen.map((s) => s.id);
      const todayISO = new Date(new Date().setHours(0, 0, 0, 0)).toISOString();

      const [stockRes, salesRes, collRes, assignRes, collAllRes, depAllRes] = await Promise.all([
        supabase.from("salesman_stock").select("salesman_id,quantity,product_id").in("salesman_id", ids),
        supabase.from("shop_sales").select("created_by,total_amount").in("created_by", ids).gte("created_at", todayISO).eq("is_deleted", false),
        supabase.from("pos_payments").select("created_by,amount,kind").in("created_by", ids).eq("kind", "payment_in").gte("created_at", todayISO),
        supabase.from("salesman_customer_assignments").select("salesman_id,party_id").in("salesman_id", ids),
        supabase.from("pos_payments").select("created_by,amount,kind").in("created_by", ids).eq("kind", "payment_in"),
        supabase.from("salesman_cash_deposits").select("salesman_id,amount,status").in("salesman_id", ids).eq("status", "approved"),
      ]);

      // Product prices for stock valuation.
      const productIds = Array.from(new Set(((stockRes.data ?? []) as any[]).map((r) => r.product_id)));
      const priceMap: Record<string, number> = {};
      if (productIds.length) {
        const { data: prods } = await supabase
          .from("shop_products_safe")
          .select("id,price,purchase_price")
          .in("id", productIds);
        for (const p of (prods ?? []) as any[]) {
          priceMap[p.id] = Number(p.price ?? p.purchase_price ?? 0);
        }
      }

      // Party -> salesman map for due allocation.
      const partyToSalesman: Record<string, string> = {};
      for (const a of ((assignRes.data ?? []) as any[])) {
        partyToSalesman[a.party_id] = a.salesman_id;
      }

      // Pending dues.
      const partyIds = Object.keys(partyToSalesman);
      const dueBySalesman: Record<string, number> = {};
      if (partyIds.length) {
        const [salesAll, paysAll] = await Promise.all([
          supabase.from("shop_sales").select("customer_id,due_amount,status").in("customer_id", partyIds).eq("is_deleted", false),
          supabase.from("pos_payments").select("customer_id,amount,kind").in("customer_id", partyIds).eq("kind", "payment_in"),
        ]);
        const partyDue: Record<string, number> = {};
        for (const s of (salesAll.data ?? []) as any[]) {
          if (s.status === "cancelled") continue;
          partyDue[s.customer_id] = (partyDue[s.customer_id] ?? 0) + Number(s.due_amount ?? 0);
        }
        for (const p of (paysAll.data ?? []) as any[]) {
          partyDue[p.customer_id] = (partyDue[p.customer_id] ?? 0) - Number(p.amount ?? 0);
        }
        for (const [pid, sid] of Object.entries(partyToSalesman)) {
          dueBySalesman[sid] = (dueBySalesman[sid] ?? 0) + Math.max(0, partyDue[pid] ?? 0);
        }
      }

      const map: Record<string, SalesmanKpis> = {};
      for (const id of ids) {
        map[id] = { stockValue: 0, todaySales: 0, todayCollection: 0, pendingDue: dueBySalesman[id] ?? 0, cashInHand: 0 };
      }
      for (const r of (stockRes.data ?? []) as any[]) {
        const k = map[r.salesman_id]; if (!k) continue;
        k.stockValue += Number(r.quantity ?? 0) * (priceMap[r.product_id] ?? 0);
      }
      for (const r of (salesRes.data ?? []) as any[]) {
        const k = map[r.created_by]; if (!k) continue;
        k.todaySales += Number(r.total_amount ?? 0);
      }
      for (const r of (collRes.data ?? []) as any[]) {
        const k = map[r.created_by]; if (!k) continue;
        k.todayCollection += Number(r.amount ?? 0);
      }
      // Cash in hand = lifetime collections - approved deposits per salesman.
      const collSum: Record<string, number> = {};
      for (const r of (collAllRes.data ?? []) as any[]) {
        collSum[r.created_by] = (collSum[r.created_by] ?? 0) + Number(r.amount ?? 0);
      }
      const depSum: Record<string, number> = {};
      for (const r of (depAllRes.data ?? []) as any[]) {
        depSum[r.salesman_id] = (depSum[r.salesman_id] ?? 0) + Number(r.amount ?? 0);
      }
      for (const id of ids) {
        map[id].cashInHand = Math.max(0, (collSum[id] ?? 0) - (depSum[id] ?? 0));
      }
      return map;
    },
  });

  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");
  const [createOpen, setCreateOpen] = useState(false);
  const [editing, setEditing] = useState<Salesman | null>(null);
  const [pwdFor, setPwdFor] = useState<Salesman | null>(null);
  const [deleting, setDeleting] = useState<Salesman | null>(null);

  const filtered = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return salesmen
      .filter((s) =>
        statusFilter === "all" ? true : statusFilter === "active" ? !s.is_disabled : s.is_disabled,
      )
      .filter(
        (s) =>
          !qq ||
          s.full_name.toLowerCase().includes(qq) ||
          (s.username ?? "").toLowerCase().includes(qq) ||
          (s.employee_id ?? "").toLowerCase().includes(qq) ||
          (s.mobile ?? "").toLowerCase().includes(qq) ||
          (s.assigned_area ?? "").toLowerCase().includes(qq),
      );
  }, [salesmen, q, statusFilter]);

  // Keep the directory available even with one salesman: global stock-request
  // configuration must not depend on the number of salesman accounts.

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["salesman-mgmt-users"] });
    qc.invalidateQueries({ queryKey: ["salesman-mgmt-profiles"] });
    qc.invalidateQueries({ queryKey: ["salesman-mgmt-kpis"] });
    refetch();
  };

  if (access.loading) return <p className="px-1 py-6 text-sm text-muted-foreground">Loading…</p>;
  if (!access.isAdmin) {
    return (
      <div className="mx-auto max-w-md px-4 py-16 text-center">
        <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <h1 className="font-display text-xl font-semibold">Access Restricted</h1>
        <p className="mt-1 text-sm text-muted-foreground">Only admins can manage salesmen.</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-5xl animate-in fade-in-0 duration-300">
      <ModuleSettingsSheet open={settingsOpen} onOpenChange={setSettingsOpen} title="Salesman Stock Request settings"><SalesmanStockRequestSection /></ModuleSettingsSheet>
      {/* Header */}
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3 px-1">
        <div>
          <h1 className="font-display text-3xl font-semibold tracking-tight">Salesman Management</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage Salesmen, Stock, Customers, Sales, Collections and Performance.
          </p>
        </div>
        <div className="flex items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Salesman Stock Request settings" title="Salesman Stock Request settings" onClick={() => setSettingsOpen(true)}><Settings2 className="h-4 w-4" /></Button>
        <Button onClick={() => setCreateOpen(true)} size="lg" className="gap-2">
          <UserPlus className="h-4 w-4" /> Add Salesman
        </Button>
        </div>
      </div>

      {/* Large Search + Status */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, employee ID, or mobile…"
            className="h-11 ps-9 text-[14px]"
          />
        </div>
        <Select value={statusFilter} onValueChange={(v: any) => setStatusFilter(v)}>
          <SelectTrigger className="h-11 w-[150px]"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="inactive">Inactive</SelectItem>
          </SelectContent>
        </Select>
      </div>



      {/* List */}
      <div className="mt-4 space-y-3">
        {isLoading ? (
          <p className="py-8 text-center text-sm text-muted-foreground">Loading salesmen…</p>
        ) : filtered.length === 0 ? (
          <Card className="flex flex-col items-center justify-center gap-2 p-10 text-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
              <Truck className="h-6 w-6" />
            </div>
            <p className="font-medium">No salesmen yet</p>
            <p className="text-xs text-muted-foreground">
              Click <span className="font-medium text-foreground">Add Salesman</span> to create the first account.
            </p>
          </Card>
        ) : (
          filtered.map((s) => (
            <SalesmanCard
              key={s.id}
              s={s}
              kpi={kpiMap[s.id]}
              onView={() => navigate({ to: "/salesman-management/$salesmanId", params: { salesmanId: s.id } })}
            />
          ))
        )}
      </div>

      {/* Dialogs */}
      {createOpen && (
        <SalesmanFormDialog
          shops={shops}
          onClose={() => setCreateOpen(false)}
          onSaved={() => { setCreateOpen(false); invalidate(); }}
        />
      )}
      {editing && (
        <SalesmanFormDialog
          shops={shops}
          existing={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); invalidate(); }}
        />
      )}
      {pwdFor && (
        <ResetPasswordDialog s={pwdFor} onClose={() => setPwdFor(null)} onDone={() => { setPwdFor(null); toast.success("Password updated"); }} />
      )}
      {deleting && (
        <ConfirmDelete s={deleting} onClose={() => setDeleting(null)} onDone={() => { setDeleting(null); invalidate(); }} />
      )}
    </div>
  );
}

// ---------- Card (fully clickable) ----------

function SalesmanCard({
  s, kpi, onView,
}: {
  s: Salesman;
  kpi?: SalesmanKpis;
  onView: () => void;
}) {
  const initials = s.full_name.split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "S";
  return (
    <button
      type="button"
      onClick={onView}
      className="group block w-full text-left"
    >
      <Card className="overflow-hidden p-0 transition-all group-hover:border-primary/40 group-hover:shadow-md">
        <div className="flex items-center gap-3 p-3.5 sm:p-4">
          <div className="relative shrink-0">
            {s.avatar_url ? (
              <img src={s.avatar_url} alt="" className="h-14 w-14 rounded-2xl object-cover" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 text-base font-semibold text-primary">
                {initials}
              </div>
            )}
            <span className={cn(
              "absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-background",
              s.is_disabled ? "bg-amber-500" : "bg-emerald-500",
            )} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="truncate text-[15px] font-semibold">{s.full_name || "Unnamed"}</p>
              <Badge variant="outline" className="h-5 text-[10px]">{s.employee_id || s.username || "—"}</Badge>
              {s.is_disabled ? (
                <Badge variant="secondary" className="h-5 text-[10px]">Inactive</Badge>
              ) : (
                <Badge variant="outline" className="h-5 border-emerald-500/40 text-[10px] text-emerald-600 dark:text-emerald-400">Active</Badge>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11.5px] text-muted-foreground">
              {s.mobile && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{s.mobile}</span>}
              {s.assigned_area && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{s.assigned_area}</span>}
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />
        </div>

        {/* KPIs strip */}
        <div className="grid grid-cols-2 gap-px border-t border-border/60 bg-border/60 sm:grid-cols-5">
          <KpiCell icon={TrendingUp} label="Today Sales" value={kpi?.todaySales} tone="emerald" />
          <KpiCell icon={Wallet} label="Today Collection" value={kpi?.todayCollection} tone="violet" />
          <KpiCell icon={Package} label="Stock Value" value={kpi?.stockValue} tone="sky" />
          <KpiCell icon={Banknote} label="Cash In Hand" value={kpi?.cashInHand} tone="teal" />
          <KpiCell icon={AlertCircle} label="Pending Due" value={kpi?.pendingDue} tone="amber" />
        </div>
      </Card>
    </button>
  );
}

function KpiCell({ icon: Icon, label, value, tone }: { icon: any; label: string; value?: number; tone: "sky" | "emerald" | "violet" | "amber" | "teal" }) {
  const tones: Record<string, string> = {
    sky: "text-sky-600 dark:text-sky-400",
    emerald: "text-emerald-600 dark:text-emerald-400",
    violet: "text-violet-600 dark:text-violet-400",
    amber: "text-amber-600 dark:text-amber-400",
    teal: "text-teal-600 dark:text-teal-400",
  };
  return (
    <div className="bg-card px-3 py-2.5">
      <div className={cn("flex items-center gap-1.5 text-[10.5px] uppercase tracking-wider", tones[tone])}>
        <Icon className="h-3 w-3" />{label}
      </div>
      <div className="mt-0.5">
        <SARAmount value={value ?? 0} size="sm" />
      </div>
    </div>
  );
}

// ---------- Form (Add / Edit) ----------

function SalesmanFormDialog({
  shops, existing, onClose, onSaved,
}: { shops: Shop[]; existing?: Salesman; onClose: () => void; onSaved: () => void }) {
  const isEdit = !!existing;
  const [fullName, setFullName] = useState(existing?.full_name ?? "");
  const [employeeId, setEmployeeId] = useState(existing?.employee_id ?? "");
  const [username, setUsername] = useState(existing?.username ?? "");
  const [mobile, setMobile] = useState(existing?.mobile ?? "");
  const [email, setEmail] = useState(existing?.email && !existing.email.endsWith("@users.local") ? existing.email : "");
  const [password, setPassword] = useState("");
  const [confirmPwd, setConfirmPwd] = useState("");
  const [area, setArea] = useState(existing?.assigned_area ?? "");
  const [active, setActive] = useState(existing ? !existing.is_disabled : true);
  const [busy, setBusy] = useState(false);

  const createFn = useServerFn(createManagedUser);
  const updateFn = useServerFn(updateManagedUser);
  const disableFn = useServerFn(setManagedUserDisabled);

  void shops;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim()) return toast.error("Full name is required");
    if (!employeeId.trim()) return toast.error("Employee ID is required");
    if (!mobile.trim()) return toast.error("Mobile is required");
    if (!username.trim()) return toast.error("Username is required");
    if (!isEdit) {
      if (!password) return toast.error("Password is required");
      if (password !== confirmPwd) return toast.error("Passwords do not match");
    }
    setBusy(true);
    try {
      const dup = await supabase.from("profiles").select("id").ilike("employee_id", employeeId.trim()).maybeSingle();
      if (dup.data && dup.data.id !== existing?.id) {
        setBusy(false);
        return toast.error("Employee ID already exists");
      }
      let userId = existing?.id;
      if (!isEdit) {
        const res = await createFn({
          data: {
            email: email.trim() || "",
            username: username.trim(),
            mobile: mobile.trim(),
            password,
            full_name: fullName.trim(),
            roles: ["salesman"],
            shop_ids: [],
          },
        } as any);
        userId = (res as any).id;
      } else {
        await updateFn({
          data: { user_id: existing!.id, full_name: fullName.trim(), roles: ["salesman"], shop_ids: [] },
        } as any);
        if (existing!.is_disabled !== !active) {
          await disableFn({ data: { user_id: existing!.id, disabled: !active } } as any);
        }
      }
      if (userId) {
        await supabase.from("profiles").update({
          employee_id: employeeId.trim(),
          assigned_area: area.trim() || null,
          username: username.trim(),
          mobile: mobile.trim(),
        } as any).eq("id", userId);
      }
      toast.success(isEdit ? "Salesman updated" : "Salesman created");
      onSaved();
    } catch (err: any) {
      toast.error(err?.message ?? "Save failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Salesman" : "Add Salesman"}</DialogTitle>
          <DialogDescription>
            {isEdit ? "Update the salesman profile." : "Create a new salesman account. Role is set automatically."}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <Field label="Full Name *"><Input value={fullName} onChange={(e) => setFullName(e.target.value)} required /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Employee ID *"><Input value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} required /></Field>
            <Field label="Mobile *"><Input value={mobile} onChange={(e) => setMobile(e.target.value)} required /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Username *"><Input value={username} onChange={(e) => setUsername(e.target.value)} disabled={isEdit} required /></Field>
            <Field label="Email (optional)"><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isEdit} /></Field>
          </div>
          {!isEdit && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Password *"><Input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></Field>
              <Field label="Confirm Password *"><Input type="password" value={confirmPwd} onChange={(e) => setConfirmPwd(e.target.value)} required /></Field>
            </div>
          )}
          <Field label="Assigned Area"><Input value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g., Riyadh North" /></Field>

          <div className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
            <div>
              <p className="text-sm font-medium">Account Status</p>
              <p className="text-[11px] text-muted-foreground">{active ? "Active — can sign in" : "Inactive — sign-in blocked"}</p>
            </div>
            <Switch checked={active} onCheckedChange={setActive} />
          </div>
          <DialogFooter className="pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={busy}>{busy ? "Saving…" : isEdit ? "Save Changes" : "Create Salesman"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[12px]">{label}</Label>
      {children}
    </div>
  );
}

function ResetPasswordDialog({ s, onClose, onDone }: { s: Salesman; onClose: () => void; onDone: () => void }) {
  const [pwd, setPwd] = useState("");
  const [busy, setBusy] = useState(false);
  const fn = useServerFn(resetManagedUserPassword);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Reset Password</DialogTitle>
          <DialogDescription>Set a new password for <strong>{s.full_name}</strong>.</DialogDescription>
        </DialogHeader>
        <Input type="password" value={pwd} onChange={(e) => setPwd(e.target.value)} placeholder="New password" />
        <DialogFooter>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button
            disabled={busy || !pwd}
            onClick={async () => {
              setBusy(true);
              try {
                await fn({ data: { user_id: s.id, new_password: pwd } } as any);
                onDone();
              } catch (e: any) { toast.error(e?.message ?? "Failed"); }
              finally { setBusy(false); }
            }}
          >
            {busy ? "Saving…" : "Update"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ConfirmDelete({ s, onClose, onDone }: { s: Salesman; onClose: () => void; onDone: () => void }) {
  const fn = useServerFn(deleteManagedUser);
  const [busy, setBusy] = useState(false);
  return (
    <AlertDialog open onOpenChange={(v) => !v && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete {s.full_name}?</AlertDialogTitle>
          <AlertDialogDescription>
            This permanently removes the salesman account. Their historical sales / collections stay intact.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction
            disabled={busy}
            onClick={async (e) => {
              e.preventDefault();
              setBusy(true);
              try {
                await fn({ data: { user_id: s.id } } as any);
                toast.success("Deleted");
                onDone();
              } catch (er: any) { toast.error(er?.message ?? "Failed"); }
              finally { setBusy(false); }
            }}
          >
            {busy ? "Deleting…" : "Delete"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
