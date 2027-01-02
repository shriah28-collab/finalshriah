import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ChevronLeft, ChevronRight, Printer, Download, Check, Undo2, Users } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ManualPayslips } from "@/components/manual-payslips";
import { SARAmount } from "@/components/sar-amount";
import { cn } from "@/lib/utils";
import { monthLabel, payDateLabel, printPayslips, type PayslipRow } from "@/lib/payslip-print";

export const Route = createFileRoute("/_app/payroll")({
  head: () => ({ meta: [{ title: "Payroll — Shriah ERP" }, { name: "description", content: "Monthly salary, shop-wise, with pay slips." }] }),
  component: PayrollPage,
});

const num = (v: string) => { const n = parseFloat(v); return Number.isFinite(n) && n > 0 ? n : 0; };
const r2 = (n: number) => Math.round(n * 100) / 100;

function riyadhToday() { return new Date(Date.now() + 3 * 3600 * 1000).toISOString().slice(0, 10); }
function shiftMonth(iso: string, d: number) { const x = new Date(iso + "T00:00:00Z"); x.setUTCMonth(x.getUTCMonth() + d, 1); return x.toISOString().slice(0, 10); }
// Pay date is the 1st of the next month: in the first days of a month show last month, otherwise the running month.
function defaultMonth() { const t = riyadhToday(); const first = t.slice(0, 8) + "01"; return Number(t.slice(8, 10)) <= 10 ? shiftMonth(first, -1) : first; }

function PayrollPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [month, setMonth] = useState(defaultMonth());
  const [editing, setEditing] = useState<PayslipRow | null>(null);
  const [manualOpen, setManualOpen] = useState(false);

  const { data: slips = [], isLoading } = useQuery({
    queryKey: ["payslips", month], enabled: access.isAdmin,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("payslips").select("*").eq("month", month).order("shop_name").order("employee_name");
      if (error) throw error;
      return (data ?? []) as PayslipRow[];
    },
  });
  const { data: shops = [] } = useQuery({
    queryKey: ["payroll-shops"], enabled: access.isAdmin,
    queryFn: async () => {
      const { data } = await supabase.from("shops").select("id,name").eq("is_deleted", false).order("name");
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ["payslips"] });
  const rpc = async (fn: string, args: any) => { const { data, error } = await (supabase as any).rpc(fn, args); if (error) throw new Error(error.message); return data; };

  const gen = useMutation({ mutationFn: async () => {
      const n = await rpc("payroll_generate", { _month: month });
      if (n) return { n, noSalary: 0 };
      const { data } = await (supabase as any).from("employees").select("name,monthly_salary,status").eq("is_deleted", false);
      const noSalary = (data ?? []).filter((e: any) => (e.status ?? "active") === "active" && !(Number(e.monthly_salary) > 0)).map((e: any) => e.name);
      return { n: 0, noSalary };
    },
    onSuccess: (r: any) => {
      if (r.n) toast.success(`${r.n} payslips created`);
      else if (r.noSalary?.length) toast.error(`Monthly salary is 0 for: ${r.noSalary.join(", ")}. Set it in Employees → Edit Employee, then try again.`, { duration: 9000 });
      else toast.success("Nothing new to create");
      refresh();
    }, onError: (e: any) => toast.error(e.message) });
  const pay = useMutation({ mutationFn: (ids: string[]) => rpc("payroll_mark_paid", { _ids: ids, _method: "cash" }),
    onSuccess: (n: number) => { toast.success(`${n} marked paid`); refresh(); qc.invalidateQueries({ queryKey: ["employees"] }); }, onError: (e: any) => toast.error(e.message) });
  const undo = useMutation({ mutationFn: (id: string) => rpc("payroll_undo_paid", { _id: id }),
    onSuccess: () => { toast.success("Payment undone"); refresh(); setEditing(null); qc.invalidateQueries({ queryKey: ["employees"] }); }, onError: (e: any) => toast.error(e.message) });
  const clear = useMutation({ mutationFn: () => rpc("payroll_delete_month_unpaid", { _month: month }),
    onSuccess: (n: number) => { toast.success(`${n} unpaid payslips removed`); refresh(); }, onError: (e: any) => toast.error(e.message) });

  const groups = useMemo(() => {
    const m = new Map<string, PayslipRow[]>();
    for (const s of slips) { const k = s.shop_name || "No shop"; (m.get(k) ?? m.set(k, []).get(k)!).push(s); }
    return [...m.entries()];
  }, [slips]);
  const total = slips.reduce((a, s) => a + Number(s.net), 0);
  const pending = slips.filter((s) => s.status === "pending");

  if (access.loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!access.isAdmin) return <div className="p-6 text-sm text-muted-foreground">Only admin can see payroll.</div>;

  const withDue = async (rows: PayslipRow[]): Promise<PayslipRow[]> => {
    const ids = [...new Set(rows.map((r) => r.employee_id).filter(Boolean))] as string[];
    if (!ids.length) return rows;
    const { data } = await (supabase as any).rpc("employee_advance_balance", { _ids: ids });
    const bal = new Map<string, number>((data ?? []).map((b: any) => [b.employee_id, Number(b.balance)]));
    return rows.map((r) => {
      if (r.advance_due_after != null) return r;
      const b = bal.get(r.employee_id as string) ?? 0;
      // pending: the deduction is not yet in the ledger, so subtract it; paid (old slips): ledger already has it.
      const after = r.status === "paid" ? b : b - Number(r.advance_deduction || 0);
      return { ...r, advance_due_after: Math.max(0, Math.round(after * 100) / 100) };
    });
  };
  const print = (rows: PayslipRow[]) => { const t = toast.loading("Making PDF…"); withDue(rows).then((r) => printPayslips(r, shops, `payslips-${month.slice(0, 7)}.pdf`)).catch((e) => toast.error(e?.message || "PDF failed")).finally(() => toast.dismiss(t)); };
  const exportXlsx = async () => {
    const XLSX = await import("xlsx");
    const rows = slips.map((s) => ({ Shop: s.shop_name, Employee: s.employee_name, Iqama: s.iqama, Basic: s.basic, "Absent days": s.absent_days, "Absence deduction": s.absence_deduction, "OT hours": s.overtime_hours, "OT amount": s.overtime_amount, Bonus: s.bonus, Advance: s.advance_deduction, Penalty: s.penalty, Net: s.net, Status: s.status }));
    const ws = XLSX.utils.json_to_sheet(rows); const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Payroll");
    XLSX.writeFile(wb, `payroll-${month.slice(0, 7)}.xlsx`);
  };

  if (manualOpen) return <ManualPayslips open onClose={() => setManualOpen(false)} shops={shops as any} month={month} onMonth={setMonth} />;

  return (
    <div className="mx-auto max-w-2xl min-w-0 space-y-4 pb-10 animate-fade-in">
      <header className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">Payroll</h1>
          <p className="text-sm text-muted-foreground">Pay date {payDateLabel(month)}</p>
        </div>
        <div className="flex h-11 items-center rounded-full border bg-card px-1">
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" aria-label="Previous month" onClick={() => setMonth(shiftMonth(month, -1))}><ChevronLeft className="h-4 w-4" /></Button>
          <span className="min-w-[7.5rem] text-center text-sm font-semibold">{monthLabel(month)}</span>
          <Button variant="ghost" size="icon" className="h-9 w-9 rounded-full" aria-label="Next month" onClick={() => setMonth(shiftMonth(month, 1))}><ChevronRight className="h-4 w-4" /></Button>
        </div>
      </header>

      <div className="flex items-center justify-between rounded-2xl bg-primary/10 px-4 py-3">
        <div><p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Total to pay</p><p className="text-xs text-muted-foreground">{slips.length} employees · {pending.length} pending</p></div>
        <SARAmount value={total} size="xl" whole />
      </div>

      <Button variant="outline" className="h-11 rounded-xl" onClick={() => setManualOpen(true)}><Printer className="mr-1.5 h-4 w-4" />Manual pay slips (type yourself)</Button>

      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : slips.length === 0 ? (
        <div className="rounded-2xl border border-dashed p-8 text-center">
          <Users className="mx-auto mb-2 h-8 w-8 text-muted-foreground" />
          <p className="mb-1 text-sm font-medium">No payslips for {monthLabel(month)}</p>
          <p className="mb-4 text-xs text-muted-foreground">Created from each active employee's monthly salary.</p>
          <Button onClick={() => gen.mutate()} disabled={gen.isPending}>Create payslips</Button>
        </div>
      ) : (
        <>
          {groups.map(([shop, rows]) => {
            const t = rows.reduce((a, s) => a + Number(s.net), 0);
            const pend = rows.filter((s) => s.status === "pending");
            return (
              <section key={shop} className="overflow-hidden rounded-2xl border bg-card">
                <div className="flex items-center justify-between gap-2 bg-muted/50 px-4 py-3">
                  <div className="min-w-0"><p className="truncate font-bold">{shop}</p><p className="text-xs text-muted-foreground">{rows.length} employees</p></div>
                  <div className="text-right"><SARAmount value={t} size="md" whole /><p className={cn("text-[11px] font-semibold", pend.length ? "text-amber-600" : "text-emerald-600")}>{pend.length ? `${pend.length} pending` : "All paid"}</p></div>
                </div>
                <div className="divide-y">
                  {rows.map((s) => (
                    <button key={s.id} type="button" onClick={() => setEditing(s)} className="flex min-h-[56px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left active:bg-muted/50">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{s.employee_name}</p>
                        <p className="truncate text-xs text-muted-foreground">Basic {s.basic}{s.overtime_amount > 0 && ` · OT ${s.overtime_amount}`}{s.bonus > 0 && ` · Bonus ${s.bonus}`}{s.absent_days > 0 && ` · Absent ${s.absent_days}d`}{s.advance_deduction > 0 && ` · Adv −${s.advance_deduction}`}</p>
                      </div>
                      <div className="shrink-0 text-right"><p className="text-sm font-bold tabular-nums">{Number(s.net).toLocaleString("en-US", { maximumFractionDigits: 2 })}</p><p className={cn("text-[11px] font-semibold", s.status === "paid" ? "text-emerald-600" : "text-amber-600")}>{s.status === "paid" ? "Paid" : "Pending"}</p></div>
                    </button>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 p-3">
                  <Button variant="outline" className="h-11 rounded-xl" onClick={() => print(rows)}><Printer className="mr-1.5 h-4 w-4" />Slips PDF</Button>
                  <Button className="h-11 rounded-xl" disabled={!pend.length || pay.isPending} onClick={async () => {
                    if (await confirm({ title: `Mark ${pend.length} paid?`, description: `${shop}: SAR ${pend.reduce((a, s) => a + Number(s.net), 0).toLocaleString("en-US")} cash. Advances are deducted from employee wallets.`, confirmText: "Mark paid", tone: "warning", icon: "warning" })) pay.mutate(pend.map((s) => s.id));
                  }}><Check className="mr-1.5 h-4 w-4" />Mark all paid</Button>
                </div>
              </section>
            );
          })}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-12 rounded-xl" onClick={() => print(slips)}><Printer className="mr-1.5 h-4 w-4" />All slips PDF</Button>
            <Button variant="outline" className="h-12 rounded-xl" onClick={exportXlsx}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="ghost" className="h-10 text-xs" disabled={gen.isPending} onClick={() => gen.mutate()}>Add missing employees</Button>
            <Button variant="ghost" className="h-10 text-xs text-destructive" disabled={!pending.length} onClick={async () => { if (await confirm({ title: "Remove all unpaid payslips?", description: `${monthLabel(month)} — paid ones stay.`, confirmText: "Remove", tone: "danger", icon: "warning" })) clear.mutate(); }}>Remove unpaid</Button>
          </div>
        </>
      )}

      <SlipDialog slip={editing} onClose={() => setEditing(null)} onSaved={() => { refresh(); setEditing(null); }} onPrint={(s) => print([s])}
        onPay={(s) => pay.mutate([s.id], { onSuccess: () => setEditing(null) })} onUndo={(s) => undo.mutate(s.id)} />
    </div>
  );
}

function SlipDialog({ slip, onClose, onSaved, onPrint, onPay, onUndo }: { slip: PayslipRow | null; onClose: () => void; onSaved: () => void; onPrint: (s: PayslipRow) => void; onPay: (s: PayslipRow) => void; onUndo: (s: PayslipRow) => void }) {
  const [f, setF] = useState<Record<string, string>>({});
  const [key, setKey] = useState("");
  if (slip && key !== slip.id) {
    setKey(slip.id);
    setF({ absent: String(slip.absent_days || ""), oth: String(slip.overtime_hours || ""), ota: String(slip.overtime_amount || ""), bonus: String(slip.bonus || ""), adv: String(slip.advance_deduction || ""), pen: String(slip.penalty || "") });
  }
  const save = useMutation({
    mutationFn: async () => {
      const { error } = await (supabase as any).rpc("payroll_update", { _id: slip!.id, _absent: num(f.absent), _ot_hours: num(f.oth), _ot_amount: num(f.ota), _bonus: num(f.bonus), _advance: num(f.adv), _penalty: num(f.pen), _notes: null });
      if (error) throw new Error(error.message);
    }, onSuccess: () => { toast.success("Saved"); setKey(""); onSaved(); }, onError: (e: any) => toast.error(e.message),
  });
  const balQ = useQuery({
    queryKey: ["payroll-adv-balance", slip?.employee_id],
    enabled: !!slip?.employee_id,
    queryFn: async () => {
      const { data } = await (supabase as any).rpc("employee_advance_balance", { _ids: [slip!.employee_id] });
      return Number(data?.[0]?.balance ?? 0);
    },
  });
  if (!slip) return null;
  const paid = slip.status === "paid";
  // One absent day = salary / days of that month (same rule as _payslip_calc in the database).
  const [slipY, slipM] = String(slip.month).split("-").map(Number);
  const absence = paid ? Number(slip.absence_deduction) : r2((slip.basic / new Date(Date.UTC(slipY, slipM, 0)).getUTCDate()) * num(f.absent));
  const net = r2(slip.basic + num(f.ota) + num(f.bonus) - absence - num(f.adv) - num(f.pen));
  const field = (id: string, label: string, hint?: string) => (
    <div className="space-y-1"><Label className="text-xs">{label}</Label>
      <Input inputMode="decimal" disabled={paid} value={f[id] ?? ""} onChange={(e) => setF({ ...f, [id]: e.target.value })} placeholder="0" className="h-11 rounded-xl" />{hint && <p className="text-[11px] text-muted-foreground">{hint}</p>}</div>
  );
  return (
    <Dialog open onOpenChange={(o) => { if (!o) { setKey(""); onClose(); } }}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{slip.employee_name}<span className="block text-xs font-normal text-muted-foreground">{slip.shop_name} · {monthLabel(slip.month)} · Basic {slip.basic}</span></DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          {field("absent", "Absent days", `− ${absence.toLocaleString("en-US")}`)}
          {field("pen", "Penalty")}
          {field("oth", "Overtime hours")}
          {field("ota", "Overtime amount")}
          {field("bonus", "Bonus")}
          {field("adv", "Advance deduction", "Prefilled from this month's advances")}
        </div>
        {balQ.data != null && (() => {
          const owed = paid ? balQ.data + num(f.adv) : balQ.data;
          const left = Math.max(0, r2(owed - num(f.adv)));
          return <div className="rounded-xl border px-4 py-2.5 text-xs text-muted-foreground">Advance owed: <b className="text-foreground">{owed.toLocaleString("en-US")}</b> · deducting <b className="text-foreground">{num(f.adv).toLocaleString("en-US")}</b> · <span className="font-semibold text-foreground">still due after: {left.toLocaleString("en-US")}</span></div>;
        })()}
        <div className="flex items-center justify-between rounded-xl bg-primary/10 px-4 py-3"><span className="text-sm font-medium">Net pay</span><SARAmount value={net} size="lg" /></div>
        <DialogFooter className="grid grid-cols-2 gap-2 sm:grid-cols-2">
          <Button variant="outline" className="h-11" onClick={() => onPrint(slip)}><Printer className="mr-1.5 h-4 w-4" />PDF</Button>
          {paid ? <Button variant="outline" className="h-11" onClick={() => onUndo(slip)}><Undo2 className="mr-1.5 h-4 w-4" />Undo paid</Button>
            : <Button className="h-11" disabled={save.isPending} onClick={() => save.mutate()}>Save</Button>}
          {!paid && <Button variant="secondary" className="col-span-2 h-11" onClick={() => onPay(slip)}><Check className="mr-1.5 h-4 w-4" />Mark paid (saved values)</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
