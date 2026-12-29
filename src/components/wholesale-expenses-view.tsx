import { fetchAllRows } from "@/lib/fetch-all-rows";
import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Lock, Pencil, Plus, Receipt, Search, Settings2, Trash2 } from "lucide-react";
import { useConfirm } from "@/hooks/use-confirm";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { useSalesDeliveryPermissions } from "@/hooks/use-sales-delivery-permissions";
import { PermissionError, showActionError, showPermissionWarning } from "@/lib/permission-warning";
import { displayProfile, useProfileMap } from "@/hooks/use-profile-map";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { riyadhToday, addDaysYmd } from "@/lib/riyadh-time";

type Row = {
  id: string; expense_date: string; category: string; amount: number; payment_method: string;
  notes: string | null; reference_no: string | null; created_by: string | null; created_at: string;
  category_id: string | null; paid_from: PaidFrom; customer_id: string | null; bank_account: string | null;
  customer?: { name: string } | null;
};
type PaidFrom = "cash" | "bank" | "customer";
const PAID_LABEL: Record<PaidFrom, string> = { cash: "Cash", bank: "Bank", customer: "Customer" };
const paidText = (r: Row) => PAID_LABEL[r.paid_from] + (r.paid_from === "customer" && r.customer?.name ? ` • ${r.customer.name}` : r.paid_from === "bank" && r.bank_account ? ` • ${r.bank_account}` : "");
const SELECT = "id,expense_date,category,category_id,amount,payment_method,paid_from,customer_id,bank_account,notes,reference_no,created_by,created_at,customer:pos_customers!wholesale_expenses_customer_id_fkey(name)";
type Range = "today" | "week" | "month" | "custom" | "all";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => riyadhToday();
const monthStart = () => today().slice(0, 8) + "01";
const weekStart = () => { const t = today(); const dow = (new Date(t + "T00:00:00Z").getUTCDay() + 6) % 7; return addDaysYmd(t, -dow); };
const RANGE_LABEL: Record<Range, string> = { today: "Today", week: "This week", month: "This month", custom: "Date range", all: "All" };

