import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Plus, Printer, Copy, Trash2, ChevronDown, FileText, Download, Save, FolderOpen, MessageCircle, CalendarPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { manualSummaryPdf, manualSummaryXlsx, type SummaryRow } from "@/lib/manual-summary";
import { monthLabel, payDateLabel, printPayslips, whatsappPayslip, type PayslipRow, type ShopLite } from "@/lib/payslip-print";

type Row = { id: string; name: string; shopId: string; iqama: string; salary: string; ot: string; bonus: string; thisDue: string; prev: string; advance: string; phone: string };
const KEY = "manual-payslips-v1";
const blank = (): Row => ({ id: crypto.randomUUID(), name: "", shopId: "", iqama: "", salary: "", ot: "", bonus: "", thisDue: "", prev: "", advance: "", phone: "" });
const n = (v: string) => { const x = parseFloat(v); return Number.isFinite(x) ? x : 0; };

function toSlip(r: Row, month: string, shops: ShopLite[]): PayslipRow {
  const salary = n(r.salary), ot = n(r.ot), bonus = n(r.bonus), cut = n(r.advance);
  return {
    id: r.id, employee_name: r.name.trim() || "-", iqama: r.iqama.trim() || null, shop_id: r.shopId || null,
    shop_name: shops.find((s) => s.id === r.shopId)?.name ?? null, month,
    basic: salary, absent_days: 0, absence_deduction: 0, overtime_hours: 0, overtime_amount: ot, bonus,
    advance_deduction: cut, penalty: 0, net: Math.round((salary + ot + bonus - cut) * 100) / 100, status: "pending", pay_method: "cash",
    layout: "manual", this_due: n(r.thisDue), old_due: n(r.prev),
  };
}

