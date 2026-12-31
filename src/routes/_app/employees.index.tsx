import { FeatureHint } from "@/components/feature-hint";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState, lazy, Suspense } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Plus, Search, ChevronRight, Users, FileText, Store, MoreVertical, ShieldCheck, Power, Pencil, Wallet, SlidersHorizontal, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";
import { SARAmount } from "@/components/sar-amount";
import { useEmployeeBalances, sumEmployeeOutstanding } from "@/lib/employee-outstanding";
import { EmployeeFormDialog, type EmployeeRow } from "@/components/employee-form-dialog";
const EmployeeBalanceExportDialog = lazy(() => import("@/components/employee-balance-export-dialog").then((m) => ({ default: m.EmployeeBalanceExportDialog })));
import { EmployeeManageRoles, rolesOf, useRbaAdminData } from "@/components/rba/employee-role-access";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useEmployeeStatusToggle } from "@/components/employee-login-account";
import { EmployeeProfile } from "@/components/employee-profile";
import { EmployeeMoneyStrip, EmployeeStatusPill, employeeReference, employeeScope } from "@/components/employee-presentation";
import { fetchAllRows } from "@/lib/fetch-all-rows";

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
  const [statusFilter, setStatusFilter] = useState("active");
  const [overviewOpen, setOverviewOpen] = useState(false);
  const [datePreset, setDatePreset] = useState<"all"|"this_month"|"last_month"|"custom">("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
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
  const shopNames = useMemo(() => new Map(shops.map(s => [s.id, s.name])), [shops]);
  const filtered = useMemo(() => employees.filter(e => {
    const inf = info.get(e.id); const q = search.trim().toLowerCase();
    const active = e.status !== "inactive";
    if (statusFilter === "active" && !active || statusFilter === "inactive" && active) return false;
    if (statusFilter === "no_role" && (inf?.user?.isAdmin || inf?.roles.length)) return false;
    if (roleFilter !== "all" && !inf?.roles.some(r => r.roleId === roleFilter)) return false;
    if (shopFilter !== "all" && e.shop_id !== shopFilter && !inf?.user?.assigns.some(a => a.status === "active" && rba.data?.roles.some(r => r.id === a.roleId && r.status === "active") && (a.scope === "all_view" || a.scope === "specific" && a.shopIds.includes(shopFilter)))) return false;
    return !q || [e.name, e.id, employeeReference(e.id), e.mobile, e.iqama, shopNames.get(e.shop_id ?? "") ?? e.shop_name, inf?.username, ...inf?.roles.map(r => r.name) ?? []].some(v => v?.toLowerCase().includes(q));
  }), [employees, info, search, shopFilter, statusFilter, roleFilter, rba.data, shopNames]);
  const range = useMemo(() => {
    const d = new Date(); const ymd = (x: Date) => `${x.getFullYear()}-${String(x.getMonth()+1).padStart(2,"0")}-${String(x.getDate()).padStart(2,"0")}`;
    if (datePreset === "this_month") return { from: ymd(new Date(d.getFullYear(), d.getMonth(), 1)), to: ymd(new Date(d.getFullYear(), d.getMonth()+1, 0)) };
    if (datePreset === "last_month") return { from: ymd(new Date(d.getFullYear(), d.getMonth()-1, 1)), to: ymd(new Date(d.getFullYear(), d.getMonth(), 0)) };
    if (datePreset === "custom" && (dateFrom || dateTo)) return { from: dateFrom || null, to: dateTo || null };
    return null;
  }, [datePreset, dateFrom, dateTo]);
  const { data: rangeTotals } = useQuery({ queryKey: ["employee-overview-range", range], enabled: !!range, queryFn: async () => {
    const { data, error } = await fetchAllRows(() => {
      let q = (supabase as any).from("employee_entries").select("entry_type,amount").eq("is_deleted", false);
      if (range?.from) q = q.gte("txn_date", range.from); if (range?.to) q = q.lte("txn_date", range.to);
      return q;
    }); if (error) throw error;
    return (data ?? []).reduce((t: { g: number; r: number }, e: any) => { if (e.entry_type === "given") t.g += Number(e.amount); else t.r += Number(e.amount); return t; }, { g: 0, r: 0 });
  } });
  const selected = filtered.find(e => e.id === selectedId) ?? filtered[0];
  const countFilters = Number(shopFilter !== "all") + Number(statusFilter !== "active") + Number(roleFilter !== "all");
  const counts = [
    ["Employees", employees.length], ["Active", employees.filter(e => e.status !== "inactive").length],
    ["Inactive", employees.filter(e => e.status === "inactive").length],
    ...(rba.isAdmin ? [["No Role", employees.filter(e => { const i = info.get(e.id); return !i?.user?.isAdmin && !i?.roles.length; }).length]] : []),
  ];
  return <div className="min-w-0 space-y-6 animate-fade-in">
    <div className="grid min-w-0 items-start gap-6 xl:grid-cols-[minmax(280px,0.38fr)_minmax(0,0.62fr)]">
      <section className="min-w-0 space-y-3">
        <div className="emp-toolbar grid grid-cols-[minmax(0,1fr)_auto_auto_auto_auto] items-center gap-2">
          <div className="relative min-w-0"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><Input aria-label="Search employees" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search employees…" className="h-11 rounded-xl bg-card pl-9" maxLength={80} /><FeatureHint id="emp.search" className="absolute right-3 top-3.5" /></div>
          <Button variant="outline" onClick={() => setFilterOpen(true)} className="h-11 rounded-xl px-3"><SlidersHorizontal className="h-4 w-4" /><span className="text-xs">Filter{countFilters ? ` (${countFilters})` : ""}</span><FeatureHint id="emp.filter" /></Button>
          {rba.isAdmin && <Button asChild variant="outline" className="h-11 rounded-xl px-3"><Link to="/payroll" aria-label="Payroll"><Wallet className="h-4 w-4" /><span className="max-sm:hidden">Payroll</span></Link></Button>}
          <Button onClick={() => setAddOpen(true)} aria-label="Add employee" className="h-11 rounded-xl px-3 sm:px-4"><Plus className="h-4 w-4" /><span className="max-sm:hidden">Add</span></Button><FeatureHint id="emp.add" />
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="icon" aria-label="Directory actions" className="h-11 w-11 rounded-xl"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger><FeatureHint id="emp.menu" /><DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => setOverviewOpen(true)}><Users className="h-4 w-4" />Employee Overview<FeatureHint id="emp.menu.overview" className="ml-auto" /></DropdownMenuItem>
        <DropdownMenuItem onClick={() => setExportOpen(true)}><FileText className="h-4 w-4" />Export PDF<FeatureHint id="emp.menu.export" className="ml-auto" /></DropdownMenuItem>
        <DropdownMenuItem asChild><Link to="/my-expenses"><Wallet className="h-4 w-4" />Employee Wallet<FeatureHint id="emp.menu.wallet" className="ml-auto" /></Link></DropdownMenuItem>
        {rba.isAdmin && <DropdownMenuItem asChild><Link to={"/live-tracking" as any}><MapPin className="h-4 w-4" />Live Tracking</Link></DropdownMenuItem>}
      </DropdownMenuContent></DropdownMenu>
        </div>
        <p className="text-xs text-muted-foreground">{filtered.length} employees{countFilters > 0 && <Button variant="link" size="sm" className="h-auto px-2 py-0 text-xs" onClick={() => { setStatusFilter("active"); setRoleFilter("all"); setShopFilter("all"); }}>Clear filters</Button>}</p>
        {isLoading ? <div className="h-48 animate-pulse rounded-2xl bg-muted" /> : !filtered.length ? <div className="py-10 text-center"><Users className="mx-auto mb-3 h-7 w-7 text-muted-foreground" /><p className="text-sm">{employees.length ? "No matching employees" : "No employees yet"}</p></div> : <div className="space-y-2">
          {filtered.map(e => { const inf = info.get(e.id); const shop = shopNames.get(e.shop_id ?? "") ?? e.shop_name;
            return <div key={e.id} className={cn("group relative grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center rounded-2xl border border-border/60 bg-card transition-colors hover:border-primary/30 active:bg-muted/50", selected?.id === e.id && "xl:border-primary/30 xl:bg-primary/5")}>
              <Link to="/employees/$employeeId" params={{ employeeId: e.id }} onClick={ev => { if (window.matchMedia("(min-width: 1280px)").matches && !ev.metaKey && !ev.ctrlKey) { ev.preventDefault(); setSelectedId(e.id); } }} className="flex min-w-0 items-center gap-3 px-4 py-3">
                <div className="flex min-w-0 flex-1 items-center justify-between gap-3"><div className="min-w-0"><p className="flex min-w-0 items-center gap-1 text-sm font-semibold"><span className="truncate">{e.name}</span><FeatureHint id="emp.card" /></p><p className={cn("mt-1 flex min-w-0 items-center gap-1 text-xs font-medium", shop ? "text-primary" : "text-amber-600")}><Store className="h-3 w-3 shrink-0" /><span className="truncate">{shop || "No shop"}</span></p></div><span className="shrink-0 text-right"><span className="flex items-center justify-end gap-0.5 text-[10px] text-muted-foreground">Outstanding<FeatureHint id="emp.card.outstanding" /></span><SARAmount value={Math.max(0, e.balance)} size="sm" whole className="text-sm" /></span></div>
              </Link>
              <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="mr-1 shrink-0" aria-label={`Actions for ${e.name}`}><MoreVertical className="h-4 w-4 text-muted-foreground" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><p className="flex items-center justify-between gap-2 px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground">Quick actions<FeatureHint id="emp.card.menu" /></p>
                <DropdownMenuItem asChild><Link to="/employees/$employeeId" params={{ employeeId: e.id }}><ChevronRight className="h-4 w-4" />View Details<FeatureHint id="emp.card.view" className="ml-auto" /></Link></DropdownMenuItem>
                {rba.isAdmin && <DropdownMenuItem onClick={() => setEditId(e.id)}><Pencil className="h-4 w-4" />Edit Employee<FeatureHint id="emp.card.edit" className="ml-auto" /></DropdownMenuItem>}
                {rba.isAdmin && e.user_id && !inf?.user?.isAdmin && <DropdownMenuItem onClick={() => setRolesFor(e.user_id ?? null)}><ShieldCheck className="h-4 w-4" />Manage Roles &amp; Access<FeatureHint id="emp.card.roles" className="ml-auto" /></DropdownMenuItem>}
                <DropdownMenuItem asChild><Link to="/employees/$employeeId" params={{ employeeId: e.id }} search={{ tab: "wallet" }}><Wallet className="h-4 w-4" />View Wallet<FeatureHint id="emp.card.wallet" className="ml-auto" /></Link></DropdownMenuItem>
                {rba.isAdmin && <><DropdownMenuSeparator /><DropdownMenuItem className={e.status !== "inactive" ? "text-destructive focus:text-destructive" : ""} onClick={() => void toggleStatus(e, e.status === "inactive")}><Power className="h-4 w-4" />{e.status === "inactive" ? "Activate Employee" : "Make Inactive"}<FeatureHint id={e.status === "inactive" ? "emp.card.activate" : "emp.card.inactive"} className="ml-auto" /></DropdownMenuItem></>}
              </DropdownMenuContent></DropdownMenu>
            </div>;
          })}
        </div>}
      </section>
      <div className="hidden min-w-0 border-l border-border/60 pl-6 xl:block">{selected && <EmployeeProfile key={selected.id} employeeId={selected.id} embedded />}</div>
    </div>
    <Dialog open={filterOpen} onOpenChange={setFilterOpen}><DialogContent className="max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none"><DialogHeader><DialogTitle>Filter employees</DialogTitle></DialogHeader><div className="space-y-4">
      <div className="space-y-2"><p className="flex items-center gap-1 text-xs font-medium">Employee status<FeatureHint id="emp.filter.status" /></p><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{[["active","Active Employees"],["inactive","Inactive Employees"],["all","All Employees"],...(rba.isAdmin ? [["no_role","No Role"]] : [])].map(([v,l]) => <SelectItem key={v} value={v}>{l}</SelectItem>)}</SelectContent></Select></div>
      {rba.isAdmin && <>      <div className="space-y-2"><p className="flex items-center gap-1 text-xs font-medium">Role<FeatureHint id="emp.filter.role" /></p><Select value={roleFilter} onValueChange={setRoleFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Any role</SelectItem>{rba.data?.roles.map(r => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}</SelectContent></Select></div></>}
      <div className="space-y-2"><p className="flex items-center gap-1 text-xs font-medium">Shop<FeatureHint id="emp.filter.shop" /></p><Select value={shopFilter} onValueChange={setShopFilter}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All shops</SelectItem>{shops.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent></Select></div>
    </div><DialogFooter><Button variant="ghost" onClick={() => { setStatusFilter("active"); setRoleFilter("all"); setShopFilter("all"); }}>Reset<FeatureHint id="emp.filter.reset" /></Button><Button onClick={() => setFilterOpen(false)}>Show results</Button></DialogFooter></DialogContent></Dialog>
    <Dialog open={overviewOpen} onOpenChange={setOverviewOpen}><DialogContent className="max-w-md max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none"><DialogHeader><DialogTitle>Employee Overview</DialogTitle></DialogHeader><div className="space-y-4">
      <div className="grid grid-cols-2 gap-2">{counts.map(([label, value]) => <div key={label} className="rounded-xl border border-border/60 p-3"><p className="flex items-center gap-1 text-xs text-muted-foreground">{label === "Employees" ? "Total Employees" : label === "Active" ? "Active Employees" : label === "Inactive" ? "Inactive Employees" : label}<FeatureHint id={label === "Employees" ? "emp.total" : label === "Active" ? "emp.active" : label === "Inactive" ? "emp.inactive" : "emp.norole"} /></p><p className="mt-1 text-lg font-semibold tabular-nums">{value}</p></div>)}</div>
      <div className="space-y-2"><p className="flex items-center gap-1 text-xs font-medium">Period<FeatureHint id="emp.period" /></p><Select value={datePreset} onValueChange={v => setDatePreset(v as any)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All time</SelectItem><SelectItem value="this_month">This Month</SelectItem><SelectItem value="last_month">Last Month</SelectItem><SelectItem value="custom">Custom Date Range</SelectItem></SelectContent></Select>
        {datePreset === "custom" && <div className="grid grid-cols-2 gap-2"><Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} aria-label="From date" /><Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} aria-label="To date" /></div>}</div>
      <EmployeeMoneyStrip items={[{ label: "Total Given", value: range ? rangeTotals?.g ?? 0 : employees.reduce((s,e) => s + e.total_given, 0), tone: "text-destructive", hint: "emp.totalGiven" }, { label: "Total Received", value: range ? rangeTotals?.r ?? 0 : employees.reduce((s,e) => s + e.total_received, 0), tone: "text-success", hint: "emp.totalReceived" }, { label: "Outstanding", value: sumEmployeeOutstanding(employees), hint: "emp.outstanding" }]} />
      {range && <p className="text-[11px] text-muted-foreground">Given and Received follow the selected period. Outstanding is always the current balance.</p>}
    </div></DialogContent></Dialog>
    <EmployeeFormDialog open={addOpen} onOpenChange={setAddOpen} />
    {editId && editEmployee && <EmployeeFormDialog open onOpenChange={v => { if (!v) setEditId(null); }} employee={editEmployee} />}
    {editId && editError && <Dialog open onOpenChange={() => setEditId(null)}><DialogContent><DialogHeader><DialogTitle>Employee unavailable</DialogTitle></DialogHeader><p className="text-sm text-muted-foreground">This employee could not be loaded.</p></DialogContent></Dialog>}
    {rolesFor && <EmployeeManageRoles userId={rolesFor} onClose={() => setRolesFor(null)} />}
    {exportOpen && <Suspense fallback={null}><EmployeeBalanceExportDialog open={exportOpen} onOpenChange={setExportOpen} /></Suspense>}
  </div>;
}
