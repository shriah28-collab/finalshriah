// ZATCA invoice detail: A4 (new system), 80mm by AM (existing, reused untouched), XML, status, notes.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Loader2, FileText, Printer, ShieldCheck, AlertTriangle, Building2, FileCode2, Eye, MinusCircle, PlusCircle, RefreshCw, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";
import { showActionError } from "@/lib/permission-warning";
import {
  decideType, fetchEvents, fetchInvoiceForSale, fetchNotes, fetchSeller, fmt, issueInvoiceForSale, loadSaleContext,
  missingForSeller, missingForStandard, computeFromSale, STATUS_LABEL, STATUS_TONE, DOC_LABEL, type ZatcaInvoiceRecord,
} from "@/lib/zatca/engine";
import { buildA4Html, printHtml } from "@/lib/zatca/layouts";
import { finalizeZatcaDocument } from "@/lib/zatca/zatca.functions";
import { buildAm80DataFromSaleId } from "@/lib/invoice-am80/from-sale";
import { openInvoiceAm80 } from "@/lib/invoice-am80/share";
import { loadA4Live } from "@/lib/invoice-shared-settings";
import { ZatcaNoteDialog } from "@/components/zatca-note-dialog";
import { cn } from "@/lib/utils";

const BUYER_FIELDS: [string, string][] = [
  ["vat_number", "VAT number"], ["cr_number", "CR number"], ["name_ar", "Arabic name"],
  ["building_no", "Building no."], ["street", "Street"], ["district", "District"],
  ["city", "City"], ["postal_code", "Postal code"],
];
const SELLER_FIELDS: [string, string][] = [
  ["legal_name", "Legal name"], ["legal_name_ar", "Arabic name"], ["vat_number", "VAT number"],
  ["cr_number", "CR number"], ["building_no", "Building no."], ["street", "Street"],
  ["district", "District"], ["city", "City"], ["postal_code", "Postal code"], ["phone", "Phone"],
];

export function ZatcaStatusPill({ status }: { status: string }) {
  const tone = STATUS_TONE(status);
  const Icon = tone === "ok" ? CheckCircle2 : tone === "bad" ? XCircle : AlertTriangle;
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium",
      tone === "ok" ? "bg-primary/15 text-primary" : tone === "bad" ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>
      <Icon className="h-3 w-3" /> {STATUS_LABEL[status] ?? status}
    </span>
  );
}