export function WholesaleExpensesView({ embedded = false }: { embedded?: boolean }) {
  const sd = useSalesDeliveryPermissions();
  const { isAdmin, isManager } = useUserAccess();
  const allowed = sd.can("allow_expense");
  const [range, setRange] = useState<Range>("month");
  const [from, setFrom] = useState(monthStart());
  const [to, setTo] = useState(today());
  const [catFilter, setCatFilter] = useState("all");
  const [userFilter, setUserFilter] = useState("all");
  const [paidFilter, setPaidFilter] = useState("all");
  const [editing, setEditing] = useState<Row | null>(null);
  const [catsOpen, setCatsOpen] = useState(false);
  const qc = useQueryClient();
  const confirm = useConfirm();
  const canManage = isAdmin || isManager;
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);

  const [f0, f1] = range === "today" ? [today(), today()] : range === "week" ? [weekStart(), today()]
    : range === "month" ? [monthStart(), today()] : range === "custom" ? [from, to] : [null, null];

  const list = useQuery({
    queryKey: ["wh-expenses", f0, f1],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await fetchAllRows<any>(() => {
        let qq = (supabase as any).from("wholesale_expenses")
          .select(SELECT)
          .eq("is_deleted", false).order("expense_date", { ascending: false }).order("created_at", { ascending: false });
        if (f0) qq = qq.gte("expense_date", f0);
        if (f1) qq = qq.lte("expense_date", f1);
        return qq;
      });
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  const profiles = useProfileMap();
  const nameOf = (id: string) => (id === "—" ? "—" : displayProfile(profiles[id]));

  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (list.data ?? []).filter((r) =>
      (catFilter === "all" || r.category === catFilter) &&
      (userFilter === "all" || r.created_by === userFilter) &&
      (paidFilter === "all" || r.paid_from === paidFilter) &&
      (!s || [r.category, r.notes, r.reference_no, r.payment_method, String(r.amount)].some((v) => (v ?? "").toLowerCase().includes(s))));
  }, [list.data, catFilter, userFilter, paidFilter, q]);

  const remove = useMutation({
    mutationFn: async (r: Row) => {
      const { error } = await (supabase as any).from("wholesale_expenses")
        .update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: (await supabase.auth.getUser()).data.user?.id }).eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Expense deleted — balances restored"); setDetail(null); invalidateExpenseData(qc); },
    onError: (e) => showActionError(e, "Failed to delete expense"),
  });
  const askDelete = async (r: Row) => {
    if (!(await confirm({
      title: "Delete this expense?",
      description: r.paid_from === "customer" ? "The customer's due adjustment will be reversed." : `The ${PAID_LABEL[r.paid_from].toLowerCase()} deduction will be reversed.`,
      confirmText: "Delete", tone: "danger",
    }))) return;
    remove.mutate(r);
  };
  const total = rows.reduce((s, r) => s + Number(r.amount), 0);
  const byCat = useMemo(() => group(rows, (r) => r.category), [rows]);
  const byUser = useMemo(() => group(rows, (r) => r.created_by ?? "—"), [rows]);
  const userIds = useMemo(() => [...new Set((list.data ?? []).map((r) => r.created_by).filter(Boolean))] as string[], [list.data]);

  if (!allowed) {
    return (
      <div className="mx-auto max-w-lg p-4">
        {!embedded && <BackLink />}
        <Card className="mt-3">
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <Lock className="h-8 w-8 text-muted-foreground" />
            <p className="font-semibold">Expense Access Not Allowed</p>
            <p className="text-sm text-muted-foreground">You do not have permission to access or create Wholesale expenses.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className={cn("mx-auto max-w-3xl space-y-3", !embedded && "p-3 sm:p-4")}>
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!embedded && <BackLink />}
          <h1 className="flex items-center gap-2 text-lg font-bold"><Receipt className="h-5 w-5 text-primary" /> W. Expense</h1>
        </div>
        <div className="flex items-center gap-1">
          {canManage && (
            <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground" aria-label="Manage categories" onClick={() => setCatsOpen(true)}>
              <Settings2 className="h-4 w-4" />
            </Button>
          )}
          <Button size="sm" onClick={() => (sd.can("allow_expense") ? setOpen(true) : showPermissionWarning("allow_expense"))}>
            <Plus className="mr-1 h-4 w-4" /> Add Expense
          </Button>
        </div>
      </div>

      <Card className="border-primary/20 bg-primary/5"><CardContent className="p-3">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Total · {RANGE_LABEL[range]}</p>
        <p className="text-2xl font-bold tabular-nums">SAR {total.toFixed(2)}</p>
        <p className="text-[11px] text-muted-foreground">{rows.length} expense{rows.length === 1 ? "" : "s"}</p>
      </CardContent></Card>

      <div className="flex flex-wrap items-center gap-1.5">
        {(Object.keys(RANGE_LABEL) as Range[]).map((k) => (
          <button key={k} type="button" onClick={() => setRange(k)}
            className={cn("rounded-full border px-3 py-1 text-xs font-medium", range === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background")}>
            {RANGE_LABEL[k]}
          </button>
        ))}
      </div>
      {range === "custom" && (
        <div className="grid grid-cols-2 gap-2">
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
      )}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <div className="relative col-span-2 sm:col-span-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search note, reference…" className="pl-8" />
        </div>
        <Select value={catFilter} onValueChange={setCatFilter}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All categories</SelectItem>
            {Object.keys(group(list.data ?? [], (r) => r.category)).map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={userFilter} onValueChange={setUserFilter}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All users</SelectItem>
            {userIds.map((u) => <SelectItem key={u} value={u}>{nameOf(u)}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={paidFilter} onValueChange={setPaidFilter}>
          <SelectTrigger className="col-span-2 sm:col-span-1"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Paid from: All</SelectItem>
            <SelectItem value="cash">Cash</SelectItem>
            <SelectItem value="bank">Bank</SelectItem>
            <SelectItem value="customer">Customer</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {(isAdmin || isManager) && rows.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2">
          <Breakdown title="By category" data={byCat} label={(k) => k} />
          <Breakdown title="By user" data={byUser} label={nameOf} />
        </div>
      )}

      <div className="space-y-2">
        {list.isLoading ? <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          : list.error ? <p className="p-6 text-center text-sm text-destructive">{(list.error as Error).message}</p>
          : rows.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">No expenses found</p>
          : rows.map((r) => (
            <button key={r.id} type="button" onClick={() => setDetail(r)}
              className="flex w-full items-start justify-between gap-3 rounded-xl border border-border/60 bg-card px-3 py-2.5 text-left shadow-sm transition-colors hover:bg-muted/40">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{r.category}</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {r.expense_date} · {paidText(r)} · {nameOf(r.created_by ?? "—")}
                </p>
                {r.notes && <p className="mt-0.5 line-clamp-1 text-[12px] text-muted-foreground">{r.notes}</p>}
              </div>
              <p className="shrink-0 text-sm font-bold tabular-nums">SAR {Number(r.amount).toFixed(2)}</p>
            </button>
          ))}
      </div>

      <ExpenseDialog open={open} onOpenChange={setOpen} />
      <ExpenseDialog open={!!editing} onOpenChange={(v) => !v && setEditing(null)} initial={editing} />
      <CategoriesDialog open={catsOpen} onOpenChange={setCatsOpen} />
      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Expense details</DialogTitle></DialogHeader>
          {detail && (
            <dl className="divide-y divide-border rounded-xl border border-border text-sm">
              {([
                ["Amount", `SAR ${Number(detail.amount).toFixed(2)}`],
                ["Category", detail.category],
                ["Expense date", detail.expense_date],
                ["Paid from", paidText(detail)],
                ["Reference", detail.reference_no || "—"],
                ["Note", detail.notes || "—"],
                ["Source", "Wholesale"],
                ["Created by", nameOf(detail.created_by ?? "—")],
                ["Created at", new Date(detail.created_at).toLocaleString()],
                ["Expense ID", detail.id.slice(0, 8).toUpperCase()],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 px-3 py-2">
                  <dt className="text-muted-foreground">{k}</dt><dd className="text-right font-medium capitalize-first break-words">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {detail && canManage && (
            <DialogFooter className="flex-row gap-2 sm:justify-end">
              <Button variant="outline" className="flex-1 sm:flex-none" onClick={() => askDelete(detail)} disabled={remove.isPending}>
                <Trash2 className="mr-1 h-4 w-4" /> Delete
              </Button>
              <Button className="flex-1 sm:flex-none" onClick={() => { setEditing(detail); setDetail(null); }}>
                <Pencil className="mr-1 h-4 w-4" /> Edit
              </Button>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/store-admin" className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-muted" aria-label="Back to Wholesale">
      <ArrowLeft className="h-4 w-4" />
    </Link>
  );
}

function Breakdown({ title, data, label }: { title: string; data: Record<string, number>; label: (k: string) => string }) {
  const entries = Object.entries(data).sort((a, b) => b[1] - a[1]);
  return (
    <Card><CardContent className="space-y-1 p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
      {entries.map(([k, v]) => (
        <div key={k} className="flex justify-between text-sm"><span className="truncate">{label(k)}</span><span className="tabular-nums">{v.toFixed(2)}</span></div>
      ))}
    </CardContent></Card>
  );
}

function group<T>(rows: T[], key: (r: T) => string) {
  const out: Record<string, number> = {};
  for (const r of rows) out[key(r)] = (out[key(r)] ?? 0) + Number((r as any).amount ?? 0);
  return out;
}

function invalidateExpenseData(qc: ReturnType<typeof useQueryClient>) {
  for (const k of ["wh-expenses", "wh-profit", "ws-profit", "ws-profit-exp", "wh-financials", "pos-customer-due-map", "wh-expense-categories"])
    qc.invalidateQueries({ queryKey: [k] });
  qc.invalidateQueries({ predicate: (q) => /pos|customer|payment/i.test(String(q.queryKey[0] ?? "")) });
}

function ExpenseDialog({ open, onOpenChange, initial }: { open: boolean; onOpenChange: (v: boolean) => void; initial?: Row | null }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const sd = useSalesDeliveryPermissions();
  const editId = initial?.id ?? null;
  const [date, setDate] = useState(today());
  const [catId, setCatId] = useState("");
  const [amount, setAmount] = useState("");
  const [paidFrom, setPaidFrom] = useState<PaidFrom>("cash");
  const [bankAcc, setBankAcc] = useState("");
  const [custId, setCustId] = useState<string | null>(null);
  const [custQ, setCustQ] = useState("");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [seeded, setSeeded] = useState<string | null>(null);

  // Seed the form once per opened record (edit) or reset for a new one.
  const seedKey = open ? (editId ?? "new") : null;
  if (seedKey !== seeded) {
    setSeeded(seedKey);
    if (seedKey) {
      setDate(initial?.expense_date ?? today()); setCatId(initial?.category_id ?? "");
      setAmount(initial ? String(initial.amount) : ""); setPaidFrom(initial?.paid_from ?? "cash");
      setBankAcc(initial?.bank_account ?? ""); setCustId(initial?.customer_id ?? null); setCustQ("");
      setRef(initial?.reference_no ?? ""); setNotes(initial?.notes ?? "");
    }
  }

  const cats = useQuery({
    queryKey: ["wh-expense-categories", "active"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("wholesale_expense_categories")
        .select("id,name").eq("is_active", true).order("sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  // Keep an archived category selectable when editing an old record.
  const catOptions = useMemo(() => {
    const list = cats.data ?? [];
    if (initial?.category_id && !list.some((c) => c.id === initial.category_id))
      return [...list, { id: initial.category_id, name: `${initial.category} (archived)` }];
    return list;
  }, [cats.data, initial]);

  const customers = useQuery({
    queryKey: ["wh-exp-customers"],
    enabled: open && paidFrom === "customer",
    queryFn: async () => {
      const { data, error } = await supabase.from("pos_customers")
        .select("id,name,mobile:phone").eq("is_active", true).eq("is_deleted", false).order("name").limit(2000);
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; mobile: string | null }[];
    },
  });
  const custMatches = useMemo(() => {
    const s = custQ.trim().toLowerCase();
    const all = customers.data ?? [];
    return (s ? all.filter((c) => c.name.toLowerCase().includes(s) || (c.mobile ?? "").includes(s)) : all).slice(0, 30);
  }, [customers.data, custQ]);
  const selectedCust = customers.data?.find((c) => c.id === custId);

  const due = useQuery({
    queryKey: ["wh-exp-cust-due", custId, editId],
    enabled: open && paidFrom === "customer" && !!custId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("wh_customer_due", { _customer: custId, _exclude_expense: editId });
      if (error) throw error;
      return Number(data ?? 0);
    },
  });
  const amt = Number(amount) || 0;
  const dueNow = due.data ?? 0;
  const custError = paidFrom === "customer" && custId && due.data !== undefined
    ? (dueNow <= 0 ? "No outstanding due available — this customer currently has no outstanding due to adjust."
      : amt > dueNow ? `Expense amount cannot exceed the customer's outstanding due (maximum SAR ${dueNow.toFixed(2)}).` : null)
    : null;

  const save = useMutation({
    mutationFn: async () => {
      if (!sd.can("allow_expense")) throw new PermissionError("allow_expense");
      if (!editId && date < today() && !sd.can("allow_backdated")) throw new PermissionError("allow_backdated");
      const cat = catOptions.find((c) => c.id === catId);
      if (!cat) throw new Error("Select a category");
      if (!(amt > 0)) throw new Error("Enter an amount greater than 0");
      if (paidFrom === "customer" && !custId) throw new Error("Select a customer");
      if (custError) throw new Error(custError);
      const payload: any = {
        expense_date: date, category_id: cat.id, category: cat.name.replace(/ \(archived\)$/, ""), amount: amt,
        paid_from: paidFrom, payment_method: paidFrom === "customer" ? "other" : paidFrom,
        customer_id: paidFrom === "customer" ? custId : null,
        bank_account: paidFrom === "bank" ? bankAcc.trim() || null : null,
        reference_no: ref.trim() || null, notes: notes.trim() || null,
      };
      const q = editId
        ? (supabase as any).from("wholesale_expenses").update(payload).eq("id", editId)
        : (supabase as any).from("wholesale_expenses").insert({ ...payload, created_by: user?.id });
      const { error } = await q;
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(editId ? "Expense updated" : "Expense saved");
      invalidateExpenseData(qc);
      onOpenChange(false);
    },
    onError: (e) => showActionError(e, "Failed to save expense"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{editId ? "Edit Wholesale Expense" : "Add Wholesale Expense"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <L label="Expense date">
              <Input type="date" value={date} min={sd.can("allow_backdated") || editId ? undefined : today()}
                onChange={(e) => {
                  if (!editId && e.target.value < today() && !sd.can("allow_backdated")) return showPermissionWarning("allow_backdated");
                  setDate(e.target.value);
                }} />
            </L>
            <L label="Amount (SAR) *"><Input type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></L>
          </div>
          <L label="Category *">
            <Select value={catId} onValueChange={setCatId}>
              <SelectTrigger><SelectValue placeholder="Select category" /></SelectTrigger>
              <SelectContent>{catOptions.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </L>
          <L label="Paid from">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1">
              {(["cash", "bank", "customer"] as PaidFrom[]).map((k) => (
                <button key={k} type="button" onClick={() => setPaidFrom(k)}
                  className={cn("h-9 rounded-lg text-sm font-medium transition-all", paidFrom === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}>
                  {PAID_LABEL[k]}
                </button>
              ))}
            </div>
          </L>
          {paidFrom === "bank" && (
            <L label="Bank account"><Input value={bankAcc} onChange={(e) => setBankAcc(e.target.value)} placeholder="Optional, e.g. Al Rajhi ****1234" /></L>
          )}
          {paidFrom === "customer" && (
            <div className="space-y-2 rounded-xl border border-border/60 p-2.5">
              {selectedCust ? (
                <div className="flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold">{selectedCust.name}</p>
                    {selectedCust.mobile && <p className="text-[11px] text-muted-foreground">{selectedCust.mobile}</p>}
                  </div>
                  <Button type="button" size="sm" variant="ghost" onClick={() => setCustId(null)}>Change</Button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                    <Input value={custQ} onChange={(e) => setCustQ(e.target.value)} placeholder="Search customer name or phone" className="pl-8" />
                  </div>
                  <div className="max-h-44 overflow-y-auto rounded-lg border border-border/50">
                    {customers.isLoading ? <p className="p-3 text-center text-xs text-muted-foreground">Loading…</p>
                      : custMatches.length === 0 ? <p className="p-3 text-center text-xs text-muted-foreground">No customers found</p>
                      : custMatches.map((c) => (
                        <button key={c.id} type="button" onClick={() => setCustId(c.id)}
                          className="flex w-full items-center justify-between gap-2 border-b border-border/40 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-muted/50">
                          <span className="truncate">{c.name}</span>
                          {c.mobile && <span className="shrink-0 text-[11px] text-muted-foreground">{c.mobile}</span>}
                        </button>
                      ))}
                  </div>
                </>
              )}
              {custId && (
                <dl className="grid grid-cols-3 gap-1 rounded-lg bg-muted/50 p-2 text-center">
                  <div><dt className="text-[10px] uppercase text-muted-foreground">Current due</dt><dd className="text-sm font-bold tabular-nums">{due.isLoading ? "…" : dueNow.toFixed(2)}</dd></div>
                  <div><dt className="text-[10px] uppercase text-muted-foreground">Expense</dt><dd className="text-sm font-bold tabular-nums">−{amt.toFixed(2)}</dd></div>
                  <div><dt className="text-[10px] uppercase text-muted-foreground">Due after</dt><dd className={cn("text-sm font-bold tabular-nums", dueNow - amt < 0 && "text-destructive")}>{(dueNow - amt).toFixed(2)}</dd></div>
                </dl>
              )}
              {custError && <p className="text-xs font-medium text-destructive">{custError}</p>}
            </div>
          )}
          <L label="Reference / Voucher no."><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" /></L>
          <L label="Note / Description"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" /></L>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending || !!custError} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : editId ? "Save changes" : "Save expense"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CategoriesDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [name, setName] = useState("");
  const cats = useQuery({
    queryKey: ["wh-expense-categories", "active"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("wholesale_expense_categories")
        .select("id,name").eq("is_active", true).order("sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const add = useMutation({
    mutationFn: async () => {
      const n = name.trim();
      if (!n) throw new Error("Enter a category name");
      // Re-activate an archived category with the same name instead of failing on the unique name.
      const { data: ex } = await (supabase as any).from("wholesale_expense_categories").select("id").eq("name", n).maybeSingle();
      const { error } = ex
        ? await (supabase as any).from("wholesale_expense_categories").update({ is_active: true }).eq("id", ex.id)
        : await (supabase as any).from("wholesale_expense_categories").insert({ name: n, sort_order: 100 });
      if (error) throw error;
    },
    onSuccess: () => { setName(""); qc.invalidateQueries({ queryKey: ["wh-expense-categories"] }); toast.success("Category added"); },
    onError: (e) => showActionError(e, "Failed to add category"),
  });
  const remove = async (c: { id: string; name: string }) => {
    const { count, error: cErr } = await (supabase as any).from("wholesale_expenses")
      .select("id", { count: "exact", head: true }).eq("category_id", c.id);
    if (cErr) return showActionError(cErr);
    const used = (count ?? 0) > 0;
    if (!(await confirm({
      title: "Remove this category?",
      description: used ? "This category is used by existing expenses. It will be archived instead of permanently deleted." : `"${c.name}" will be permanently deleted.`,
      confirmText: used ? "Archive" : "Delete", tone: "danger",
    }))) return;
    const { error } = used
      ? await (supabase as any).from("wholesale_expense_categories").update({ is_active: false }).eq("id", c.id)
      : await (supabase as any).from("wholesale_expense_categories").delete().eq("id", c.id);
    if (error) return showActionError(error, "Failed to remove category");
    toast.success(used ? "Category archived" : "Category deleted");
    qc.invalidateQueries({ queryKey: ["wh-expense-categories"] });
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-sm overflow-y-auto">
        <DialogHeader><DialogTitle>Expense categories</DialogTitle></DialogHeader>
        <div className="flex gap-2">
          <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New category" />
          <Button disabled={add.isPending} onClick={() => add.mutate()}><Plus className="h-4 w-4" /></Button>
        </div>
        <div className="divide-y divide-border/50 rounded-xl border border-border/60">
          {(cats.data ?? []).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 py-1 pl-3 pr-1">
              <span className="truncate text-sm">{c.name}</span>
              <Button size="icon" variant="ghost" className="h-8 w-8 text-muted-foreground hover:text-destructive" aria-label={`Remove ${c.name}`} onClick={() => remove(c)}>
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </div>
          ))}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</label>
      <div className="mt-1">{children}</div>
    </div>
  );
}
