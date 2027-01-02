import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Plus, Printer, Copy, Trash2, FileText, Download, Save, FolderOpen, MessageCircle, CalendarPlus, ArrowLeft, Search, Check, MoreHorizontal, Filter } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConfirm } from "@/hooks/use-confirm";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { manualSummaryPdf, manualSummaryXlsx, type SummaryRow } from "@/lib/manual-summary";
import { monthLabel, payDateLabel, printPayslips, whatsappPayslip, type PayslipRow, type ShopLite } from "@/lib/payslip-print";

type Row = { id: string; name: string; shopId: string; iqama: string; salary: string; ot: string; bonus: string; thisDue: string; prev: string; advance: string; phone: string };
const KEY = "manual-payslips-v1";
const blank = (): Row => ({ id: crypto.randomUUID(), name: "", shopId: "", iqama: "", salary: "", ot: "", bonus: "", thisDue: "", prev: "", advance: "", phone: "" });
/** "2026-11" + 1 → "2026-12" */
const addMonth = (ym: string, k: number) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7); };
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
export function ManualPayslips({ open, onClose, shops, month: pageMonth }: { open: boolean; onClose: () => void; shops: ShopLite[]; month: string }) {
  const [rows, setRows] = useState<Row[]>(() => {
    try {
      const s = JSON.parse(localStorage.getItem(KEY) || "[]");
      // Older saved slips (before "previous due" existed) lack some fields — fill them so nothing is undefined.
      return Array.isArray(s) && s.length ? s.map((r: Partial<Row>) => ({ ...blank(), ...r, id: r.id || crypto.randomUUID() })) : [blank()];
    } catch { return [blank()]; }
  });
  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(rows)); } catch { /* ignore */ } }, [rows]);
  const qc = useQueryClient();
  const [batchId, setBatchId] = useState<string | null>(() => { try { return localStorage.getItem(KEY + "-batch") || null; } catch { return null; } });
  useEffect(() => { try { batchId ? localStorage.setItem(KEY + "-batch", batchId) : localStorage.removeItem(KEY + "-batch"); } catch { /* ignore */ } }, [batchId]);
  const [title, setTitle] = useState("");
  const [saving, setSaving] = useState(false);
  const confirm = useConfirm();
  const { data: saved = [] } = useQuery({
    queryKey: ["manual-payslip-batches"], enabled: open,
    queryFn: async () => { const { data, error } = await (supabase as any).from("manual_payslip_batches").select("id,month,title,rows,updated_at").order("updated_at", { ascending: false }).limit(60); if (error) throw new Error(error.message); return data as { id: string; month: string; title: string; rows: Row[]; updated_at: string }[]; },
  });
  const current = saved.find((b) => b.id === batchId);
  // The slips belong to the month of their list, not to the month picked on the Payroll page (kept across reloads).
  const [listMonth, setListMonth] = useState(() => { try { return localStorage.getItem(KEY + "-month") || ""; } catch { return ""; } });
  useEffect(() => { try { listMonth ? localStorage.setItem(KEY + "-month", listMonth) : localStorage.removeItem(KEY + "-month"); } catch { /* ignore */ } }, [listMonth]);
  const month = `${current?.month || listMonth || pageMonth.slice(0, 7)}-01`;
  // Months offered on save: a year back from today (and next month), plus the open list's and every saved month.
  const today = new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 7);
  const monthOptions = [...new Set([...Array.from({ length: 14 }, (_, i) => addMonth(today, 1 - i)), month.slice(0, 7), ...saved.map((b) => b.month)])].sort().reverse();
  const [saveMonth, setSaveMonth] = useState<string | null>(null); // "YYYY-MM" while the month picker is open
  const askSave = () => {
    if (!rows.some((r) => r.name.trim() || n(r.salary))) { toast.error("Nothing to save"); return; }
    setSaveMonth(month.slice(0, 7));
  };
  // One list per month: saving a month that already has a list updates that list.
  const save = async (target: string) => {
    setSaving(true);
    try {
      const table = () => (supabase as any).from("manual_payslip_batches");
      const found = await table().select("id,title,rows").eq("month", target).order("updated_at", { ascending: false });
      if (found.error) throw new Error(found.error.message);
      const old = found.data.find((b: { id: string }) => b.id === batchId) ?? found.data[0];
      if (old && old.id !== batchId && !(await confirm({ title: "Replace the saved list?", description: "This month already has a saved list. It will be replaced with these slips.", confirmText: "Replace", tone: "warning" }))) return;
      const name = (old ? old.id === batchId && title.trim() : title.trim()) || old?.title || `${monthLabel(`${target}-01`)} Manual Payslips`;
      const payload = { month: target, title: name, rows, updated_at: new Date().toISOString() };
      if (old) { const { error } = await table().update(payload).eq("id", old.id); if (error) throw new Error(error.message); setBatchId(old.id); }
      else { const { data, error } = await table().insert(payload).select("id").single(); if (error) throw new Error(error.message); setBatchId(data.id); }
      setListMonth(target);
      setSaveMonth(null); setTitle(""); await qc.invalidateQueries({ queryKey: ["manual-payslip-batches"] }); toast.success(`Saved ${monthLabel(`${target}-01`)}`);
    } catch (e: any) { toast.error(e?.message || "Save failed"); } finally { setSaving(false); }
  };
  const load = (b: { id: string; month: string; rows: Row[] }) => {
    setListMonth(b.month); setTitle("");
    const rs = (b.rows || []).map((r) => ({ ...blank(), ...r, id: r.id || crypto.randomUUID() }));
    setRows(rs.length ? rs : [blank()]); setDetailId(null); setBatchId(b.id); toast.success("Opened");
  };
  // Next month: keep name / shop / iqama / phone / salary, clear the other amounts, and turn last month's "still due" into this month's "old due".
  const nextMonth = (b: { month: string; rows: Row[] }) => {
    const next = addMonth(b.month, 1);
    const rs = (b.rows || []).map((r) => ({ ...blank(), ...r })).filter((r) => r.name.trim()).map((r): Row => {
      const still = Math.max(0, Math.round((n(r.thisDue) + n(r.prev) - n(r.advance)) * 100) / 100);
      return { ...blank(), name: r.name, shopId: r.shopId, iqama: r.iqama, phone: r.phone, salary: r.salary, prev: still ? String(still) : "" };
    });
    if (!rs.length) { toast.error("No employees in that list"); return; }
    setRows(rs); setDetailId(null); setBatchId(null); setListMonth(next); setTitle("");
    toast.success(`${rs.length} slips ready — fill the amounts, then Save`);
  };
  const remove = async (id: string) => {
    if (!window.confirm("Delete this saved list?")) return;
    const { error } = await (supabase as any).from("manual_payslip_batches").delete().eq("id", id);
    if (error) { toast.error(error.message); return; }
    if (id === batchId) { setListMonth(month.slice(0, 7)); setBatchId(null); }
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
    if (!r.phone.replace(/\D/g, "")) { toast.error("Type this employee's WhatsApp number first"); setDetailId(r.id); return; }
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
  // The shop filter also limits the totals, Print all, PDF and Excel. Saving always keeps every slip.
  const [shopFilter, setShopFilter] = useState("");
  const inShop = (r: Row) => !shopFilter || r.shopId === shopFilter;
  const filled = rows.filter((r) => inShop(r) && (r.name.trim() || n(r.salary)));

  const [detailId, setDetailId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  // Bring the opened card into view (a new slip is added at the bottom of a long list).
  const openRef = useCallback((el: HTMLDivElement | null) => { el?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, []);
  const [view, setView] = useState<"slips" | "saved">("slips");
  const [pass, setPass] = useState("");
  const unlocked = pass.trim().toLowerCase() === "open";
  const [menuOpen, setMenuOpen] = useState(false);
  const net = (r: Row) => Math.round((n(r.salary) + n(r.ot) + n(r.bonus) - n(r.advance)) * 100) / 100;
  const stillOf = (r: Row) => Math.max(0, Math.round((n(r.thisDue) + n(r.prev) - n(r.advance)) * 100) / 100);
  const money = (v: number) => v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const totalCash = filled.reduce((a, r) => a + net(r), 0);
  const totalStill = filled.reduce((a, r) => a + stillOf(r), 0);
  const shopName = (r: Row) => shops.find((x) => x.id === r.shopId)?.name ?? "";
  const initials = (nm: string) => nm.trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("") || "?";
  const ql = q.trim().toLowerCase();
  const shown = rows.filter((r) => r.id === detailId || (inShop(r) && (!ql || r.name.toLowerCase().includes(ql) || shopName(r).toLowerCase().includes(ql) || r.iqama.includes(ql))));
    const addSlip = () => { const b = { ...blank(), shopId: shopFilter }; setRows((p) => [...p, b]); setDetailId(b.id); };
  const dup = (r: Row) => setRows((p) => { const k = p.findIndex((x) => x.id === r.id); const c = { ...r, id: crypto.randomUUID() }; return [...p.slice(0, k + 1), c, ...p.slice(k + 1)]; });
  const del = (r: Row) => { if (window.confirm(`Remove ${r.name.trim() || "this slip"}?`)) setRows((p) => (p.length > 1 ? p.filter((x) => x.id !== r.id) : [blank()])); setDetailId(null); };
  // Enter moves to the next field of the open card; after the last one it lands on Done.
  const enterNext = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const from = e.target as HTMLElement;
    if (e.key !== "Enter" || e.nativeEvent.isComposing || !from.matches("input,select")) return;
    e.preventDefault();
    const all = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("input,select,[data-done]"));
    const next = all[all.indexOf(from) + 1];
    next?.focus();
    if (next instanceof HTMLInputElement) next.select();
  };
  const field = (detail: Row, label: string, key: keyof Row, o?: { mode?: "text" | "decimal" | "numeric" | "tel"; ph?: string; muted?: boolean }) => (
    <div className="space-y-1"><Label className="text-[11px] text-muted-foreground">{label}</Label>
      <Input className={`h-11 rounded-xl ${o?.muted ? "bg-muted/40" : ""}`} inputMode={o?.mode ?? "text"} enterKeyHint="next" value={detail[key] as string} placeholder={o?.ph} onChange={(e) => set(detail.id, { [key]: e.target.value } as Partial<Row>)} /></div>
  );

  // The fields of one employee, opened inside that employee's card.
  const editor = (detail: Row) => {
    const totalDue = n(detail.thisDue) + n(detail.prev);
    return (
      <div data-editor onKeyDown={enterNext} className="mt-3 cursor-auto space-y-3 border-t pt-3">
        <section className="space-y-3 rounded-xl border p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Fixed (saved for every month)</p>
          <div className="grid grid-cols-2 gap-3">
            <div className="col-span-2 sm:col-span-1">{field(detail, "Employee name", "name", { muted: true })}</div>
            <div className="col-span-2 space-y-1 sm:col-span-1"><Label className="text-[11px] text-muted-foreground">Shop</Label>
              <select className="h-11 w-full rounded-xl border bg-muted/40 px-3 text-sm" value={detail.shopId} onChange={(e) => set(detail.id, { shopId: e.target.value })}>
                <option value="">— none —</option>{shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select></div>
            {field(detail, "Iqama no.", "iqama", { mode: "numeric", muted: true })}
            {field(detail, "WhatsApp number", "phone", { mode: "tel", ph: "05xxxxxxxx", muted: true })}
            {field(detail, "Salary (Basic)", "salary", { mode: "decimal", ph: "0", muted: true })}
          </div>
        </section>
        <section className="space-y-3 rounded-xl border p-3">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-primary">This month — type only these</p>
          <div className="grid grid-cols-2 gap-3">
            {field(detail, "Overtime", "ot", { mode: "decimal", ph: "0" })}
            {field(detail, "Bonus", "bonus", { mode: "decimal", ph: "0" })}
            {field(detail, "This month due (এই মাসের বাকি)", "thisDue", { mode: "decimal", ph: "0" })}
            {field(detail, "Old due (আগের বাকি)", "prev", { mode: "decimal", ph: "0" })}
            {field(detail, "Deduction from total due (কাটা)", "advance", { mode: "decimal", ph: "0" })}
          </div>
          <div className="flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2.5 text-sm"><span>Total due <b>{money(totalDue)}</b></span><span>Still due <b className={stillOf(detail) ? "text-destructive" : "text-emerald-600"}>{money(stillOf(detail))}</b></span></div>
          <div className="flex items-center justify-between rounded-xl bg-primary px-3 py-3 text-sm text-primary-foreground"><span>Cash in envelope</span><b>SAR {money(net(detail))}</b></div>
        </section>
        <Button data-done type="button" variant="outline" className="h-11 w-full rounded-xl" onClick={() => setDetailId(null)}><Check className="mr-1.5 h-4 w-4" />Done</Button>
      </div>
    );
  };

  // ── Main page ───────────────────────────────────────────────────────────────
  return (
    <div className="mx-auto flex max-w-2xl min-w-0 flex-col gap-3 pb-28 animate-fade-in">
      <header className="flex items-start gap-3">
        <Button type="button" variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-xl" aria-label="Back to payroll" onClick={onClose}><ArrowLeft className="h-4 w-4" /></Button>
        <div className="min-w-0 flex-1"><p className="text-lg font-bold">Manual pay slips</p>
          <p className="truncate text-xs text-muted-foreground">{monthLabel(month)} · {current ? <>list: <b>{current.title}</b> · saved ✓</> : "not saved yet"}</p></div>
        <div className="relative">
          <Button type="button" variant="outline" size="icon" className="h-10 w-10 rounded-xl" aria-label="More" onClick={() => setMenuOpen((v) => !v)}><MoreHorizontal className="h-4 w-4" /></Button>
          {menuOpen && <div className="absolute right-0 z-20 mt-1 w-44 rounded-xl border bg-popover p-1 shadow-lg">
            <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm hover:bg-muted" onClick={() => { setMenuOpen(false); setRows([blank()]); setBatchId(null); setListMonth(""); setTitle(""); }}>New empty list</button>
            <button type="button" className="w-full rounded-lg px-3 py-2 text-left text-sm text-destructive hover:bg-muted" onClick={() => { setMenuOpen(false); if (window.confirm("Clear all manual slips?")) { setRows([blank()]); setBatchId(null); setListMonth(""); } }}>Clear all</button>
          </div>}
        </div>
      </header>

      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-muted p-1">
        <button type="button" className={`h-10 rounded-xl text-sm font-semibold ${view === "slips" ? "bg-background shadow" : "text-muted-foreground"}`} onClick={() => setView("slips")}>Slips ({filled.length})</button>
        <button type="button" className={`flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold ${view === "saved" ? "bg-background shadow" : "text-muted-foreground"}`} onClick={() => setView("saved")}><FolderOpen className="h-4 w-4" />Saved lists{saved.length ? ` (${saved.length})` : ""}</button>
      </div>

      {view === "saved" ? (
        <div className="space-y-3">
          {!unlocked ? (
            <div className="space-y-2 rounded-2xl border bg-card p-4">
              <Label className="text-sm font-semibold">To open type <span className="rounded bg-primary/10 px-1.5 py-0.5 text-primary">Open</span></Label>
              <Input className="h-11 rounded-xl" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Open" autoComplete="off" autoCapitalize="none" />
              <p className="text-xs text-muted-foreground">Saved lists are closed. Type the word above to see them.</p>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between"><p className="text-sm font-semibold">Saved lists</p>
                <Button type="button" variant="outline" size="sm" className="h-9 rounded-full" onClick={() => { setPass(""); setView("slips"); }}><Check className="mr-1.5 h-4 w-4" />Close</Button></div>
              <div className="space-y-2 rounded-2xl border bg-card p-3">
                <Input className="h-11 rounded-xl" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={current ? "Rename current list (optional)" : "Name for the list you save (optional)"} />
                <div className="grid gap-2">
                  <Button type="button" className="h-11 rounded-xl" disabled={saving} onClick={askSave}><Save className="mr-1.5 h-4 w-4" />{current ? "Save changes" : "Save list"}</Button>
                </div>
              </div>
              {saved.map((b) => (
                <div key={b.id} className={`space-y-2 rounded-2xl border bg-card p-3 ${b.id === batchId ? "border-primary bg-primary/5" : ""}`}>
                  <div><p className="text-sm font-semibold">{b.title || b.month}</p><p className="text-[11px] text-muted-foreground">{(b.rows || []).filter((r) => (r.name || "").trim()).length} slips · {b.month}</p></div>
                  <div className="flex gap-2">
                    <Button type="button" size="sm" className="h-9 flex-1 rounded-full" onClick={() => { nextMonth(b); setView("slips"); setPass(""); }}><CalendarPlus className="mr-1 h-4 w-4" />Next month</Button>
                    <Button type="button" size="sm" variant="outline" className="h-9 flex-1 rounded-full" onClick={() => { load(b); setView("slips"); setPass(""); }}>Open</Button>
                    <Button type="button" variant="outline" size="icon" className="h-9 w-9 rounded-full text-destructive" aria-label="Delete saved list" onClick={() => remove(b.id)}><Trash2 className="h-4 w-4" /></Button>
                  </div>
                </div>
              ))}
              {!saved.length && <p className="py-4 text-center text-sm text-muted-foreground">No saved lists yet</p>}
              <p className="rounded-xl bg-primary/10 p-3 text-xs">📅 <b>Next month</b>: same employees (name, shop, iqama, phone, salary), other amounts empty, last month's <b>Still due</b> becomes this month's <b>Old due</b>.</p>
            </>
          )}
        </div>
      ) : (<>
      <div className="flex gap-2 overflow-x-auto pb-1">
        <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 rounded-full" onClick={addSlip}><Plus className="mr-1.5 h-4 w-4" />Add</Button>
        <Button type="button" size="sm" variant="outline" className="h-9 shrink-0 rounded-full" disabled={saving} onClick={askSave}><Save className="mr-1.5 h-4 w-4" />{current ? "Save changes" : "Save"}</Button>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Employees</p><p className="text-base font-bold">{filled.length}</p></div>
        <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Cash in envelopes</p><p className="truncate text-base font-bold">SAR {money(totalCash)}</p></div>
        <div className="rounded-2xl border bg-card px-3 py-2"><p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Still due</p><p className="truncate text-base font-bold text-destructive">SAR {money(totalStill)}</p></div>
      </div>

      <div className="flex gap-2">
        <div className="relative min-w-0 flex-1"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-11 rounded-xl pl-9" placeholder="Search name, shop, iqama…" value={q} onChange={(e) => setQ(e.target.value)} /></div>
        <label className={`relative flex h-11 min-w-11 max-w-[45%] shrink-0 items-center justify-center gap-1.5 rounded-xl border px-3 text-sm font-semibold ${shopFilter ? "border-primary bg-primary/10 text-primary" : "bg-card"}`}>
          <Filter className="h-4 w-4 shrink-0" />
          {shopFilter && <span className="truncate">{shops.find((x) => x.id === shopFilter)?.name}</span>}
          <select className="absolute inset-0 w-full cursor-pointer opacity-0" aria-label="Filter by shop" value={shopFilter} onChange={(e) => { setShopFilter(e.target.value); setDetailId(null); }}>
            <option value="">All shops</option>{shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
      </div>

      <div className="space-y-2">
        {shown.map((r) => {
          const has = n(r.salary) || n(r.ot) || n(r.bonus);
          const still = stillOf(r);
          return (
            <div key={r.id} onClick={(e) => {
              // A tap anywhere on the card opens / closes it, except on its buttons and fields.
              if (!(e.target as HTMLElement).closest("button,input,select,label,[data-editor],[data-actions]")) setDetailId(r.id === detailId ? null : r.id);
            }} className={`cursor-pointer scroll-mb-24 scroll-mt-20 rounded-2xl border bg-card p-3 ${r.id === detailId ? "border-primary" : ""}`} ref={r.id === detailId ? openRef : undefined}>
              <button type="button" className="flex w-full items-center gap-3 text-left" aria-expanded={r.id === detailId} onClick={() => setDetailId(r.id === detailId ? null : r.id)}>
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[13px] font-bold text-primary">{initials(r.name)}</span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.name.trim() || "New employee"}</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{[shopName(r), r.iqama].filter(Boolean).join(" · ") || "tap to fill details"}</span></span>
                <span className="text-right">{has ? <><b className="block text-sm">{money(net(r))}</b><span className={`text-[10px] ${still ? "text-destructive" : "text-emerald-600"}`}>{still ? `due ${money(still)}` : "no due"}</span></> : <span className="text-[10px] text-amber-600">{n(r.prev) ? `old due ${money(n(r.prev))}` : "amounts empty"}</span>}</span>
              </button>
              <div data-actions className="ml-auto mt-2 flex w-fit gap-1.5">
                <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg" aria-label="Print this slip" onClick={() => print([r])}><Printer className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg border-emerald-300 text-emerald-600" aria-label="Send on WhatsApp" onClick={() => sendWa(r)}><MessageCircle className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg" aria-label="Duplicate" onClick={() => dup(r)}><Copy className="h-4 w-4" /></Button>
                <Button type="button" variant="outline" size="icon" className="h-8 w-8 rounded-lg text-destructive" aria-label="Remove" onClick={() => del(r)}><Trash2 className="h-4 w-4" /></Button>
              </div>
              {r.id === detailId && editor(r)}
            </div>
          );
        })}
        {!shown.length && <p className="rounded-2xl border border-dashed p-6 text-center text-sm text-muted-foreground">No match</p>}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t bg-background/95 px-4 py-3 backdrop-blur md:left-[var(--sidebar-width,0px)]">
        <div className="mx-auto grid max-w-2xl grid-cols-[1.3fr_1fr_1fr] gap-2">
          <Button type="button" className="h-11 rounded-xl" disabled={!filled.length} onClick={() => print(filled)}><Printer className="mr-1.5 h-4 w-4" />Print all ({filled.length})</Button>
          <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!filled.length} onClick={summaryPdf}><FileText className="mr-1.5 h-4 w-4" />PDF</Button>
          <Button type="button" variant="outline" className="h-11 rounded-xl" disabled={!filled.length} onClick={summaryXlsx}><Download className="mr-1.5 h-4 w-4" />Excel</Button>
        </div>
      </div>

      </>)}

      <Dialog open={saveMonth !== null} onOpenChange={(o) => { if (!o) setSaveMonth(null); }}>
        <DialogContent className="max-w-sm" asksOnClose>
          <DialogHeader><DialogTitle>Save for which month?</DialogTitle></DialogHeader>
          {saveMonth && <div className="space-y-3">
            <select className="h-11 w-full rounded-xl border bg-card px-3 text-sm" aria-label="Month" value={saveMonth} onChange={(e) => setSaveMonth(e.target.value)}>
              {monthOptions.map((m) => <option key={m} value={m}>{monthLabel(`${m}-01`)}{saved.some((b) => b.month === m) ? " ✓" : ""}</option>)}
            </select>
            {saved.some((b) => b.month === saveMonth) && <p className="text-xs text-muted-foreground">This month already has a list. It will be updated.</p>}
            <Button type="button" className="h-11 w-full rounded-xl" disabled={saving} onClick={() => save(saveMonth)}><Save className="mr-1.5 h-4 w-4" />Save</Button>
          </div>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