function downloadXml(r: ZatcaInvoiceRecord) {
  if (!r.signed_xml) return toast.error("The electronic file isn't generated yet. Tap Generate / Submit.");
  const blob = new Blob([r.signed_xml], { type: "application/xml" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = `${r.invoice_number}.xml`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

export function ZatcaInvoiceDialog({ saleId, open, onOpenChange }: { saleId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const finalize = useServerFn(finalizeZatcaDocument);
  const key = ["zatca-invoice", saleId];
  const q = useQuery({
    queryKey: key, enabled: open,
    queryFn: async () => {
      const [inv, ctx, seller] = await Promise.all([fetchInvoiceForSale(saleId), loadSaleContext(saleId), fetchSeller()]);
      const notes = inv ? await fetchNotes(inv.id) : [];
      const events = inv ? await fetchEvents([inv.id, ...notes.map((n) => n.id)]) : [];
      return { inv, ctx, seller, notes, events };
    },
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [buyerEdit, setBuyerEdit] = useState<Record<string, any> | null>(null);
  const [sellerEdit, setSellerEdit] = useState<Record<string, any> | null>(null);
  const [preview, setPreview] = useState<string>("");
  const [noteKind, setNoteKind] = useState<"credit" | "debit" | null>(null);
  const [showHistory, setShowHistory] = useState(false);

  if (!open) return null;
  const inv = q.data?.inv ?? null;
  const ctx = q.data?.ctx;
  const seller = q.data?.seller;
  const notes = q.data?.notes ?? [];
  const type = ctx ? decideType(ctx.buyer, ctx.isBusiness) : "simplified";
  const draft = ctx ? computeFromSale(ctx.sale as any) : null;
  const buyerMissing = ctx && ctx.isBusiness ? missingForStandard(ctx.buyer) : [];
  const sellerMissing = seller ? missingForSeller(seller) : [];
  const refresh = () => qc.invalidateQueries({ queryKey: key });

  async function submit(id: string, manual = false) {
    setBusy(id);
    try {
      const r = await finalize({ data: { id, manual } });
      toast.message(STATUS_LABEL[r.status] ?? r.status);
    } catch (e) { showActionError(e); } finally { setBusy(null); refresh(); }
  }
  async function issue() {
    setBusy("issue");
    try { const r = await issueInvoiceForSale(saleId, type); toast.success(`Invoice ${r.invoice_number} issued`); await submit(r.id); }
    catch (e) { showActionError(e); setBusy(null); }
  }
  async function saveBuyer() {
    if (!ctx?.sale.customer_id || !buyerEdit) return;
    const { error } = await (supabase as any).from("pos_customers").update(buyerEdit).eq("id", ctx.sale.customer_id);
    if (error) return showActionError(error);
    toast.success("Customer details saved"); setBuyerEdit(null); refresh();
  }
  async function saveSeller() {
    if (!sellerEdit) return;
    const { error } = await (supabase as any).from("zatca_seller_profile").update({ ...sellerEdit, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) return showActionError(error);
    toast.success("Business details saved"); setSellerEdit(null); refresh();
  }
  const a4 = async (r: ZatcaInvoiceRecord, mode: "view" | "print") => {
    const live = await loadA4Live(r.doc_type === "invoice" ? r.sale_id : null).catch(() => undefined);
    const html = await buildA4Html(r, r.doc_type !== "invoice" ? inv?.invoice_number : undefined, undefined, live);
    if (mode === "print") printHtml(html); else setPreview(html);
  };
  const am80 = async () => {
    const d = await buildAm80DataFromSaleId(saleId);
    if (d) openInvoiceAm80(d); else toast.error("Could not open 80mm by AM");
  };

  const DocActions = ({ r }: { r: ZatcaInvoiceRecord }) => (
    <div className="grid grid-cols-2 gap-2">
      <Button size="sm" variant="outline" onClick={() => a4(r, "view")}><Eye className="mr-1 h-4 w-4" /> View A4</Button>
      <Button size="sm" onClick={() => a4(r, "print")}><FileText className="mr-1 h-4 w-4" /> Print A4</Button>
      <Button size="sm" variant="outline" onClick={() => downloadXml(r)}><FileCode2 className="mr-1 h-4 w-4" /> ZATCA XML</Button>
      {!["cleared", "reported", "warning"].includes(r.zatca_status) && (
        <Button size="sm" variant="outline" disabled={busy === r.id} onClick={() => submit(r.id, true)}>
          {busy === r.id ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-1 h-4 w-4" />} Generate / Submit
        </Button>
      )}
    </div>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /> ZATCA Invoice</DialogTitle></DialogHeader>
        {q.isLoading || !ctx || !seller ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : inv ? (
          <div className="space-y-3">
            <div className="rounded-2xl border bg-muted/40 p-4">
              <div className="text-xs text-muted-foreground">{DOC_LABEL(inv)} {inv.invoice_type === "standard" ? "(B2B)" : "(B2C)"}</div>
              <div className="text-lg font-bold">{inv.invoice_number}</div>
              <div className="text-2xl font-extrabold">SAR {fmt(inv.totals.total)}</div>
              <div className="text-xs text-muted-foreground">VAT SAR {fmt(inv.totals.vat)} · {new Date(inv.issued_at).toLocaleString()}</div>
              <div className="mt-2"><ZatcaStatusPill status={inv.zatca_status} /></div>
              {!!inv.validation?.errors?.length && <ul className="mt-2 list-disc pl-4 text-xs text-destructive">{inv.validation.errors.map((e) => <li key={e}>{e}</li>)}</ul>}
              {inv.zatca_status === "integration_not_configured" && <p className="mt-2 text-xs text-muted-foreground">The electronic file and hash are saved. It will be sent once the ZATCA connection is set up in Settings.</p>}
            </div>
            <DocActions r={inv} />
            <Button size="sm" variant="secondary" className="w-full" onClick={am80}><Printer className="mr-1 h-4 w-4" /> View / Print 80mm by AM</Button>

            {preview && (
              <div className="space-y-1">
                <iframe title="A4 preview" srcDoc={preview} className="h-96 w-full rounded-xl border bg-background" />
                <Button size="sm" variant="ghost" className="w-full" onClick={() => setPreview("")}>Close preview</Button>
              </div>
            )}

            <div className="rounded-xl border p-3">
              <div className="mb-2 text-sm font-semibold">Related documents</div>
              {notes.length === 0 ? <p className="text-xs text-muted-foreground">No credit or debit notes yet.</p> : (
                <div className="space-y-2">
                  {notes.map((n) => (
                    <div key={n.id} className="rounded-lg border p-2">
                      <div className="flex items-center justify-between gap-2">
                        <div><div className="text-sm font-semibold">{n.invoice_number}</div><div className="text-xs text-muted-foreground">{DOC_LABEL(n)} · {new Date(n.issued_at).toLocaleDateString()} · {n.note_reason}</div></div>
                        <div className="text-right text-sm font-bold">{n.doc_type === "credit" ? "−" : "+"}SAR {fmt(n.totals.total)}</div>
                      </div>
                      <div className="mt-1"><ZatcaStatusPill status={n.zatca_status} /></div>
                      <div className="mt-2"><DocActions r={n} /></div>
                    </div>
                  ))}
                </div>
              )}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => setNoteKind("credit")}><MinusCircle className="mr-1 h-4 w-4" /> Credit Note</Button>
                <Button size="sm" variant="outline" onClick={() => setNoteKind("debit")}><PlusCircle className="mr-1 h-4 w-4" /> Debit Note</Button>
              </div>
            </div>

            <div className="rounded-xl border p-3">
              <button className="w-full text-left text-sm font-semibold" onClick={() => setShowHistory((v) => !v)}>Submission history ({q.data?.events.length ?? 0})</button>
              {showHistory && (
                <div className="mt-2 space-y-1">
                  {(q.data?.events ?? []).map((e: any) => (
                    <div key={e.id} className="text-xs"><span className="text-muted-foreground">{new Date(e.created_at).toLocaleString()}</span> · {e.event} · <b>{STATUS_LABEL[e.status] ?? e.status}</b>
                      {e.detail?.validation?.errorMessages?.length ? <div className="text-destructive">{e.detail.validation.errorMessages.map((m: any) => m.message).join("; ")}</div> : null}
                      {e.detail?.errors?.length ? <div className="text-destructive">{e.detail.errors.join("; ")}</div> : null}
                    </div>
                  ))}
                </div>
              )}
            </div>
            <p className="text-xs text-muted-foreground">Issued documents are locked. Corrections are made with credit or debit notes.</p>
            {noteKind && <ZatcaNoteDialog original={inv} notes={notes} kind={noteKind} onClose={() => setNoteKind(null)} onIssued={(id) => { setNoteKind(null); submit(id); }} />}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border bg-muted/40 p-4">
              <div className="text-xs text-muted-foreground">Will be issued as</div>
              <div className="text-lg font-bold">{type === "standard" ? "Standard Tax Invoice (B2B)" : "Simplified Tax Invoice (B2C)"}</div>
              {draft && <div className="mt-1 text-sm">Taxable SAR {fmt(draft.totals.taxable)} · VAT SAR {fmt(draft.totals.vat)} · <b>Total SAR {fmt(draft.totals.total)}</b></div>}
            </div>
            {sellerMissing.length > 0 && <Warn text={`Your business details are missing: ${sellerMissing.join(", ")}`} />}
            {ctx.isBusiness && buyerMissing.length > 0 && <Warn text={`Business customer, but missing for a Standard invoice: ${buyerMissing.join(", ")}. Until filled in, it will be Simplified.`} />}

            {ctx.sale.customer_id && (
              <div className="rounded-xl border p-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-semibold">Customer: {ctx.buyer.name}</div>
                  {!buyerEdit && <Button size="sm" variant="ghost" onClick={() => setBuyerEdit({ is_business: ctx.isBusiness, ...Object.fromEntries(BUYER_FIELDS.map(([k]) => [k, (ctx.cust as any)?.[k] ?? ""])) })}>Edit</Button>}
                </div>
                {buyerEdit && (
                  <div className="mt-2 space-y-2">
                    <label className="flex items-center justify-between text-sm">Business customer (B2B) <Switch checked={!!buyerEdit.is_business} onCheckedChange={(v) => setBuyerEdit({ ...buyerEdit, is_business: v })} /></label>
                    <div className="grid grid-cols-2 gap-2">
                      {BUYER_FIELDS.map(([k, l]) => <Input key={k} placeholder={l} value={buyerEdit[k] ?? ""} onChange={(e) => setBuyerEdit({ ...buyerEdit, [k]: e.target.value || null })} />)}
                    </div>
                    <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setBuyerEdit(null)}>Cancel</Button><Button size="sm" onClick={saveBuyer}>Save</Button></div>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-xl border p-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1 text-sm font-semibold"><Building2 className="h-4 w-4" /> Your business: {seller.legal_name}</div>
                {!sellerEdit && <Button size="sm" variant="ghost" onClick={() => setSellerEdit(Object.fromEntries(SELLER_FIELDS.map(([k]) => [k, (seller as any)[k] ?? ""])))}>Edit</Button>}
              </div>
              {sellerEdit && (
                <div className="mt-2 space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    {SELLER_FIELDS.map(([k, l]) => <Input key={k} placeholder={l} value={sellerEdit[k] ?? ""} onChange={(e) => setSellerEdit({ ...sellerEdit, [k]: e.target.value })} />)}
                  </div>
                  <div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => setSellerEdit(null)}>Cancel</Button><Button size="sm" onClick={saveSeller}>Save</Button></div>
                </div>
              )}
            </div>

            <Button className="w-full" disabled={!!busy || sellerMissing.length > 0} onClick={issue}>
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-1 h-4 w-4" />} Issue invoice
            </Button>
            <Button size="sm" variant="secondary" className="w-full" onClick={am80}><Printer className="mr-1 h-4 w-4" /> View / Print 80mm by AM</Button>
            <p className="text-xs text-muted-foreground">After issuing, the invoice gets a permanent number and can't be changed.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Warn({ text }: { text: string }) {
  return <div className="flex gap-2 rounded-xl border bg-muted p-3 text-xs"><AlertTriangle className="h-4 w-4 shrink-0" />{text}</div>;
}