/** Pay slips typed by hand (nothing is read from Employee Wallet). Kept on this device so many can be printed together. */
export function ManualPayslips({ open, onClose, shops, month }: { open: boolean; onClose: () => void; shops: ShopLite[]; month: string }) {
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "[]");
      // Older saved slips (before "previous due" existed) lack some fields — fill them so nothing is undefined.
      return Array.isArray(s) && s.length ? s.map((r: Partial<Row>) => ({ ...blank(), ...r, id: r.id || crypto.randomUUID() })) : [blank()];
    } catch { return [blank()]; }
  });
  const [openId, setOpenId] = useState<string | null>(() => rows[rows.length - 1]?.id ?? null);
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* ignore */ } }, [rows]);
  const qc = useQueryClient();
  const [batchId, setBatchId] = useState<string | null>(() => { try { return localStorage.getItem(KEY + "-batch") || null; } catch { return null; } });
  useEffect(() => { try { batchId ? localStorage.setItem(KEY + "-batch", batchId) : localStorage.removeItem(KEY + "-batch"); } catch { /* ignore */ } }, [batchId]);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const { data: saved = [] } = useQuery({
    queryKey: ["manual-payslip-batches"], enabled: open,
    queryFn: async () => { const { data, error } = await (supabase as any).from("manual_payslip_batches").select("id,month,title,rows,updated_at").order("updated_at", { ascending: false }).limit(60); if (error) throw new Error(error.message); return data as { id: string; month: string; title: string; rows: Row[]; updated_at: string }[]; },
  });
  const current = saved.find((b) => b.id === batchId);
  const save = async (asNew = false) => {
    const list = rows.filter((r) => r.name.trim() || n(r.salary));
    if (!list.length) { toast.error("Nothing to save"); return; }
    setSaving(true);
    try {
      const name = title.trim() || current?.title || `${monthLabel(month)} · ${list.length} slips`;
      const payload = { month: month.slice(0, 7), title: name, rows: rows, updated_at: new Date().toISOString() };
      const t = (supabase as any).from("manual_payslip_batches");
      if (batchId && !asNew) { const { error } = await t.update(payload).eq("id", batchId); if (error) throw new Error(error.message); }
      else { const { data, error } = await t.insert(payload).select("id").single(); if (error) throw new Error(error.message); setBatchId(data.id); }
      setTitle(""); await qc.invalidateQueries({ queryKey: ["manual-payslip-batches"] }); toast.success("Saved");
    } catch (e: any) { toast.error(e?.message || "Save failed"); } finally { setSaving(false); }
  };
  const load = (b: { id: string; rows: Row[] }) => {
    const rs = (b.rows || []).map((r) => ({ ...blank(), ...r, id: r.id || crypto.randomUUID() }));
    setRows(rs.length ? rs : [blank()]); setOpenId(null); setBatchId(b.id); toast.success("Opened");
  };
  // Next month: keep name / shop / iqama / phone, clear the amounts, and turn last month's "still due" into this month's "old due".
  const nextMonth = (b: { title: string; rows: Row[] }) => {
    const rs = (b.rows || []).map((r) => ({ ...blank(), ...r })).filter((r) => r.name.trim()).map((r): Row => {
      const still = Math.max(0, Math.round((n(r.thisDue) + n(r.prev) - n(r.advance)) * 100) / 100);
      return { ...blank(), name: r.name, shopId: r.shopId, iqama: r.iqama, phone: r.phone, prev: still ? String(still) : "" };
    });
    if (!rs.length) { toast.error("No employees in that list"); return; }
    setRows(rs); setOpenId(null); setBatchId(null); setTitle(`${monthLabel(month)} Manual Payslips`);
    toast.success(`${rs.length} slips ready — fill the amounts, then Save list`);
  };
  const remove = async (id: string) => {
    if (!window.confirm("Delete this saved list?")) return;
    const { error } = await (supabase as any).from("manual_payslip_batches").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    if (id === batchId) setBatchId(null);
    qc.invalidateQueries({ queryKey: ["manual-payslip-batches"] });
  };
  const set = (id: string, patch: Partial<Row>) => setRows((p) => p.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const print = (list: Row[]) => {
    if (!list.length) return;
    const t = toast.loading("Making PDF…");
    printPayslips(list.map((r) => toSlip(r, month, shops)), shops, `manual-payslips-${month.slice(0, 7)}.pdf`)
      .catch((e) => toast.error(e?.message || "PDF failed")).finally(() => toast.dismiss(t));
  };
  const sendWa = (r: Row) => {
    if (!r.phone.replace(/\D/g, "")) { toast.error("Type this employee's WhatsApp number first"); setOpenId(r.id); return; }
    const t = toast.loading("Making slip…");
    whatsappPayslip(toSlip(r, month, shops), shops, r.phone, `payslip-${(r.name.trim() || "employee").replace(/\s+/g, "-")}-${month.slice(0, 7)}.png`)
      .then((m) => { if (m === "copied") toast.success("Picture copied — press Ctrl+V in the WhatsApp chat"); else if (m === "saved") toast.success("Picture saved — attach it in the WhatsApp chat"); })
      .catch((e) => toast.error(e?.message || "WhatsApp failed")).finally(() => toast.dismiss(t));
  };
  const summaryRows = (list: Row[]): SummaryRow[] => list.map((r) => ({
    name: r.name.trim(), shop: shops.find((x) => x.id === r.shopId)?.name ?? "", iqama: r.iqama.trim(), salary: n(r.salary), ot: n(r.ot), bonus: n(r.bonus),
    thisDue: n(r.thisDue), oldDue: n(r.prev), deducted: n(r.advance) }));
  const summaryPdf = () => { const t = toast.loading("Making summary PDF…"); manualSummaryPdf(summaryRows(filled), monthLabel(month), payDateLabel(month), `pay-summary-${month.slice(0, 7)}.pdf`).catch((e) => toast.error(e?.message || "PDF failed")).finally(() => toast.dismiss(t)); };
  const summaryXlsx = () => manualSummaryXlsx(summaryRows(filled), monthLabel(month), `pay-summary-${month.slice(0, 7)}.xlsx`).catch((e) => toast.error(e?.message || "Excel failed"));
  const filled = rows.filter((r) => r.name.trim() || n(r.salary));

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>Manual pay slips<span className="block text-xs font-normal text-muted-foreground">{monthLabel(month)} · type everything yourself · autosaved here · Save list to keep it for later months</span></DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-2 rounded-2xl border bg-muted/30 p-3">
            <div className="text-xs text-muted-foreground">{current ? <>Editing saved list: <b>{current.title}</b></> : "Not saved yet"}</div>
            <Input className="h-11 rounded-xl" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={current ? "Rename (optional)" : "List name (optional)"} />
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" className="h-11 rounded-xl" disabled={saving} onClick={() => save(false)}><Save className="mr-1.5 h-4 w-4" />{current ? "Save changes" : "Save list"}</Button>
              <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={saving} onClick={() => { if (current) save(true); else { setRows([blank()]); setBatchId(null); } }}>{current ? "Save as new" : "New list"}</Button>
            </div>
            {current && <Button type="button" variant="ghost" className="h-9 w-full text-xs" onClick={() => { setRows([blank()]); setBatchId(null); setOpenId(null); }}>Start a new empty list</Button>}
            {saved.length > 0 && <div className="space-y-1.5 pt-1">
              <div className="flex items-center gap-1 text-xs font-semibold"><FolderOpen className="h-3.5 w-3.5" />Saved lists</div>
              {saved.map((b) => (
                <div key={b.id} className={`flex items-center gap-1 rounded-xl border px-2 py-1.5 ${b.id === batchId ? "border-primary bg-primary/5" : ""}`}>
                  <button type="button" className="min-w-0 flex-1 text-left" onClick={() => load(b)}>
                    <div className="truncate text-sm font-medium">{b.title || b.month}</div>
                    <div className="text-[11px] text-muted-foreground">{b.month} · {(b.rows || []).filter((r) => (r.name || "").trim()).length} slips</div>
                  </button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-primary" aria-label="Start next month from this list" title="Next month: same employees, still due becomes old due" onClick={() => nextMonth(b)}><CalendarPlus className="h-4 w-4" /></Button>
                  <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Delete saved list" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
            </div>}
          </div>
          {rows.map((r, i) => {
            const net = n(r.salary) + n(r.ot) + n(r.bonus) - n(r.advance);
            const totalDue = n(r.thisDue) + n(r.prev);
            return (
              <div key={r.id} className="space-y-3 rounded-2xl border p-3">
                <div className="flex items-center justify-between">
                  <button type="button" className="flex min-w-0 flex-1 items-center gap-1.5 text-left" onClick={() => setOpenId(openId === r.id ? null : r.id)} aria-expanded={openId === r.id}>
                    <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${openId === r.id ? "" : "-rotate-90"}`} />
                    <span className="truncate text-sm font-semibold">Slip {i + 1}{r.name.trim() ? <span className="font-normal text-muted-foreground"> ({r.name.trim()})</span> : null}</span>
                  </button>
                  <div className="flex gap-1">
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Print this slip" onClick={() => print([r])}><Printer className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-green-600" aria-label="Send on WhatsApp" onClick={() => sendWa(r)}><MessageCircle className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Duplicate" onClick={() => setRows((p) => { const k = p.findIndex((x) => x.id === r.id); const c = { ...r, id: crypto.randomUUID() }; setOpenId(c.id); return [...p.slice(0, k + 1), c, ...p.slice(k + 1)]; })}><Copy className="h-4 w-4" /></Button>
                    <Button type="button" variant="ghost" size="icon" className="h-8 w-8 text-destructive" aria-label="Remove" onClick={() => setRows((p) => (p.length > 1 ? p.filter((x) => x.id !== r.id) : [blank()]))}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
                {openId === r.id && <div className="grid grid-cols-2 gap-3">
                  <div className="col-span-2 space-y-1"><Label className="text-xs">Employee name</Label><Input className="h-11 rounded-xl" value={r.name} onChange={(e) => set(r.id, { name: e.target.value })} /></div>
                  <div className="space-y-1"><Label className="text-xs">Shop</Label>
                    <select className="h-11 w-full rounded-xl border bg-background px-3 text-sm" value={r.shopId} onChange={(e) => set(r.id, { shopId: e.target.value })}>
                      <option value="">— none —</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                    </select></div>
                  <div className="space-y-1"><Label className="text-xs">Iqama no.</Label><Input className="h-11 rounded-xl" inputMode="numeric" value={r.iqama} onChange={(e) => set(r.id, { iqama: e.target.value })} /></div>
                  <div className="col-span-2 space-y-1"><Label className="text-xs">WhatsApp number (for sending the slip)</Label><Input className="h-11 rounded-xl" inputMode="tel" value={r.phone} onChange={(e) => set(r.id, { phone: e.target.value })} placeholder="05xxxxxxxx or 8801xxxxxxxxx" /></div>
                  <div className="space-y-1"><Label className="text-xs">Salary (Basic)</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.salary} onChange={(e) => set(r.id, { salary: e.target.value })} placeholder="0" /></div>
                  <div className="space-y-1"><Label className="text-xs">Overtime</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.ot} onChange={(e) => set(r.id, { ot: e.target.value })} placeholder="0" /></div>
                  <div className="space-y-1"><Label className="text-xs">Bonus</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.bonus} onChange={(e) => set(r.id, { bonus: e.target.value })} placeholder="0" /></div>
                  <div className="space-y-1"><Label className="text-xs">This month due (এই মাসের বাকি)</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.thisDue} onChange={(e) => set(r.id, { thisDue: e.target.value })} placeholder="0" /></div>
                  <div className="space-y-1"><Label className="text-xs">Old due (আগের বাকি)</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.prev} onChange={(e) => set(r.id, { prev: e.target.value })} placeholder="0" /></div>
                  <div className="space-y-1"><Label className="text-xs">Deduction from total due (কাটা)</Label><Input className="h-11 rounded-xl" inputMode="decimal" value={r.advance} onChange={(e) => set(r.id, { advance: e.target.value })} placeholder="0" /></div>
                  <div className="col-span-2 grid grid-cols-2 gap-3"><div className="rounded-xl border px-3 py-2.5 text-sm">Total due: <b>{totalDue}</b> · still due: <b>{Math.max(0, Math.round((totalDue - n(r.advance)) * 100) / 100)}</b></div><div className="rounded-xl bg-primary/10 px-3 py-2.5 text-sm">Cash in envelope: <b>SAR {Math.round(net * 100) / 100}</b></div></div>
                </div>}
              </div>
            );
          })}
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={() => { const b = blank(); setRows((p) => [...p, b]); setOpenId(b.id); }}><Plus className="mr-1.5 h-4 w-4" />Add slip</Button>
            <Button type="button" className="h-11 rounded-xl" disabled={!filled.length} onClick={() => print(filled)}><Printer className="mr-1.5 h-4 w-4" />Print all ({filled.length})</Button>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="secondary" className="h-11 rounded-xl" disabled={!filled.length} onClick={summaryPdf}><FileText className="mr-1.5 h-4 w-4" />Summary PDF</Button>
            <Button type="button" variant="secondary" className="h-11 rounded-xl" disabled={!filled.length} onClick={summaryXlsx}><Download className="mr-1.5 h-4 w-4" />Summary Excel</Button>
          </div>
          <Button type="button" variant="ghost" className="h-9 w-full text-xs text-destructive" onClick={() => { if (window.confirm("Clear all manual slips?")) setRows([blank()]); }}>Clear all</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
