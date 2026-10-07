// New ZATCA invoice (A4 + 88mm). Completely separate from "80mm by AM".
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Loader2, FileText, Printer, ShieldCheck, AlertTriangle, Building2 } from "lucide-react";
import { toast } from "sonner";
import { showActionError } from "@/lib/permission-warning";
import {
  decideType, fetchInvoiceForSale, fetchSeller, fmt, issueInvoiceForSale, loadSaleContext,
  missingForSeller, missingForStandard, computeFromSale, STATUS_LABEL, type ZatcaInvoiceRecord,
} from "@/lib/zatca/engine";
import { build88Html, buildA4Html, printHtml } from "@/lib/zatca/layouts";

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

export function ZatcaInvoiceDialog({ saleId, open, onOpenChange }: { saleId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const key = ["zatca-invoice", saleId];
  const q = useQuery({
    queryKey: key, enabled: open,
    queryFn: async () => {
      const [inv, ctx, seller] = await Promise.all([fetchInvoiceForSale(saleId), loadSaleContext(saleId), fetchSeller()]);
      return { inv, ctx, seller };
    },
  });
  const [busy, setBusy] = useState(false);
  const [buyerEdit, setBuyerEdit] = useState<Record<string, any> | null>(null);
  const [sellerEdit, setSellerEdit] = useState<Record<string, any> | null>(null);
  const [preview, setPreview] = useState<string>("");

  const inv = q.data?.inv ?? null;
  useEffect(() => { if (inv) buildA4Html(inv).then(setPreview); else setPreview(""); }, [inv]);

  if (!open) return null;
  const ctx = q.data?.ctx;
  const seller = q.data?.seller;
  const type = ctx ? decideType(ctx.buyer, ctx.isBusiness) : "simplified";
  const draft = ctx ? computeFromSale(ctx.sale as any) : null;
  const buyerMissing = ctx && ctx.isBusiness ? missingForStandard(ctx.buyer) : [];
  const sellerMissing = seller ? missingForSeller(seller) : [];

  async function issue() {
    setBusy(true);
    try { await issueInvoiceForSale(saleId, type); toast.success("Invoice issued and locked"); await qc.invalidateQueries({ queryKey: key }); }
    catch (e) { showActionError(e); } finally { setBusy(false); }
  }
  async function saveBuyer() {
    if (!ctx?.sale.customer_id || !buyerEdit) return;
    const { error } = await (supabase as any).from("pos_customers").update(buyerEdit).eq("id", ctx.sale.customer_id);
    if (error) return showActionError(error);
    toast.success("Customer details saved"); setBuyerEdit(null); qc.invalidateQueries({ queryKey: key });
  }
  async function saveSeller() {
    if (!sellerEdit) return;
    const { error } = await (supabase as any).from("zatca_seller_profile").update({ ...sellerEdit, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) return showActionError(error);
    toast.success("Business details saved"); setSellerEdit(null); qc.invalidateQueries({ queryKey: key });
  }
  const print = async (fmtKind: "a4" | "88", r: ZatcaInvoiceRecord) => {
    const html = fmtKind === "a4" ? await buildA4Html(r) : await build88Html(r);
    printHtml(html);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" /> ZATCA Invoice</DialogTitle></DialogHeader>
        {q.isLoading || !ctx || !seller ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : inv ? (
          <div className="space-y-3">
            <div className="rounded-2xl border bg-muted/40 p-4">
              <div className="text-xs text-muted-foreground">{inv.invoice_type === "standard" ? "Standard Tax Invoice (B2B)" : "Simplified Tax Invoice (B2C)"}</div>
              <div className="text-lg font-bold">{inv.invoice_number}</div>
              <div className="text-2xl font-extrabold">SAR {fmt(inv.totals.total)}</div>
              <div className="text-xs text-muted-foreground">VAT SAR {fmt(inv.totals.vat)} · Issued {new Date(inv.issued_at).toLocaleString()}</div>
              <div className="mt-2 inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-700 dark:text-amber-400">
                <AlertTriangle className="h-3 w-3" /> {STATUS_LABEL[inv.zatca_status] ?? inv.zatca_status}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => print("a4", inv)}><FileText className="mr-1 h-4 w-4" /> A4 ZATCA</Button>
              <Button variant="outline" onClick={() => print("88", inv)}><Printer className="mr-1 h-4 w-4" /> 88mm ZATCA</Button>
            </div>
            {preview && <iframe title="A4 preview" srcDoc={preview} className="h-80 w-full rounded-xl border bg-background" />}
            <p className="text-xs text-muted-foreground">This invoice is locked. To correct it, a credit or debit note will be needed.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-2xl border bg-muted/40 p-4">
              <div className="text-xs text-muted-foreground">Will be issued as</div>
              <div className="text-lg font-bold">{type === "standard" ? "Standard Tax Invoice (B2B)" : "Simplified Tax Invoice (B2C)"}</div>
              {draft && <div className="mt-1 text-sm">Taxable SAR {fmt(draft.totals.taxable)} · VAT SAR {fmt(draft.totals.vat)} · <b>Total SAR {fmt(draft.totals.total)}</b></div>}
            </div>

            {sellerMissing.length > 0 && <Warn text={`Your business details are missing: ${sellerMissing.join(", ")}`} />}
            {ctx.isBusiness && buyerMissing.length > 0 && (
              <Warn text={`This is a business customer, but these are missing for a Standard invoice: ${buyerMissing.join(", ")}. Until filled in, it will be issued as Simplified.`} />
            )}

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

            <Button className="w-full" disabled={busy || sellerMissing.length > 0} onClick={issue}>
              {busy ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <ShieldCheck className="mr-1 h-4 w-4" />} Issue invoice
            </Button>
            <p className="text-xs text-muted-foreground">After issuing, the invoice gets a permanent number and can't be changed. Sending to ZATCA will be added once your business is registered on FATOORA.</p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Warn({ text }: { text: string }) {
  return <div className="flex gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs"><AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />{text}</div>;
}
