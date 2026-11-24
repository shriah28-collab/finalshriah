import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { SAR } from "@/lib/format";
import type { EntryDraft } from "@/lib/ai-insights-intent";
import type { CashierRef } from "@/lib/ai-cashier-entry";

function localToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; }

const TYPES: Array<[EntryDraft["type"], string]> = [
  ["expense", "Expense"], ["withdraw", "Withdraw"], ["purchase", "Purchase"], ["sale", "Cash Sale"],
];

/** Confirm card for an entry. "Edit" opens the fields right here. */
export function AiEntryCard({ draft, cashiers, shops, onChange, onSave, onCancel }: {
  draft: EntryDraft;
  cashiers: CashierRef[];
  shops: Array<{ id: string; name: string }>;
  onChange: (d: EntryDraft) => void;
  onSave: (d: EntryDraft) => void;
  onCancel: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const d = draft;
  const isShopType = ["expense", "withdraw", "purchase", "sale"].includes(d.type);
  const label = d.type === "sale" ? "Cash Sale" : d.type.replace("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const prefix = (d.noteAuto ?? "").trim();
  const noteEmpty = !d.note?.trim() || (!!prefix && d.note.trim() === prefix);
  const needsNote = isShopType && d.type !== "sale" && noteEmpty;
  const quickNotes = d.type === "expense" ? ["Fuel", "Salary", "Rent", "Food", "Transport", "Maintenance", "Electricity"] : d.type === "withdraw" ? ["Owner withdraw", "Bank deposit", "Personal"] : d.type === "purchase" ? ["Goods", "Stock", "Packaging"] : [];
  const set = (patch: Partial<EntryDraft>) => onChange({ ...d, ...patch });
  const shopCashiers = cashiers.filter((c) => !d.shopId || c.shop_id === d.shopId);

  return (
    <Card className="m-2 overflow-hidden border-primary/30 bg-gradient-to-br from-primary/8 via-background to-background p-3.5 shadow-md animate-fade-in">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-primary/80">
        <Sparkles className="h-3 w-3" /> {editing ? "Edit Entry" : "Confirm Entry"}
      </div>
      {!editing ? (
        <>
          <p className="mt-1 text-base font-semibold">{label}</p>
          <ul className="mt-2 space-y-1 text-[12px]">
            <li className="flex justify-between"><span className="text-muted-foreground">Amount</span><span className="font-semibold tabular-nums">{SAR(d.amount)}</span></li>
            <li className="flex justify-between"><span className="text-muted-foreground">Date</span><span>{d.date ?? "Today"}</span></li>
            {d.cashier && <li className="flex justify-between"><span className="text-muted-foreground">Cashier</span><span>{d.cashier}</span></li>}
            {d.shop && <li className="flex justify-between"><span className="text-muted-foreground">Shop</span><span>{d.shop}</span></li>}
            {d.party && <li className="flex justify-between"><span className="text-muted-foreground">Supplier</span><span>{d.party}</span></li>}
            {d.employee && <li className="flex justify-between"><span className="text-muted-foreground">Employee</span><span>{d.employee}</span></li>}
            {!d.noteAuto && d.note ? <li className="flex justify-between"><span className="text-muted-foreground">Note</span><span>{d.note}</span></li> : null}
          </ul>
          {isShopType && d.type !== "sale" && (d.noteAuto || needsNote) && (
            <div className="mt-2.5">
              <label className="block text-[11px] font-medium text-muted-foreground">Note (required)
                <Input autoFocus value={d.note ?? ""} onChange={(e) => set({ note: e.target.value })}
                  onFocus={(e) => { const v = e.target.value; requestAnimationFrame(() => e.target.setSelectionRange(v.length, v.length)); }}
                  placeholder="write the reason…" className="mt-0.5 h-10" />
              </label>
              {quickNotes.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {quickNotes.map((n) => <button key={n} type="button" onClick={() => set({ note: `${prefix ? prefix + " " : ""}${n.toLowerCase()}` })} className="rounded-full border border-border bg-background px-2.5 py-1 text-[11.5px] font-medium">{n}</button>)}
                </div>
              )}
              {needsNote && <p className="mt-1 text-[11px] font-medium text-destructive">Write what it was for, then Save.</p>}
            </div>
          )}
        </>
      ) : (
        <div className="mt-2 space-y-2">
          {isShopType && (
            <div className="flex flex-wrap gap-1.5">
              {TYPES.map(([k, l]) => (
                <button key={k} type="button" onClick={() => set({ type: k })}
                  className={`rounded-full border px-2.5 py-1 text-[11.5px] font-medium ${d.type === k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background"}`}>{l}</button>
              ))}
            </div>
          )}
          <label className="block text-[11px] text-muted-foreground">Amount (SAR)
            <Input type="number" inputMode="decimal" value={d.amount || ""} onChange={(e) => set({ amount: Number(e.target.value) || 0 })} className="mt-0.5 h-9" />
          </label>
          <label className="block text-[11px] text-muted-foreground">Date
            <Input type="date" value={d.date ?? localToday()} onChange={(e) => set({ date: e.target.value || null })} className="mt-0.5 h-9" />
          </label>
          {isShopType && shops.length > 0 && (
            <label className="block text-[11px] text-muted-foreground">Shop
              <select value={d.shopId ?? ""} onChange={(e) => { const sh = shops.find((x) => x.id === e.target.value); set({ shopId: sh?.id ?? null, shop: sh?.name ?? null, cashierId: null, cashier: null }); }}
                className="mt-0.5 h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="">Select shop</option>
                {shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
          )}
          {isShopType && d.shopId && shopCashiers.length > 0 && (
            <label className="block text-[11px] text-muted-foreground">Cashier
              <select value={d.cashierId ?? ""} onChange={(e) => { const c = cashiers.find((x) => x.id === e.target.value); set({ cashierId: c?.id ?? null, cashier: c?.name ?? null }); }}
                className="mt-0.5 h-9 w-full rounded-md border border-input bg-background px-2 text-sm">
                <option value="">No cashier</option>
                {shopCashiers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
          )}
          <label className="block text-[11px] text-muted-foreground">Note {isShopType && d.type !== "sale" ? "(required)" : ""}
            <Input value={d.note ?? ""} onChange={(e) => set({ note: e.target.value })} placeholder="e.g. Fuel" className="mt-0.5 h-9" />
          </label>
        </div>
      )}
      <div className="mt-3 flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <Button size="sm" variant="outline" onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit"}</Button>
        <Button size="sm" disabled={d.amount <= 0 || needsNote} onClick={() => onSave(d)}>Save</Button>
      </div>
    </Card>
  );
}
