// Price Compare — Add Another Company Price / Edit Company Price for an open product.
// One company, one or more invoices: each invoice (number, date, price, memo) is saved as its own price
// record, so every invoice stays in the company's history.
import { uploadMemo, useMemoUrl } from "@/lib/price-compare/memos";
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CompanyCombo } from "@/components/company/company-combo";
import { SupplierFormDialog } from "@/components/purchase-tax/supplier-form";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { toast } from "sonner";
import { handleEntryRuleError } from "@/lib/entry-rules";
import { Camera, FileText, Loader2, Plus, Trash2, X } from "lucide-react";
import {
  changedFields, saveProductPrices, listSuppliers, type PCRecord,
} from "@/lib/price-compare/queries";
import { useAuth } from "@/hooks/use-auth";
import { riyadhToday } from "@/lib/riyadh-time";
import { ConvHint } from "./unit-chips";
import type { PUnit } from "@/lib/price-compare/queries";
import { clearDraft, draftKey, readDraft, snapshot, writeDraft, type ProductDraft } from "@/lib/price-compare/product-draft";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  productId: string;
  record?: PCRecord | null;
  onSaved: () => void;
  /** Pieces in one carton of this product (for the "= x per piece" hint). */
  pcs?: number | null;
  /** The product's price unit (set once in the product form) — used for new prices. */
  unit?: PUnit;
};

type Invoice = {
  key: string;
  /** Set for the invoice that is being edited (the existing record). */
  record_id: string | null;
  invoice_no: string;
  date: string;
  price: string;
  memo: string | null;
  mime: string | null;
};
type Form = { company: string; unit: PUnit; invoices: Invoice[] };

const isPdfUrl = (u: string | null, mime: string | null) => !!u && (mime === "application/pdf" || /\.pdf(\?|$)/i.test(u));
const newInvoice = (date: string, rid: string | null = null): Invoice => ({
  key: crypto.randomUUID(), record_id: rid, invoice_no: "", date, price: "", memo: null, mime: null,
});

