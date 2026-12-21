/* eslint-disable @typescript-eslint/no-explicit-any -- untyped client for tables not yet in generated types */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useWorkingDate } from "@/hooks/use-working-date";
import { useUserAccess } from "@/hooks/use-user-access";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { SAR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { fetchAllRows } from "@/lib/fetch-all-rows";
import { showActionError } from "@/lib/permission-warning";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Copy,
  Paperclip,
  RotateCcw,
  Trash2,
  Wallet,
} from "lucide-react";

export const Route = createFileRoute("/_app/ahsan-account")({
  component: AhsanAccountPage,
});

type Mode = "daily" | "weekly" | "monthly" | "custom";
type TxType = "income" | "expense";
type Entry = {
  id: string;
  txn_date: string;
  txn_type: TxType;
  category: string;
  amount: number;
  notes: string | null;
  attachment_url: string | null;
  created_at: string;
  deleted_at?: string | null;
};

const INCOME_CATEGORIES = ["Rent Income", "Commission", "Rebate", "Other"];
const EXPENSE_CATEGORIES = [
  "Vehicle Expense",
  "Office Expense",
  "Internet Bill",
  "Government Fee",
  "Salary",
  "Maintenance",
  "Other",
];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayLabel = (iso: string) => `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const plural = (n: number) => (n === 1 ? "entry" : "entries");

function resolvePeriod(mode: Mode, anchor: string, customFrom: string, customTo: string) {
  const d = new Date(anchor + "T00:00:00");
  if (mode === "daily") return { from: anchor, to: anchor };
  if (mode === "weekly") {
    const start = new Date(d);
    start.setDate(d.getDate() - d.getDay());
    const end = new Date(start);
    end.setDate(start.getDate() + 6);
    return { from: toISO(start), to: toISO(end) };
  }
  if (mode === "monthly") {
    return {
      from: toISO(new Date(d.getFullYear(), d.getMonth(), 1)),
      to: toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0)),
    };
  }
  return { from: customFrom, to: customTo };
}

function AhsanAccountPage() {
  const { user } = useAuth();
  const { isAdmin } = useUserAccess();
  const { workingDate } = useWorkingDate();

  const [mode, setMode] = useState<Mode>("monthly");
  const [anchor, setAnchor] = useState<string>(workingDate);
  const [customFrom, setCustomFrom] = useState<string>(workingDate);
  const [customTo, setCustomTo] = useState<string>(workingDate);
  const [typeFilter, setTypeFilter] = useState<"all" | TxType>("all");

  const [rows, setRows] = useState<Entry[] | null>(null);
  const [bin, setBin] = useState<Entry[]>([]);
  const [opening, setOpening] = useState<number>(0);

  const [formOpen, setFormOpen] = useState(false);
  const [formType, setFormType] = useState<TxType>("income");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [fDate, setFDate] = useState(workingDate);
  const [fAmount, setFAmount] = useState("");
  const [fCategory, setFCategory] = useState("Other");
  const [fNotes, setFNotes] = useState("");
  const [fAttachment, setFAttachment] = useState("");
  const [saving, setSaving] = useState(false);

  const [openingOpen, setOpeningOpen] = useState(false);
  const [openingInput, setOpeningInput] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const period = useMemo(
    () => resolvePeriod(mode, anchor, customFrom, customTo),
    [mode, anchor, customFrom, customTo],
  );
  const monthKey = useMemo(() => {
    const d = new Date(period.from + "T00:00:00");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-01`;
  }, [period.from]);

  const load = async () => {
    const { data, error } = await fetchAllRows<Entry>(() =>
      (supabase as any)
        .from("ahsan_account_entries")
        .select("id, txn_date, txn_type, category, amount, notes, attachment_url, created_at")
        .eq("is_deleted", false)
        .gte("txn_date", period.from)
        .lte("txn_date", period.to)
        .order("txn_date", { ascending: false })
        .order("created_at", { ascending: false }),
    );
    if (error) {
      showActionError(error, "Could not load entries");
      return;
    }
    setRows(data ?? []);
  };

  const loadBin = async () => {
    const { data, error } = await (supabase as any)
      .from("ahsan_account_entries")
      .select(
        "id, txn_date, txn_type, category, amount, notes, attachment_url, created_at, deleted_at",
      )
      .eq("is_deleted", true)
      .order("deleted_at", { ascending: false })
      .limit(30);
    if (error) {
      showActionError(error, "Could not load recycle bin");
      return;
    }
    setBin((data ?? []) as Entry[]);
  };

  const loadOpening = async () => {
    const { data, error } = await (supabase as any)
      .from("ahsan_account_openings")
      .select("amount")
      .eq("month", monthKey)
      .maybeSingle();
    if (error) {
      showActionError(error, "Could not load opening balance");
      return;
    }
    setOpening(Number(data?.amount ?? 0));
  };

  useEffect(() => {
    if (isAdmin) load(); /* eslint-disable-next-line */
  }, [isAdmin, period.from, period.to]);
  useEffect(() => {
    if (isAdmin) loadOpening(); /* eslint-disable-next-line */
  }, [isAdmin, monthKey]);
  useEffect(() => {
    if (isAdmin) loadBin();
  }, [isAdmin]);

  const totals = useMemo(() => {
    const list = rows ?? [];
    const income = list
      .filter((r) => r.txn_type === "income")
      .reduce((s, r) => s + Number(r.amount), 0);
    const expense = list
      .filter((r) => r.txn_type === "expense")
      .reduce((s, r) => s + Number(r.amount), 0);
    return { income, expense, net: income - expense };
  }, [rows]);

  const shown = useMemo(
    () => (rows ?? []).filter((r) => typeFilter === "all" || r.txn_type === typeFilter),
    [rows, typeFilter],
  );

  const strip =
    typeFilter === "income"
      ? { label: "Money in total", value: totals.income, tone: "text-success" }
      : typeFilter === "expense"
        ? { label: "Spend total", value: totals.expense, tone: "text-destructive" }
        : {
            label: "Net",
            value: totals.net,
            tone: totals.net >= 0 ? "text-success" : "text-destructive",
          };

  const openForm = (type: TxType, row: Entry | null) => {
    setEditing(row);
    setFormType(row ? row.txn_type : type);
    setFDate(row ? row.txn_date : anchor);
    setFAmount(row ? String(row.amount) : "");
    setFCategory(row ? row.category : "Other");
    setFNotes(row?.notes ?? "");
    setFAttachment(row?.attachment_url ?? "");
    setFormOpen(true);
  };

  const categories = formType === "income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;

  const onSave = async () => {
    if (!user) {
      toast.error("Sign in required");
      return;
    }
    const amt = Number(fAmount);
    if (!fDate) {
      toast.error("Pick a date");
      return;
    }
    if (!amt || amt <= 0) {
      toast.error("Enter a valid amount");
      return;
    }
    if (!fCategory.trim()) {
      toast.error("Pick a category");
      return;
    }
    setSaving(true);
    const payload = {
      txn_date: fDate,
      txn_type: formType,
      category: fCategory,
      amount: amt,
      notes: fNotes.trim() || null,
      attachment_url: fAttachment.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = editing
      ? await (supabase as any).from("ahsan_account_entries").update(payload).eq("id", editing.id)
      : await (supabase as any)
          .from("ahsan_account_entries")
          .insert({ ...payload, created_by: user.id });
    setSaving(false);
    if (error) {
      showActionError(error, "Save failed");
      return;
    }
    toast.success(editing ? "Entry updated" : "Entry saved");
    setFormOpen(false);
    setEditing(null);
    load();
  };

  const onDelete = async () => {
    if (!deleteId || !user) return;
    const { error } = await (supabase as any)
      .from("ahsan_account_entries")
      .update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: user.id })
      .eq("id", deleteId);
    setDeleteId(null);
    if (error) {
      showActionError(error, "Delete failed");
      return;
    }
    toast.success("Moved to recycle bin");
    load();
    loadBin();
  };

  const onRestore = async (id: string) => {
    const { error } = await (supabase as any)
      .from("ahsan_account_entries")
      .update({ is_deleted: false, deleted_at: null, deleted_by: null })
      .eq("id", id);
    if (error) {
      showActionError(error, "Restore failed");
      return;
    }
    toast.success("Restored");
    load();
    loadBin();
  };

  const onSaveOpening = async () => {
    const amt = Number(openingInput || 0);
    const { error } = await (supabase as any).from("ahsan_account_openings").upsert(
      {
        month: monthKey,
        amount: amt,
        updated_by: user?.id,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "month" },
    );
    if (error) {
      showActionError(error, "Save failed");
      return;
    }
    setOpening(amt);
    setOpeningOpen(false);
    toast.success("Opening balance saved");
  };

  const onCopySummary = async () => {
    const lines = [...(rows ?? [])]
      .sort((a, b) => a.txn_date.localeCompare(b.txn_date))
      .map(
        (r) =>
          `${r.txn_date}  ${r.txn_type === "income" ? "IN " : "OUT"}  ${Number(r.amount).toFixed(2).padStart(10)}  ${r.category}${r.notes ? " - " + r.notes : ""}`,
      );
    const text = [
      `Ahsan Account ${period.from} to ${period.to}`,
      ...lines,
      `Income: ${totals.income.toFixed(2)}  Expense: ${totals.expense.toFixed(2)}  Net: ${totals.net.toFixed(2)}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      toast.success("Summary copied");
    } catch {
      toast.error("Copy not allowed here");
    }
  };

  if (!isAdmin) {
    return (
      <Card className="rounded-2xl p-8 text-center">
        <p className="text-sm font-medium">Admins only</p>
      </Card>
    );
  }

  const currentBalance = opening + totals.income - totals.expense;

  return (
    <div className="mobile-page-stack animate-fade-in">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-xl font-bold tracking-tight">Ahsan Account</h1>
          <p className="mt-1 text-xs text-muted-foreground">Admin only · Income &amp; expenses</p>
        </div>
        <Button variant="outline" onClick={onCopySummary} className="h-9 shrink-0 gap-1.5">
          <Copy className="h-4 w-4" /> Copy summary
        </Button>
      </div>

      {/* Period filter */}
      <Card className="rounded-2xl p-3">
        <div className="flex items-center gap-2">
          <div className="grid flex-1 grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1">
            {(["daily", "weekly", "monthly", "custom"] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={cn(
                  "rounded-lg py-1.5 text-[11px] font-semibold capitalize transition-colors",
                  mode === m ? "bg-background text-foreground shadow-sm" : "text-muted-foreground",
                )}
              >
                {m}
              </button>
            ))}
          </div>
          {mode !== "custom" && (
            <Input
              type="date"
              aria-label="Anchor date"
              className="h-8 w-[118px] shrink-0 px-2 text-[11px]"
              value={anchor}
              onChange={(e) => setAnchor(e.target.value || workingDate)}
            />
          )}
        </div>
        {mode === "custom" && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <Input
              type="date"
              aria-label="From"
              className="h-8 text-[11px]"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
            />
            <Input
              type="date"
              aria-label="To"
              className="h-8 text-[11px]"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
            />
          </div>
        )}
        <p className="mt-2 text-[10.5px] text-muted-foreground">
          Showing {period.from} → {period.to}
        </p>
      </Card>

      {/* Opening balance (compact) */}
      <Card className="flex items-center justify-between gap-3 rounded-2xl border-amber-500/20 bg-amber-500/5 px-4 py-2.5">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-700 dark:text-amber-500">
            Opening balance · {monthKey.slice(0, 7)}
          </p>
          <p className="font-display text-base font-bold tabular-nums">{SAR(opening)}</p>
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-8 text-primary"
          onClick={() => {
            setOpeningInput(String(opening || ""));
            setOpeningOpen(true);
          }}
        >
          Edit
        </Button>
      </Card>

      {/* Current balance */}
      <Card className="rounded-2xl border-primary/20 bg-gradient-to-br from-primary/15 via-card to-card p-4">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Current balance
        </p>
        <p
          className={cn(
            "mt-1 font-display text-3xl font-bold tabular-nums tracking-tight",
            currentBalance >= 0 ? "text-primary" : "text-destructive",
          )}
        >
          {SAR(currentBalance)}
        </p>
        <p className="mt-1 text-[10px] text-muted-foreground">Opening + Income − Expense</p>
      </Card>

      {/* Totals */}
      <div className="grid grid-cols-3 gap-2">
        <Card className="rounded-2xl p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Income
          </p>
          <p className="mt-1 font-display text-[15px] font-bold tabular-nums text-success">
            {SAR(totals.income)}
          </p>
        </Card>
        <Card className="rounded-2xl p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Expense
          </p>
          <p className="mt-1 font-display text-[15px] font-bold tabular-nums text-destructive">
            {SAR(totals.expense)}
          </p>
        </Card>
        <Card className="rounded-2xl p-2.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Net
          </p>
          <p
            className={cn(
              "mt-1 font-display text-[15px] font-bold tabular-nums",
              totals.net >= 0 ? "text-success" : "text-destructive",
            )}
          >
            {SAR(totals.net)}
          </p>
        </Card>
      </div>

      {/* Recent entries */}
      <Card className="overflow-hidden rounded-2xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Wallet className="h-4 w-4 text-primary" /> Recent Entries
          </span>
          <span className="text-xs text-muted-foreground">
            {shown.length} {plural(shown.length)}
          </span>
        </div>
        <div className="flex gap-1.5 overflow-x-auto border-b border-border/60 bg-muted/20 px-3 py-2.5">
          {(
            [
              { k: "all", l: "All" },
              { k: "income", l: "Money in" },
              { k: "expense", l: "Spend" },
            ] as const
          ).map((o) => (
            <button
              key={o.k}
              type="button"
              onClick={() => setTypeFilter(o.k)}
              className={cn(
                "shrink-0 rounded-full px-3 py-1 text-[11px] font-semibold transition-all active:scale-95",
                typeFilter === o.k
                  ? "bg-primary text-primary-foreground"
                  : "border border-border/70 bg-background text-muted-foreground",
              )}
            >
              {o.l}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-3 border-b border-border/60 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent px-4 py-3">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary/80">
              {strip.label}
            </p>
            <p className="mt-0.5 text-[10px] text-muted-foreground">
              {period.from} → {period.to} · {shown.length} {plural(shown.length)}
            </p>
          </div>
          <p className={cn("font-display text-base font-bold tabular-nums", strip.tone)}>
            {SAR(strip.value)}
          </p>
        </div>

        {rows === null ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">
            No entries for this filter. Tap Add Money or Add Spend.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {shown.map((r) => {
              const isIn = r.txn_type === "income";
              return (
                <li
                  key={r.id}
                  data-record-id={r.id}
                  onClick={() => openForm(r.txn_type, r)}
                  className="flex cursor-pointer items-center gap-3 px-4 py-3 hover:bg-muted/40"
                >
                  <div
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
                      isIn ? "bg-emerald-500/10 text-emerald-500" : "bg-rose-500/10 text-rose-500",
                    )}
                  >
                    {isIn ? (
                      <ArrowDownLeft className="h-4 w-4" />
                    ) : (
                      <ArrowUpRight className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1 overflow-hidden">
                      <span
                        className={cn(
                          "h-[18px] shrink-0 rounded-md border px-1.5 text-[9.5px] font-bold uppercase leading-[16px]",
                          isIn
                            ? "border-[#86EFAC] bg-[#DCFCE7] text-[#15803D]"
                            : "border-[#FCA5A5] bg-[#FEE2E2] text-[#B91C1C]",
                        )}
                      >
                        {isIn ? "Money in" : "Spend"}
                      </span>
                      <span className="h-[18px] min-w-0 truncate rounded-md border border-border px-1.5 text-[10px] font-semibold leading-[16px] text-muted-foreground">
                        {r.category}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {dayLabel(r.txn_date)}
                      {r.notes ? ` · ${r.notes}` : ""}
                      {r.attachment_url ? " · " : ""}
                      {r.attachment_url && <Paperclip className="inline h-3 w-3 align-[-2px]" />}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-col items-end">
                    <span
                      className={cn(
                        "text-sm font-bold tabular-nums",
                        isIn ? "text-success" : "text-destructive",
                      )}
                    >
                      {isIn ? "+" : "−"}{" "}
                      {Number(r.amount).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </span>
                    <span className="mt-0.5 text-[9.5px] uppercase tracking-wide text-muted-foreground">
                      SAR
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Recycle bin */}
      {bin.length > 0 && (
        <Card className="rounded-2xl p-3">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Recycle bin
          </p>
          <ul className="space-y-2">
            {bin.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="min-w-0 truncate">
                  {r.category} · {r.txn_type === "income" ? "Money in" : "Spend"} · {r.txn_date} ·{" "}
                  {SAR(Number(r.amount))}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 text-primary"
                  onClick={() => onRestore(r.id)}
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Restore
                </Button>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {/* Bottom actions */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-background/95 px-4 pb-[calc(12px+env(safe-area-inset-bottom))] pt-2.5 backdrop-blur">
        <div className="mx-auto grid max-w-md grid-cols-2 gap-2">
          <Button className="h-11 gap-1.5" onClick={() => openForm("income", null)}>
            <ArrowDownLeft className="h-4 w-4" /> Add Money
          </Button>
          <Button
            variant="outline"
            className="h-11 gap-1.5 border-rose-300 text-rose-600 hover:bg-rose-50"
            onClick={() => openForm("expense", null)}
          >
            <ArrowUpRight className="h-4 w-4" /> Add Spend
          </Button>
        </div>
      </div>

      {/* Add / edit entry */}
      <Dialog
        open={formOpen}
        onOpenChange={(o) => {
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
      >
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit entry" : formType === "income" ? "Add Money" : "Add Spend"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
              {(["income", "expense"] as TxType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => {
                    setFormType(t);
                    setFCategory("Other");
                  }}
                  className={cn(
                    "rounded-lg py-2 text-xs font-semibold transition-colors",
                    formType === t
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground",
                  )}
                >
                  {t === "income" ? "Money in" : "Spend"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Date</Label>
                <Input type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} />
              </div>
              <div>
                <Label>Amount (SAR)</Label>
                <Input
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                />
              </div>
            </div>
            <div>
              <Label>Category</Label>
              <Select value={fCategory} onValueChange={setFCategory}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Note</Label>
              <Textarea
                rows={2}
                value={fNotes}
                onChange={(e) => setFNotes(e.target.value)}
                placeholder="Optional description"
              />
            </div>
            <div>
              <Label>Attachment link (optional)</Label>
              <Input
                value={fAttachment}
                onChange={(e) => setFAttachment(e.target.value)}
                placeholder="https://..."
              />
            </div>
          </div>
          <DialogFooter className="gap-2">
            {editing && (
              <Button
                variant="outline"
                className="border-destructive/40 text-destructive"
                onClick={() => {
                  setDeleteId(editing.id);
                  setFormOpen(false);
                }}
              >
                <Trash2 className="mr-1 h-4 w-4" /> Delete
              </Button>
            )}
            <Button variant="outline" onClick={() => setFormOpen(false)}>
              Cancel
            </Button>
            <Button onClick={onSave} disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Opening balance */}
      <Dialog open={openingOpen} onOpenChange={setOpeningOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Set Opening Balance</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            <Label>Month</Label>
            <Input value={monthKey.slice(0, 7)} disabled />
            <Label>Amount (SAR)</Label>
            <Input
              type="number"
              inputMode="decimal"
              step="0.01"
              value={openingInput}
              onChange={(e) => setOpeningInput(e.target.value)}
              placeholder="0.00"
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpeningOpen(false)}>
              Cancel
            </Button>
            <Button onClick={onSaveOpening}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this entry?</AlertDialogTitle>
            <AlertDialogDescription>
              It moves to the recycle bin below. You can restore it there.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={onDelete}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
