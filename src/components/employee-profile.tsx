import { useHighlightRecord } from "@/hooks/use-highlight-record";
import { EmployeeWalletCard, useEmployeeWalletSummary } from "@/components/employee-wallet-card";
import { EmployeeLoginCard, useEmployeeLogin, useEmployeeStatusToggle } from "@/components/employee-login-account";
import { EmployeeRoleAccess, EmployeeManageRoles, useRbaAdminData, rolesOf } from "@/components/rba/employee-role-access";
import { Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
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
  MessageCircle, ShieldCheck, Power, Search, Wallet, ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { EmployeeFormDialog, type EmployeeRow } from "@/components/employee-form-dialog";
import { EmployeeEntryDialog, type EntryRow } from "@/components/employee-entry-dialog";
import { EmployeeExpenseDialog } from "@/components/employee-expense-dialog";
import { shareEmployeeEntry } from "@/components/employee-share-card";
import { EmployeeEntryDetailDialog } from "@/components/employee-entry-detail-dialog";
import { shareEmployeeStatementWhatsApp, downloadStatementImage, type StatementInput } from "@/components/employee-history-share";
import { softDelete } from "@/lib/soft-delete";
import { sendAuditEmail } from "@/lib/audit-email";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { employeeReference, employeeScope, EmployeeStatusPill, EmployeeMoneyStrip, ProfileField, EmployeeDocumentRow, EmployeeActivity } from "@/components/employee-presentation";
import { computeWalletTotals } from "@/lib/employee-wallet";

export function EmployeeProfile({ employeeId, embedded = false, initialTab = "overview" }: { employeeId: string; embedded?: boolean; initialTab?: string }) {
  useHighlightRecord();
  const [tab, setTab] = useState(initialTab);
  const [manageOpen, setManageOpen] = useState(false);
  const [txnFilter, setTxnFilter] = useState("all");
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

  const visibleEntries = entries.filter(e => {
    if (txnFilter !== "all" && e.entry_type !== txnFilter) return false;
    const date = e.txn_date.slice(0,10);
    if (dateFilter === "custom" && (dateFrom && date < dateFrom || dateTo && date > dateTo)) return false;
    if (dateFilter === "month" && !date.startsWith(new Date().toISOString().slice(0,7))) return false;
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

  const statement: StatementInput = {
    employeeName: employee.name,
    shopName: employee.shop_name,
    mobile: employee.mobile,
    iqama: employee.iqama,
    totalGiven: totals.given,
    totalReceived: totals.received,
    balance: totals.balance,
    entries: entries.map((e) => ({
      id: e.id,
      entry_type: e.entry_type,
      amount: Number(e.amount),
      txn_date: e.txn_date,
      notes: e.notes,
    })),
  };

  return (
    <div className={cn("min-w-0 space-y-5", !embedded && "animate-fade-in")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <Link to="/employees" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Employees</Link>
        <DropdownMenu><DropdownMenuTrigger asChild><Button variant="ghost" size="icon" aria-label="Employee profile actions"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger><DropdownMenuContent align="end">
          {isAdmin && <DropdownMenuItem onClick={() => setEditOpen(true)}><Pencil className="h-4 w-4" />Edit Employee</DropdownMenuItem>}
          {isAdmin && employee.user_id && !linkedUser?.isAdmin && <DropdownMenuItem onClick={() => setManageOpen(true)}><ShieldCheck className="h-4 w-4" />Manage Access</DropdownMenuItem>}
          <DropdownMenuItem onClick={() => setTab("transactions")}><FileText className="h-4 w-4" />Transactions</DropdownMenuItem>
          <DropdownMenuItem onClick={() => setTab("wallet")}><Wallet className="h-4 w-4" />View Wallet</DropdownMenuItem>
          {isAdmin && <><DropdownMenuSeparator /><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => void toggleStatus(employee, employee.status === "inactive")}><Power className="h-4 w-4" />{employee.status === "inactive" ? "Activate Employee" : "Make Inactive"}</DropdownMenuItem><DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDelEmployee(true)}><Trash2 className="h-4 w-4" />Remove Employee</DropdownMenuItem></>}
        </DropdownMenuContent></DropdownMenu>
      </div>
      <header className="flex min-w-0 items-start gap-4 py-2">
        <div className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-primary/10 text-lg font-semibold text-primary">{employee.name.split(/\s+/).map(s => s[0]).slice(0,2).join("").toUpperCase()}</div>
        <div className="min-w-0 flex-1"><h1 className="break-words text-xl font-bold">{employee.name}</h1><p className="mt-1 text-xs text-muted-foreground">{employeeReference(employee.id)}</p><div className="mt-2 flex flex-wrap items-center gap-2"><EmployeeStatusPill active={employee.status !== "inactive"} /><span className="text-xs text-muted-foreground">{linkedUser?.isAdmin ? "Admin" : assignedRoles[0]?.name ?? employee.shop_name ?? "Employee"}</span></div><p className="mt-2 text-xs text-muted-foreground">{employeeScope(linkedUser, rba.data, employee.shop_name)}</p>{login.data?.username && <p className="mt-1 text-xs text-muted-foreground">Username: {login.data.username}</p>}</div>
      </header>
      <dl className="grid grid-cols-2 gap-x-4 gap-y-5 rounded-2xl border border-border/60 bg-card p-4 sm:grid-cols-4">
        <ProfileField label="Phone">{employee.mobile}</ProfileField>
        <ProfileField label="Monthly salary"><SARAmount value={employee.monthly_salary} size="sm" bold={false} /></ProfileField>
        <ProfileField label="Wallet balance">{wallet.data ? <SARAmount value={computeWalletTotals(wallet.data.rows).balance} size="sm" /> : "—"}</ProfileField>
        <ProfileField label="Joined">{employee.created_at ? new Date(employee.created_at).toLocaleDateString() : "—"}</ProfileField>
      </dl>
      <Tabs value={tab} onValueChange={setTab} className="min-w-0">
        <div className="max-w-full overflow-x-auto border-b border-border/60"><TabsList className="h-auto w-max justify-start gap-1 rounded-none bg-transparent p-0">{["overview", "transactions", "wallet", "access", "documents", "activity"].map(t => <TabsTrigger key={t} value={t} className="h-12 rounded-none border-b-2 border-transparent px-3 text-xs capitalize data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:text-primary data-[state=active]:shadow-none">{t}</TabsTrigger>)}</TabsList></div>
        <TabsContent value="overview" className="mt-5 space-y-5">
          <Accordion type="single" collapsible defaultValue="personal">
            <AccordionItem value="personal"><AccordionTrigger className="font-semibold">Personal information</AccordionTrigger><AccordionContent><dl className="grid grid-cols-2 gap-5"><ProfileField label="Name">{employee.name}</ProfileField><ProfileField label="Employee ID">{employeeReference(employee.id)}</ProfileField><ProfileField label="Phone">{employee.mobile}</ProfileField><ProfileField label="Email">{login.data?.email && !login.data.email.endsWith("@users.local") ? login.data.email : "—"}</ProfileField><ProfileField label="Iqama">{employee.iqama}</ProfileField><ProfileField label="Monthly salary"><SARAmount value={employee.monthly_salary} size="sm" bold={false} /></ProfileField></dl>{employee.notes && <div className="mt-5"><p className="text-xs text-muted-foreground">Notes</p><p className="mt-1 whitespace-pre-wrap text-sm">{employee.notes}</p></div>}</AccordionContent></AccordionItem>
            <AccordionItem value="employment"><AccordionTrigger className="font-semibold">Employment</AccordionTrigger><AccordionContent><dl className="grid grid-cols-2 gap-5"><ProfileField label="Employee status"><EmployeeStatusPill active={employee.status !== "inactive"} /></ProfileField><ProfileField label="Joined">{employee.created_at ? new Date(employee.created_at).toLocaleDateString() : "—"}</ProfileField><ProfileField label="Shop">{employee.shop_name}</ProfileField><ProfileField label="Cashier scope">{linkedUser ? linkedUser.assigns.length ? linkedUser.assigns.map(a => a.scope === "hide" ? "No shop visibility" : a.cashierIds.length ? rba.data?.cashiers.filter(c => a.cashierIds.includes(c.id)).map(c => c.name).join(", ") : a.scope === "specific" && !a.shopIds.length ? "Not assigned" : "All cashiers in assigned shops").join(" · ") : "Not assigned" : "—"}</ProfileField></dl></AccordionContent></AccordionItem>
            <AccordionItem value="login"><AccordionTrigger className="font-semibold">Login account</AccordionTrigger><AccordionContent>{employee.user_id && isAdmin ? <EmployeeLoginCard employeeId={employee.id} userId={employee.user_id} compact /> : <p className="text-sm text-muted-foreground">{employee.user_id ? "Login account linked" : "App login not enabled"}</p>}</AccordionContent></AccordionItem>
            <AccordionItem value="roles"><AccordionTrigger className="font-semibold">Assigned roles</AccordionTrigger><AccordionContent>{linkedUser?.isAdmin ? <Badge variant="secondary">Admin · full access</Badge> : <div className="flex flex-wrap gap-1.5">{assignedRoles.length ? assignedRoles.map(r => <Badge key={r.id} variant="secondary" className="rounded-full">{r.name}{r.off ? " · Disabled" : ""}</Badge>) : <p className="text-sm text-muted-foreground">No role assigned</p>}</div>}<Button variant="link" size="sm" className="mt-2 h-auto px-0 text-xs" onClick={() => setTab("access")}>View Full Access<ChevronRight className="h-3 w-3" /></Button></AccordionContent></AccordionItem>
          </Accordion>
          <div className="flex items-center justify-between gap-3"><h2 className="text-sm font-semibold">Recent transactions</h2><Button variant="link" size="sm" className="h-auto px-0 text-xs" onClick={() => setTab("transactions")}>View all<ChevronRight className="h-3 w-3" /></Button></div>
          {entries.length ? <div className="divide-y divide-border/60">{entries.slice(0,3).map(e => <Button key={e.id} variant="ghost" className="h-auto min-h-16 w-full justify-between gap-3 rounded-none px-0 text-left" onClick={() => setDetailEntry(e)}><span className="min-w-0"><span className="block text-sm">{e.entry_type === "given" ? "Money Given" : "Money Received"}</span><span className="block text-xs text-muted-foreground">{new Date(e.txn_date).toLocaleDateString()}</span></span><SARAmount value={e.entry_type === "given" ? -Number(e.amount) : Number(e.amount)} showSign size="sm" className={e.entry_type === "given" ? "text-destructive" : "text-success"} /></Button>)}</div> : <p className="text-sm text-muted-foreground">No transactions yet.</p>}
        </TabsContent>
        <TabsContent value="transactions" className="mt-5 space-y-4">
          <EmployeeMoneyStrip items={[{ label: "Total Given", value: totals.given, tone: "text-destructive" }, { label: "Total Received", value: totals.received, tone: "text-success" }, { label: "Balance", value: totals.balance }]} />
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2"><h2 className="text-sm font-semibold">Transactions</h2><DropdownMenu><DropdownMenuTrigger asChild><Button variant="outline" size="sm"><Plus className="h-4 w-4" />Add entry</Button></DropdownMenuTrigger><DropdownMenuContent align="end"><DropdownMenuItem onClick={() => { setEntryType("given"); setEditEntry(null); setEntryOpen(true); }}><ArrowUpCircle className="h-4 w-4" />Money Given</DropdownMenuItem><DropdownMenuItem onClick={() => { setEntryType("received"); setEditEntry(null); setEntryOpen(true); }}><ArrowDownCircle className="h-4 w-4" />Money Received</DropdownMenuItem></DropdownMenuContent></DropdownMenu></div>
          <div className="grid grid-cols-2 gap-2"><Select value={txnFilter} onValueChange={setTxnFilter}><SelectTrigger className="min-w-0 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All transactions</SelectItem><SelectItem value="given">Money Given · Debit</SelectItem><SelectItem value="received">Money Received · Credit</SelectItem></SelectContent></Select><Select value={dateFilter} onValueChange={setDateFilter}><SelectTrigger className="min-w-0 text-xs"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All dates</SelectItem><SelectItem value="month">This month</SelectItem><SelectItem value="custom">Custom date range</SelectItem></SelectContent></Select></div>
          {dateFilter === "custom" && <div className="grid grid-cols-2 gap-2"><label className="min-w-0 text-xs text-muted-foreground">From<Input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} className="mt-1 w-full min-w-0" /></label><label className="min-w-0 text-xs text-muted-foreground">To<Input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} className="mt-1 w-full min-w-0" /></label></div>}
          <Input aria-label="Search transactions" placeholder="Search notes or reference…" value={txnSearch} onChange={e => setTxnSearch(e.target.value)} />
          <div className="divide-y divide-border/60">{visibleEntries.map(e => { const given = e.entry_type === "given"; return <Button key={e.id} variant="ghost" data-record-id={e.id} className="grid h-auto min-h-20 w-full grid-cols-[minmax(0,1fr)_auto] gap-3 rounded-none px-0 py-4 text-left" onClick={() => setDetailEntry(e)}><span className="min-w-0"><span className="flex items-center gap-2 text-sm font-semibold">{given ? "Money Given" : "Money Received"}{e.attachment_url && <Paperclip className="h-3 w-3 shrink-0 text-muted-foreground" />}</span><span className="mt-1 block truncate text-xs text-muted-foreground">{new Date(e.txn_date).toLocaleDateString()} · Ref {e.id.slice(0,8).toUpperCase()}</span>{e.notes && <span className="mt-1 block truncate text-xs font-normal text-muted-foreground">{e.notes}</span>}</span><SARAmount value={given ? -Number(e.amount) : Number(e.amount)} size="sm" showSign className={cn("shrink-0", given ? "text-destructive" : "text-success")} /></Button>; })}</div>
          {!visibleEntries.length && <p className="py-6 text-center text-sm text-muted-foreground">No matching transactions.</p>}
          <Button variant="link" size="sm" className="px-0 text-xs" onClick={async () => { try { const res = await shareEmployeeStatementWhatsApp(statement); if (res.kind === "fallback-link") toast.message("WhatsApp opened. Image copied — paste it into the chat."); else if (res.kind === "unsupported") toast.message("Sharing not supported on this device.", { action: { label: "Download Image", onClick: () => downloadStatementImage(res.blob, res.fileName) } }); } catch (e: any) { toast.error(e?.message || "Failed to share statement"); } }}><MessageCircle className="h-4 w-4" />Share History</Button>
        </TabsContent>
        <TabsContent value="wallet" className="mt-5 space-y-5"><EmployeeWalletCard employeeId={employee.id} />{isAdmin && <EmployeeExpensesAdminSection employeeId={employeeId} />}</TabsContent>
        <TabsContent value="access" className="mt-5 space-y-5">{employee.user_id && isAdmin ? <EmployeeLoginCard employeeId={employee.id} userId={employee.user_id} compact /> : <p className="text-sm text-muted-foreground">{employee.user_id ? "Login account linked" : "App login not enabled"}</p>}<EmployeeRoleAccess userId={employee.user_id} compact /></TabsContent>
        <TabsContent value="documents" className="mt-5 space-y-3"><h2 className="text-sm font-semibold">Employee attachments</h2>{employee.attachment_url && <EmployeeDocumentRow url={employee.attachment_url} title="Employee document" subtitle={employee.iqama ? `Iqama ${employee.iqama}` : employee.name} />}{entries.filter(e => e.attachment_url).map(e => <EmployeeDocumentRow key={e.id} url={e.attachment_url ?? ""} title={e.entry_type === "given" ? "Money Given attachment" : "Money Received attachment"} subtitle={new Date(e.txn_date).toLocaleDateString()} />)}{wallet.data?.rows.filter(e => e.attachment_url).map(e => <EmployeeDocumentRow key={e.id} url={e.attachment_url ?? ""} title={e.category || (e.kind === "deposit" ? "Deposit attachment" : "Expense attachment")} subtitle={new Date(e.txn_date).toLocaleDateString()} />)}{!employee.attachment_url && !entries.some(e => e.attachment_url) && !wallet.data?.rows.some(e => e.attachment_url) && <p className="py-6 text-sm text-muted-foreground">No attachments yet.</p>}</TabsContent>
        <TabsContent value="activity" className="mt-5">{isAdmin ? <EmployeeActivity employeeId={employee.id} userId={employee.user_id} entryIds={entries.map(e => e.id)} /> : <p className="py-6 text-sm text-muted-foreground">Activity is available to administrators.</p>}</TabsContent>
      </Tabs>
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
          <h3 className="text-sm font-semibold">Employee Wallet</h3>
          <p className="text-[10px] text-muted-foreground">
            Tracking only — does not affect company accounting.
          </p>
        </div>
        <div className="flex gap-1">
          <Button size="sm" variant="outline" onClick={() => openNew("expense")}>
            <Plus className="h-3.5 w-3.5" /> Expense
          </Button>
          <Button size="sm" variant="outline" onClick={() => openNew("deposit")}>
            <Plus className="h-3.5 w-3.5" /> Deposit
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-3 divide-x divide-border/60 border-y border-border/60 py-3">
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Balance</p>
          <SARAmount value={totals.balance} size="sm" className={totals.balance >= 0 ? "text-primary" : "text-destructive"} />
        </div>
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Deposit</p>
          <SARAmount value={totals.deposit} size="sm" className="text-success" />
        </div>
        <div className="min-w-0 px-2">
          <p className="text-[9px] uppercase tracking-wider text-muted-foreground">Expense</p>
          <SARAmount value={totals.expense} size="sm" className="text-destructive" />
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="py-4 text-center text-xs text-muted-foreground">No wallet entries yet.</p>
      ) : (
        <div className="space-y-1">
          {rows.map((e) => {
            const isDep = e.kind === "deposit";
            return (
              <div key={e.id} className="grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-2 border-b border-border/50 py-3 text-xs">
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
                {e.status === "pending" && (
                  <Button size="icon" variant="ghost" className="h-7 w-7 text-success" title="Verify" onClick={() => verifyMut.mutate(e.id)}>
                    <ArrowDownCircle className="h-3.5 w-3.5" />
                  </Button>
                )}
                <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => { setDlgKind(e.kind); setEditExp(e); setExpDlgOpen(true); }}>
                  <Pencil className="h-3 w-3" />
                </Button>
                <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive" onClick={() => setDelExp(e)}>
                  <Trash2 className="h-3 w-3" />
                </Button>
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


