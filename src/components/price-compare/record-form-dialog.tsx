import { uploadMemo, useMemoUrl } from "@/lib/price-compare/memos";
// Price Compare — Add Another Company Price / Edit Company Price for an open product.
// Same fields as the "Add Another Company" card in the product form: Company, Purchase Price, Memo Date, Memo.
import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CompanyCombo } from "@/components/company/company-combo";
import { SupplierFormDialog } from "@/components/purchase-tax/supplier-form";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { handleEntryRuleError } from "@/lib/entry-rules";
import { Camera, FileText, Loader2, X } from "lucide-react";

import {
  changedFields, saveProductPrices, listSuppliers, type PCRecord,
} from "@/lib/price-compare/queries";
import { useAuth } from "@/hooks/use-auth";
import { riyadhToday } from "@/lib/riyadh-time";
import { ConvHint } from "./unit-chips";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { clearDraft, draftKey, readDraft, snapshot, writeDraft, type ProductDraft } from "@/lib/price-compare/product-draft";
import type { PUnit } from "@/lib/price-compare/queries";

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

type Form = { company: string; price: string; unit: PUnit; date: string; memo: string | null; mime: string | null };

const isPdfUrl = (u: string | null, mime: string | null) => !!u && (mime === "application/pdf" || /\.pdf(\?|$)/i.test(u));

export function RecordFormDialog({ open, onOpenChange, productId, record, onSaved, pcs, unit = "ctn" }: Props) {
  const [form, setForm] = useState<Form>({ company: "", price: "", unit: "ctn", date: riyadhToday(), memo: null, mime: null });
  const [addCo, setAddCo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const { user } = useAuth();
  const request = useRef("");
  // Unsaved-draft protection (same rules as Add Product): autosave to this phone, ask before closing with changes.
  const baseline = useRef("");
  const promptRef = useRef(false);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [unsavedOpen, setUnsavedOpen] = useState(false);
  const key = draftKey(user?.id ?? "anon", `${productId}:rec:${record?.id ?? "new"}`);
  const suppliersQ = useQuery({ queryKey: ["price-compare-suppliers", user?.id], queryFn: listSuppliers, enabled: open, staleTime: 60_000 });

  useEffect(() => {
    if (!open) return;
    request.current = crypto.randomUUID();
    const init: Form = record
      ? { company: record.supplier_name ?? "", price: record.purchase_price ? String(record.purchase_price) : "", unit: record.price_unit ?? "ctn", date: record.record_date, memo: record.image_url, mime: null }
      : { company: "", price: "", unit, date: riyadhToday(), memo: null, mime: null };
    setForm(init);
    baseline.current = snapshot(init, []);
    const d = readDraft(key);
    if (d && ((d.form as Form)?.company || (d.form as Form)?.price)) { promptRef.current = true; setDraft(d); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, unit]);

  useEffect(() => {
    if (!open || promptRef.current) return;
    const t = setTimeout(() => {
      if (promptRef.current) return;
      if (snapshot(form, []) === baseline.current) { clearDraft(key); return; }
      writeDraft(key, { form: { ...form, memo: form.memo && form.memo.startsWith("data:") ? null : form.memo }, blocks: [] });
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, open, key]);

  const isDirty = () => snapshot(form, []) !== baseline.current;
  function requestClose() {
    if (saving || uploading) return;
    if (isDirty()) { setUnsavedOpen(true); return; }
    onOpenChange(false);
  }

  const set = (patch: Partial<Form>) => setForm((f) => ({ ...f, ...patch }));

  async function onFile(f: File | null) {
    if (!f) return;
    setUploading(true);
    try {
      const url = await uploadMemo(f);
      set({ memo: url, mime: f.type || null });
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed");
    } finally { setUploading(false); }
  }

  async function submit() {
    if (!form.company.trim()) { toast.error("Company name is required"); return; }
    if (saving || uploading) return;
    if (!Number.isFinite(Number(form.price)) || !(Number(form.price) > 0)) { toast.error("Purchase price is required"); return; }
    if (!form.date) { toast.error("Invoice date is required"); return; }
    setSaving(true);
    try {
      const values = {
        record_date: form.date, supplier_name: form.company.trim(),
        purchase_price: Number(form.price), image_url: form.memo || null,
      };
      const change = record
        ? { id: record.id, ...changedFields(record, values) }
        : { ...values, price_unit: form.unit };
      await saveProductPrices(request.current, productId, {}, [change]);
      clearDraft(key);
      onSaved();
      onOpenChange(false);
      toast.success(record ? "Company price updated" : "Company price added");
    } catch (e: any) {
      if (!handleEntryRuleError(e)) toast.error(e?.message ?? "Failed to save");
    } finally { setSaving(false); }
  }

  const memoUrl = useMemoUrl(form.memo);
  const pdf = isPdfUrl(form.memo, form.mime);

  return (
    <>
    <Dialog open={open} onOpenChange={v => { if (!v) requestClose(); else onOpenChange(v); }}>
      <DialogContent className="max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>{record ? "Edit Company Price" : "Add Another Company Price"}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Company Name *</Label>
            <CompanyCombo value={form.company} onChange={(v) => set({ company: v })} extra={suppliersQ.data ?? []} onAddNew={() => setAddCo(true)} />
            {addCo && <SupplierFormDialog value="new" onClose={() => setAddCo(false)} onSaved={(n) => set({ company: n })} />}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Purchase Price * <span className="text-muted-foreground">/ {form.unit === "pc" ? "piece" : "carton"}</span></Label>
              <Input type="number" inputMode="decimal" step="0.01" placeholder="0.00"
                value={form.price} onChange={(e) => set({ price: e.target.value })}
                className="h-11 rounded-xl" />
              <ConvHint price={Number(form.price)} unit={form.unit} pcs={pcs} />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium">Invoice Date *</Label>
              <Input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} className="h-11 rounded-xl" />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label className="text-xs font-medium">Memo (Image or PDF)</Label>
            {form.memo ? (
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
                <Button type="button" size="icon" variant="ghost" onClick={() => set({ memo: null, mime: null })} className="h-8 w-8 rounded-lg">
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
        <DialogFooter>
          <Button variant="outline" onClick={requestClose} disabled={saving || uploading}>Cancel</Button>
          <Button onClick={submit} disabled={saving || uploading}>
            {saving ? "Saving…" : record ? "Update" : "Save"}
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
              const init: Form = { company: "", price: "", unit, date: riyadhToday(), memo: null, mime: null };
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
              writeDraft(key, { form, blocks: [] }); setUnsavedOpen(false); onOpenChange(false); toast.success("Draft saved");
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
