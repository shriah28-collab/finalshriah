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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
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
import { matchesWalletEntry } from "@/lib/studio-wallet-search";
import { showActionError } from "@/lib/permission-warning";
import { exportAhsanAccountPdf } from "@/lib/ahsan-account-pdf";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Camera,
  FileText,
  Image as ImageIcon,
  MoreVertical,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { useRef } from "react";

export const Route = createFileRoute("/_app/ahsan-account")({
  component: AhsanAccountPage,
});

type Mode = "daily" | "weekly" | "monthly" | "custom";
type TxType = "income" | "expense";
type Entry = {
  id: string;
  txn_date: string;
  txn_type: TxType;
  category: string | null;
  shop_id: string | null;
  employee_id: string | null;
  amount: number;
  notes: string | null;
  attachment_url: string | null;
  created_at: string;
  deleted_at?: string | null;
};
type Category = { id: string; kind: TxType; name: string };

const ATTACH_BUCKET = "ahsan-account-files";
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
  const [fltCat, setFltCat] = useState("all");
  const [fltShop, setFltShop] = useState("all");
  const [fltEmp, setFltEmp] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | TxType>("all");
  const [search, setSearch] = useState("");
  const [searchRows, setSearchRows] = useState<Entry[] | null>(null);
  const [searchError, setSearchError] = useState(false);
  const [searchRetry, setSearchRetry] = useState(0);

  const [rows, setRows] = useState<Entry[] | null>(null);
  const [opening, setOpening] = useState<number>(0);
  const [categories, setCategories] = useState<Category[]>([]);

  const [formOpen, setFormOpen] = useState(false);
  const [formType, setFormType] = useState<TxType>("income");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [fDate, setFDate] = useState(workingDate);
  const [fAmount, setFAmount] = useState("");
  const [fCategory, setFCategory] = useState("");
  const [fShop, setFShop] = useState("");
  const [fEmployee, setFEmployee] = useState("");
  const [shops, setShops] = useState<{ id: string; name: string }[]>([]);
  const [employees, setEmployees] = useState<{ id: string; name: string }[]>([]);
  const [fNotes, setFNotes] = useState("");
  const [fAttachment, setFAttachment] = useState("");
  const [fFile, setFFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  const [openingOpen, setOpeningOpen] = useState(false);
  const [openingInput, setOpeningInput] = useState("");
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState<Record<TxType, string>>({ income: "", expense: "" });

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
        .select(
          "id, txn_date, txn_type, category, amount, notes, attachment_url, created_at, shop_id, employee_id",
        )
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

  const loadParties = async () => {
    const [sh, em] = await Promise.all([
      (supabase as any)
        .from("shops")
        .select("id, name")
        .eq("is_deleted", false)
        .neq("status", "archived")
        .order("name"),
      (supabase as any).from("employees").select("id, name").eq("is_deleted", false).order("name"),
    ]);
    if (sh.error || em.error) {
      showActionError(sh.error ?? em.error, "Could not load shops or employees");
      return;
    }
    setShops(sh.data ?? []);
    setEmployees(em.data ?? []);
  };

  const filterCategories = useMemo(() => {
    const set = new Set<string>(categories.map((c: any) => c.name));
    for (const r of rows ?? []) if (r.category) set.add(r.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [categories, rows]);

  const num = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const shopName = (id: string) => shops.find((x) => x.id === id)?.name ?? "Shop";
  const empName = (id: string) => employees.find((x) => x.id === id)?.name ?? "Employee";
  const partyLabel = (r: Entry): string | null =>
    r.shop_id ? shopName(r.shop_id) : r.employee_id ? empName(r.employee_id) : null;

  const fRows = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (fltCat === "all" || (fltCat === "__none" ? !r.category : r.category === fltCat)) &&
          (fltShop === "all" || r.shop_id === fltShop) &&
          (fltEmp === "all" || r.employee_id === fltEmp),
      ),
    [rows, fltCat, fltShop, fltEmp],
  );
  const filterActive = fltCat !== "all" || fltShop !== "all" || fltEmp !== "all";
  const partyTotals = useMemo(() => {
    const map = new Map<string, { key: string; label: string; income: number; expense: number }>();
    for (const r of fRows) {
      const key = r.shop_id ? `s:${r.shop_id}` : r.employee_id ? `e:${r.employee_id}` : "head";
      const label = r.shop_id
        ? shopName(r.shop_id)
        : r.employee_id
          ? empName(r.employee_id)
          : "Head office";
      const cur = map.get(key) ?? { key, label, income: 0, expense: 0 };
      if (r.txn_type === "income") cur.income += Number(r.amount);
      else cur.expense += Number(r.amount);
      map.set(key, cur);
    }
    return [...map.values()].sort((a, b) => b.income + b.expense - (a.income + a.expense));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fRows, shops, employees]);

  const loadCategories = async () => {
    const { data, error } = await (supabase as any)
      .from("ahsan_account_categories")
      .select("id, kind, name")
      .eq("is_active", true)
      .order("created_at", { ascending: true });
    if (error) {
      showActionError(error, "Could not load categories");
      return;
    }
    setCategories((data ?? []) as Category[]);
  };

  useEffect(() => {
    if (isAdmin) load(); /* eslint-disable-next-line */
  }, [isAdmin, period.from, period.to]);
  useEffect(() => {
    if (isAdmin) loadOpening(); /* eslint-disable-next-line */
  }, [isAdmin, monthKey]);
  useEffect(() => {
    if (isAdmin) {
      loadCategories();
      loadParties();
    }
  }, [isAdmin]);

  const searchQuery = search.trim();
  const searchActive = searchQuery !== "";
  useEffect(() => {
    setSearchError(false);
    if (!isAdmin || !searchActive) {
      setSearchRows(null);
      return;
    }
    const controller = new AbortController();
    let stale = false;
    setSearchRows(null);
    (async () => {
      const { data, error } = await fetchAllRows<Entry>(() =>
        (supabase as any)
          .from("ahsan_account_entries")
          .select(
            "id, txn_date, txn_type, category, amount, notes, attachment_url, created_at, shop_id, employee_id",
          )
          .eq("is_deleted", false)
          .order("txn_date", { ascending: false })
          .order("created_at", { ascending: false })
          .abortSignal(controller.signal),
      );
      if (stale) return;
      if (error) {
        showActionError(error, "Could not search entries");
        setSearchError(true);
        return;
      }
      setSearchRows(data ?? []);
    })();
    return () => {
      stale = true;
      controller.abort();
    };
  }, [isAdmin, searchActive, rows, searchRetry]);

  const allTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of rows ?? []) {
      if (r.txn_type === "income") income += Number(r.amount);
      else expense += Number(r.amount);
    }
    return { income, expense };
  }, [rows]);

  const totals = useMemo(() => {
    const list = fRows;
    const income = list
      .filter((r) => r.txn_type === "income")
      .reduce((s, r) => s + Number(r.amount), 0);
    const expense = list
      .filter((r) => r.txn_type === "expense")
      .reduce((s, r) => s + Number(r.amount), 0);
    return { income, expense, net: income - expense };
  }, [fRows]);

  const shown = useMemo(
    () => {
      const base = searchActive
        ? (searchRows ?? []).filter(
            (r) =>
              (fltCat === "all" || (fltCat === "__none" ? !r.category : r.category === fltCat)) &&
              (fltShop === "all" || r.shop_id === fltShop) &&
              (fltEmp === "all" || r.employee_id === fltEmp) &&
              matchesWalletEntry(r, searchQuery, partyLabel(r)),
          )
        : fRows;
      return base.filter((r) => typeFilter === "all" || r.txn_type === typeFilter);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [searchActive, searchRows, searchQuery, fRows, typeFilter, fltCat, fltShop, fltEmp, shops, employees],
  );

  const strip =
    typeFilter === "income"
      ? { label: "Income total", value: totals.income, tone: "text-success" }
      : typeFilter === "expense"
        ? { label: "Expense total", value: totals.expense, tone: "text-destructive" }
        : {
            label: "Net",
            value: totals.net,
            tone: totals.net >= 0 ? "text-success" : "text-destructive",
          };

  const toggleFilter = (t: TxType) => setTypeFilter((cur) => (cur === t ? "all" : t));

  const openForm = (type: TxType, row: Entry | null) => {
    setEditing(row);
    setFormType(row ? row.txn_type : type);
    setFDate(row ? row.txn_date : anchor);
    setFAmount(row ? String(row.amount) : "");
    setFCategory(row?.category ?? "");
    setFShop(row?.shop_id ?? "");
    setFEmployee(row?.employee_id ?? "");
    setFNotes(row?.notes ?? "");
    setFAttachment(row?.attachment_url ?? "");
    setFFile(null);
    setFormOpen(true);
  };

  const formCategories = useMemo(() => {
    const names = categories.filter((c) => c.kind === formType).map((c) => c.name);
    if (fCategory && !names.includes(fCategory)) names.push(fCategory);
    return names;
  }, [categories, formType, fCategory]);

  const openAttachment = async (value: string) => {
    if (/^https?:\/\//.test(value)) {
      window.open(value, "_blank", "noopener");
      return;
    }
    const { data, error } = await supabase.storage.from(ATTACH_BUCKET).createSignedUrl(value, 600);
    if (error || !data?.signedUrl) {
      showActionError(error, "Could not open file");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener");
  };

  const onPickFile = (f: File | undefined) => {
    if (!f) return;
    if (f.size > 20 * 1024 * 1024) {
      toast.error("File is larger than 20 MB");
      return;
    }
    setFFile(f);
    setFAttachment("");
  };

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
    if (!fCategory && !fShop && !fEmployee) {
      toast.error("Pick a category, shop or employee");
      return;
    }
    setSaving(true);
    let attachment: string | null = fAttachment.trim() || null;
    if (fFile) {
      const safe = fFile.name.replace(/[^A-Za-z0-9._-]/g, "_");
      const path = `${user.id}/${Date.now()}-${safe}`;
      const up = await supabase.storage
        .from(ATTACH_BUCKET)
        .upload(path, fFile, { contentType: fFile.type || undefined });
      if (up.error) {
        setSaving(false);
        showActionError(up.error, "Upload failed");
        return;
      }
      attachment = path;
    }
    const payload = {
      txn_date: fDate,
      txn_type: formType,
      category: fCategory || null,
      shop_id: fShop || null,
      employee_id: fEmployee || null,
      amount: amt,
      notes: fNotes.trim() || null,
      attachment_url: attachment,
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

  const onAddCategory = async (kind: TxType) => {
    const name = newCat[kind].trim();
    if (!name) {
      toast.error("Type a category name");
      return;
    }
    const { error } = await (supabase as any)
      .from("ahsan_account_categories")
      .upsert({ kind, name, is_active: true, created_by: user?.id }, { onConflict: "kind,name" });
    if (error) {
      showActionError(error, "Could not add category");
      return;
    }
    setNewCat((c) => ({ ...c, [kind]: "" }));
    toast.success("Category added");
    loadCategories();
  };

  const onRemoveCategory = async (id: string) => {
    const { error } = await (supabase as any)
      .from("ahsan_account_categories")
      .update({ is_active: false })
      .eq("id", id);
    if (error) {
      showActionError(error, "Could not remove category");
      return;
    }
    toast.success("Category removed");
    loadCategories();
  };

  const onExportPdf = () => {
    try {
      exportAhsanAccountPdf({
        rows: fRows.map((r) => ({
          txn_date: r.txn_date,
          txn_type: r.txn_type,
          category: r.category ?? "",
          party: partyLabel(r) ?? "",
          amount: Number(r.amount),
          notes: r.notes,
        })),
        from: period.from,
        to: period.to,
        opening,
        parties: partyTotals.map((x) => ({ label: x.label, income: x.income, expense: x.expense })),
      });
    } catch (e) {
      showActionError(e, "Could not create PDF");
    }
  };

  if (!isAdmin) {
    return (
      <Card className="rounded-2xl p-8 text-center">
        <p className="text-sm font-medium">Admins only</p>
      </Card>
    );
  }

  const currentBalance = opening + allTotals.income - allTotals.expense;
  const catsOf = (k: TxType) => categories.filter((c) => c.kind === k);

  return (
    <div className="mobile-page-stack animate-fade-in pb-24">
      {/* Header */}
      <div className="min-w-0">
        <h1 className="font-display text-xl font-bold tracking-tight">Ahsan Account</h1>
        <p className="mt-1 text-xs text-muted-foreground">Admin only · Income &amp; expenses</p>
      </div>

      {/* Period filter + menu */}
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
              className="h-7 w-[92px] shrink-0 px-1 text-[10px]"
              value={anchor}
              onChange={(e) => setAnchor(e.target.value || workingDate)}
            />
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" aria-label="More">
                <MoreVertical className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={onExportPdf}>Export PDF</DropdownMenuItem>
              <DropdownMenuItem onClick={() => setCatOpen(true)}>
                Manage categories
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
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

      {/* Totals: Income and Expense cards filter the list when tapped */}
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => toggleFilter("income")}
          aria-pressed={typeFilter === "income"}
          className={cn(
            "rounded-2xl text-left transition-all active:scale-[0.98]",
            typeFilter === "income" && "ring-2 ring-success/60",
          )}
        >
          <Card className="h-full min-w-0 rounded-2xl p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Income
            </p>
            <p className="mt-1 whitespace-nowrap font-display text-sm font-bold tabular-nums text-success">
              <span className="mr-0.5 text-[9px] font-semibold opacity-70">SAR</span>
              {num(totals.income)}
            </p>
          </Card>
        </button>
        <button
          type="button"
          onClick={() => toggleFilter("expense")}
          aria-pressed={typeFilter === "expense"}
          className={cn(
            "rounded-2xl text-left transition-all active:scale-[0.98]",
            typeFilter === "expense" && "ring-2 ring-destructive/60",
          )}
        >
          <Card className="h-full min-w-0 rounded-2xl p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Expense
            </p>
            <p className="mt-1 whitespace-nowrap font-display text-sm font-bold tabular-nums text-destructive">
              <span className="mr-0.5 text-[9px] font-semibold opacity-70">SAR</span>
              {num(totals.expense)}
            </p>
          </Card>
        </button>
      </div>

      {/* Filters: category / shop / employee */}
      <Card className="rounded-2xl p-2.5">
        <div className="grid grid-cols-3 gap-2">
          <Select value={fltCat} onValueChange={setFltCat}>
            <SelectTrigger className="h-8 text-[11px]" aria-label="Filter by category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All categories</SelectItem>
              <SelectItem value="__none">No category</SelectItem>
              {filterCategories.map((c) => (
                <SelectItem key={c} value={c}>
                  {c}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={fltShop} onValueChange={setFltShop}>
            <SelectTrigger className="h-8 text-[11px]" aria-label="Filter by shop">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All shops</SelectItem>
              {shops.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={fltEmp} onValueChange={setFltEmp}>
            <SelectTrigger className="h-8 text-[11px]" aria-label="Filter by employee">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All employees</SelectItem>
              {employees.map((x) => (
                <SelectItem key={x.id} value={x.id}>
                  {x.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {filterActive && (
          <button
            type="button"
            className="mt-2 text-[11px] font-medium text-primary"
            onClick={() => {
              setFltCat("all");
              setFltShop("all");
              setFltEmp("all");
            }}
          >
            Clear filters
          </button>
        )}
      </Card>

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
        <div className="border-b border-border/60 px-4 py-3">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              type="text"
              inputMode="search"
              autoComplete="off"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search notes, category, amount, date, shop or employee"
              aria-label="Search all wallet entries"
              className="h-10 pl-9 pr-9 text-base sm:text-sm"
            />
            {search !== "" && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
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

        {searchActive && searchError ? (
          <div role="alert" className="p-6 text-center text-sm text-muted-foreground"><p>Could not search entries. Try again.</p><Button variant="outline" className="mt-3" onClick={() => { setSearchError(false); setSearchRetry((n) => n + 1); }}>Retry search</Button></div>
        ) : (searchActive ? searchRows : rows) === null ? (
          <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
        ) : shown.length === 0 ? (
          <p role="status" className="p-8 text-center text-sm text-muted-foreground">
            {searchActive
              ? `No entries match "${searchQuery}".`
              : "No entries for this filter. Tap + to add one."}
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
                        {r.category ?? "No category"}
                      </span>
                      {partyLabel(r) && (
                        <span className="h-[18px] min-w-0 truncate rounded-md bg-primary/10 px-1.5 text-[10px] font-semibold leading-[16px] text-primary">
                          {partyLabel(r)}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-muted-foreground">
                      {dayLabel(r.txn_date)}
                      {r.notes ? ` · ${r.notes}` : ""}
                      {r.attachment_url ? " · " : ""}
                      {r.attachment_url && (
                        <button
                          type="button"
                          className="inline-flex items-center align-[-2px] text-primary"
                          onClick={(e) => {
                            e.stopPropagation();
                            openAttachment(r.attachment_url!);
                          }}
                          aria-label="Open attachment"
                        >
                          <Paperclip className="h-3 w-3" />
                        </button>
                      )}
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

      {/* Floating + button: opens the entry form (Spend by default) */}
      <button
        type="button"
        aria-label="Add entry"
        onClick={() => openForm("expense", null)}
        className="fixed bottom-[calc(20px+env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-[0_12px_28px_-10px_color-mix(in_oklab,var(--primary)_60%,transparent)] transition-transform active:scale-95"
      >
        <Plus className="h-6 w-6" />
      </button>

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
                    setFCategory("");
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
              <Select
                value={fCategory || "__none"}
                onValueChange={(v) => setFCategory(v === "__none" ? "" : v)}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Optional" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">None</SelectItem>
                  {formCategories.map((c) => (
                    <SelectItem key={c} value={c}>
                      {c}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {formCategories.length === 0 && (
                <p className="mt-1 text-[11px] text-muted-foreground">
                  No categories yet. Add them from the ⋮ menu → Manage categories.
                </p>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Shop (optional)</Label>
                <Select
                  value={fShop || "__none"}
                  onValueChange={(v) => {
                    setFShop(v === "__none" ? "" : v);
                    if (v !== "__none") setFEmployee("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">None</SelectItem>
                    {shops.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Employee (optional)</Label>
                <Select
                  value={fEmployee || "__none"}
                  onValueChange={(v) => {
                    setFEmployee(v === "__none" ? "" : v);
                    if (v !== "__none") setFShop("");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">None</SelectItem>
                    {employees.map((x) => (
                      <SelectItem key={x.id} value={x.id}>
                        {x.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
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
              <Label>Attachment (optional)</Label>
              {fFile || fAttachment ? (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-border px-3 py-2 text-sm">
                  <span className="flex min-w-0 items-center gap-2">
                    <Paperclip className="h-4 w-4 shrink-0 text-primary" />
                    <span className="truncate">{fFile ? fFile.name : "Attached file"}</span>
                  </span>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground"
                    aria-label="Remove attachment"
                    onClick={() => {
                      setFFile(null);
                      setFAttachment("");
                    }}
                  >
                    <X className="h-4 w-4" />
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5"
                    onClick={() => camRef.current?.click()}
                  >
                    <Camera className="h-4 w-4" /> Camera
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5"
                    onClick={() => galRef.current?.click()}
                  >
                    <ImageIcon className="h-4 w-4" /> Gallery
                  </Button>
                  <Button
                    variant="outline"
                    className="h-11 gap-1.5"
                    onClick={() => pdfRef.current?.click()}
                  >
                    <FileText className="h-4 w-4" /> PDF
                  </Button>
                </div>
              )}
              <input
                ref={camRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  onPickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <input
                ref={galRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  onPickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
              <input
                ref={pdfRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                onChange={(e) => {
                  onPickFile(e.target.files?.[0]);
                  e.target.value = "";
                }}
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

      {/* Manage categories */}
      <Dialog open={catOpen} onOpenChange={setCatOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Manage categories</DialogTitle>
          </DialogHeader>
          <div className="space-y-5">
            {(["income", "expense"] as TxType[]).map((k) => (
              <div key={k}>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  {k === "income" ? "Money in categories" : "Spend categories"}
                </p>
                <ul className="mb-2 space-y-1.5">
                  {catsOf(k).map((c) => (
                    <li
                      key={c.id}
                      className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm"
                    >
                      <span className="truncate">{c.name}</span>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground"
                        aria-label={`Remove ${c.name}`}
                        onClick={() => onRemoveCategory(c.id)}
                      >
                        <X className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                  {catsOf(k).length === 0 && (
                    <li className="text-xs text-muted-foreground">No categories.</li>
                  )}
                </ul>
                <div className="flex gap-2">
                  <Input
                    placeholder="New category name"
                    value={newCat[k]}
                    onChange={(e) => setNewCat((c) => ({ ...c, [k]: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") onAddCategory(k);
                    }}
                  />
                  <Button onClick={() => onAddCategory(k)}>Add</Button>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCatOpen(false)}>
              Close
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
              It moves to the Recycle Bin in Settings. You can restore it there.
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
