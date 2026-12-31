import { useHighlightRecord } from "@/hooks/use-highlight-record";
import { createFileRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, lazy, Suspense } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useWorkingDate } from "@/hooks/use-working-date";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { SAR } from "@/lib/format";
import {
  Building2, Plus, TrendingDown, TrendingUp, Wallet, Trash2, Pencil, Paperclip, PiggyBank, FileText,
} from "lucide-react";
const CompanyTransactionsExportDialog = lazy(() => import("@/components/company-transactions-export-dialog").then((m) => ({ default: m.CompanyTransactionsExportDialog })));
import { cn } from "@/lib/utils";
import { useUserAccess } from "@/hooks/use-user-access";
import { softDelete } from "@/lib/soft-delete";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { riyadhToday } from "@/lib/riyadh-time";

export const Route = createFileRoute("/_app/company-transactions")({
  validateSearch: (s: Record<string, unknown>) => ({
    highlight: typeof s.highlight === "string" ? s.highlight : undefined,
    date: typeof s.date === "string" ? s.date : undefined,
  }),
  component: CompanyTransactionsPage,
});

type CompanyTxn = {
  id: string;
  txn_date: string;
  txn_type: "income" | "expense";
  category: string;
  amount: number;
  notes: string | null;
  attachment_url: string | null;
  created_by: string;
  created_at: string;
};

const INCOME_CATEGORIES = ["Rent Income", "Commission", "Rebate", "Other"];
const EXPENSE_CATEGORIES = [
  "Vehicle Expense", "Office Expense", "Internet Bill", "Government Fee",
  "Salary", "Maintenance", "Other",
];

type PeriodMode = "daily" | "weekly" | "monthly" | "custom";

function pad(n: number) { return String(n).padStart(2, "0"); }
function toISO(d: Date) { return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; }

function resolvePeriod(mode: PeriodMode, anchor: string, customFrom: string, customTo: string) {
  const d = new Date(anchor + "T00:00:00");
  if (mode === "daily") return { from: anchor, to: anchor };
  if (mode === "weekly") {
    const day = d.getDay();
    const start = new Date(d); start.setDate(d.getDate() - day);
    const end = new Date(start); end.setDate(start.getDate() + 6);
    return { from: toISO(start), to: toISO(end) };
  }
  if (mode === "monthly") {
    const first = new Date(d.getFullYear(), d.getMonth(), 1);
    const last = new Date(d.getFullYear(), d.getMonth() + 1, 0);
    return { from: toISO(first), to: toISO(last) };
  }
  return { from: customFrom, to: customTo };
}

