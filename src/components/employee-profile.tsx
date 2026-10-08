import { FeatureHint } from "@/components/feature-hint";
import { useHighlightRecord } from "@/hooks/use-highlight-record";
import { EmployeeWalletCard, useEmployeeWalletSummary } from "@/components/employee-wallet-card";
import { EmployeeLoginCard, useEmployeeLogin, useEmployeeStatusToggle } from "@/components/employee-login-account";
import { EmployeeRoleAccess, EmployeeManageRoles, useRbaAdminData, rolesOf } from "@/components/rba/employee-role-access";
import { Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { SARAmount } from "@/components/sar-amount";
import {
  ArrowLeft, ArrowDownCircle, ArrowUpCircle, Pencil, Trash2, Share2,
  Phone, Store, IdCard, FileText, Plus, MoreVertical, Paperclip,
  MessageCircle, ShieldCheck, Download, SlidersHorizontal, Power, Search, Wallet, ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { EmployeeFormDialog, type EmployeeRow } from "@/components/employee-form-dialog";
import { EmployeeEntryDialog, type EntryRow } from "@/components/employee-entry-dialog";
import { EmployeeExpenseDialog } from "@/components/employee-expense-dialog";
import { shareEmployeeEntry } from "@/components/employee-share-card";
import { EmployeeEntryDetailDialog } from "@/components/employee-entry-detail-dialog";
import { buildEmployeeStatementImage, shareStatementBlobWhatsApp, type StatementInput } from "@/components/employee-history-share";
import { softDelete } from "@/lib/soft-delete";
import { sendAuditEmail } from "@/lib/audit-email";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { employeeReference, employeeScope, EmployeeStatusPill, EmployeeMoneyStrip, ProfileField, EmployeeDocumentRow, EmployeeActivity } from "@/components/employee-presentation";
import { computeWalletTotals } from "@/lib/employee-wallet";

export function EmployeeProfile({ employeeId, embedded = false, initialTab = "transactions" }: { employeeId: string; embedded?: boolean; initialTab?: string }) {
  useHighlightRecord();
  const [tab, setTab] = useState(initialTab === "wallet" ? "wallet" : "transactions");
  const [sheet, setSheet] = useState<null | "info" | "documents" | "activity">(initialTab === "access" ? "info" : initialTab === "documents" ? "documents" : initialTab === "activity" ? "activity" : null);
  const [manageOpen, setManageOpen] = useState(false);
  const [txnFilter, setTxnFilter] = useState("all");
  const [filterOpen, setFilterOpen] = useState(false);
  const [draft, setDraft] = useState({ type: "all", date: "all", from: "", to: "" });
  const [statementBlob, setStatementBlob] = useState<Blob | null>(null);
  const [txnSearch, setTxnSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const rba = useRbaAdminData();
  const toggleStatus = useEmployeeStatusToggle();
  const wallet = useEmployeeWalletSummary(employeeId);
  const qc = useQueryClient();
  const nav = useNavigate();

  const [editOpen, setEditOpen] = useState(false);
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryType, setEntryType] = useState<"given" | "received">("given");
  const [editEntry, setEditEntry] = useState<EntryRow | null>(null);
  const [delOpen, setDelOpen] = useState(false);
  const [delEntry, setDelEntry] = useState<EntryRow | null>(null);
  const [delEmployee, setDelEmployee] = useState(false);
  const [detailEntry, setDetailEntry] = useState<(EntryRow & { created_at?: string; created_by?: string | null }) | null>(null);

  const { user } = useAuth();
  const { data: isAdmin = false } = useQuery({
    queryKey: ["is-admin", user?.id],
    enabled: !!user?.id,
    queryFn: async () => {
      const { data } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user?.id ?? "")
        .eq("role", "admin")
        .maybeSingle();
      return !!data;
    },
  });

  const { data: employee, isLoading } = useQuery({
    queryKey: ["employees", employeeId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employees")
        .select("*")
        .eq("id", employeeId)
        .maybeSingle();
      if (error) throw error;
      return data as EmployeeRow | null;
    },
  });

  const { data: myUsername } = useQuery({ queryKey: ["my-username", user?.id], enabled: !!user?.id, queryFn: async () => { const { data } = await supabase.from("profiles").select("username,full_name").eq("id", user?.id ?? "").maybeSingle(); return (data as any)?.username || (data as any)?.full_name || user?.email || null; } });
  const login = useEmployeeLogin(isAdmin ? employee?.user_id : null);
  const linkedUser = rba.data?.users.find(u => u.id === employee?.user_id);
  const assignedRoles = rba.data ? rolesOf(linkedUser, rba.data) : [];
  const { data: entries = [] } = useQuery({
    queryKey: ["employee-entries", employeeId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employee_entries")
        .select("id, employee_id, entry_type, amount, txn_date, notes, attachment_url, created_at, created_by")
        .eq("employee_id", employeeId)
        .eq("is_deleted", false)
        .order("txn_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as (EntryRow & { created_at: string })[];
    },
  });

  const totals = useMemo(() => {
    const t = { given: 0, received: 0 };
    for (const e of entries) {
      if (e.entry_type === "given") t.given += Number(e.amount);
      else t.received += Number(e.amount);
    }
    return { ...t, balance: t.given - t.received };
  }, [entries]);

  const delEntryMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await softDelete("employee_entries", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Entry deleted");
      qc.invalidateQueries({ queryKey: ["employee-entries"] });
      qc.invalidateQueries({ queryKey: ["employees"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      setDelOpen(false);
      setDelEntry(null);
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete"),
  });

  const delEmpMut = useMutation({
    mutationFn: async () => {
      const { error } = await softDelete("employees", employeeId);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Employee removed");
      qc.invalidateQueries({ queryKey: ["employees"] });
      nav({ to: "/employees" });
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete employee"),
  });

  const statementKey = employee ? `${employee.id}|${employee.mobile}|${login.data?.username}|${myUsername}|${entries.slice(0,10).map(e => e.id + e.amount).join(",")}|${totals.balance}` : "";
  useEffect(() => {
    if (!employee) return; let alive = true; setStatementBlob(null);
    const t = setTimeout(() => { void buildEmployeeStatementImage({ employeeName: employee.name, shopName: employee.shop_name, mobile: employee.mobile, iqama: employee.iqama, employeeRef: employeeReference(employee.id), username: login.data?.username ?? null, generatedBy: myUsername ?? null, totalGiven: totals.given, totalReceived: totals.received, balance: totals.balance, entries: entries.slice(0, 10).map(e => ({ id: e.id, entry_type: e.entry_type, amount: Number(e.amount), txn_date: e.txn_date, notes: e.notes })) }).then(b => { if (alive) setStatementBlob(b); }).catch(() => {}); }, 300);
    return () => { alive = false; clearTimeout(t); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statementKey]);
  const visibleEntries = entries.filter(e => {
    if (txnFilter !== "all" && e.entry_type !== txnFilter) return false;
    const date = e.txn_date.slice(0,10);
    if (dateFilter === "custom" && (dateFrom && date < dateFrom || dateTo && date > dateTo)) return false;
    if (dateFilter === "month" && !date.startsWith(new Date().toISOString().slice(0,7))) return false;
    if (dateFilter === "prev_month") { const d = new Date(); const pm = new Date(d.getFullYear(), d.getMonth() - 1, 1); if (!date.startsWith(`${pm.getFullYear()}-${String(pm.getMonth()+1).padStart(2,"0")}`)) return false; }
    const q = txnSearch.trim().toLowerCase();
    return !q || [e.notes, e.id, e.entry_type, e.txn_date].some(v => v?.toLowerCase().includes(q));
  });
  if (isLoading) {
    return <div className="h-40 animate-pulse rounded-2xl bg-muted/40" />;
  }
  if (!employee) {
    return (
      <Card>
        <CardContent className="py-10 text-center">
          <p className="text-sm font-medium">Employee not found</p>
          <Link to="/employees" className="mt-3 inline-block text-xs text-primary underline">Back to employees</Link>
        </CardContent>
      </Card>
    );
  }

  const periodTotals = visibleEntries.reduce((t, e) => { if (e.entry_type === "given") t.given += Number(e.amount); else t.received += Number(e.amount); return t; }, { given: 0, received: 0 });
  const shareStatement = async () => {
    try {
      const blob = statementBlob ?? await buildEmployeeStatementImage(statement);
      const res = await shareStatementBlobWhatsApp(blob, statement);
      if (res.kind === "fallback-link") toast.message("Statement image saved — attach it in the WhatsApp chat.");
    } catch (e: any) { toast.error(e?.message || "Failed to share statement"); }
  };
  const periodLabel = () => {
    const f = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }); const n = new Date();
    if (dateFilter === "month") return `${f(new Date(n.getFullYear(), n.getMonth(), 1))} – ${f(new Date(n.getFullYear(), n.getMonth()+1, 0))}`;
    if (dateFilter === "prev_month") return `${f(new Date(n.getFullYear(), n.getMonth()-1, 1))} – ${f(new Date(n.getFullYear(), n.getMonth(), 0))}`;
    if (dateFilter === "custom") return `${dateFrom ? f(new Date(dateFrom)) : "Start"} – ${dateTo ? f(new Date(dateTo)) : "Today"}`;
    return "All Dates";
  };
  const exportStatement = async () => {
    if (!visibleEntries.length) { toast.message("No transactions found for the selected filter."); return; }
    try {
      const [{ default: JsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
      const doc = new JsPDF({ unit: "mm", format: "a4" }); const W = doc.internal.pageSize.getWidth();
      doc.setFont("helvetica", "bold"); doc.setFontSize(15); doc.text("ShRiAh Group", 14, 16);
      doc.setFontSize(12); doc.text("Employee Transaction Statement", 14, 23);
      doc.setFont("helvetica", "normal"); doc.setFontSize(9);
      const info = [`Employee: ${employee.name}`, `Employee ID: ${employeeReference(employee.id)}`, employee.mobile ? `Phone: ${employee.mobile}` : "", login.data?.username ? `Username: ${login.data.username}` : "", `Statement Period: ${periodLabel()}${txnFilter !== "all" ? ` · ${txnFilter === "given" ? "Money Given" : "Money Received"} only` : ""}`].filter(Boolean);
      info.forEach((l, i) => doc.text(l, 14, 31 + i * 5));
      let y = 31 + info.length * 5 + 3;
      const fmt = (n: number) => `SAR ${n.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
      doc.setFont("helvetica", "bold"); doc.text(`Total Given: ${fmt(periodTotals.given)}     Total Received: ${fmt(periodTotals.received)}     Outstanding: ${fmt(periodTotals.given - periodTotals.received)}`, 14, y);
      const chron = [...visibleEntries].reverse(); let run = 0;
      const body = chron.map(e => { const g = e.entry_type === "given"; run += g ? Number(e.amount) : -Number(e.amount); return [new Date(e.created_at ?? e.txn_date).toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }), g ? "Money Given" : "Money Received", e.notes || `Ref ${e.id.slice(0,8).toUpperCase()}`, g ? fmt(Number(e.amount)) : "", g ? "" : fmt(Number(e.amount)), fmt(run)]; }).reverse();
      const by = myUsername ?? "—"; const on = new Date().toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
      autoTable(doc, { startY: y + 5, head: [["Date", "Type", "Reference / Note", "Given", "Received", "Balance"]], body, styles: { fontSize: 9, cellPadding: 2 }, headStyles: { fillColor: [15, 148, 136] }, columnStyles: { 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } }, margin: { bottom: 20 },
        didDrawPage: () => { const H = doc.internal.pageSize.getHeight(); doc.setFont("helvetica", "normal"); doc.setFontSize(8); doc.text(`Generated on: ${on}   ·   Generated by: ${by}`, 14, H - 10); } });
      const pages = doc.getNumberOfPages();
      for (let i = 1; i <= pages; i++) { doc.setPage(i); doc.setFontSize(8); doc.text(`Page ${i} of ${pages}`, W - 14, doc.internal.pageSize.getHeight() - 10, { align: "right" }); }
      const blob = doc.output("blob"); const fileName = `${employee.name.replace(/\s+/g, "-")}-statement.pdf`;
      const file = new File([blob], fileName, { type: "application/pdf" }); const n: any = navigator;
      if (n.share && (!n.canShare || n.canShare({ files: [file] }))) { try { await n.share({ files: [file], title: `${employee.name} — Transaction Statement` }); return; } catch (err: any) { if (err?.name === "AbortError") return; } }
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = fileName; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
      toast.success("Statement PDF downloaded");
    } catch (e: any) { toast.error(e?.message || "Could not export statement"); }
  };
  const sheetCls = "max-w-lg max-sm:top-auto max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none overflow-y-auto";
  const statement: StatementInput = {
    employeeName: employee.name,
    shopName: employee.shop_name,
    mobile: employee.mobile,
    iqama: employee.iqama,
    employeeRef: employeeReference(employee.id),
    username: login.data?.username ?? null,
    generatedBy: myUsername ?? null,
    totalGiven: totals.given,
    totalReceived: totals.received,
    balance: totals.balance,
    entries: entries.slice(0, 10).map((e) => ({
      id: e.id,
      entry_type: e.entry_type,
      amount: Number(e.amount),
      txn_date: e.txn_date,
      notes: e.notes,
    })),
  };

  return (
    <div className={cn("min-w-0 space-y-4 pb-24", !embedded && "animate-fade-in")}>
      <header className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-1">
        {!embedded ? <Button asChild variant="ghost" size="icon" aria-label="Back to employees" className="-ml-2 text-muted-foreground"><Link to="/employees"><ArrowLeft className="h-4 w-4" /></Link></Button> : <span />}
        <h1 className="flex min-w-0 items-center gap-1 text-lg font-bold"><span className="truncate">{employee.name}</span><FeatureHint id="empd.name" /></h1>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" aria-label="Share statement on WhatsApp" className="text-success" onClick={() => void shareStatement()}><MessageCircle className="h-5 w-5" /></Button><FeatureHint id="empd.whatsapp" className="-ml-1 mr-1" />
          <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Employee actions"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end"><p className="flex items-center justify-between gap-2 px-2 py-1 text-[10px] uppercase tracking-wider text-muted-foreground">Employee menu<FeatureHint id="empd.menu" /></p>
            <DropdownMenuItem onClick={() => setSheet("info")}><IdCard className="h-4 w-4" />Employee Info<FeatureHint id="empd.info" className="ml-auto" /></DropdownMenuItem>
            {isAdmin && <DropdownMenuItem onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit Employee<FeatureHint id="empd.edit" className="ml-auto" /></DropdownMenuItem>}
            {isAdmin && employee.user_id && !linkedUser?.isAdmin && <DropdownMenuItem onClick={() => setManageOpen(true)}><ShieldCheck className="h-4 w-4" />Manage Roles &amp; Access<FeatureHint id="empd.roles" className="ml-auto" /></DropdownMenuItem>}
            <DropdownMenuItem onClick={() => setSheet("documents")}><FileText className="h-4 w-4" />Documents<FeatureHint id="empd.documents" className="ml-auto" /></DropdownMenuItem>
            <DropdownMenuItem onClick={() => void exportStatement()}><Download className="h-4 w-4" />Export Statement<FeatureHint id="empd.export" className="ml-auto" /></DropdownMenuItem>
            {isAdmin && <DropdownMenuItem onClick={() => setSheet("activity")}><ChevronRight className="h-4 w-4" />Activity Log<FeatureHint id="empd.activity" className="ml-auto" /></DropdownMenuItem>}
            {isAdmin && employee.user_id && <DropdownMenuItem onClick={() => setSheet("info")}><ShieldCheck className="h-4 w-4" />Reset Password<FeatureHint id="empd.reset" className="ml-auto" /></DropdownMenuItem>}
            {isAdmin && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => void toggleStatus(employee, employee.status === "inactive")}><Power className="h-4 w-4" />{employee.status === "inactive" ? "Activate Employee" : "Make Inactive"}<FeatureHint id={employee.status === "inactive" ? "empd.activate" : "empd.inactive"} className="ml-auto" /></DropdownMenuItem><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDelEmployee(true)}><Trash2 className="h-4 w-4" />Remove Employee<FeatureHint id="empd.remove" className="ml-auto" /></DropdownMenuItem></>}
          </DropdownMenuContent></DropdownMenu>
        </div>
      </header>
      <Tabs value={tab} onValueChange={setTab} className="min-w-0">
        <TabsList className="grid h-auto w-full grid-cols-2 rounded-none border-b border-border/60 bg-transparent p-0">{[["transactions","Transactions"],["wallet","Employee Wallet"]].map(([v,l]) => <TabsTrigger key={v} value={v} className="h-11 gap-1 rounded-none border-b-2 border-transparent text-sm data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">{l}<FeatureHint id={v === "wallet" ? "empd.tab.wallet" : "empd.tab.transactions"} /></TabsTrigger>)}</TabsList>
        <TabsContent value="transactions" className="mt-4 space-y-3">
          <EmployeeMoneyStrip items={[{ label: "Given", value: totals.given, tone: "text-destructive", hint: "empd.given" }, { label: "Received", value: totals.received, tone: "text-success", hint: "empd.received" }, { label: "Outstanding", value: totals.balance, hint: "empd.outstanding" }]} />
          <div className="flex items-center justify-end gap-3 text-[10px] text-muted-foreground"><span className="flex items-center gap-0.5">Date<FeatureHint id="empd.date" /></span><span className="flex items-center gap-0.5">Filter<FeatureHint id="empd.filter" /></span><span className="flex items-center gap-0.5">Add<FeatureHint id="empd.add" /></span><span className="flex items-center gap-0.5">Rows<FeatureHint id="empd.row" /></span></div>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-2"><Select value={dateFilter} onValueChange={setDateFilter}><SelectTrigger className="h-9 min-w-0 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All Dates</SelectItem><SelectItem value="month">This Month</SelectItem><SelectItem value="prev_month">Previous Month</SelectItem><SelectItem value="custom">Custom Date Range</SelectItem></SelectContent></Select>
            <Button size="sm" variant="outline" className="relative h-9 rounded-lg" onClick={() => { setDraft({ type: txnFilter, date: dateFilter, from: dateFrom, to: dateTo }); setFilterOpen(true); }}><SlidersHorizontal className="h-4 w-4" />Filter{(txnFilter !== "all" || dateFilter !== "all") && <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-primary" />}</Button>
            <Button size="sm" className="h-9 rounded-lg" onClick={() => { setEntryType(txnFilter === "received" ? "received" : "given"); setEditEntry(null); setEntryOpen(true); }}><Plus className="h-4 w-4" />Add</Button></div>
          {dateFilter === "custom" && <div className="grid grid-cols-2 gap-2"><Input type="date" aria-label="From date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="h-9 min-w-0" /><Input type="date" aria-label="To date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="h-9 min-w-0" /></div>}
          <div className="divide-y divide-border/60">{visibleEntries.map(e => { const given = e.entry_type === "given"; return <Button key={e.id} variant="ghost" data-record-id={e.id} className="grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-none px-0 py-3 text-left" onClick={() => setDetailEntry(e)}><span className="min-w-0"><span className="flex items-center gap-2 text-sm font-semibold">{given ? "Money Given" : "Money Received"}{e.attachment_url && <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />}</span><span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">{new Date(e.created_at ?? e.txn_date).toLocaleString(undefined, { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })}</span><span className="mt-0.5 block truncate text-xs font-normal text-muted-foreground">{e.notes || `Ref ${e.id.slice(0,8).toUpperCase()}`}</span></span><SARAmount value={given ? -Number(e.amount) : Number(e.amount)} size="sm" showSign className={cn("shrink-0", given ? "text-destructive" : "text-success")} /></Button>; })}</div>
          {!visibleEntries.length && <p className="py-6 text-center text-sm text-muted-foreground">No matching transactions.</p>}
        </TabsContent>
        <TabsContent value="wallet" className="mt-4 space-y-4">{isAdmin ? <EmployeeExpensesAdminSection employeeId={employeeId} /> : <EmployeeWalletCard employeeId={employee.id} />}</TabsContent>
      </Tabs>
      <Dialog open={sheet === "info"} onOpenChange={v => !v && setSheet(null)}><DialogContent className={sheetCls}><DialogHeader><DialogTitle>Employee Info</DialogTitle></DialogHeader><div className="space-y-5">
        <dl className="grid grid-cols-2 gap-4"><ProfileField label="Name">{employee.name}</ProfileField><ProfileField label="Employee ID">{employeeReference(employee.id)}</ProfileField><ProfileField label="Phone">{employee.mobile}</ProfileField><ProfileField label="Username">{login.data?.username}</ProfileField><ProfileField label="Status"><EmployeeStatusPill active={employee.status !== "inactive"} /></ProfileField><ProfileField label="Monthly salary"><SARAmount value={employee.monthly_salary} size="sm" bold={false} /></ProfileField><ProfileField label="Joined">{employee.created_at ? new Date(employee.created_at).toLocaleDateString() : "—"}</ProfileField><ProfileField label="Role(s)">{linkedUser?.isAdmin ? "Admin" : assignedRoles.map(r => r.name).join(", ") || "No role assigned"}</ProfileField><ProfileField label="Shop scope">{employeeScope(linkedUser, rba.data, employee.shop_name)}</ProfileField><ProfileField label="Cashier scope">{linkedUser ? linkedUser.assigns.length ? linkedUser.assigns.map(a => a.scope === "hide" ? "No shop visibility" : a.cashierIds.length ? rba.data?.cashiers.filter(c => a.cashierIds.includes(c.id)).map(c => c.name).join(", ") : a.scope === "specific" && !a.shopIds.length ? "Not assigned" : "All cashiers in assigned shops").join(" · ") : "Not assigned" : "—"}</ProfileField><ProfileField label="Iqama">{employee.iqama}</ProfileField><ProfileField label="Wallet balance">{wallet.data ? <SARAmount value={computeWalletTotals(wallet.data.rows).balance} size="sm" /> : "—"}</ProfileField></dl>
        {employee.notes && <div><p className="text-xs text-muted-foreground">Notes</p><p className="mt-1 whitespace-pre-wrap text-sm">{employee.notes}</p></div>}
        {employee.user_id && isAdmin ? <EmployeeLoginCard employeeId={employee.id} userId={employee.user_id} compact /> : <p className="text-sm text-muted-foreground">{employee.user_id ? "Login account linked" : "App login not enabled"}</p>}
        {isAdmin && <EmployeeRoleAccess userId={employee.user_id} compact />}
      </div></DialogContent></Dialog>
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}><DialogContent className={sheetCls}><DialogHeader><DialogTitle>Filter transactions</DialogTitle></DialogHeader><div className="space-y-5">
        {([["Transaction Type", "type", [["all","All Transactions"],["given","Money Given"],["received","Money Received"]]], ["Date", "date", [["all","All Dates"],["month","This Month"],["prev_month","Previous Month"],["custom","Custom Date Range"]]]] as const).map(([title, key, opts]) => <div key={key} className="space-y-2"><p className="text-xs font-semibold">{title}</p><div className="grid gap-1.5">{opts.map(([v,l]) => <div key={v} className="relative"><button type="button" onClick={() => setDraft(d => ({ ...d, [key]: v }))} className={cn("flex h-11 items-center gap-3 rounded-xl border px-3 text-left text-sm", draft[key] === v ? "border-primary bg-primary/5 text-primary" : "border-border/60")}><span className={cn("h-4 w-4 rounded-full border-2", draft[key] === v ? "border-primary bg-primary" : "border-muted-foreground/40")} />{l}</button><FeatureHint id={({ all: key === "type" ? "empd.f.all" : "empd.f.alldates", given: "empd.f.given", received: "empd.f.received", month: "empd.f.month", prev_month: "empd.f.prev", custom: "empd.f.custom" } as Record<string, string>)[v]} className="absolute right-3 top-3.5" /></div>)}</div></div>)}
        {draft.date === "custom" && <div className="grid grid-cols-2 gap-2"><Input type="date" aria-label="From" value={draft.from} onChange={e => setDraft(d => ({ ...d, from: e.target.value }))} /><Input type="date" aria-label="To" value={draft.to} onChange={e => setDraft(d => ({ ...d, to: e.target.value }))} /></div>}
        <div className="grid grid-cols-2 gap-2"><Button variant="outline" onClick={() => setDraft({ type: "all", date: "all", from: "", to: "" })}>Reset<FeatureHint id="empd.f.reset" /></Button><Button onClick={() => { setTxnFilter(draft.type); setDateFilter(draft.date); setDateFrom(draft.from); setDateTo(draft.to); setFilterOpen(false); }}>Apply Filter<FeatureHint id="empd.f.apply" className="text-primary-foreground/70" /></Button></div>
      </div></DialogContent></Dialog>
      <Dialog open={sheet === "documents"} onOpenChange={v => !v && setSheet(null)}><DialogContent className={sheetCls}><DialogHeader><DialogTitle>Documents</DialogTitle></DialogHeader><div className="space-y-2">{employee.attachment_url && <EmployeeDocumentRow url={employee.attachment_url} title="Employee document" subtitle={employee.iqama ? `Iqama ${employee.iqama}` : employee.name} />}{entries.filter(e => e.attachment_url).map(e => <EmployeeDocumentRow key={e.id} url={e.attachment_url ?? ""} title={e.entry_type === "given" ? "Money Given attachment" : "Money Received attachment"} subtitle={new Date(e.txn_date).toLocaleDateString()} />)}{wallet.data?.rows.filter(e => e.attachment_url).map(e => <EmployeeDocumentRow key={e.id} url={e.attachment_url ?? ""} title={e.category || (e.kind === "deposit" ? "Deposit attachment" : "Expense attachment")} subtitle={new Date(e.txn_date).toLocaleDateString()} />)}{!employee.attachment_url && !entries.some(e => e.attachment_url) && !wallet.data?.rows.some(e => e.attachment_url) && <p className="py-6 text-sm text-muted-foreground">No attachments yet.</p>}</div></DialogContent></Dialog>
      <Dialog open={sheet === "activity"} onOpenChange={v => !v && setSheet(null)}><DialogContent className={sheetCls}><DialogHeader><DialogTitle>Activity Log</DialogTitle></DialogHeader>{isAdmin ? <EmployeeActivity employeeId={employee.id} userId={employee.user_id} entryIds={entries.map(e => e.id)} /> : <p className="py-6 text-sm text-muted-foreground">Activity is available to administrators.</p>}</DialogContent></Dialog>
      {manageOpen && employee.user_id && <EmployeeManageRoles userId={employee.user_id} onClose={() => setManageOpen(false)} />}

      <EmployeeFormDialog open={editOpen} onOpenChange={setEditOpen} employee={employee} />
      <EmployeeEntryDialog
        open={entryOpen}
        onOpenChange={setEntryOpen}
        employeeId={employeeId}
        initialType={entryType}
        entry={editEntry}
      />

      <EmployeeEntryDetailDialog
        open={!!detailEntry}
        onOpenChange={(v) => { if (!v) setDetailEntry(null); }}
        entry={detailEntry}
        employeeName={employee.name}
        isAdmin={isAdmin}
        onEdit={() => {
          if (!detailEntry) return;
          setEditEntry(detailEntry);
          setDetailEntry(null);
          setEntryOpen(true);
        }}
        onDelete={() => {
          if (!detailEntry) return;
          setDelEntry(detailEntry);
          setDetailEntry(null);
          setDelOpen(true);
        }}
        onShare={() => {
          if (!detailEntry) return;
          shareEmployeeEntry({
            employeeName: employee.name,
            shopName: employee.shop_name,
            amount: Number(detailEntry.amount),
            entryType: detailEntry.entry_type,
            date: new Date(detailEntry.txn_date).toLocaleDateString(),
            notes: detailEntry.notes,
            balanceAfter: totals.balance,
          });
        }}
      />

      <AlertDialog open={delOpen} onOpenChange={setDelOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              The linked transaction will also be removed. Cash balances will update automatically.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => delEntry && delEntryMut.mutate(delEntry.id)}
              className="bg-destructive text-destructive-foreground"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={delEmployee} onOpenChange={setDelEmployee}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this employee?</AlertDialogTitle>
            <AlertDialogDescription>
              All entries will be removed and linked transactions reversed. Admin only.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => delEmpMut.mutate()}
              className="bg-destructive text-destructive-foreground"
            >
              Remove
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// --- Admin: Employee Wallet section (tracking only, no accounting impact) ---
function EmployeeExpensesAdminSection({ employeeId }: { employeeId: string }) {
  const qc = useQueryClient();
  const [expDlgOpen, setExpDlgOpen] = useState(false);
  const [editExp, setEditExp] = useState<any>(null);
  const [delExp, setDelExp] = useState<any>(null);
  const [dlgKind, setDlgKind] = useState<"expense" | "deposit">("expense");

  const { data: rows = [] } = useQuery({
    queryKey: ["employee-wallet", employeeId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("employee_expenses")
        .select("id, employee_id, kind, status, amount, category, note, txn_date, attachment_url, created_at, created_by")
        .eq("employee_id", employeeId)
        .eq("is_deleted", false)
        .order("txn_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as any[];
    },
  });

  const totals = (() => {
    const monthPrefix = new Date().toISOString().slice(0, 7);
    let d = 0, e = 0, dm = 0, em = 0;
    for (const r of rows) {
      const amt = Number(r.amount);
      if (r.kind === "deposit") {
        if (r.status === "verified") { d += amt; if (r.txn_date.startsWith(monthPrefix)) dm += amt; }
      } else {
        e += amt; if (r.txn_date.startsWith(monthPrefix)) em += amt;
      }
    }
    return { deposit: d, expense: e, balance: d - e, depositMonth: dm, expenseMonth: em };
  })();

  const verifyMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from("employee_expenses")
        .update({ status: "verified", verified_at: new Date().toISOString() }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deposit verified");
      qc.invalidateQueries({ queryKey: ["employee-wallet"] });
    },
    onError: (e: any) => toast.error(e.message || "Failed"),
  });

  const delMut = useMutation({
    mutationFn: async (row: any) => {
      const { error } = await (supabase as any).from("employee_expenses").delete().eq("id", row.id);
      if (error) throw error;
      sendAuditEmail({
        action: "deleted", module: "Employee Wallet",
        recordId: row.id, amount: Number(row.amount), notes: row.note,
        oldValues: { employee_id: row.employee_id, kind: row.kind, amount: row.amount, category: row.category, note: row.note, txn_date: row.txn_date, attachment_url: row.attachment_url },
      });
    },
    onSuccess: () => {
      toast.success("Entry deleted");
      qc.invalidateQueries({ queryKey: ["employee-wallet"] });
      setDelExp(null);
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete"),
  });

  const openNew = (k: "expense" | "deposit") => { setDlgKind(k); setEditExp(null); setExpDlgOpen(true); };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div>
          <h3 className="flex items-center gap-1 text-sm font-semibold">Employee Wallet<FeatureHint id="empd.tab.wallet" /></h3>
          <p className="text-[10px] text-muted-foreground">
            Tracking only — does not affect company accounting.
          </p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => openNew("expense")}>
            <Plus className="h-3.5 w-3.5" /> Expense<FeatureHint id="empd.w.addExpense" />
          </Button>
          <Button size="sm" variant="outline" onClick={() => openNew("deposit")}>
            <Plus className="h-3.5 w-3.5" /> Deposit<FeatureHint id="empd.w.addDeposit" />
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-border/60 border-y border-border/60 py-3">
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground flex items-center gap-0.5">Balance<FeatureHint id="empd.w.balance" /></p>
          <SARAmount value={totals.balance} size="sm" className={totals.balance >= 0 ? "text-primary" : "text-destructive"} />
        </div>
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground flex items-center gap-0.5">Deposit<FeatureHint id="empd.w.deposit" /></p>
          <SARAmount value={totals.deposit} size="sm" className="text-success" />
        </div>
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground flex items-center gap-0.5">Expense<FeatureHint id="empd.w.expense" /></p>
          <SARAmount value={totals.expense} size="sm" className="text-destructive" />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">No wallet entries yet.</p>
      ) : (
        <div className="space-y-1">
          <p className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-muted-foreground">Wallet activity<FeatureHint id="empd.w.activity" /></p>
          {rows.map((e) => {
            const isDep = e.kind === "deposit";
            return (
              <div key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/50 py-3 text-xs">
                <div className={cn(
                  "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                  isDep ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive",
                )}>
                  {isDep ? <ArrowDownCircle className="h-4 w-4" /> : <ArrowUpCircle className="h-4 w-4" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold">{isDep ? "Deposit" : (e.category ?? "Expense")}</span>
                    {e.attachment_url && (
                      <a href={e.attachment_url} target="_blank" rel="noreferrer" className="text-primary">
                        <Paperclip className="h-3 w-3" />
                      </a>
                    )}
                    <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Wallet entry actions"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
                   {e.status === "pending" && <DropdownMenuItem onClick={() => verifyMut.mutate(e.id)}>Verify deposit</DropdownMenuItem>}
                   <DropdownMenuItem onClick={() => { setDlgKind(e.kind); setEditExp(e); setExpDlgOpen(true); }}><Pencil className="h-4 w-4" />Edit</DropdownMenuItem>
                   <DropdownMenuSeparator /><DropdownMenuItem className="text-destructive" onClick={() => setDelExp(e)}><Trash2 className="h-4 w-4" />Delete</DropdownMenuItem>
                 </DropdownMenuContent></DropdownMenu>
               </div>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {new Date(e.txn_date).toLocaleDateString()} · {e.note}
                  </p>
                </div>
                <SARAmount value={Number(e.amount)} size="sm" className={isDep ? "text-success" : "text-destructive"} />
              </div>
            );
          })}
        </div>
      )}

      <EmployeeExpenseDialog
        open={expDlgOpen}
        onOpenChange={setExpDlgOpen}
        employeeId={employeeId}
        expense={editExp}
        initialKind={dlgKind}
        isAdmin
      />

      <AlertDialog open={!!delExp} onOpenChange={(v) => { if (!v) setDelExp(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this wallet entry?</AlertDialogTitle>
            <AlertDialogDescription>
              Wallet-only record. Does not affect any company accounting.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground"
              onClick={() => delExp && delMut.mutate(delExp)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}