export function RecordFormDialog({ open, onOpenChange, productId, record, onSaved, pcs, unit = "ctn" }: Props) {
  const [form, setForm] = useState<Form>({ company: "", unit, invoices: [newInvoice(riyadhToday())] });
  const [addCo, setAddCo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const { user } = useAuth();
  const request = useRef("");
  const suppliersQ = useQuery({ queryKey: ["price-compare-suppliers", user?.id], queryFn: listSuppliers, enabled: open, staleTime: 60_000 });

  // Unsaved-draft protection (same rules as Add Product): autosave to this phone, ask before closing with changes.
  const baseline = useRef("");
  const promptRef = useRef(false);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [unsavedOpen, setUnsavedOpen] = useState(false);
  const key = draftKey(user?.id ?? "anon", `${productId}:rec:${record?.id ?? "new"}`);

  /** The form before any typing: the saved price when editing, empty when adding. */
  const initialForm = (): Form => record
    ? {
      company: record.supplier_name ?? "", unit: record.price_unit ?? "ctn",
      invoices: [{ key: crypto.randomUUID(), record_id: record.id, invoice_no: record.invoice_no ?? "", date: record.record_date, price: record.purchase_price ? String(record.purchase_price) : "", memo: record.image_url, mime: null }],
    }
    : { company: "", unit, invoices: [newInvoice(riyadhToday())] };

  useEffect(() => {
    if (!open) return;
    request.current = crypto.randomUUID();
    const init = initialForm();
    setForm(init);
    baseline.current = snapshot(init, []);
    const d = readDraft(key);
    if (d && hasDraftContent(d.form as Form)) { promptRef.current = true; setDraft(d); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, unit]);

  useEffect(() => {
    if (!open || promptRef.current) return;
    const t = setTimeout(() => {
      if (promptRef.current) return;
      if (snapshot(form, []) === baseline.current) { clearDraft(key); return; }
      writeDraft(key, { form: stripForDraft(form), blocks: [] });
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, open, key]);

  const isDirty = () => snapshot(form, []) !== baseline.current;
  function requestClose() {
    if (saving || uploadingKey) return;
    if (isDirty()) { setUnsavedOpen(true); return; }
    onOpenChange(false);
  }

  const setCompany = (v: string) => setForm((f) => ({ ...f, company: v }));
  const patchInvoice = (k: string, patch: Partial<Invoice>) =>
    setForm((f) => ({ ...f, invoices: f.invoices.map((i) => (i.key === k ? { ...i, ...patch } : i)) }));
  const addInvoice = () => setForm((f) => ({ ...f, invoices: [...f.invoices, newInvoice(riyadhToday())] }));
  const removeInvoice = (k: string) => setForm((f) => ({ ...f, invoices: f.invoices.filter((i) => i.key !== k) }));

  async function onFile(k: string, f: File | null) {
    if (!f) return;
    setUploadingKey(k);
    try {
      const url = await uploadMemo(f);
      patchInvoice(k, { memo: url, mime: f.type || null });
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed");
    } finally { setUploadingKey(null); }
  }

  async function submit() {
    if (!form.company.trim()) { toast.error("Company name is required"); return; }
    if (saving || uploadingKey) return;
    for (const [n, inv] of form.invoices.entries()) {
      const label = form.invoices.length > 1 ? ` (invoice ${n + 1})` : "";
      if (!Number.isFinite(Number(inv.price)) || !(Number(inv.price) > 0)) { toast.error(`Purchase price is required${label}`); return; }
      if (!inv.date) { toast.error(`Invoice date is required${label}`); return; }
    }
    setSaving(true);
    try {
      const changes = form.invoices.map((inv) => {
        const values = {
          record_date: inv.date, supplier_name: form.company.trim(),
          purchase_price: Number(inv.price), image_url: inv.memo || null, invoice_no: inv.invoice_no.trim() || null,
        };
        if (inv.record_id && record) return { id: inv.record_id, ...changedFields(record, values) };
        return { ...values, price_unit: form.unit };
      });
      await saveProductPrices(request.current, productId, {}, changes);
      clearDraft(key);
      onSaved();
      onOpenChange(false);
      toast.success(record ? "Company price updated" : form.invoices.length > 1 ? `${form.invoices.length} invoices added` : "Company price added");
    } catch (e: any) {
      if (!handleEntryRuleError(e)) toast.error(e?.message ?? "Failed to save");
    } finally { setSaving(false); }
  }

  return (
    <>
      <Dialog open={open} onOpenChange={v => { if (!v) requestClose(); else onOpenChange(v); }}>
        <DialogContent className="max-w-md max-h-[92dvh] overflow-y-auto" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader>
            <DialogTitle>{record ? "Edit Company Price" : "Add Another Company Price"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Company Name *</Label>
              <CompanyCombo value={form.company} onChange={setCompany} extra={suppliersQ.data ?? []} onAddNew={() => setAddCo(true)} />
              {addCo && <SupplierFormDialog value="new" onClose={() => setAddCo(false)} onSaved={(n) => setCompany(n)} />}
            </div>

            {form.invoices.map((inv, n) => (
              <InvoiceBlock
                key={inv.key}
                n={n}
                total={form.invoices.length}
                inv={inv}
                unit={form.unit}
                pcs={pcs ?? null}
                uploading={uploadingKey === inv.key}
                canRemove={!inv.record_id && form.invoices.length > 1}
                onPatch={(patch) => patchInvoice(inv.key, patch)}
                onFile={(f) => void onFile(inv.key, f)}
                onRemove={() => removeInvoice(inv.key)}
              />
            ))}

            <Button type="button" variant="outline" className="w-full h-11 rounded-xl gap-1.5" onClick={addInvoice}>
              <Plus className="h-4 w-4" /> Add another invoice for this company
            </Button>
            <p className="text-[11px] text-muted-foreground">Each invoice is saved as its own price in the company history.</p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={requestClose} disabled={saving || !!uploadingKey}>Cancel</Button>
            <Button onClick={submit} disabled={saving || !!uploadingKey}>
              {saving ? "Saving…" : record ? "Update" : form.invoices.length > 1 ? `Save ${form.invoices.length} invoices` : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Sheet open={!!draft} onOpenChange={(o) => { if (!o) { promptRef.current = false; setDraft(null); } }}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader><SheetTitle>Unfinished price</SheetTitle></SheetHeader>
          <div className="mt-4 grid gap-2">
            <Button className="h-12 rounded-xl" onClick={() => {
              if (draft) setForm(draft.form as Form);
              promptRef.current = false; setDraft(null);
            }}>Resume Previous Draft</Button>
            <Button variant="outline" className="h-12 rounded-xl" onClick={() => {
              clearDraft(key); promptRef.current = false; setDraft(null);
              // Editing: back to the saved price (an empty form would add a new price instead of changing this one).
              const init = initialForm();
              setForm(init); baseline.current = snapshot(init, []);
            }}>Start New</Button>
            <Button variant="outline" className="h-12 rounded-xl text-destructive" onClick={() => {
              clearDraft(key); promptRef.current = false; setDraft(null); onOpenChange(false);
            }}>Discard Draft</Button>
          </div>
        </SheetContent>
      </Sheet>

      <Sheet open={unsavedOpen} onOpenChange={setUnsavedOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader><SheetTitle>Unsaved Changes</SheetTitle></SheetHeader>
          <div className="mt-4 grid gap-2">
            <Button className="h-12 rounded-xl" onClick={() => setUnsavedOpen(false)}>Continue Editing</Button>
            <Button variant="outline" className="h-12 rounded-xl" onClick={() => {
              writeDraft(key, { form: stripForDraft(form), blocks: [] }); setUnsavedOpen(false); onOpenChange(false); toast.success("Draft saved");
            }}>Save Draft & Close</Button>
            <Button variant="outline" className="h-12 rounded-xl text-destructive" onClick={() => {
              clearDraft(key); setUnsavedOpen(false); onOpenChange(false);
            }}>Discard Changes</Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}

function InvoiceBlock({ n, total, inv, unit, pcs, uploading, canRemove, onPatch, onFile, onRemove }: {
  n: number; total: number; inv: Invoice; unit: PUnit; pcs: number | null; uploading: boolean; canRemove: boolean;
  onPatch: (p: Partial<Invoice>) => void; onFile: (f: File | null) => void; onRemove: () => void;
}) {
  const memoUrl = useMemoUrl(inv.memo);
  const pdf = isPdfUrl(inv.memo, inv.mime);
  return (
    <div className="rounded-2xl border p-3 space-y-3">
      {total > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold">Invoice {n + 1}</span>
          {canRemove && (
            <button type="button" onClick={onRemove} aria-label="Remove invoice" className="h-8 px-2 grid grid-flow-col items-center gap-1 rounded-lg text-xs text-destructive">
              <Trash2 className="h-3.5 w-3.5" /> Remove
            </button>
          )}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Invoice No.</Label>
          <Input value={inv.invoice_no} onChange={(e) => onPatch({ invoice_no: e.target.value })} placeholder="e.g. 378071" className="h-11 rounded-xl" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-medium">Invoice Date *</Label>
          <Input type="date" value={inv.date} onChange={(e) => onPatch({ date: e.target.value })} className="h-11 rounded-xl" />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs font-medium">Purchase Price * <span className="text-muted-foreground">/ {unit === "pc" ? "piece" : "carton"}</span></Label>
        <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00" value={inv.price} onChange={(e) => onPatch({ price: e.target.value })} className="h-11 rounded-xl" />
        <ConvHint price={Number(inv.price)} unit={unit} pcs={pcs} />
      </div>
      <div className="space-y-1.5">
        <Label className="text-xs font-medium">Memo (Image or PDF)</Label>
        {inv.memo ? (
          <div className="flex items-center gap-3 rounded-xl border bg-background p-2.5">
            {pdf ? (
              <div className="flex-1 flex items-center gap-2 min-w-0">
                <div className="h-12 w-12 rounded-lg bg-muted grid place-items-center shrink-0">
                  <FileText className="h-5 w-5 text-muted-foreground" />
                </div>
                <a href={memoUrl} target="_blank" rel="noreferrer" className="text-xs text-primary truncate hover:underline">View PDF</a>
              </div>
            ) : (
              <>
                <a href={memoUrl} target="_blank" rel="noreferrer" className="shrink-0">
                  <img src={memoUrl} alt="" className="h-14 w-14 rounded-lg object-cover border" />
                </a>
                <div className="text-xs text-muted-foreground flex-1">Attached</div>
              </>
            )}
            <Button type="button" size="icon" variant="ghost" onClick={() => onPatch({ memo: null, mime: null })} className="h-8 w-8 rounded-lg">
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : (
          <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed h-20 cursor-pointer bg-muted/40 hover:bg-accent/40 hover:border-primary/40 transition">
            {uploading
              ? (<><Loader2 className="h-4 w-4 animate-spin" /><span className="text-xs">Uploading…</span></>)
              : (<><Camera className="h-4 w-4 text-muted-foreground" /><span className="text-xs font-medium">Attach image or PDF</span></>)}
            <input type="file" accept="image/*,application/pdf" className="hidden"
              onChange={(e) => { onFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
          </label>
        )}
      </div>
    </div>
  );
}

/** Draft copies never keep big data: a pasted data-URL is dropped. */
function stripForDraft(f: Form): unknown {
  return { ...f, invoices: f.invoices.map((i) => ({ ...i, memo: i.memo && i.memo.startsWith("data:") ? null : i.memo })) };
}
function hasDraftContent(f: Form): boolean {
  return !!f && (!!f.company?.trim() || f.invoices.some((i) => String(i.price ?? "").trim() || String(i.invoice_no ?? "").trim()));
}
