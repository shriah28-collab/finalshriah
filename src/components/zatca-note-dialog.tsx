// Credit / Debit Note workflow against an issued ZATCA invoice. The original is never changed.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { showActionError } from "@/lib/permission-warning";
import { computeNote, creditedByLine, fetchInvoiceSettings, fmt, issueNote, toH, type NoteInput, type ZatcaInvoiceRecord } from "@/lib/zatca/engine";


export function ZatcaNoteDialog({ original, notes, kind, onClose, onIssued }: {
  original: ZatcaInvoiceRecord; notes: ZatcaInvoiceRecord[]; kind: "credit" | "debit"; onClose: () => void; onIssued: (id: string) => void;
}) {
  const stq = useQuery({ queryKey: ["invoice-settings"], queryFn: fetchInvoiceSettings });
  const list = (kind === "credit" ? stq.data?.credit_reasons : stq.data?.debit_reasons) ?? [];
  const REASONS = { [kind]: [...list.map((l) => [l, l] as const), ["other", "Other"] as const] } as Record<"credit" | "debit", (readonly [string, string])[]>;
  const partialOff = kind === "credit" && stq.data?.allow_partial_credit === false;
  const credited = useMemo(() => creditedByLine(notes), [notes]);
  const debitedTotal = notes.filter((n) => n.doc_type === "debit").reduce((s, n) => s + n.totals.total, 0);
  const creditedTotal = notes.filter((n) => n.doc_type === "credit").reduce((s, n) => s + n.totals.total, 0);
  const remaining = original.totals.total + debitedTotal - creditedTotal;
  const [vals, setVals] = useState<Record<number, { qty: string; amt: string }>>({});
  const [reasonCode, setReasonCode] = useState<string>("");
  const [extra, setExtra] = useState("");
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);

  const input: NoteInput[] = original.lines.map((l) => ({ lineNo: l.no, qty: Number(vals[l.no]?.qty) || 0, amountIncl: toH(Number(vals[l.no]?.amt) || 0) }));
  const calc = computeNote(original, input);
  const errors: string[] = [];
  if (kind === "credit") {
    for (const l of original.lines) {
      const q = Number(vals[l.no]?.qty) || 0;
      const left = l.qty - l.free_qty - (credited.get(l.no)?.qty ?? 0);
      if (q > left) errors.push(`${l.name}: only ${left} left to credit`);
    }
    if (calc.totals.total > remaining) errors.push(`Credit can't be more than the remaining SAR ${fmt(remaining)}`);
  }
  const reasonLabel = reasonCode === "other" ? "Other" : reasonCode;
  const reason = extra.trim() ? `${reasonLabel}: ${extra.trim()}` : reasonLabel;
  const title = kind === "credit" ? "Credit Note" : "Debit Note";

  async function go() {
    setBusy(true);
    try { const n = await issueNote(original, kind, input, reason, reasonCode); toast.success(`${title} ${n.invoice_number} issued`); onIssued(n.id); }
    catch (e) { showActionError(e); } finally { setBusy(false); }
  }
  const setFull = () => {
    const v: Record<number, { qty: string; amt: string }> = {};
    for (const l of original.lines) { const left = l.qty - l.free_qty - (credited.get(l.no)?.qty ?? 0); if (left > 0) v[l.no] = { qty: String(left), amt: "" }; }
    setVals(v);
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{title} for {original.invoice_number}</DialogTitle></DialogHeader>
        <div className="rounded-xl border bg-muted/40 p-3 text-xs">
          <div><b>{original.buyer.name}</b> · Original total SAR {fmt(original.totals.total)}</div>
          {notes.length > 0 && <div>Already credited SAR {fmt(creditedTotal)} · debited SAR {fmt(debitedTotal)}</div>}
          <div className="text-muted-foreground">Same type as the original: {original.invoice_type === "standard" ? "Standard (cleared by ZATCA)" : "Simplified (reported to ZATCA)"}</div>
        </div>
        {!review ? (
          <div className="space-y-3">
            {kind === "credit" && <Button size="sm" variant="outline" onClick={setFull}>Credit everything remaining</Button>}
            {partialOff && <p className="text-xs text-muted-foreground">Partial credit is turned off in Invoice Settings — only the full remaining amount can be credited.</p>}
            <div className="space-y-2">
              {original.lines.map((l) => {
                const left = l.qty - l.free_qty - (credited.get(l.no)?.qty ?? 0);
                return (
                  <div key={l.no} className="rounded-lg border p-2">
                    <div className="text-sm font-medium">{l.no}. {l.name}</div>
                    <div className="text-xs text-muted-foreground">Invoiced {l.qty - l.free_qty} × SAR {fmt(Math.round(l.total / Math.max(1, l.qty - l.free_qty)))}{kind === "credit" ? ` · ${left} left to credit` : ""}</div>
                    <div className="mt-1 grid grid-cols-2 gap-2">
                      <Input disabled={partialOff} inputMode="decimal" placeholder={kind === "credit" ? "Qty returned" : "Extra qty"} value={vals[l.no]?.qty ?? ""} onChange={(e) => setVals({ ...vals, [l.no]: { qty: e.target.value, amt: "" } })} />
                      <Input disabled={partialOff} inputMode="decimal" placeholder="or amount SAR (incl. VAT)" value={vals[l.no]?.amt ?? ""} onChange={(e) => setVals({ ...vals, [l.no]: { qty: "", amt: e.target.value } })} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div>
              <div className="mb-1 text-sm font-medium">Reason</div>
              <div className="flex flex-wrap gap-1">
                {REASONS[kind].map(([c, l]) => <Button key={c} size="sm" variant={reasonCode === c ? "default" : "outline"} onClick={() => setReasonCode(c)}>{l}</Button>)}
              </div>
              <Textarea className="mt-2" placeholder="Additional note (optional)" value={extra} onChange={(e) => setExtra(e.target.value)} />
            </div>
            <Totals t={calc.totals} />
            {errors.map((e) => <div key={e} className="text-xs text-destructive">{e}</div>)}
            <Button className="w-full" disabled={!calc.lines.length || errors.length > 0 || !reasonCode || (reasonCode === "other" && !extra.trim())} onClick={() => setReview(true)}>Review {title}</Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1 rounded-xl border p-3 text-sm">
              {calc.lines.map((l) => <div key={l.no} className="flex justify-between gap-2"><span>{l.name}{l.by_amount ? "" : ` × ${l.qty}`}</span><b>SAR {fmt(l.total)}</b></div>)}
            </div>
            <div className="text-sm"><span className="text-muted-foreground">Reason:</span> {reason}</div>
            <Totals t={calc.totals} />
            <p className="text-xs text-muted-foreground">This creates a separate tax document. The original invoice, stock and payments are not changed. Record any stock return or refund in the usual Sales Return / payment screens.</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => setReview(false)}>Back</Button>
              <Button disabled={busy} onClick={go}>{busy && <Loader2 className="mr-1 h-4 w-4 animate-spin" />} Issue {title}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Totals({ t }: { t: { taxable: number; vat: number; rounding?: number; total: number } }) {
  return (
    <div className="rounded-xl border p-3 text-sm">
      <div className="flex justify-between"><span>Taxable</span><span>SAR {fmt(t.taxable)}</span></div>
      <div className="flex justify-between"><span>VAT 15%</span><span>SAR {fmt(t.vat)}</span></div>
      {t.rounding ? <div className="flex justify-between"><span>Rounding</span><span>SAR {fmt(t.rounding)}</span></div> : null}
      <div className="flex justify-between font-bold"><span>Total adjustment</span><span>SAR {fmt(t.total)}</span></div>
    </div>
  );
}