function CompanyTransactionsPage() {
  useHighlightRecord();
  const search = useSearch({ from: "/_app/company-transactions" });
  const { user } = useAuth();
  const { workingDate } = useWorkingDate();
  const { isAdmin } = useUserAccess();

  // The period, and from the 1st of the balance month when that is earlier.
  const [monthRows, setMonthRows] = useState<CompanyTxn[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [openingBalance, setOpeningBalance] = useState<number | null>(null);
  const [openingDialog, setOpeningDialog] = useState(false);
  const [openingInput, setOpeningInput] = useState<string>("");

  const [periodMode, setPeriodMode] = useState<PeriodMode>("monthly");
  const [anchor, setAnchor] = useState<string>(workingDate);
  const [customFrom, setCustomFrom] = useState<string>(workingDate);
  const [customTo, setCustomTo] = useState<string>(workingDate);

  const [openForm, setOpenForm] = useState(false);
  const [editing, setEditing] = useState<CompanyTxn | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [exportOpen, setExportOpen] = useState(false);

  useEffect(() => {
    if (!search.highlight || !search.date) return;
    setPeriodMode("daily");
    setAnchor(search.date);
  }, [search.highlight, search.date]);

  const period = useMemo(
    () => resolvePeriod(periodMode, anchor, customFrom, customTo),
    [periodMode, anchor, customFrom, customTo],
  );

  // Opening balance is per-month. A period over two months uses the later one, whose opening already holds the
  // earlier month; a month that has not started yet has no opening, so it stops at today.
  const monthKey = useMemo(() => {
    const today = riyadhToday();
    const asOf = period.to <= today ? period.to : period.from > today ? period.from : today;
    return `${asOf.slice(0, 7)}-01`;
  }, [period.from, period.to]);
  const loadFrom = monthKey < period.from ? monthKey : period.from;

  // The list and the Income / Expense / Net cards show the selected period only.
  const rows = useMemo(
    () => monthRows && monthRows.filter((r) => r.txn_date >= period.from && r.txn_date <= period.to),
    [monthRows, period.from, period.to],
  );

  const loadNo = useRef(0); // a slow answer for an earlier period must not replace the newer one
  const load = async () => {
    const no = ++loadNo.current;
    setLoading(true);
    const { data, error } = await fetchAllRows(() => (supabase as any)
      .from("company_transactions").select("*")
      .eq("is_deleted", false)
      .gte("txn_date", loadFrom).lte("txn_date", period.to)
      .order("txn_date", { ascending: false })
      .order("created_at", { ascending: false }));
    if (no !== loadNo.current) return;
    setLoading(false);
    if (error) { toast.error(error.message); return; }
    setMonthRows((data ?? []) as CompanyTxn[]);
  };

  // Cleared first: the old period's rows must not be added to the new month's opening balance.
  useEffect(() => { setMonthRows(null); load(); /* eslint-disable-next-line */ }, [period.from, period.to, loadFrom]);

  useEffect(() => {
    let current = true;
    setOpeningBalance(null);
    (async () => {
      const { data, error } = await (supabase as any)
        .from("company_opening_balances")
        .select("amount")
        .eq("month", monthKey)
        .maybeSingle();
      if (!current) return;
      // Not loaded stays "—": a 0 here would show a wrong balance.
      if (error) { toast.error(error.message); return; }
      setOpeningBalance(Number(data?.amount ?? 0));
    })();
    return () => { current = false; };
  }, [monthKey]);

  const totals = useMemo(() => {
    const income = (rows ?? []).filter(r => r.txn_type === "income").reduce((s, r) => s + Number(r.amount || 0), 0);
    const expense = (rows ?? []).filter(r => r.txn_type === "expense").reduce((s, r) => s + Number(r.amount || 0), 0);
    return { income, expense, net: income - expense };
  }, [rows]);

  const onDelete = async () => {
    if (!deleteId) return;
    const existing = (rows ?? []).find((r) => r.id === deleteId);
    const { error } = await softDelete("company_transactions" as any, deleteId);
    if (error) { toast.error(error.message); return; }
    toast.success("Deleted");
    setDeleteId(null);
    setMonthRows((prev) => (prev ?? []).filter((r) => r.id !== deleteId));
    try {
    } catch (e) { /* noop */ }
  };

  return (
    <div className="mobile-page-stack animate-fade-in">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold tracking-tight flex items-center gap-2">
            <Building2 className="h-5 w-5 text-primary" /> Company Transactions
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">
            Head office income &amp; expenses — not linked to any shop.
          </p>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <Button variant="outline" onClick={() => setExportOpen(true)} className="h-9 flex-1 gap-1.5 sm:flex-none">
            <FileText className="h-4 w-4" /> Export PDF
          </Button>
          <Button onClick={() => { setEditing(null); setOpenForm(true); }} disabled={!user} className="h-9 flex-1 gap-1.5 sm:flex-none">
            <Plus className="h-4 w-4" /> Add
          </Button>
        </div>
      </div>

      {/* Filters */}
      <Card className="rounded-2xl p-3">
        <div className="grid gap-2 sm:grid-cols-2">
          <div>
            <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Period</Label>
            <Select value={periodMode} onValueChange={(v) => setPeriodMode(v as PeriodMode)}>
              <SelectTrigger className="h-9 mt-1"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="daily">Daily</SelectItem>
                <SelectItem value="weekly">Weekly</SelectItem>
                <SelectItem value="monthly">Monthly</SelectItem>
                <SelectItem value="custom">Custom Range</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {periodMode === "custom" ? (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">From</Label>
                <Input type="date" className="h-9 mt-1" value={customFrom} onChange={(e) => setCustomFrom(e.target.value)} />
              </div>
              <div>
                <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">To</Label>
                <Input type="date" className="h-9 mt-1" value={customTo} onChange={(e) => setCustomTo(e.target.value)} />
              </div>
            </div>
          ) : (
            <div>
              <Label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Anchor date</Label>
              <Input type="date" className="h-9 mt-1" value={anchor} onChange={(e) => setAnchor(e.target.value)} />
            </div>
          )}
        </div>
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          Showing {period.from} → {period.to}
        </p>
      </Card>

      {/* Opening Balance (carried forward from previous month) */}
      <Card className="rounded-2xl p-4 bg-gradient-to-br from-amber-500/10 via-card to-card border-amber-500/20">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            <PiggyBank className="h-3.5 w-3.5 text-amber-600" /> Opening Balance
          </div>
          {isAdmin && (
            <Button
              size="icon" variant="ghost" className="h-6 w-6 -mr-1 -mt-1" disabled={openingBalance === null}
              onClick={() => { setOpeningInput(String(openingBalance || "")); setOpeningDialog(true); }}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
        <p className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight text-amber-700 dark:text-amber-500">
          {openingBalance === null ? "—" : SAR(openingBalance)}
        </p>
        <p className="mt-1 text-[10px] text-muted-foreground">
          Carried forward · Month of {monthKey.slice(0, 7)}
        </p>
      </Card>

      {/* Final Business Profit */}
      <Card className="rounded-2xl p-4 bg-gradient-to-br from-primary/10 via-card to-card border-primary/20">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          <Wallet className="h-3.5 w-3.5 text-primary" /> Final Business Profit
        </div>
        <p className="mt-1 font-display text-3xl font-bold tabular-nums tracking-tight text-muted-foreground">
          —
        </p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-[11px]">
          <div className="flex justify-between rounded-lg bg-muted/40 px-2 py-1.5">
            <span className="text-muted-foreground">Shop Profit</span>
            <span className="font-semibold tabular-nums text-muted-foreground">—</span>
          </div>
          <div className="flex justify-between rounded-lg bg-muted/40 px-2 py-1.5">
            <span className="text-muted-foreground">Company Net</span>
            <span className="font-semibold tabular-nums text-muted-foreground">—</span>
          </div>
        </div>
        <p className="mt-2 text-[10px] text-muted-foreground">
          Coming Soon · {period.from} → {period.to}
        </p>
      </Card>

      {/* Current Company Balance (Opening + Income − Expense; excludes shops) */}
      {(() => {
        // Opening is for the 1st of the month, so every entry of that month counts, not only the period's.
        const current = openingBalance === null || monthRows === null ? null : openingBalance + monthRows.filter((r) => r.txn_date.slice(0, 7) === monthKey.slice(0, 7)).reduce((s, r) => s + (r.txn_type === "income" ? 1 : -1) * Number(r.amount || 0), 0);
        return (
          <Card className="rounded-2xl p-4 bg-gradient-to-br from-emerald-500/10 via-card to-card border-emerald-500/20">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              <Wallet className="h-3.5 w-3.5 text-emerald-600" /> Current Company Balance
            </div>
            <p className={cn(
              "mt-1 font-display text-3xl font-bold tabular-nums tracking-tight",
              (current ?? 0) >= 0 ? "text-emerald-600" : "text-destructive",
            )}>
              {current === null ? "—" : SAR(current)}
            </p>
            <p className="mt-1 text-[10px] text-muted-foreground">
              Opening + Company Income − Company Expense
            </p>
          </Card>
        );
      })()}

      {/* Totals */}
      <div className="grid grid-cols-3 gap-2">
        <SumCard icon={<TrendingUp className="h-3.5 w-3.5 text-emerald-600" />} label="Income" value={totals.income} tone="ok" />
        <SumCard icon={<TrendingDown className="h-3.5 w-3.5 text-destructive" />} label="Expense" value={totals.expense} tone="bad" />
        <SumCard icon={<Wallet className="h-3.5 w-3.5 text-primary" />} label="Net" value={totals.net} tone={totals.net >= 0 ? "ok" : "bad"} />
      </div>


      {/* List */}
      <div className="space-y-2">
        {loading && rows === null ? (
          <Card className="rounded-2xl p-6 text-center text-sm text-muted-foreground">Loading…</Card>
        ) : (rows ?? []).length === 0 ? (
          <Card className="rounded-2xl p-8 text-center">
            <Building2 className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
            <p className="text-sm font-medium">No company transactions in this period</p>
            <p className="mt-1 text-xs text-muted-foreground">Click Add to record income or expense.</p>
          </Card>
        ) : (
          (rows ?? []).map((r) => (
            <Card key={r.id} data-record-id={r.id} className="rounded-2xl p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider",
                      r.txn_type === "income"
                        ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                        : "bg-destructive/15 text-destructive",
                    )}>
                      {r.txn_type === "income" ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
                      {r.txn_type}
                    </span>
                    <span className="text-[11px] text-muted-foreground">{r.txn_date}</span>
                  </div>
                  <p className="mt-1 text-[13px] font-semibold">{r.category}</p>
                  {r.notes && <p className="mt-0.5 text-[11.5px] text-muted-foreground line-clamp-2">{r.notes}</p>}
                  {r.attachment_url && (
                    <a href={r.attachment_url} target="_blank" rel="noreferrer"
                       className="mt-1 inline-flex items-center gap-1 text-[10.5px] text-primary hover:underline">
                      <Paperclip className="h-3 w-3" /> Attachment
                    </a>
                  )}
                </div>
                <div className="text-right">
                  <p className={cn("font-display text-base font-bold tabular-nums",
                    r.txn_type === "income" ? "text-emerald-600" : "text-destructive")}>
                    {SAR(Number(r.amount))}
                  </p>
                  <div className="mt-1 flex justify-end gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7"
                            onClick={() => { setEditing(r); setOpenForm(true); }}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-destructive hover:bg-destructive/10"
                            onClick={() => setDeleteId(r.id)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))
        )}
      </div>

      <CompanyTxnForm
        open={openForm}
        onOpenChange={(o) => { setOpenForm(o); if (!o) setEditing(null); }}
        editing={editing}
        defaultDate={workingDate}
        onSaved={() => { setOpenForm(false); setEditing(null); load(); }}
      />

      <Dialog open={openingDialog} onOpenChange={setOpeningDialog}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Set Opening Balance</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Month</Label>
            <Input value={monthKey.slice(0, 7)} disabled />
            <Label>Amount (SAR)</Label>
            <Input
              type="number" inputMode="decimal" step="0.01"
              value={openingInput} onChange={(e) => setOpeningInput(e.target.value)}
              placeholder="0.00"
            />
            <p className="text-[11px] text-muted-foreground">
              Carried forward from the previous month's Final Business Profit. Admins only.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpeningDialog(false)}>Cancel</Button>
            <Button
              onClick={async () => {
                const amt = Number(openingInput || 0);
                const { error } = await (supabase as any)
                  .from("company_opening_balances")
                  .upsert({ month: monthKey, amount: amt }, { onConflict: "month" });
                if (error) { toast.error(error.message); return; }
                setOpeningBalance(amt);
                setOpeningDialog(false);
                toast.success("Opening balance saved");
              }}
            >Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this transaction?</AlertDialogTitle>
            <AlertDialogDescription>
              The record will be moved to the recycle bin. Admins can restore it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={onDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {exportOpen && <Suspense fallback={null}><CompanyTransactionsExportDialog open={exportOpen} onOpenChange={setExportOpen} /></Suspense>}
    </div>
  );
}

function SumCard({ icon, label, value, tone }: { icon: React.ReactNode; label: string; value: number; tone: "ok" | "bad" }) {
  return (
    <Card className="rounded-2xl p-2.5">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        {icon} {label}
      </div>
      <p className={cn("mt-1 font-display text-[15px] font-bold tabular-nums",
        tone === "ok" ? "text-emerald-600" : "text-destructive")}>
        {SAR(value)}
      </p>
    </Card>
  );
}

function CompanyTxnForm({
  open, onOpenChange, editing, defaultDate, onSaved,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  editing: CompanyTxn | null;
  defaultDate: string;
  onSaved: () => void;
}) {
  const { user } = useAuth();
  const [saving, setSaving] = useState(false);

  const [txnDate, setTxnDate] = useState(defaultDate);
  const [txnType, setTxnType] = useState<"income" | "expense">("expense");
  const [category, setCategory] = useState<string>("Other");
  const [amount, setAmount] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [attachmentUrl, setAttachmentUrl] = useState<string>("");

  useEffect(() => {
    if (open) {
      if (editing) {
        setTxnDate(editing.txn_date);
        setTxnType(editing.txn_type);
        setCategory(editing.category);
        setAmount(String(editing.amount));
        setNotes(editing.notes ?? "");
        setAttachmentUrl(editing.attachment_url ?? "");
      } else {
        setTxnDate(defaultDate);
        setTxnType("expense");
        setCategory("Other");
        setAmount("");
        setNotes("");
        setAttachmentUrl("");
      }
    }
  }, [open, editing, defaultDate]);

  const categories = txnType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const onSubmit = async () => {
    if (!user) { toast.error("Sign in required"); return; }
    const amt = Number(amount);
    if (!amt || amt <= 0) { toast.error("Enter a valid amount"); return; }
    if (!category.trim()) { toast.error("Pick a category"); return; }
    setSaving(true);
    try {
      const payload: any = {
        txn_date: txnDate,
        txn_type: txnType,
        category,
        amount: amt,
        notes: notes.trim() || null,
        attachment_url: attachmentUrl.trim() || null,
      };
      if (editing) {
        const { error } = await (supabase as any).from("company_transactions")
          .update(payload).eq("id", editing.id);
        if (error) throw error;
        toast.success("Updated");
      } else {
        const { error } = await (supabase as any).from("company_transactions")
          .insert({ ...payload, created_by: user.id });
        if (error) throw error;
        toast.success("Saved");
      }
      try {
      } catch (e) { /* noop */ }
      onSaved();
    } catch (e: any) {
      toast.error(e?.message ?? "Save failed");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{editing ? "Edit Company Transaction" : "Add Company Transaction"}</DialogTitle>
        </DialogHeader>

        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label>Date</Label>
              <Input type="date" value={txnDate} onChange={(e) => setTxnDate(e.target.value)} />
            </div>
            <div>
              <Label>Type</Label>
              <Select value={txnType} onValueChange={(v) => { setTxnType(v as any); setCategory("Other"); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="income">Income</SelectItem>
                  <SelectItem value="expense">Expense</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div>
            <Label>Category</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {categories.map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>

          <div>
            <Label>Amount (SAR)</Label>
            <Input type="number" inputMode="decimal" min="0" step="0.01"
                   value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>

          <div>
            <Label>Note</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)}
                      placeholder="Optional description" />
          </div>

          <div>
            <Label>Attachment URL (optional)</Label>
            <Input value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)}
                   placeholder="https://..." />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={onSubmit} disabled={saving}>{saving ? "Saving…" : (editing ? "Update" : "Save")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
