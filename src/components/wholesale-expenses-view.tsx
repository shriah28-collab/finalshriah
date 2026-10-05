import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Lock, Plus, Receipt, Search } from "lucide-react";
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

type Row = {
  id: string; expense_date: string; category: string; amount: number; payment_method: string;
  notes: string | null; reference_no: string | null; created_by: string | null; created_at: string;
};
type Range = "today" | "week" | "month" | "custom" | "all";

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const today = () => iso(new Date());
const monthStart = () => today().slice(0, 8) + "01";
const weekStart = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return iso(d); };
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
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Row | null>(null);

  const [f0, f1] = range === "today" ? [today(), today()] : range === "week" ? [weekStart(), today()]
    : range === "month" ? [monthStart(), today()] : range === "custom" ? [from, to] : [null, null];

  const list = useQuery({
    queryKey: ["wh-expenses", f0, f1],
    enabled: allowed,
    queryFn: async () => {
      let qq = (supabase as any).from("wholesale_expenses")
        .select("id,expense_date,category,amount,payment_method,notes,reference_no,created_by,created_at")
        .eq("is_deleted", false).order("expense_date", { ascending: false }).order("created_at", { ascending: false }).limit(1000);
      if (f0) qq = qq.gte("expense_date", f0);
      if (f1) qq = qq.lte("expense_date", f1);
      const { data, error } = await qq;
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
      (!s || [r.category, r.notes, r.reference_no, r.payment_method, String(r.amount)].some((v) => (v ?? "").toLowerCase().includes(s))));
  }, [list.data, catFilter, userFilter, q]);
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
        <Button size="sm" onClick={() => (sd.can("allow_expense") ? setOpen(true) : showPermissionWarning("allow_expense"))}>
          <Plus className="mr-1 h-4 w-4" /> Add Expense
        </Button>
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
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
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
                  {r.expense_date} · <span className="capitalize">{r.payment_method}</span> · {nameOf(r.created_by ?? "—")}
                </p>
                {r.notes && <p className="mt-0.5 line-clamp-1 text-[12px] text-muted-foreground">{r.notes}</p>}
              </div>
              <p className="shrink-0 text-sm font-bold tabular-nums">SAR {Number(r.amount).toFixed(2)}</p>
            </button>
          ))}
      </div>

      <AddExpenseDialog open={open} onOpenChange={setOpen} />
      <Dialog open={!!detail} onOpenChange={(v) => !v && setDetail(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader><DialogTitle>Expense details</DialogTitle></DialogHeader>
          {detail && (
            <dl className="divide-y divide-border rounded-xl border border-border text-sm">
              {([
                ["Amount", `SAR ${Number(detail.amount).toFixed(2)}`],
                ["Category", detail.category],
                ["Expense date", detail.expense_date],
                ["Paid from", detail.payment_method],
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

function AddExpenseDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (v: boolean) => void }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const { isAdmin } = useUserAccess();
  const sd = useSalesDeliveryPermissions();
  const [date, setDate] = useState(today());
  const [catId, setCatId] = useState("");
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [ref, setRef] = useState("");
  const [notes, setNotes] = useState("");
  const [newCat, setNewCat] = useState<string | null>(null);

  const cats = useQuery({
    queryKey: ["wh-expense-categories"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("wholesale_expense_categories")
        .select("id,name").eq("is_active", true).order("sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const addCat = useMutation({
    mutationFn: async () => {
      const name = (newCat ?? "").trim();
      if (!name) throw new Error("Enter a category name");
      const { data, error } = await (supabase as any).from("wholesale_expense_categories")
        .insert({ name, sort_order: 100 }).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: async (id) => { await qc.invalidateQueries({ queryKey: ["wh-expense-categories"] }); setCatId(id); setNewCat(null); toast.success("Category added"); },
    onError: (e) => showActionError(e, "Failed to add category"),
  });

  const save = useMutation({
    mutationFn: async () => {
      if (!sd.can("allow_expense")) throw new PermissionError("allow_expense");
      if (date < today() && !sd.can("allow_backdated")) throw new PermissionError("allow_backdated");
      const cat = cats.data?.find((c) => c.id === catId);
      if (!cat) throw new Error("Select a category");
      const amt = Number(amount);
      if (!(amt > 0)) throw new Error("Enter an amount greater than 0");
      const { error } = await (supabase as any).from("wholesale_expenses").insert({
        expense_date: date, category_id: cat.id, category: cat.name, amount: amt,
        payment_method: method, reference_no: ref.trim() || null, notes: notes.trim() || null,
        created_by: user?.id,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Expense saved");
      qc.invalidateQueries({ queryKey: ["wh-expenses"] });
      qc.invalidateQueries({ queryKey: ["wh-profit"] });
      qc.invalidateQueries({ queryKey: ["ws-profit"] });
      qc.invalidateQueries({ queryKey: ["wh-financials"] });
      setAmount(""); setRef(""); setNotes("");
      onOpenChange(false);
    },
    onError: (e) => showActionError(e, "Failed to save expense"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Add Wholesale Expense</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <L label="Expense date">
            <Input type="date" value={date} min={sd.can("allow_backdated") ? undefined : today()}
              onChange={(e) => {
                if (e.target.value < today() && !sd.can("allow_backdated")) return showPermissionWarning("allow_backdated");
                setDate(e.target.value);
              }} />
          </L>
          <L label="Category *">
            {newCat === null ? (
              <div className="flex gap-2">
                <Select value={catId} onValueChange={setCatId}>
                  <SelectTrigger className="flex-1"><SelectValue placeholder="Select category" /></SelectTrigger>
                  <SelectContent>{(cats.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                </Select>
                {isAdmin && <Button type="button" variant="outline" size="icon" aria-label="New category" onClick={() => setNewCat("")}><Plus className="h-4 w-4" /></Button>}
              </div>
            ) : (
              <div className="flex gap-2">
                <Input autoFocus value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" />
                <Button type="button" disabled={addCat.isPending} onClick={() => addCat.mutate()}>Add</Button>
                <Button type="button" variant="ghost" onClick={() => setNewCat(null)}>Cancel</Button>
              </div>
            )}
          </L>
          <div className="grid grid-cols-2 gap-2">
            <L label="Amount (SAR) *"><Input type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} /></L>
            <L label="Paid from">
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Cash</SelectItem>
                  <SelectItem value="bank">Bank</SelectItem>
                  <SelectItem value="card">Card</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </L>
          </div>
          <L label="Reference / Voucher no."><Input value={ref} onChange={(e) => setRef(e.target.value)} placeholder="Optional" /></L>
          <L label="Note / Description"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional" /></L>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save expense"}</Button>
        </DialogFooter>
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
