/* eslint-disable @typescript-eslint/no-explicit-any -- untyped client for tables not yet in generated types */
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useWorkingDate } from "@/hooks/use-working-date";
import { useUserAccess } from "@/hooks/use-user-access";
import { useEnteredBy } from "@/hooks/use-entered-by";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { showActionError } from "@/lib/permission-warning";
import { exportAhsanAccountPdf } from "@/lib/ahsan-account-pdf";
import { shareToWhatsApp } from "@/lib/whatsapp-share";
import { EditHistoryButton } from "@/components/edit-history";
import { OptionPicker, employeePickerBusy, type PickerOption } from "@/components/option-picker";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  History,
  FileText,
  Image as ImageIcon,
  Minus,
  MoreVertical,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Share2,
  SlidersHorizontal,
  Trash2,
  X,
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
  category: string | null;
  shop_id: string | null;
  employee_id: string | null;
  amount: number;
  notes: string | null;
  attachment_url: string | null;
  created_at: string;
  created_by: string | null;
  deleted_at?: string | null;
};
type Category = { id: string; kind: TxType; name: string };
type Bundle = { value: string; per: string; qty: string };
type CountRow = { id: string; amount: number; counted_at: string; breakdown: any };

const ATTACH_BUCKET = "ahsan-account-files";
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_FULL = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
const DENOMS = [500, 200, 100, 50] as const;

