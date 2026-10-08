import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Search, ChevronRight, Users, FileText, MoreVertical, ShieldCheck, Power, Pencil, Wallet, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { useEmployeeBalances, sumEmployeeOutstanding } from "@/lib/employee-outstanding";
import { EmployeeFormDialog, type EmployeeRow } from "@/components/employee-form-dialog";
import { EmployeeBalanceExportDialog } from "@/components/employee-balance-export-dialog";
import { EmployeeManageRoles, rolesOf, useRbaAdminData } from "@/components/rba/employee-role-access";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useEmployeeStatusToggle } from "@/components/employee-login-account";
import { EmployeeProfile } from "@/components/employee-profile";
import { EmployeeMoneyStrip, EmployeeStatusPill, employeeReference, employeeScope } from "@/components/employee-presentation";

export const Route = createFileRoute("/_app/employees/")({
  head: () => ({ meta: [
    { title: "Employees — Shriah ERP" },
    { name: "description", content: "Employee directory, wallet balances and account access at Shriah." },
    { property: "og:title", content: "Employees — Shriah ERP" },
    { property: "og:description", content: "Manage employee profiles, wallets and access." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  component: EmployeesIndex,
});

function EmployeesIndex() {
  const [search, setSearch] = useState("");
  const [shopFilter, setShopFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [roleFilter, setRoleFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [rolesFor, setRolesFor] = useState<string | null>(null);
  const [editId, setEditId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const rba = useRbaAdminData();
  const toggleStatus = useEmployeeStatusToggle();
  const { data: employees = [], isLoading } = useEmployeeBalances();
  const { data: editEmployee, isError: editError } = useQuery({
    queryKey: ["employee-directory-edit", editId], enabled: !!editId,
    queryFn: async () => { const { data, error } = await (supabase as any).from("employees").select("*").eq("id", editId).single(); if (error) throw error; return data as EmployeeRow; },
  });
  const { data: shops = [] } = useQuery({ queryKey: ["shops-active"], queryFn: async () => {
    const { data } = await supabase.from("shops").select("id,name").eq("is_deleted", false).order("name");
    return data ?? [];
  } });
  const { data: profiles = [] } = useQuery({ queryKey: ["employee-directory-logins"], enabled: rba.isAdmin,
    queryFn: async () => { const { data, error } = await supabase.from("profiles").select("id,username"); if (error) throw error; return data ?? []; },
  });
  const info = useMemo(() => new Map(employees.map(e => {
    const u = rba.data?.users.find(u => u.id === e.user_id);
    return [e.id, { user: u, roles: rba.data ? rolesOf(u, rba.data) : [], username: profiles.find(p => p.id === e.user_id)?.username }];
  })), [employees, rba.data, profiles]);
  const filtered = useMemo(() => employees.filter(e => {
    const inf = info.get(e.id); const q = search.trim().toLowerCase();
    const active = e.status !== "inactive";
    if (statusFilter === "active" && !active || statusFilter === "inactive" && active) return false;
    if (statusFilter === "no_role" && (inf?.user?.isAdmin || inf?.roles.length)) return false;
    if (roleFilter !== "all" && !inf?.roles.some(r => r.roleId === roleFilter)) return false;
    if (shopFilter !== "all" && e.shop_id !== shopFilter && !inf?.user?.assigns.some(a => a.status === "active" && rba.data?.roles.some(r => r.id === a.roleId && r.status === "active") && (a.scope === "all_view" || a.scope === "specific" && a.shopIds.includes(shopFilter)))) return false;
    return !q || [e.name, e.id, employeeReference(e.id), e.mobile, e.iqama, e.shop_name, inf?.username, ...inf?.roles.map(r => r.name) ?? []].some(v => v?.toLowerCase().includes(q));
  }), [employees, info, search, shopFilter, statusFilter, roleFilter, rba.data]);
  const selected = filtered.find(e => e.id === selectedId) ?? filtered[0];
  const countFilters = Number(shopFilter !== "all") + Number(statusFilter !== "all") + Number(roleFilter !== "all");
  const counts = [
    ["Employees", employees.length], ["Active", employees.filter(e => e.status !== "inactive").length],
    ["Inactive", employees.filter(e => e.status === "inactive").length],
    ...(rba.isAdmin ? [["No Role", employees.filter(e => { const i = info.get(e.id); return !i?.user?.isAdmin && !i?.roles.length; }).length]] : []),
  ];
  return <div className="min-w-0 space-y-6 animate-fade-in">
    <header className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
      <div className="min-w-0"><h1 className="text-2xl font-bold">Employees</h1><p className="mt-1 text-xs text-muted-foreground sm:text-sm">Manage employees, access, wallets and activity</p></div>
      <div className="flex shrink-0 items-center gap-1">
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Directory actions"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          <DropdownMenuItem onClick={() => setExportOpen(true)}><FileText className="h-4 w-4" />Export PDF</DropdownMenuItem>
          <DropdownMenuItem asChild><Link to="/employees/expenses"><Wallet className="h-4 w-4" />Employee Wallet</Link></DropdownMenuItem>
        </DropdownMenuContent></DropdownMenu>
        <Button onClick={() => setAddOpen(true)} className="rounded-xl px-3 sm:px-4"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Add Employee</span><span className="sm:hidden">Add</span></Button>
      </div>
    </header>
    <div className="flex divide-x divide-border/60 overflow-x-auto border-y border-border/60 py-4">
      {counts.map(([label, value]) => <div key={label} className="min-w-24 flex-1 px-4 first:pl-0"><p className="text-xs text-muted-foreground">{label}</p><p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}
    </div>
    <EmployeeMoneyStrip items={[{ label: "Total Given", value: employees.reduce((s,e) => s + e.total_given, 0), tone: "text-destructive" }, { label: "Total Received", value: employees.reduce((s,e) => s + e.total_received, 0), tone: "text-success" }, { label: "Outstanding", value: sumEmployeeOutstanding(employees) }]} />
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(280px,0.38fr)_minmax(0,0.62fr)]">
      <section className="min-w-0 space-y-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <div className="relative min-w-0"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search employees" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search employees…" className="h-11 rounded-xl bg-card pl-9" maxLength={80} /></div>
          <Button variant="outline" onClick={() => setFilterOpen(true)} className="h-11 rounded-xl px-3"><SlidersHorizontal className="h-4 w-4" /><span className="text-xs">Filter{countFilters ? ` (${countFilters})` : ""}</span></Button>
        </div>
        <p className="text-xs text-muted-foreground">{filtered.length} employees{countFilters > 0 && <Button variant="link" size="sm" className="h-auto px-2 py-0 text-xs" onClick={() => { setStatusFilter("all"); setRoleFilter("all"); setShopFilter("all"); }}>Clear filters</Button>}</p>
        {isLoading ? <div className="h-48 animate-pulse rounded-2xl bg-muted" /> : !filtered.length ? <div className="py-10 text-center"><Users className="mx-auto mb-3 h-7 w-7 text-muted-foreground" /><p className="text-sm">{employees.length ? "No matching employees" : "No employees yet"}</p></div> : <div className="space-y-2">
          {filtered.map(e => { const inf = info.get(e.id); const primary = inf?.user?.isAdmin ? "Admin" : inf?.roles[0]?.name ?? "No role assigned";
            return <div key={e.id} className={cn("group relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center rounded-2xl border border-border/60 bg-card transition-colors hover:border-primary/30 active:bg-muted/50", selected?.id === e.id && "xl:border-primary/30 xl:bg-primary/5")}>
              <Link to="/employees/$employeeId" params={{ employeeId: e.id }} onClick={ev => { if (window.matchMedia("(min-width: 1280px)").matches && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); setSelectedId(e.id); } }} className="flex min-w-0 items-start gap-3 p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary/10 text-sm font-semibold text-primary">{e.name.split(/\s+/).map(n => n[0]).slice(0,2).join("")}</span>
                <div className="min-w-0"><p className="truncate text-sm font-semibold">{e.name}</p><p className="mt-1 truncate text-[11px] text-muted-foreground">{employeeReference(e.id)} · {primary}{(inf?.roles.length ?? 0) > 1 ? ` +${(inf?.roles.length ?? 1)-1}` : ""}</p><div className="mt-2 flex min-w-0 items-center gap-2"><EmployeeStatusPill active={e.status !== "inactive"} /><span className="truncate text-[11px] text-muted-foreground">{employeeScope(inf?.user, rba.data, e.shop_name)}</span></div></div>
              </Link>
              <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="mr-1 shrink-0" aria-label={`Actions for ${e.name}`}><MoreVertical className="h-4 w-4 text-muted-foreground" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                <DropdownMenuItem asChild><Link to="/employees/$employeeId" params={{ employeeId: e.id }}><ChevronRight className="h-4 w-4" />View Details</Link></DropdownMenuItem>
                {rba.isAdmin && <DropdownMenuItem onClick={() => setEditId(e.id)}><Pencil className="h-4 w-4" />Edit Employee</DropdownMenuItem>}
                {rba.isAdmin && e.user_id && !inf?.user?.isAdmin && <DropdownMenuItem onClick={() => setRolesFor(e.user_id ?? null)}><ShieldCheck className="h-4 w-4" />Manage Roles &amp; Access</DropdownMenuItem>}
                <DropdownMenuItem asChild><Link to="/employees/$employeeId" params={{ employeeId: e.id }} search={{ tab: "wallet" }}><Wallet className="h-4 w-4" />View Wallet</Link></DropdownMenuItem>
                {rba.isAdmin && <><DropdownMenuSeparator /><DropdownMenuItem className={e.status !== "inactive" ? "text-destructive focus:text-destructive" : ""} onClick={() => void toggleStatus(e, e.status === "inactive")}><Power className="h-4 w-4" />{e.status === "inactive" ? "Activate Employee" : "Make Inactive"}</DropdownMenuItem></>}
              </DropdownMenuContent></DropdownMenu>
            </div>;
          })}
        </div>}
      </section>
      <div className="hidden min-w-0 border-l border-border/60 pl-6 xl:block">{selected && <EmployeeProfile key={selected.id} employeeId={selected.id} embedded />}</div>
    </div>
    <Dialog open={filterOpen} onOpenChange={setFilterOpen}><DialogContent className="max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none"><DialogHeader><DialogTitle>Filter employees</DialogTitle></DialogHeader><div className="space-y-4">
      {rba.isAdmin && <><div className="space-y-2"><p className="text-xs font-medium">Employee status</p><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[["all","All Employees"],["active","Active"],["inactive","Inactive"],["no_role","No Role"]].map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2"><p className="text-xs font-medium">Role</p><Select value={roleFilter} onValueChange={setRoleFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any role</SelectItem>{rba.data?.roles.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div></>}
      <div className="space-y-2"><p className="text-xs font-medium">Shop</p><Select value={shopFilter} onValueChange={setShopFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All shops</SelectItem>{shops.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
    </div><DialogFooter><Button variant="ghost" onClick={() => { setStatusFilter("all"); setRoleFilter("all"); setShopFilter("all"); }}>Reset</Button><Button onClick={() => setFilterOpen(false)}>Show results</Button></DialogFooter></DialogContent></Dialog>
    <EmployeeFormDialog open={addOpen} onOpenChange={setAddOpen} />
    {editId && editEmployee && <EmployeeFormDialog open onOpenChange={v => { if (!v) setEditId(null); }} employee={editEmployee} />}
    {editId && editError && <Dialog open onOpenChange={() => setEditId(null)}><DialogContent><DialogHeader><DialogTitle>Employee unavailable</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">This employee could not be loaded.</p></DialogContent></Dialog>}
    {rolesFor && <EmployeeManageRoles userId={rolesFor} onClose={() => setRolesFor(null)} />}
    <EmployeeBalanceExportDialog open={exportOpen} onOpenChange={setExportOpen} />
  </div>;
}
