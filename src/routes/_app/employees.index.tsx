import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { SARAmount } from "@/components/sar-amount";
import { Plus, Search, ChevronRight, Phone, Store, Users, FileText } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEmployeeBalances, sumEmployeeOutstanding } from "@/lib/employee-outstanding";
import { EmployeeFormDialog } from "@/components/employee-form-dialog";
import { EmployeeBalanceExportDialog } from "@/components/employee-balance-export-dialog";
import { EmployeeManageRoles, rolesOf, useRbaAdminData } from "@/components/rba/employee-role-access";
import { Badge } from "@/components/ui/badge";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { MoreVertical, ShieldCheck, Power } from "lucide-react";
import { useEmployeeStatusToggle } from "@/components/employee-login-account";

export const Route = createFileRoute("/_app/employees/")({
  component: EmployeesIndex,
});

type EmployeeBalance = {
  id: string;
  name: string;
  shop_id: string | null;
  shop_name: string | null;
  mobile: string | null;
  iqama: string | null;
  total_given: number;
  total_received: number;
  balance: number;
  last_activity: string | null;
};

function EmployeesIndex() {
  const [search, setSearch] = useState("");
  const [shopFilter, setShopFilter] = useState<string>("all");
  const [addOpen, setAddOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [rolesFor, setRolesFor] = useState<string | null>(null);
  const rba = useRbaAdminData();
  const toggleStatus = useEmployeeStatusToggle();
  /** Role & status info per employee, from the linked login's Rules By Ahsan assignments. */
  const info = useMemo(() => {
    const m = new Map<string, { userId: string | null; status: "active" | "inactive" | "no_login"; empActive: boolean; isAdmin: boolean; roles: { id: string; roleId: string; name: string; off: boolean }[] }>();
    if (!rba.data) return m;
    for (const e of rba.data.employees) {
      const u = e.userId ? rba.data.users.find((x) => x.id === e.userId) : undefined;
      m.set(e.id, { userId: e.userId, empActive: e.status !== "inactive", isAdmin: !!u?.isAdmin, status: !u ? "no_login" : u.disabled ? "inactive" : "active", roles: rolesOf(u, rba.data) });
    }
    return m;
  }, [rba.data]);

  const { data: shops = [] } = useQuery({
    queryKey: ["shops-active"],
    queryFn: async () => {
      const { data } = await supabase
        .from("shops")
        .select("id, name")
        .eq("is_deleted", false)
        .order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const { data: employees = [], isLoading } = useEmployeeBalances();

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e: EmployeeBalance) => {
      if (shopFilter !== "all" && e.shop_id !== shopFilter) return false;
      const inf = info.get(e.id);
      if (statusFilter === "active" && !inf?.empActive) return false;
      if (statusFilter === "inactive" && inf?.empActive !== false) return false;
      if (statusFilter === "no_role" && (inf?.isAdmin || (inf?.roles.length ?? 0) > 0)) return false;
      if (roleFilter !== "all" && !inf?.roles.some((r) => r.roleId === roleFilter)) return false;
      if (!q) return true;
      return (
        (inf?.roles ?? []).some((r) => r.name.toLowerCase().includes(q)) ||
        e.name.toLowerCase().includes(q) ||
        (e.mobile ?? "").toLowerCase().includes(q) ||
        (e.iqama ?? "").toLowerCase().includes(q) ||
        (e.shop_name ?? "").toLowerCase().includes(q)
      );
    });
  }, [employees, search, shopFilter, statusFilter, roleFilter, info]);

  const totals = useMemo(() => {
    return {
      given: employees.reduce((s: number, e: EmployeeBalance) => s + e.total_given, 0),
      received: employees.reduce((s: number, e: EmployeeBalance) => s + e.total_received, 0),
      // Same shared helper the Home page uses.
      outstanding: sumEmployeeOutstanding(employees),
    };
  }, [employees]);


  return (
    <div className="space-y-6 animate-fade-in">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 text-primary">
            <Users className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold tracking-tight">Employees</h1>
            <p className="text-xs text-muted-foreground">Track money given, received and live balances.</p>
          </div>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <Button variant="outline" onClick={() => setExportOpen(true)} className="flex-1 sm:flex-none">
            <FileText className="h-4 w-4" /> Export PDF
          </Button>
          <Button asChild variant="outline" className="flex-1 sm:flex-none">
            <Link to="/employees/expenses">Employee Wallet</Link>
          </Button>
          <Button onClick={() => setAddOpen(true)} className="flex-1 sm:flex-none">
            <Plus className="h-4 w-4" /> Add Employee
          </Button>
        </div>
      </header>

      {/* Summary tiles */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <SummaryTile label="Total Given" value={totals.given} tone="destructive" />
        <SummaryTile label="Total Received" value={totals.received} tone="success" />
        <SummaryTile label="Outstanding" value={totals.outstanding} tone="primary" />
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by name, mobile, iqama, role…"
            className="pl-9"
            maxLength={80}
          />
        </div>
        <Select value={shopFilter} onValueChange={setShopFilter}>
          <SelectTrigger className="sm:w-56"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All shops</SelectItem>
            {shops.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
          </SelectContent>
        </Select>
        {rba.isAdmin && rba.data && (
          <>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="sm:w-40"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Employees</SelectItem>
                <SelectItem value="active">Active Employees</SelectItem>
                <SelectItem value="inactive">Inactive Employees</SelectItem>
                <SelectItem value="no_role">No Role</SelectItem>
              </SelectContent>
            </Select>
            <Select value={roleFilter} onValueChange={setRoleFilter}>
              <SelectTrigger className="sm:w-44"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Any role</SelectItem>
                {rba.data.roles.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </>
        )}
      </div>

      {/* List */}
      {isLoading ? (
        <div className="grid gap-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-20 animate-pulse rounded-2xl bg-muted/40" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <Users className="h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm font-medium">No employees yet</p>
            <p className="text-xs text-muted-foreground">Add an employee to start tracking money given and received.</p>
            <Button size="sm" onClick={() => setAddOpen(true)} className="mt-2">
              <Plus className="h-3.5 w-3.5" /> Add Employee
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {filtered.map((e: EmployeeBalance) => (
            <Link
              key={e.id}
              to="/employees/$employeeId"
              params={{ employeeId: e.id }}
              className="group block rounded-2xl border border-border/60 bg-card p-4 transition-all hover:border-primary/40 hover:shadow-[var(--shadow-soft)] tap"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary/15 to-primary/5 text-sm font-bold text-primary">
                    {initials(e.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{e.name}</p>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground">
                      {e.shop_name && (
                        <span className="inline-flex items-center gap-1"><Store className="h-3 w-3" /> {e.shop_name}</span>
                      )}
                      {e.mobile && (
                        <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" /> {e.mobile}</span>
                      )}
                    </div>
                  </div>
                </div>
                {rba.isAdmin && info.get(e.id) ? (() => { const inf = info.get(e.id)!; return (
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <button onClick={(ev) => { ev.preventDefault(); ev.stopPropagation(); }} className="grid h-8 w-8 shrink-0 place-items-center rounded-full hover:bg-muted" aria-label="Employee menu"><MoreVertical className="h-4 w-4" /></button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" onClick={(ev) => ev.stopPropagation()}>
                      <DropdownMenuLabel className="text-[11px]">Roles</DropdownMenuLabel>
                      {inf.isAdmin ? <DropdownMenuItem disabled>Admin · full access</DropdownMenuItem>
                        : inf.roles.length ? inf.roles.map((r) => <DropdownMenuItem key={r.id} disabled>{r.name}{r.off ? " — Disabled" : ""}</DropdownMenuItem>)
                        : <DropdownMenuItem disabled>No Role Assigned</DropdownMenuItem>}
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={() => void toggleStatus({ id: e.id, name: e.name }, !inf.empActive)}>
                        <Power className="mr-2 h-4 w-4" />{inf.empActive ? "Make Inactive" : "Activate Employee"}
                      </DropdownMenuItem>
                      <DropdownMenuItem disabled={!inf.userId || inf.isAdmin} onClick={() => inf.userId && setRolesFor(inf.userId)}>
                        <ShieldCheck className="mr-2 h-4 w-4" />{inf.userId ? "Manage Roles" : "Manage Roles (link a login first)"}
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                ); })() : <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-primary" />}
              </div>
              {rba.isAdmin && info.get(e.id) && (() => { const inf = info.get(e.id)!; return (
                <div className="mt-2 flex flex-wrap items-center gap-1">
                  {inf.isAdmin ? <Badge variant="secondary">Admin</Badge>
                    : inf.roles.length ? <Badge variant={inf.roles[0].off ? "outline" : "default"}>{inf.roles[0].name}{inf.roles.length > 1 ? ` +${inf.roles.length - 1}` : ""}</Badge>
                    : <Badge variant="outline">No Role Assigned</Badge>}
                  <Badge variant="outline" className={cn(inf.empActive ? "text-success" : "text-muted-foreground")}>
                    {inf.empActive ? "Active" : "Inactive"}
                  </Badge>
                  {inf.status === "no_login" && <Badge variant="outline" className="text-muted-foreground">No login</Badge>}
                  {inf.status === "inactive" && inf.empActive && <Badge variant="outline" className="text-muted-foreground">Login disabled</Badge>}
                </div>
              ); })()}

              <div className="mt-3 flex items-end justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-wider text-muted-foreground">Balance</p>
                  <SARAmount
                    value={Math.abs(e.balance)}
                    size="lg"
                    className={cn(
                      e.balance > 0 && "text-destructive",
                      e.balance < 0 && "text-success",
                      e.balance === 0 && "text-muted-foreground",
                    )}
                  />
                  <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                    {e.balance > 0 ? "Due from employee" : e.balance < 0 ? "Advance" : "Settled"}
                  </p>
                </div>
                <div className="text-right text-[10px] text-muted-foreground">
                  <p>Given <span className="font-semibold text-foreground">{fmt(e.total_given)}</span></p>
                  <p>Received <span className="font-semibold text-foreground">{fmt(e.total_received)}</span></p>
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}

      <EmployeeFormDialog open={addOpen} onOpenChange={setAddOpen} />
      {rolesFor && <EmployeeManageRoles userId={rolesFor} onClose={() => setRolesFor(null)} />}
      <EmployeeBalanceExportDialog open={exportOpen} onOpenChange={setExportOpen} />
    </div>
  );
}

function SummaryTile({
  label, value, tone,
}: {
  label: string;
  value: number;
  tone: "destructive" | "success" | "primary";
}) {
  const cls =
    tone === "destructive" ? "text-destructive" : tone === "success" ? "text-success" : "text-primary";
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <SARAmount value={value} size="md" className={cn("mt-1", cls)} />
    </div>
  );
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .map((s) => s[0]?.toUpperCase())
    .filter(Boolean)
    .slice(0, 2)
    .join("");
}

function fmt(n: number) {
  return new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(n);
}