const pad = (n: number) => String(n).padStart(2, "0");
const toISO = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayLabel = (iso: string) => `${iso.slice(8, 10)} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const plural = (n: number) => (n === 1 ? "entry" : "entries");
const toNum = (v: string) => {
  const n = Number(String(v).replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const money = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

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

function periodLabel(mode: Mode, anchor: string, from: string, to: string) {
  const d = new Date(anchor + "T00:00:00");
  if (mode === "daily") return `${d.getDate()} ${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
  if (mode === "monthly") return `${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
  return `${dayLabel(from)} – ${dayLabel(to)}`;
}

function shiftAnchor(mode: Mode, anchor: string, dir: number) {
  const d = new Date(anchor + "T00:00:00");
  if (mode === "daily") d.setDate(d.getDate() + dir);
  else if (mode === "weekly") d.setDate(d.getDate() + 7 * dir);
  else d.setMonth(d.getMonth() + dir, 1);
  return toISO(d);
}

function EnteredBy({ id }: { id: string | null }) {
  const name = useEnteredBy(id);
  return <>{name ?? "—"}</>;
}

function DetailRow({ k, children }: { k: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border/60 py-2.5 last:border-0">
      <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {k}
      </span>
      <span className="min-w-0 break-words text-right text-sm font-medium">{children}</span>
    </div>
  );
}

function Stepper({
  value,
  onChange,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
}) {
  const bump = (d: number) => onChange(String(Math.max(0, Math.floor(toNum(value)) + d)));
  return (
    <div className="flex items-center gap-1.5">
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-11 w-11 shrink-0 rounded-xl"
        aria-label={`Less ${label}`}
        onClick={() => bump(-1)}
      >
        <Minus className="h-4 w-4" />
      </Button>
      <Input
        inputMode="numeric"
        value={value}
        aria-label={label}
        onFocus={(e) => e.currentTarget.select()}
        onChange={(e) => onChange(e.target.value.replace(/[^0-9]/g, ""))}
        className="h-11 min-w-0 flex-1 rounded-xl px-1 text-center text-lg font-bold"
      />
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="h-11 w-11 shrink-0 rounded-xl"
        aria-label={`More ${label}`}
        onClick={() => bump(1)}
      >
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  );
}

const countTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Riyadh",
  });

/** Lines like "500 × 10 = 5,000.00" for one saved count. */
function countLines(b: any): { text: string; value: number }[] {
  const out: { text: string; value: number }[] = [];
  if (!b) return out;
  if (b.mode === "total") {
    out.push({ text: "Typed total", value: toNum(String(b.typed ?? "0")) });
    return out;
  }
  for (const d of DENOMS) {
    const n = Math.floor(toNum(String(b.notes?.[d] ?? "0")));
    if (n > 0) out.push({ text: `${d} × ${n}`, value: d * n });
  }
  for (const x of (b.bundles ?? []) as Bundle[]) {
    const v = toNum(x.value);
    const per = toNum(x.per);
    const q = Math.floor(toNum(x.qty));
    if (v > 0 && per > 0 && q > 0) {
      out.push({ text: `${v} × ${per} notes × ${q} bundles`, value: v * per * q });
    }
  }
  return out;
}

function AhsanAccountPage() {
  const { user } = useAuth();
  const { isAdmin } = useUserAccess();
  const { workingDate } = useWorkingDate();

  const [mode, setMode] = useState<Mode>("monthly");
  const [anchor, setAnchor] = useState<string>(workingDate);
  const [customFrom, setCustomFrom] = useState<string>(workingDate);
  const [customTo, setCustomTo] = useState<string>(workingDate);
  const [search, setSearch] = useState("");
  const [fltCat, setFltCat] = useState("all");
  const [fltShop, setFltShop] = useState("all");
  const [fltEmp, setFltEmp] = useState("all");
  const [typeFilter, setTypeFilter] = useState<"all" | TxType>("all");
  const [filterOpen, setFilterOpen] = useState(false);

  const [rows, setRows] = useState<Entry[] | null>(null);
  const [balance, setBalance] = useState<number | null>(null);
  const [lastCount, setLastCount] = useState<{
    amount: number;
    counted_at: string;
    appBalance: number | null;
  } | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);

  const [detail, setDetail] = useState<Entry | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formType, setFormType] = useState<TxType>("expense");
  const [editing, setEditing] = useState<Entry | null>(null);
  const [fDate, setFDate] = useState(workingDate);
  const [fAmount, setFAmount] = useState("");
  const [fCategory, setFCategory] = useState("");
  const [fShop, setFShop] = useState("");
  const [fEmployee, setFEmployee] = useState("");
  const [shops, setShops] = useState<{ id: string; name: string; status?: string | null }[]>([]);
  const [employees, setEmployees] = useState<
    { id: string; name: string; shop_id: string | null }[]
  >([]);
  const [fNotes, setFNotes] = useState("");
  const [fAttachment, setFAttachment] = useState("");
  const [fFile, setFFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const amountRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  const pdfRef = useRef<HTMLInputElement>(null);

  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [catOpen, setCatOpen] = useState(false);
  const [newCat, setNewCat] = useState<Record<TxType, string>>({ income: "", expense: "" });

  // Cash count
  const [countOpen, setCountOpen] = useState(false);
  const [countMode, setCountMode] = useState<"notes" | "total">("notes");
  const [cnt, setCnt] = useState<Record<number, string>>({ 500: "0", 200: "0", 100: "0", 50: "0" });
  const [bundles, setBundles] = useState<Bundle[]>([]);
  const [typedTotal, setTypedTotal] = useState("");
  const [countSaving, setCountSaving] = useState(false);
  const [histOpen, setHistOpen] = useState(false);
  const [counts, setCounts] = useState<CountRow[] | null>(null);
  const [pickedCount, setPickedCount] = useState<CountRow | null>(null);

  const period = useMemo(
    () => resolvePeriod(mode, anchor, customFrom, customTo),
    [mode, anchor, customFrom, customTo],
  );

  const load = async () => {
    const { data, error } = await fetchAllRows<Entry>(() =>
      (supabase as any)
        .from("ahsan_account_entries")
        .select(
          "id, txn_date, txn_type, category, amount, notes, attachment_url, created_at, created_by, shop_id, employee_id",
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

  // The app balance counts everything since the start, not only the period on screen.
  const loadBalance = async (): Promise<number | null> => {
    const { data, error } = await fetchAllRows<{ txn_type: TxType; amount: number }>(() =>
      (supabase as any)
        .from("ahsan_account_entries")
        .select("id, txn_type, amount")
        .eq("is_deleted", false)
        .order("id"),
    );
    if (error) {
      showActionError(error, "Could not load balance");
      return null;
    }
    let sum = 0;
    for (const r of data ?? []) sum += (r.txn_type === "income" ? 1 : -1) * Number(r.amount);
    sum = Math.round(sum * 100) / 100;
    setBalance(sum);
    return sum;
  };

  const loadLastCount = async () => {
    const { data, error } = await (supabase as any)
      .from("ahsan_cash_counts")
      .select("amount, counted_at, breakdown")
      .order("counted_at", { ascending: false })
      .limit(1);
    if (error) {
      showActionError(error, "Could not load cash count");
      return;
    }
    const row = data?.[0];
    const appBalance = row?.breakdown?.app_balance;
    setLastCount(
      row
        ? {
            amount: Number(row.amount),
            counted_at: row.counted_at,
            appBalance: typeof appBalance === "number" ? appBalance : null,
          }
        : null,
    );
  };

  const openCountHistory = async () => {
    setPickedCount(null);
    setCounts(null);
    setHistOpen(true);
    const { data, error } = await (supabase as any)
      .from("ahsan_cash_counts")
      .select("id, amount, counted_at, breakdown")
      .order("counted_at", { ascending: false })
      .limit(200);
    if (error) {
      showActionError(error, "Could not load cash counts");
      setCounts([]);
      return;
    }
    setCounts(((data ?? []) as CountRow[]).map((r) => ({ ...r, amount: Number(r.amount) })));
  };

  const loadParties = async () => {
    const [sh, em] = await Promise.all([
      (supabase as any)
        .from("shops")
        .select("id, name, status")
        .eq("is_deleted", false)
        .order("name"),
      (supabase as any)
        .from("employees")
        .select("id, name, shop_id")
        .eq("is_deleted", false)
        .order("name"),
    ]);
    if (sh.error || em.error) {
      showActionError(sh.error ?? em.error, "Could not load shops or employees");
      return;
    }
    setShops(sh.data ?? []);
    setEmployees(em.data ?? []);
  };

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
    if (isAdmin) {
      loadCategories();
      loadParties();
      loadBalance();
      loadLastCount();
    }
  }, [isAdmin]);

  const filterCategories = useMemo(() => {
    const set = new Set<string>(categories.map((c) => c.name));
    for (const r of rows ?? []) if (r.category) set.add(r.category);
    return [...set].sort((a, b) => a.localeCompare(b));
  }, [categories, rows]);

  const shopName = (id: string) => shops.find((x) => x.id === id)?.name ?? "Shop";
  const empName = (id: string) => employees.find((x) => x.id === id)?.name ?? "Employee";
  const partyLabel = (r: Entry): string | null =>
    r.shop_id ? shopName(r.shop_id) : r.employee_id ? empName(r.employee_id) : null;

  // Dropdown options. New entries pick active shops only; an archived shop already chosen stays visible.
  const shopOptions = useMemo<PickerOption[]>(
    () => shops.map((x) => ({ id: x.id, label: x.name })),
    [shops],
  );
  const formShopOptions = useMemo<PickerOption[]>(
    () =>
      shops
        .filter((x) => x.status !== "archived" || x.id === fShop)
        .map((x) => ({ id: x.id, label: x.name })),
    [shops, fShop],
  );
  const employeeOptions = useMemo<PickerOption[]>(
    () =>
      employees.map((e) => ({
        id: e.id,
        label: e.name,
        sub: e.shop_id ? (shops.find((x) => x.id === e.shop_id)?.name ?? "No shop") : "No shop",
      })),
    [employees, shops],
  );
  const filterCategoryOptions = useMemo<PickerOption[]>(
    () => [
      { id: "__none", label: "No category" },
      ...filterCategories.map((c) => ({ id: c, label: c })),
    ],
    [filterCategories],
  );
  const formCategoryOptions = useMemo<PickerOption[]>(() => {
    const names = categories.filter((c) => c.kind === formType).map((c) => c.name);
    if (fCategory && !names.includes(fCategory)) names.push(fCategory);
    return names.map((c) => ({ id: c, label: c }));
  }, [categories, formType, fCategory]);

  // Free-text search: amount, type, category, shop, employee, note, date.
  const matchesSearch = (r: Entry) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    const amt = Number(r.amount);
    const blob = [
      r.category ?? "",
      partyLabel(r) ?? "",
      r.notes ?? "",
      r.txn_date,
      r.txn_type === "income" ? "income money in" : "expense spend",
      String(amt),
      amt.toFixed(2),
      money(amt),
    ]
      .join(" ")
      .toLowerCase();
    return q.split(/\s+/).every((w) => blob.includes(w));
  };

  const fRows = useMemo(
    () =>
      (rows ?? []).filter(
        (r) =>
          (fltCat === "all" || (fltCat === "__none" ? !r.category : r.category === fltCat)) &&
          (fltShop === "all" || r.shop_id === fltShop) &&
          (fltEmp === "all" || r.employee_id === fltEmp) &&
          matchesSearch(r),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, fltCat, fltShop, fltEmp, search, shops, employees],
  );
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

  // Income / Expense on the card are for the period on screen.
  const periodTotals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const r of rows ?? []) {
      if (r.txn_type === "income") income += Number(r.amount);
      else expense += Number(r.amount);
    }
    return { income, expense };
  }, [rows]);

  const shown = useMemo(
    () => fRows.filter((r) => typeFilter === "all" || r.txn_type === typeFilter),
    [fRows, typeFilter],
  );
  const shownNet = useMemo(
    () => shown.reduce((s, r) => s + (r.txn_type === "income" ? 1 : -1) * Number(r.amount), 0),
    [shown],
  );

  const toggleFilter = (t: TxType) => setTypeFilter((cur) => (cur === t ? "all" : t));

  const label = periodLabel(mode, anchor, period.from, period.to);
  const dateFilterOn = mode !== "monthly" || anchor.slice(0, 7) !== workingDate.slice(0, 7);
  const filterCount =
    (fltCat !== "all" ? 1 : 0) +
    (fltShop !== "all" ? 1 : 0) +
    (fltEmp !== "all" ? 1 : 0) +
    (dateFilterOn ? 1 : 0);

  const clearFilters = () => {
    setFltCat("all");
    setFltShop("all");
    setFltEmp("all");
    setMode("monthly");
    setAnchor(workingDate);
  };

  const resetForm = (type: TxType, row: Entry | null) => {
    setEditing(row);
    setFormType(row ? row.txn_type : type);
    setFDate(row ? row.txn_date : toISO(new Date(`${workingDate}T00:00:00`)));
    setFAmount(row ? String(row.amount) : "");
    setFCategory(row?.category ?? "");
    setFShop(row?.shop_id ?? "");
    setFEmployee(row?.employee_id ?? "");
    setFNotes(row?.notes ?? "");
    setFAttachment(row?.attachment_url ?? "");
    setFFile(null);
  };

  const openForm = (type: TxType, row: Entry | null) => {
    resetForm(type, row);
    setFormOpen(true);
  };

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

  const onSave = async (again = false) => {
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
    const wasEditing = editing;
    const { error } = wasEditing
      ? await (supabase as any)
          .from("ahsan_account_entries")
          .update(payload)
          .eq("id", wasEditing.id)
      : await (supabase as any)
          .from("ahsan_account_entries")
          .insert({ ...payload, created_by: user.id });
    setSaving(false);
    if (error) {
      showActionError(error, "Save failed");
      return;
    }
    toast.success(wasEditing ? "Entry updated" : "Entry saved");
    load();
    loadBalance();
    if (again && !wasEditing) {
      setFAmount("");
      setFCategory("");
      setFShop("");
      setFEmployee("");
      setFNotes("");
      setFAttachment("");
      setFFile(null);
      setTimeout(() => amountRef.current?.focus(), 50);
      return;
    }
    setFormOpen(false);
    setEditing(null);
    if (wasEditing) {
      // Go back to the entry card with the new values.
      setDetail({
        ...wasEditing,
        txn_date: payload.txn_date,
        txn_type: payload.txn_type,
        category: payload.category,
        shop_id: payload.shop_id,
        employee_id: payload.employee_id,
        amount: payload.amount,
        notes: payload.notes,
        attachment_url: payload.attachment_url,
      });
    }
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
    loadBalance();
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

  const onExportPdf = async () => {
    toast.message("Creating PDF…");
    try {
      await exportAhsanAccountPdf({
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
        parties: partyTotals.map((x) => ({ label: x.label, income: x.income, expense: x.expense })),
      });
    } catch (e) {
      showActionError(e, "Could not create PDF");
    }
  };

  const shareEntryImage = (r: Entry) => {
    const isIn = r.txn_type === "income";
    const rowsOut: { label: string; value: string }[] = [
      { label: "Date", value: r.txn_date },
      { label: "Category", value: r.category ?? "—" },
    ];
    if (r.shop_id) rowsOut.push({ label: "Shop", value: shopName(r.shop_id) });
    if (r.employee_id) rowsOut.push({ label: "Employee", value: empName(r.employee_id) });
    if (r.attachment_url) rowsOut.push({ label: "Attachment", value: "Yes" });
    void shareToWhatsApp({
      title: "ShRiAh Group",
      subtitle: "Ahsan Account",
      subtitleSecondary: isIn ? "Income Entry" : "Expense Entry",
      amount: SAR(Number(r.amount)),
      amountLabel: isIn ? "Income" : "Expense",
      date: new Date(`${r.txn_date}T00:00:00`).toLocaleDateString(undefined, {
        day: "2-digit",
        month: "short",
        year: "numeric",
      }),
      badge: isIn ? "Income Entry" : "Expense Entry",
      accentColor: isIn ? "#059669" : "#dc2626",
      rows: rowsOut,
      notes: r.notes ?? null,
      brand: "Ahsan Account",
      footerNote: "Ahsan Account By ShRiAh Group",
      caption: "Ahsan Account By ShRiAh Group",
    });
  };

  // ---- Cash count ----
  const countTotal = useMemo(() => {
    if (countMode === "total") return toNum(typedTotal);
    let sum = 0;
    for (const d of DENOMS) sum += d * Math.floor(toNum(cnt[d] ?? "0"));
    for (const b of bundles) sum += toNum(b.value) * toNum(b.per) * Math.floor(toNum(b.qty));
    return sum;
  }, [countMode, typedTotal, cnt, bundles]);

  const openCount = () => {
    setCountMode("notes");
    setCnt({ 500: "0", 200: "0", 100: "0", 50: "0" });
    setBundles([]);
    setTypedTotal("");
    setCountOpen(true);
  };

  const onSaveCount = async () => {
    if (!user) {
      toast.error("Sign in required");
      return;
    }
    setCountSaving(true);
    const total = Math.round(countTotal * 100) / 100;
    // Keep the balance of this moment with the count, so later entries cannot fake a difference.
    const appBalance = await loadBalance();
    if (appBalance === null) {
      setCountSaving(false);
      return;
    }
    const { error } = await (supabase as any).from("ahsan_cash_counts").insert({
      amount: total,
      counted_by: user.id,
      breakdown:
        countMode === "notes"
          ? { mode: "notes", notes: cnt, bundles, app_balance: appBalance }
          : { mode: "total", typed: typedTotal, app_balance: appBalance },
    });
    setCountSaving(false);
    if (error) {
      showActionError(error, "Could not save cash count");
      return;
    }
    toast.success("Cash count saved");
    setCountOpen(false);
    loadLastCount();
    setCounts(null);
  };

  if (!isAdmin) {
    return (
      <Card className="rounded-2xl p-8 text-center">
        <p className="text-sm font-medium">Admins only</p>
      </Card>
    );
  }

  const catsOf = (k: TxType) => categories.filter((c) => c.kind === k);
  // Once the balance has moved since the count, the difference stays hidden until cash is counted again.
  const diff =
    lastCount && balance !== null && lastCount.appBalance === balance
      ? Math.round((lastCount.amount - balance) * 100) / 100
      : null;
  const diffKind = diff === null ? null : diff === 0 ? "ok" : diff < 0 ? "short" : "over";
  const countedAt = lastCount
    ? new Date(lastCount.counted_at).toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Riyadh",
      })
    : "";

  return (
    <div className="mobile-page-stack animate-fade-in pb-[calc(env(safe-area-inset-bottom,0px)+var(--mobile-bottom-nav-height)+5.5rem)] md:pb-28">
      {/* One card: balance, cash in hand, income / expense */}
      <Card className="rounded-[20px] border-0 bg-gradient-to-br from-primary to-primary/80 p-3 text-primary-foreground shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[10px] font-bold uppercase tracking-wider opacity-85">
            Balance · since start
          </p>
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            className="inline-flex min-h-8 items-center gap-1 rounded-full bg-white/20 px-2.5 text-xs font-bold"
            aria-label="Change date"
          >
            <CalendarDays className="h-3.5 w-3.5" /> {label}
          </button>
        </div>
        <p className="mb-2 font-display text-[28px] font-bold leading-tight tabular-nums tracking-tight">
          {balance === null ? "…" : SAR(balance)}
        </p>

        <div className="rounded-2xl bg-black/15 p-2.5">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={openCountHistory}
              className="-m-1 min-w-0 flex-1 rounded-xl p-1 text-left active:bg-white/10"
              aria-label="Cash count history"
            >
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider opacity-90">
                Cash in hand <History className="h-3 w-3" />
              </span>
              {lastCount ? (
                <>
                  <span className="block font-display text-lg font-bold leading-tight tabular-nums">
                    {SAR(lastCount.amount)}
                  </span>
                  <span className="block text-[10px] opacity-80">Counted {countedAt}</span>
                </>
              ) : (
                <span className="block text-[11px] opacity-85">Count your cash and compare</span>
              )}
            </button>
            <Button
              type="button"
              onClick={openCount}
              className="h-9 shrink-0 rounded-xl bg-white px-3 text-xs font-bold text-primary hover:bg-white/90"
            >
              {lastCount ? "Count again" : "Count cash"}
            </Button>
          </div>
          {diff !== null && (
            <div
              className={cn(
                "mt-1.5 flex items-center justify-between rounded-xl bg-white px-2.5 py-1.5 font-bold",
                diffKind === "ok" && "text-success",
                diffKind === "short" && "text-destructive",
                diffKind === "over" && "text-amber-600",
              )}
            >
              <span className="text-[10px] uppercase tracking-wider">
                Difference ·{" "}
                {diffKind === "ok" ? "Matched ✓" : diffKind === "short" ? "Short" : "Extra"}
              </span>
              <span className="text-sm tabular-nums">
                {diff > 0 ? "+" : diff < 0 ? "−" : ""}
                {SAR(Math.abs(diff))}
              </span>
            </div>
          )}
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          {(["income", "expense"] as TxType[]).map((t) => {
            const on = typeFilter === t;
            const value = t === "income" ? periodTotals.income : periodTotals.expense;
            return (
              <button
                key={t}
                type="button"
                onClick={() => toggleFilter(t)}
                aria-pressed={on}
                className={cn(
                  "rounded-xl px-2.5 py-1.5 text-left transition-colors",
                  on ? "bg-white text-foreground" : "bg-white/15 text-primary-foreground",
                )}
              >
                <span className="block text-[10px] font-bold uppercase tracking-wider opacity-85">
                  {t === "income" ? "Income" : "Expense"}
                </span>
                <span
                  className={cn(
                    "block whitespace-nowrap text-[15px] font-bold tabular-nums",
                    on && (t === "income" ? "text-success" : "text-destructive"),
                  )}
                >
                  {money(value)}
                </span>
              </button>
            );
          })}
        </div>
      </Card>

      {/* Search + one filter button + menu */}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search amount, shop, note…"
            className="h-11 rounded-2xl bg-card pl-9 pr-9 text-sm"
            aria-label="Search entries"
          />
          {search && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="relative h-11 w-11 shrink-0 rounded-2xl bg-card"
          aria-label="Filters"
          onClick={() => setFilterOpen(true)}
        >
          <SlidersHorizontal className="h-4 w-4" />
          {filterCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-bold text-primary-foreground">
              {filterCount}
            </span>
          )}
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="h-11 w-11 shrink-0 rounded-2xl bg-card"
              aria-label="More"
            >
              <MoreVertical className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={onExportPdf}>Export PDF</DropdownMenuItem>
            <DropdownMenuItem onClick={() => setCatOpen(true)}>Manage categories</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {(fltCat !== "all" || fltShop !== "all" || fltEmp !== "all") && (
        <div className="flex flex-wrap gap-1.5">
          {fltCat !== "all" && (
            <button
              type="button"
              onClick={() => setFltCat("all")}
              className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary"
            >
              {fltCat === "__none" ? "No category" : fltCat} ✕
            </button>
          )}
          {fltShop !== "all" && (
            <button
              type="button"
              onClick={() => setFltShop("all")}
              className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary"
            >
              {shopName(fltShop)} ✕
            </button>
          )}
          {fltEmp !== "all" && (
            <button
              type="button"
              onClick={() => setFltEmp("all")}
              className="rounded-full bg-primary/10 px-3 py-1.5 text-xs font-bold text-primary"
            >
              {empName(fltEmp)} ✕
            </button>
          )}
        </div>
      )}

      {/* Recent entries */}
      <div>
        <div className="mb-2 flex items-baseline justify-between px-1">
          <h2 className="text-[15px] font-bold">Recent Entries</h2>
          <span className="text-xs text-muted-foreground">
            {shown.length} {plural(shown.length)} · Net {shownNet < 0 ? "−" : ""}
            {money(Math.abs(shownNet))}
          </span>
        </div>
        <Card className="overflow-hidden rounded-2xl">
          {rows === null ? (
            <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : shown.length === 0 ? (
            <p className="p-8 text-center text-sm text-muted-foreground">
              No entries for this filter. Use the buttons below to add one.
            </p>
          ) : (
            <ul className="divide-y divide-border">
              {shown.map((r) => {
                const isIn = r.txn_type === "income";
                const party = partyLabel(r);
                return (
                  <li
                    key={r.id}
                    data-record-id={r.id}
                    onClick={() => setDetail(r)}
                    className="flex cursor-pointer items-center gap-3 px-3.5 py-3 hover:bg-muted/40"
                  >
                    <div
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl",
                        isIn
                          ? "bg-emerald-500/10 text-emerald-600"
                          : "bg-rose-500/10 text-rose-600",
                      )}
                    >
                      {isIn ? (
                        <ArrowDownLeft className="h-4 w-4" />
                      ) : (
                        <ArrowUpRight className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 overflow-hidden">
                        <span className="truncate text-sm font-semibold">
                          {r.category ?? party ?? "No category"}
                        </span>
                        {r.category && party && (
                          <span className="max-w-[110px] shrink-0 truncate rounded-md bg-primary/10 px-1.5 text-[10px] font-bold leading-[18px] text-primary">
                            {party}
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
                    <span
                      className={cn(
                        "shrink-0 whitespace-nowrap text-sm font-bold tabular-nums",
                        isIn ? "text-success" : "text-destructive",
                      )}
                    >
                      {isIn ? "+" : "−"}
                      {money(Number(r.amount))}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </div>

      {/* Bottom bar: Income / Expense */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+var(--mobile-bottom-nav-height)+0.5rem)] z-10 px-4 md:bottom-4 [.kbd-open_&]:bottom-3">
        <div className="pointer-events-auto mx-auto grid max-w-md grid-cols-2 gap-2.5">
          <Button
            type="button"
            onClick={() => openForm("income", null)}
            className="h-[52px] rounded-2xl bg-success text-base font-bold text-white shadow-lg hover:bg-success/90"
          >
            <Plus className="mr-1 h-5 w-5" /> Income
          </Button>
          <Button
            type="button"
            onClick={() => openForm("expense", null)}
            className="h-[52px] rounded-2xl bg-destructive text-base font-bold text-white shadow-lg hover:bg-destructive/90"
          >
            <Minus className="mr-1 h-5 w-5" /> Expense
          </Button>
        </div>
      </div>

      {/* Filters: date, category, shop, employee */}
      <Dialog
        open={filterOpen}
        onOpenChange={(o) => {
          if (!o && employeePickerBusy()) return;
          setFilterOpen(o);
        }}
      >
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Filters</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div>
              <Label>Date</Label>
              <div className="mt-1 grid grid-cols-4 gap-1 rounded-xl bg-muted/60 p-1">
                {(["daily", "weekly", "monthly", "custom"] as Mode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cn(
                      "rounded-lg py-2 text-xs font-semibold capitalize transition-colors",
                      mode === m
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground",
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
              {mode === "custom" ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Input
                    type="date"
                    aria-label="From"
                    className="h-11 rounded-xl"
                    value={customFrom}
                    onChange={(e) => setCustomFrom(e.target.value || workingDate)}
                  />
                  <Input
                    type="date"
                    aria-label="To"
                    className="h-11 rounded-xl"
                    value={customTo}
                    onChange={(e) => setCustomTo(e.target.value || workingDate)}
                  />
                </div>
              ) : (
                <div className="mt-2 flex items-center justify-between">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11"
                    aria-label="Previous"
                    onClick={() => setAnchor((a) => shiftAnchor(mode, a, -1))}
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </Button>
                  <label className="relative min-h-11 flex-1 cursor-pointer rounded-xl text-center focus-within:ring-2 focus-within:ring-primary/50">
                    <span className="block pt-1 text-[15px] font-bold">{label}</span>
                    <span className="block text-[11px] capitalize text-muted-foreground">
                      {mode}
                    </span>
                    <input
                      type="date"
                      aria-label="Pick date"
                      value={anchor}
                      onChange={(e) => setAnchor(e.target.value || workingDate)}
                      onClick={(e) => {
                        try {
                          e.currentTarget.showPicker?.();
                        } catch {
                          /* already open or unsupported: the native control still works */
                        }
                      }}
                      className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                    />
                  </label>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-11 w-11"
                    aria-label="Next"
                    onClick={() => setAnchor((a) => shiftAnchor(mode, a, 1))}
                  >
                    <ChevronRight className="h-5 w-5" />
                  </Button>
                </div>
              )}
            </div>
            <div>
              <Label>Category</Label>
              <OptionPicker
                title="Category"
                options={filterCategoryOptions}
                value={fltCat === "all" ? "" : fltCat}
                noneLabel="All categories"
                onChange={(v) => setFltCat(v || "all")}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <Label>Shop</Label>
                <OptionPicker
                  title="Shop"
                  options={shopOptions}
                  value={fltShop === "all" ? "" : fltShop}
                  noneLabel="All shops"
                  onChange={(v) => {
                    setFltShop(v || "all");
                    if (v) setFltEmp("all");
                  }}
                />
              </div>
              <div>
                <Label>Employee</Label>
                <OptionPicker
                  title="Employee"
                  options={employeeOptions}
                  className="gap-1 px-2.5 text-[13px]"
                  value={fltEmp === "all" ? "" : fltEmp}
                  noneLabel="All employees"
                  onChange={(v) => {
                    setFltEmp(v || "all");
                    if (v) setFltShop("all");
                  }}
                />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={clearFilters}>
              Clear filters
            </Button>
            <Button onClick={() => setFilterOpen(false)}>Show results</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Entry card: history / edit / delete / share */}
      <Dialog open={!!detail} onOpenChange={(o) => !o && setDetail(null)}>
        <DialogContent className="max-h-[92dvh] max-w-md gap-2 overflow-y-auto p-4 pt-5">
          {detail && (
            <>
              <DialogHeader>
                <DialogTitle>
                  {detail.txn_type === "income" ? "Income" : "Expense"} Entry
                </DialogTitle>
              </DialogHeader>
              <div>
                <DetailRow k="Date">{detail.txn_date}</DetailRow>
                <DetailRow k="Category">{detail.category ?? "—"}</DetailRow>
                {detail.shop_id && <DetailRow k="Shop">{shopName(detail.shop_id)}</DetailRow>}
                {detail.employee_id && (
                  <DetailRow k="Employee">{empName(detail.employee_id)}</DetailRow>
                )}
                {!detail.shop_id && !detail.employee_id && (
                  <DetailRow k="Shop / Employee">—</DetailRow>
                )}
                <DetailRow k="Entered by">
                  <EnteredBy id={detail.created_by} />
                </DetailRow>
                <DetailRow k="Amount">
                  <span
                    className={cn(
                      "font-bold tabular-nums",
                      detail.txn_type === "income" ? "text-success" : "text-destructive",
                    )}
                  >
                    {SAR(Number(detail.amount))}
                  </span>
                </DetailRow>
                {detail.notes && <DetailRow k="Note">{detail.notes}</DetailRow>}
                {detail.attachment_url && (
                  <DetailRow k="Attachment">
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 text-primary"
                      onClick={() => openAttachment(detail.attachment_url!)}
                    >
                      <Paperclip className="h-3.5 w-3.5" /> Open
                    </button>
                  </DetailRow>
                )}
              </div>
              <DialogFooter className="flex-col gap-2 sm:flex-col sm:!justify-start sm:space-x-0">
                <div className="flex w-full items-stretch gap-2 [&>*]:min-w-0 [&>*]:flex-1 [&_button]:w-full">
                  <EditHistoryButton
                    entityType="ahsan_account_entries"
                    entityId={detail.id}
                    variant="outline"
                    label="History"
                    formatValue={(field, v) => {
                      if (v === null || v === undefined || v === "") return "—";
                      if (field === "txn_type") return v === "income" ? "Income" : "Expense";
                      if (field === "shop_id") return shopName(String(v));
                      if (field === "employee_id") return empName(String(v));
                      if (field === "amount") return money(Number(v));
                      return String(v);
                    }}
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const d = detail;
                      setDetail(null);
                      openForm(d.txn_type, d);
                    }}
                  >
                    <Pencil className="mr-1 h-3.5 w-3.5" /> Edit
                  </Button>
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      setDeleteId(detail.id);
                      setDetail(null);
                    }}
                  >
                    <Trash2 className="mr-1 h-3.5 w-3.5" /> Delete
                  </Button>
                </div>
                <Button
                  className="h-12 w-full text-base font-semibold"
                  onClick={() => shareEntryImage(detail)}
                >
                  <Share2 className="mr-2 h-5 w-5" /> Share as Image
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add / edit entry */}
      <Dialog
        open={formOpen}
        onOpenChange={(o) => {
          if (!o && employeePickerBusy()) return;
          setFormOpen(o);
          if (!o) setEditing(null);
        }}
      >
        <DialogContent
          className="max-h-[92dvh] max-w-md overflow-y-auto"
          onOpenAutoFocus={(e) => {
            if (!editing) {
              e.preventDefault();
              amountRef.current?.focus();
            }
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {editing ? "Edit entry" : formType === "income" ? "Add Income" : "Add Expense"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
              {(["expense", "income"] as TxType[]).map((t) => (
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
                      ? cn(
                          "bg-background shadow-sm",
                          t === "income" ? "text-success" : "text-destructive",
                        )
                      : "text-muted-foreground",
                  )}
                >
                  {t === "income" ? "Income" : "Expense"}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-2 items-center gap-2">
              <div className="flex h-11 min-w-0 items-center gap-1.5 rounded-xl border border-input px-3">
                <span className="text-sm font-bold text-muted-foreground">SAR</span>
                <input
                  ref={amountRef}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  aria-label="Amount (SAR)"
                  value={fAmount}
                  onChange={(e) => setFAmount(e.target.value)}
                  className="h-full min-w-0 flex-1 !border-0 !bg-transparent !p-0 !shadow-none text-xl font-bold tabular-nums outline-none"
                />
              </div>
              <Input
                type="date"
                aria-label="Date"
                value={fDate}
                onChange={(e) => setFDate(e.target.value)}
                className="h-11 w-full min-w-0 max-w-full rounded-xl px-2 text-[13px]"
              />
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              <div className="min-w-0">
                <Label>Category</Label>
                <OptionPicker
                  title="Category"
                  options={formCategoryOptions}
                  className="gap-1 px-2.5 text-[13px]"
                  value={fCategory}
                  noneLabel="Select"
                  onChange={setFCategory}
                />
              </div>
              <div className="min-w-0">
                <Label>Shop</Label>
                <OptionPicker
                  title="Shop"
                  options={formShopOptions}
                  className="gap-1 px-2.5 text-[13px]"
                  value={fShop}
                  noneLabel="None"
                  onChange={(v) => {
                    setFShop(v);
                    if (v) setFEmployee("");
                  }}
                />
              </div>
              <div className="min-w-0">
                <Label>Employee</Label>
                <OptionPicker
                  title="Employee"
                  options={employeeOptions}
                  value={fEmployee}
                  noneLabel="None"
                  onChange={(v) => {
                    setFEmployee(v);
                    if (v) setFShop("");
                  }}
                />
              </div>
            </div>
            {formCategoryOptions.length === 0 && (
              <p className="text-[11px] text-muted-foreground">
                No categories yet. Add them from the ⋮ menu → Manage categories.
              </p>
            )}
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
            {editing ? (
              <>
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
                <Button onClick={() => onSave(false)} disabled={saving}>
                  {saving ? "Saving…" : "Save"}
                </Button>
              </>
            ) : (
              <>
                <Button variant="secondary" onClick={() => onSave(true)} disabled={saving}>
                  Save &amp; add another
                </Button>
                <Button onClick={() => onSave(false)} disabled={saving}>
                  {saving ? "Saving…" : "Save"}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cash count */}
      <Dialog open={countOpen} onOpenChange={setCountOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Count your cash</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
            {(["notes", "total"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setCountMode(m)}
                className={cn(
                  "rounded-lg py-2 text-xs font-semibold",
                  countMode === m ? "bg-background shadow-sm" : "text-muted-foreground",
                )}
              >
                {m === "notes" ? "Count notes" : "Type total"}
              </button>
            ))}
          </div>
          {countMode === "notes" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {DENOMS.map((d) => (
                  <div key={d} className="space-y-2 rounded-2xl bg-muted/50 p-3">
                    <p className="font-display text-[22px] font-bold leading-none">{d}</p>
                    <Stepper
                      label={`${d} notes`}
                      value={cnt[d] ?? "0"}
                      onChange={(v) => setCnt((c) => ({ ...c, [d]: v }))}
                    />
                  </div>
                ))}
              </div>
              <div>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Bundles (e.g. 10 SAR notes)
                </p>
                <div className="space-y-2">
                  {bundles.map((b, i) => {
                    const setB = (patch: Partial<Bundle>) =>
                      setBundles((list) => list.map((x, j) => (j === i ? { ...x, ...patch } : x)));
                    const total = toNum(b.value) * toNum(b.per) * Math.floor(toNum(b.qty));
                    return (
                      <div key={i} className="space-y-2.5 rounded-2xl bg-muted/50 p-3">
                        <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                          <div>
                            <Label className="text-[10px] uppercase">Note value</Label>
                            <Input
                              inputMode="numeric"
                              value={b.value}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) =>
                                setB({ value: e.target.value.replace(/[^0-9.]/g, "") })
                              }
                              className="h-11 rounded-xl text-center text-base font-bold"
                            />
                          </div>
                          <div>
                            <Label className="text-[10px] uppercase">Notes / bundle</Label>
                            <Input
                              inputMode="numeric"
                              value={b.per}
                              onFocus={(e) => e.currentTarget.select()}
                              onChange={(e) => setB({ per: e.target.value.replace(/[^0-9]/g, "") })}
                              className="h-11 rounded-xl text-center text-base font-bold"
                            />
                          </div>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-11 w-9 text-muted-foreground"
                            aria-label="Remove bundle"
                            onClick={() => setBundles((list) => list.filter((_, j) => j !== i))}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                        <div className="flex items-center gap-3">
                          <div className="w-[170px] shrink-0">
                            <Stepper
                              label="bundles"
                              value={b.qty}
                              onChange={(v) => setB({ qty: v })}
                            />
                          </div>
                          <span className="text-xs text-muted-foreground">bundles</span>
                          <div className="ml-auto text-right">
                            <p className="text-[10px] font-bold uppercase text-muted-foreground">
                              Total
                            </p>
                            <p className="text-base font-bold tabular-nums">{SAR(total)}</p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                  <Button
                    type="button"
                    variant="outline"
                    className="h-11 w-full border-dashed text-primary"
                    onClick={() =>
                      setBundles((list) => [...list, { value: "10", per: "100", qty: "1" }])
                    }
                  >
                    <Plus className="mr-1 h-4 w-4" /> Add bundle
                  </Button>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-2 border-b-2 border-border pb-1">
              <span className="text-sm font-bold text-muted-foreground">SAR</span>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                placeholder="0.00"
                aria-label="Total cash in hand"
                value={typedTotal}
                onChange={(e) => setTypedTotal(e.target.value)}
                className="min-w-0 flex-1 bg-transparent text-3xl font-bold tabular-nums outline-none"
              />
            </div>
          )}
          <div className="flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3">
            <span className="text-sm font-bold">In hand</span>
            <span className="font-display text-2xl font-bold tabular-nums">{SAR(countTotal)}</span>
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCountOpen(false)}>
              Cancel
            </Button>
            <Button onClick={onSaveCount} disabled={countSaving}>
              {countSaving ? "Saving…" : "Save cash count"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Cash count history: date and time with total, tap for the note breakdown */}
      <Dialog
        open={histOpen}
        onOpenChange={(o) => {
          setHistOpen(o);
          if (!o) setPickedCount(null);
        }}
      >
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{pickedCount ? "Cash count" : "Cash in hand history"}</DialogTitle>
          </DialogHeader>
          {pickedCount ? (
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => setPickedCount(null)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-primary"
              >
                <ChevronLeft className="h-4 w-4" /> Back
              </button>
              <p className="text-sm text-muted-foreground">{countTime(pickedCount.counted_at)}</p>
              <ul className="divide-y divide-border rounded-2xl border border-border">
                {countLines(pickedCount.breakdown).map((l, i) => (
                  <li
                    key={i}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm"
                  >
                    <span className="min-w-0 break-words">{l.text}</span>
                    <span className="shrink-0 font-bold tabular-nums">= {money(l.value)}</span>
                  </li>
                ))}
                {countLines(pickedCount.breakdown).length === 0 && (
                  <li className="px-3 py-3 text-sm text-muted-foreground">No details saved.</li>
                )}
              </ul>
              <div className="flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3">
                <span className="text-sm font-bold">Total</span>
                <span className="font-display text-xl font-bold tabular-nums">
                  {SAR(pickedCount.amount)}
                </span>
              </div>
            </div>
          ) : counts === null ? (
            <p className="py-6 text-center text-sm text-muted-foreground">Loading…</p>
          ) : counts.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">No cash counts yet.</p>
          ) : (
            <ul className="space-y-2">
              {counts.map((c) => (
                <li key={c.id}>
                  <button
                    type="button"
                    onClick={() => setPickedCount(c)}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-border px-3.5 py-3 text-left hover:bg-muted/40"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold">{countTime(c.counted_at)}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1 font-bold tabular-nums">
                      {SAR(c.amount)} <ChevronRight className="h-4 w-4 text-muted-foreground" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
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
                  {k === "income" ? "Income categories" : "Expense categories"}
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
