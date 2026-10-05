import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Search, Users, Phone, Plus, Edit3, X, UserPlus, Info,
  Hash, Wallet, Trash2, MessageCircle, FileText,
} from "lucide-react";
import { SalesmanCustomerStatementDialog, type StatementCustomer } from "@/components/salesman-customer-statement";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { SAR_WHOLE } from "@/lib/format";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/customers")({
  component: SalesmanCustomersPage,
});

type AssignmentRow = {
  id: string;
  party_id: string;
  status: "active" | "inactive";
  vat_number: string | null;
  created_at?: string;
  parties: {
    id: string;
    name: string;
    phone: string | null;
    opening_due: number;
    opening_advance: number;
    created_at: string;
  } | null;
};

type BalanceType = "due" | "advance";

function SalesmanCustomersPage() {
  const { user } = useAuth();
  const access = useUserAccess();
  const qc = useQueryClient();
  const canDelete = access.isAdmin || access.isSuperAdmin;

  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [editRow, setEditRow] = useState<AssignmentRow | null>(null);
  const [stmtRow, setStmtRow] = useState<AssignmentRow | null>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["salesman-customers", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salesman_customer_assignments")
        .select(`
          id, party_id, status, vat_number, created_at,
          parties:party_id ( id, name, phone, opening_due, opening_advance, created_at )
        `)
        .eq("salesman_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as AssignmentRow[];
    },
  });

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((r) => {
      if (!r.parties) return false;
      return (
        r.parties.name?.toLowerCase().includes(needle) ||
        r.parties.phone?.toLowerCase().includes(needle) ||
        r.vat_number?.toLowerCase().includes(needle)
      );
    });
  }, [rows, q]);

  const openRow = rows.find((r) => r.id === openId) ?? null;

  const deleteMut = useMutation({
    mutationFn: async (r: AssignmentRow) => {
      const { error } = await supabase
        .from("salesman_customer_assignments")
        .delete()
        .eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Customer removed");
      qc.invalidateQueries({ queryKey: ["salesman-customers"] });
      setOpenId(null);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <div className="mx-auto max-w-2xl space-y-3 px-4 py-4">
      {/* Search + add */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name, mobile or tax number"
            className="h-10 rounded-xl border-border/60 bg-card pl-9"
          />
        </div>
        <Button
          size="icon"
          onClick={() => setAddOpen(true)}
          className="h-10 w-10 rounded-xl shadow-sm"
          aria-label="Add customer"
        >
          <UserPlus className="h-4 w-4" />
        </Button>
      </div>

      {/* Count */}
      {rows.length > 0 && (
        <p className="px-1 text-[11.5px] text-muted-foreground">
          {filtered.length} of {rows.length} customer{rows.length === 1 ? "" : "s"}
        </p>
      )}

      {/* List */}
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2].map((i) => (
            <Card key={i} className="h-[88px] animate-pulse border-border/60 bg-muted/30" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        rows.length === 0 ? (
          <EmptyAssigned onAdd={() => setAddOpen(true)} />
        ) : (
          <EmptyFiltered onReset={() => setQ("")} />
        )
      ) : (
        <div className="space-y-2">
          {filtered.map((r) => (
            <CustomerCard
              key={r.id}
              row={r}
              onOpen={() => setOpenId(r.id)}
              onStatement={() => setStmtRow(r)}
            />
          ))}
        </div>
      )}

      {/* Details sheet */}
      <CustomerSheet
        row={openRow}
        onClose={() => setOpenId(null)}
        canDelete={canDelete}
        deleting={deleteMut.isPending}
        onEdit={() => { if (openRow) { setEditRow(openRow); setOpenId(null); } }}
        onDelete={() => openRow && deleteMut.mutate(openRow)}
        onStatement={() => { if (openRow) { setStmtRow(openRow); setOpenId(null); } }}
      />

      {/* Customer statement */}
      <SalesmanCustomerStatementDialog
        open={!!stmtRow}
        onOpenChange={(v) => { if (!v) setStmtRow(null); }}
        customer={
          stmtRow && stmtRow.parties
            ? {
                party_id: stmtRow.parties.id,
                name: stmtRow.parties.name,
                phone: stmtRow.parties.phone,
                opening_due: Number(stmtRow.parties.opening_due ?? 0),
                opening_advance: Number(stmtRow.parties.opening_advance ?? 0),
              }
            : null
        }
      />

      {/* Add dialog */}
      <CustomerFormDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        mode="create"
        onViewExisting={(id) => { setAddOpen(false); setOpenId(id); }}
      />

      {/* Edit dialog */}
      <CustomerFormDialog
        open={!!editRow}
        onOpenChange={(v) => { if (!v) setEditRow(null); }}
        mode="edit"
        row={editRow ?? undefined}
        onViewExisting={(id) => { setEditRow(null); setOpenId(id); }}
      />
    </div>
  );
}

/* ============================================================
   Card
   ============================================================ */

function initialsOf(name: string) {
  return name.split(" ").filter(Boolean).slice(0, 2).map((p) => p[0]).join("").toUpperCase() || "C";
}

function deriveBalance(p: AssignmentRow["parties"]): { amount: number; type: BalanceType } {
  const due = Number(p?.opening_due ?? 0);
  const adv = Number(p?.opening_advance ?? 0);
  if (adv > 0 && adv >= due) return { amount: adv - due, type: "advance" };
  return { amount: Math.max(0, due - adv), type: "due" };
}

function CustomerCard({
  row, onOpen, onStatement,
}: { row: AssignmentRow; onOpen: () => void; onStatement: () => void }) {
  const p = row.parties;
  if (!p) return null;
  const bal = deriveBalance(p);

  return (
    <Card
      role="button"
      onClick={onOpen}
      className="cursor-pointer border-border/60 p-3.5 transition-all hover:border-primary/40 hover:shadow-sm active:scale-[0.99]"
    >
      <div className="flex items-start gap-3">
        <Avatar className="h-11 w-11 border border-border/60">
          <AvatarFallback className="bg-primary/10 text-[13px] font-semibold text-primary">
            {initialsOf(p.name)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <p className="min-w-0 truncate text-[14px] font-semibold leading-tight">{p.name}</p>
            <Badge
              variant="outline"
              className={cn(
                "shrink-0 rounded-full border-0 px-1.5 py-0 text-[9.5px] font-semibold uppercase tracking-wide",
                row.status === "active"
                  ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                  : "bg-muted text-muted-foreground",
              )}
            >
              {row.status}
            </Badge>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11.5px] text-muted-foreground">
            {p.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{p.phone}</span>}
            {row.vat_number && <span className="inline-flex items-center gap-1"><Hash className="h-3 w-3" />{row.vat_number}</span>}
          </div>
          <div className="mt-2 flex items-center justify-between">
            <span className="text-[10.5px] font-medium uppercase tracking-wide text-muted-foreground">
              Opening {bal.type === "due" ? "Due" : "Advance"}
            </span>
            <span className={cn(
              "text-[13.5px] font-bold tabular-nums",
              bal.amount === 0
                ? "text-foreground"
                : bal.type === "due"
                  ? "text-amber-600 dark:text-amber-400"
                  : "text-emerald-600 dark:text-emerald-400",
            )}>
              {SAR_WHOLE(bal.amount)}
            </span>
          </div>
          <div className="mt-2 flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={(e) => { e.stopPropagation(); onStatement(); }}
              className="h-7 rounded-full px-3 text-[11px]"
            >
              <FileText className="mr-1 h-3 w-3" /> Statement
            </Button>
          </div>
        </div>
      </div>
    </Card>
  );
}

/* ============================================================
   Empty states
   ============================================================ */

function EmptyAssigned({ onAdd }: { onAdd: () => void }) {
  return (
    <Card className="border-dashed border-border/60 bg-gradient-to-br from-primary/[0.04] to-transparent p-8">
      <div className="flex flex-col items-center gap-3 text-center">
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
          <Users className="h-7 w-7 text-primary" />
          <span className="absolute -right-1 -top-1 flex h-5 w-5 items-center justify-center rounded-full bg-background text-muted-foreground shadow-sm ring-1 ring-border/60">
            <Info className="h-3 w-3" />
          </span>
        </div>
        <div className="space-y-1">
          <h3 className="text-[15px] font-semibold">No Customers Yet</h3>
          <p className="max-w-[260px] text-[12px] text-muted-foreground">
            Add your first customer to start tracking sales and dues.
          </p>
        </div>
        <Button size="sm" className="rounded-full" onClick={onAdd}>
          <Plus className="mr-1.5 h-3.5 w-3.5" /> Add Customer
        </Button>
      </div>
    </Card>
  );
}

function EmptyFiltered({ onReset }: { onReset: () => void }) {
  return (
    <Card className="border-dashed border-border/60 p-8 text-center">
      <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-2xl bg-muted">
        <Search className="h-4 w-4 text-muted-foreground" />
      </div>
      <p className="text-[13px] font-medium">No customers match</p>
      <p className="mt-1 text-[11.5px] text-muted-foreground">Try a different search term.</p>
      <Button variant="ghost" size="sm" onClick={onReset} className="mt-3 text-[12px]">Reset</Button>
    </Card>
  );
}

/* ============================================================
   Details sheet
   ============================================================ */

function CustomerSheet({
  row, onClose, canDelete, deleting, onEdit, onDelete, onStatement,
}: {
  row: AssignmentRow | null;
  onClose: () => void;
  canDelete: boolean;
  deleting: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onStatement: () => void;
}) {
  const open = !!row;
  const p = row?.parties ?? null;
  const bal = p ? deriveBalance(p) : { amount: 0, type: "due" as BalanceType };
  const created = row?.created_at
    ? new Date(row.created_at).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })
    : "—";

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent side="bottom" className="max-h-[85vh] overflow-y-auto rounded-t-3xl border-border/60 p-0">
        {row && p && (
          <>
            <SheetHeader className="border-b border-border/50 px-5 pb-4 pt-5">
              <div className="flex items-start gap-3">
                <Avatar className="h-14 w-14 border border-border/60">
                  <AvatarFallback className="bg-gradient-to-br from-primary to-primary/60 text-sm font-semibold text-primary-foreground">
                    {initialsOf(p.name)}
                  </AvatarFallback>
                </Avatar>
                <div className="min-w-0 flex-1 text-left">
                  <SheetTitle className="truncate text-[16px]">{p.name}</SheetTitle>
                  <Badge
                    variant="outline"
                    className={cn(
                      "mt-1.5 rounded-full border-0 px-1.5 py-0 text-[9.5px] font-semibold uppercase tracking-wide",
                      row.status === "active"
                        ? "bg-emerald-500/12 text-emerald-600 dark:text-emerald-400"
                        : "bg-muted text-muted-foreground",
                    )}
                  >
                    {row.status}
                  </Badge>
                </div>
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close"
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-muted text-muted-foreground hover:bg-muted/70"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </SheetHeader>

            {/* Quick contact */}
            <div className="grid grid-cols-2 gap-2 px-5 py-3">
              <Button
                variant="outline"
                disabled={!p.phone}
                onClick={() => p.phone && window.location.assign(`tel:${p.phone}`)}
                className="h-auto flex-col gap-1 rounded-2xl border-border/60 bg-card py-3 disabled:opacity-40"
              >
                <Phone className="h-4 w-4 text-primary" />
                <span className="text-[11px] font-medium">Call</span>
              </Button>
              <Button
                variant="outline"
                disabled={!p.phone}
                onClick={() => p.phone && window.open(`https://wa.me/${p.phone.replace(/[^\d]/g, "")}`, "_blank")}
                className="h-auto flex-col gap-1 rounded-2xl border-border/60 bg-card py-3 disabled:opacity-40"
              >
                <MessageCircle className="h-4 w-4 text-primary" />
                <span className="text-[11px] font-medium">WhatsApp</span>
              </Button>
            </div>

            {/* Details */}
            <div className="space-y-3 px-5 pb-6">
              <Card className="border-border/60 p-3.5">
                <p className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.1em] text-muted-foreground">Details</p>
                <div className="space-y-1.5">
                  <InfoLine icon={Users}  label="Name"        value={p.name} />
                  <InfoLine icon={Phone}  label="Mobile"      value={p.phone || "—"} />
                  <InfoLine icon={Hash}   label="Tax Number"  value={row.vat_number || "—"} />
                  <InfoLine
                    icon={Wallet}
                    label="Opening"
                    value={`${SAR_WHOLE(bal.amount)} ${bal.type === "due" ? "Due" : "Advance"}`}
                  />
                  <InfoLine icon={Info}   label="Status"      value={row.status} />
                  <InfoLine icon={Info}   label="Created"     value={created} />
                </div>
              </Card>

              <div className="flex flex-wrap gap-2">
                <Button variant="default" size="sm" onClick={onStatement} className="flex-1 rounded-xl">
                  <FileText className="mr-1.5 h-3.5 w-3.5" /> Statement
                </Button>
                <Button variant="outline" size="sm" onClick={onEdit} className="flex-1 rounded-xl">
                  <Edit3 className="mr-1.5 h-3.5 w-3.5" /> Edit
                </Button>
                {canDelete && (
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={deleting}
                    onClick={onDelete}
                    className="rounded-xl border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive"
                  >
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" /> Delete
                  </Button>
                )}
              </div>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function InfoLine({
  icon: Icon, label, value,
}: { icon: React.ComponentType<{ className?: string }>; label: string; value: string }) {
  return (
    <div className="flex items-center gap-2 text-[12.5px]">
      <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      <span className="w-24 shrink-0 text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 truncate font-medium capitalize">{value}</span>
    </div>
  );
}

/* ============================================================
   Add / Edit dialog — single page, minimal fields
   ============================================================ */

type FormState = {
  name: string;
  phone: string;
  vat_number: string;
  opening_balance: string;
  balance_type: BalanceType;
  status: "active" | "inactive";
};

const EMPTY_FORM: FormState = {
  name: "",
  phone: "",
  vat_number: "",
  opening_balance: "0",
  balance_type: "due",
  status: "active",
};

function CustomerFormDialog({
  open, onOpenChange, mode, row, onViewExisting,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  mode: "create" | "edit";
  row?: AssignmentRow;
  onViewExisting: (id: string) => void;
}) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [dup, setDup] = useState<{ kind: "phone" | "vat"; id: string; name: string } | null>(null);

  const editKey = row?.id ?? null;
  useEffect(() => {
    if (!open) return;
    setDup(null);
    if (mode === "edit" && row?.parties) {
      const bal = deriveBalance(row.parties);
      setForm({
        name: row.parties.name,
        phone: row.parties.phone ?? "",
        vat_number: row.vat_number ?? "",
        opening_balance: String(bal.amount || 0),
        balance_type: bal.type,
        status: row.status,
      });
    } else {
      setForm(EMPTY_FORM);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, editKey, mode]);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  const mutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not signed in");
      const name = form.name.trim();
      const phone = form.phone.trim();
      const vat = form.vat_number.trim();
      if (!name) throw new Error("Customer name is required");
      if (!/^\+?\d{7,}$/.test(phone)) throw new Error("Valid mobile number is required");
      if (!/^\d{15}$/.test(vat)) throw new Error("Tax number must be 15 digits");

      const amount = Number(form.opening_balance || 0);
      if (Number.isNaN(amount) || amount < 0) throw new Error("Invalid opening balance");

      // Duplicate checks
      if (mode === "create" || (row && vat !== (row.vat_number ?? ""))) {
        const { data: vRow } = await supabase
          .from("salesman_customer_assignments")
          .select("id, party_id, parties:party_id(name)")
          .eq("vat_number", vat).maybeSingle();
        if (vRow && (mode === "create" || vRow.id !== row?.id)) {
          const anyRow = vRow as any;
          setDup({ kind: "vat", id: anyRow.id, name: anyRow.parties?.name ?? "customer" });
          throw new Error("Customer already exists");
        }
      }
      if (mode === "create" || (row?.parties && phone !== (row.parties.phone ?? ""))) {
        const { data: pRow } = await supabase
          .from("parties").select("id, name").eq("phone", phone).limit(1).maybeSingle();
        if (pRow) {
          const { data: aRow } = await supabase
            .from("salesman_customer_assignments")
            .select("id")
            .eq("party_id", pRow.id).maybeSingle();
          if (aRow && (mode === "create" || aRow.id !== row?.id)) {
            setDup({ kind: "phone", id: aRow.id, name: pRow.name });
            throw new Error("Customer already exists");
          }
        }
      }

      const opening_due = form.balance_type === "due" ? amount : 0;
      const opening_advance = form.balance_type === "advance" ? amount : 0;

      if (mode === "create") {
        const { data: newParty, error: pErr } = await supabase
          .from("parties")
          .insert({
            name,
            phone: phone || null,
            opening_due,
            opening_advance,
            party_type: "customer",
            created_by: user.id,
          })
          .select("id").single();
        if (pErr) throw pErr;

        const { error: aErr } = await supabase
          .from("salesman_customer_assignments")
          .insert({
            salesman_id: user.id,
            party_id: newParty.id,
            created_by: user.id,
            vat_number: vat,
            status: form.status,
          });
        if (aErr) {
          if (String(aErr.message).toLowerCase().includes("unique")) {
            throw new Error("Customer already exists (tax number is registered).");
          }
          throw aErr;
        }
      } else if (row) {
        const { error: aErr } = await supabase
          .from("salesman_customer_assignments")
          .update({ vat_number: vat, status: form.status })
          .eq("id", row.id);
        if (aErr) throw aErr;
        const { error: pErr } = await supabase
          .from("parties")
          .update({ name, phone: phone || null, opening_due, opening_advance })
          .eq("id", row.party_id);
        if (pErr) throw pErr;
      }
    },
    onSuccess: () => {
      toast.success(mode === "create" ? "Customer Added Successfully" : "Customer Updated");
      qc.invalidateQueries({ queryKey: ["salesman-customers"] });
      onOpenChange(false);
    },
    onError: (e: Error) => {
      // Duplicate case surfaces its own inline UI — skip toast.
      if (e.message !== "Customer already exists") toast.error(e.message);
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto rounded-2xl border-border/60">
        <DialogHeader>
          <DialogTitle className="text-[15px]">
            {mode === "create" ? "Add Customer" : "Edit Customer"}
          </DialogTitle>
        </DialogHeader>

        {dup ? (
          <div className="space-y-3 py-2">
            <Card className="border-amber-500/40 bg-amber-500/8 p-4 text-center">
              <p className="text-[14px] font-semibold text-amber-700 dark:text-amber-300">
                Customer already exists
              </p>
              <p className="mt-1 text-[12px] text-muted-foreground">
                A customer with this {dup.kind === "vat" ? "tax number" : "mobile number"} is
                already registered as <span className="font-medium">{dup.name}</span>.
              </p>
            </Card>
            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setDup(null)} className="rounded-xl">
                Cancel
              </Button>
              <Button onClick={() => onViewExisting(dup.id)} className="rounded-xl">
                View Existing Customer
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <>
            <div className="space-y-3 py-2">
              <Field label="Customer Name" required>
                <Input
                  value={form.name}
                  onChange={(e) => set("name", e.target.value)}
                  placeholder="Full name"
                  className="h-10 rounded-xl"
                />
              </Field>
              <Field label="Mobile Number" required hint="Must be unique">
                <Input
                  inputMode="tel"
                  value={form.phone}
                  onChange={(e) => set("phone", e.target.value)}
                  placeholder="05XXXXXXXX"
                  className="h-10 rounded-xl"
                />
              </Field>
              <Field label="Tax Number (VAT)" required hint="15 digits · Must be unique">
                <Input
                  inputMode="numeric"
                  value={form.vat_number}
                  onChange={(e) => set("vat_number", e.target.value.replace(/[^\d]/g, "").slice(0, 15))}
                  placeholder="3XXXXXXXXXXXXXX"
                  className="h-10 rounded-xl font-mono"
                />
              </Field>

              <div className="grid grid-cols-2 gap-2">
                <Field label="Opening Balance">
                  <Input
                    inputMode="decimal"
                    value={form.opening_balance}
                    onChange={(e) => set("opening_balance", e.target.value.replace(/[^\d.]/g, ""))}
                    placeholder="0"
                    className="h-10 rounded-xl tabular-nums"
                  />
                </Field>
                <Field label="Balance Type">
                  <Select value={form.balance_type} onValueChange={(v) => set("balance_type", v as BalanceType)}>
                    <SelectTrigger className="h-10 rounded-xl">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="due">Due</SelectItem>
                      <SelectItem value="advance">Advance</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              </div>

              <Card className="flex items-center justify-between border-border/60 p-3">
                <div>
                  <p className="text-[13px] font-medium">Active</p>
                  <p className="text-[11px] text-muted-foreground">
                    Inactive customers are hidden from sales
                  </p>
                </div>
                <Switch
                  checked={form.status === "active"}
                  onCheckedChange={(v) => set("status", v ? "active" : "inactive")}
                />
              </Card>
            </div>

            <DialogFooter className="flex-col gap-2 sm:flex-row">
              <Button
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={mutation.isPending}
                className="rounded-xl"
              >
                Cancel
              </Button>
              <Button
                onClick={() => mutation.mutate()}
                disabled={mutation.isPending}
                className="rounded-xl"
              >
                {mutation.isPending ? "Saving…" : mode === "create" ? "Add Customer" : "Save Changes"}
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label, required, hint, children,
}: { label: string; required?: boolean; hint?: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <Label className="text-[12px] font-medium">
          {label} {required && <span className="text-destructive">*</span>}
        </Label>
        {hint && <span className="text-[10.5px] text-muted-foreground">{hint}</span>}
      </div>
      {children}
    </div>
  );
}
