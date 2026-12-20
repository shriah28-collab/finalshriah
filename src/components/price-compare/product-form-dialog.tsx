import { uploadMemo, useMemoUrl } from "@/lib/price-compare/memos";
// Price Compare — Premium Add/Edit Product with repeatable Purchase blocks.
// UI-only redesign. No changes to DB structure or business logic.
import { thumbUrl, thumbFallback } from "@/lib/thumb";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverAnchor } from "@/components/ui/popover";
import { CompanyCombo } from "@/components/company/company-combo";
import { SupplierFormDialog } from "@/components/purchase-tax/supplier-form";
import { toast } from "sonner";
import { handleEntryRuleError } from "@/lib/entry-rules";
import {
  Camera, X, ScanLine, Plus, Trash2, FileText, Package, Building2,
  ChevronDown, ChevronUp, ImagePlus, Search, Loader2, Sparkles, Upload, Paperclip,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useAuth } from "@/hooks/use-auth";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { clearDraft, draftKey, hasContent, readDraft, snapshot, writeDraft, type ProductDraft } from "@/lib/price-compare/product-draft";
import { uploadProductImage, cleanProductImage, rotateImageUrl } from "@/lib/image-upload";
import {
  saveProductPrices, changedFields, type PriceChange, loadRecords,
  searchProducts, listSuppliers, getProductById,
  type PCProduct, type PCProductInput, type PCRecord,
} from "@/lib/price-compare/queries";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { FindProductImageDialog, autoFindProductImage, imageCacheKey } from "@/components/find-product-image-dialog";
import { useServerFn } from "@tanstack/react-start";
import { searchProductImages, saveRemoteProductImage } from "@/lib/find-product-image.functions";
import { UnitChips, ConvHint } from "./unit-chips";
import { usePricePermissions } from "@/lib/price-compare/permissions";
import { resetSearchIndex } from "@/lib/price-compare/smart-search";
import { riyadhToday } from "@/lib/riyadh-time";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  product?: PCProduct | null;
  onSaved: (p: PCProduct) => void;
  /** Shown as a red button at the bottom when editing (only pass when the user may delete). */
  onDelete?: () => void;
  /** Prefill for a new product (e.g. the text typed in the search bar). */
  initialName?: string;
};

type PurchaseBlock = {
  key: string;
  id: string | null;
  company_name: string;
  purchase_price: string;
  price_unit: "ctn" | "pc";
  memo_date: string;
  memo_url: string | null;
  memo_mime: string | null;
  collapsed?: boolean;
  _deleted?: boolean;
};

function todayIso() { return riyadhToday(); }
function uid() { return Math.random().toString(36).slice(2, 10); }

const EMPTY_PRODUCT: PCProductInput = {
  name: "", barcode: null, category: null, brand: null, unit: null,
  notes: null, image_url: null, sale_price: null, pcs_per_ctn: null, sale_price_unit: "ctn", ar_reading: null,
};

/** Draft copies never keep big data: a picture still being uploaded or a pasted data-URL is dropped. */
function stripForDraft(f: PCProductInput): unknown {
  return { ...f, image_url: f.image_url && !String(f.image_url).startsWith("data:") ? f.image_url : null };
}
function stripBlocksForDraft(bs: PurchaseBlock[]): unknown[] {
  return bs.map((b) => ({ ...b, memo_url: b.memo_url && (b.memo_url === "__uploading__" || b.memo_url.startsWith("data:")) ? null : b.memo_url }));
}

function newBlock(): PurchaseBlock {
  return {
    key: uid(), id: null,
    company_name: "", purchase_price: "", price_unit: "ctn",
    memo_date: todayIso(), memo_url: null, memo_mime: null,
    collapsed: false,
  };
}

function recordToBlock(r: PCRecord): PurchaseBlock {
  return {
    key: uid(), id: r.id,
    company_name: r.supplier_name ?? "",
    purchase_price: r.purchase_price ? String(r.purchase_price) : "",
    price_unit: r.price_unit ?? "ctn",
    memo_date: r.record_date,
    memo_url: r.image_url,
    memo_mime: r.image_url && /\.pdf(\?|$)/i.test(r.image_url) ? "application/pdf" : null,
    collapsed: true,
  };
}

export function ProductFormDialog({ open, onOpenChange, product, onSaved, onDelete, initialName }: Props) {
  const { canCreate, canEdit, canDel } = usePricePermissions();
  const { user } = useAuth();
  const uid = user?.id ?? "anon";
  // Unsaved-draft protection: the form is saved to this phone as you type; closing with changes asks first.
  const baseline = useRef("");
  const promptRef = useRef(false);
  const [draftPrompt, setDraftPrompt] = useState<ProductDraft | null>(null);
  const [unsavedOpen, setUnsavedOpen] = useState(false);
  const original = useRef<PCProduct | null>(null);
  const existing = useRef(new Map<string, PCRecord>());
  const generation = useRef(0);
  const request = useRef("");
  const [loading, setLoading] = useState(false);
  const busy = useRef(false);
  const [form, setForm] = useState<PCProductInput>(EMPTY_PRODUCT);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<PurchaseBlock[]>([newBlock()]);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const galleryRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);

  // Autocomplete: product name
  const [nameFocused, setNameFocused] = useState(false);
  const debouncedName = useDebouncedValue(form.name, 180);
  const [nameOptions, setNameOptions] = useState<PCProduct[]>([]);
  const [nameLoading, setNameLoading] = useState(false);

  // Autocomplete: suppliers list (loaded once when dialog opens)
  const [suppliers, setSuppliers] = useState<string[]>([]);
  const [addCoFor, setAddCoFor] = useState<string | null>(null);

  async function loadExisting(p: PCProduct, refresh = false) {
    const token = ++generation.current;
    setLoading(true);
    try {
      const full = await getProductById(p.id);
      if (!full) throw new Error("Product no longer available");
      const rows = await loadRecords(full.id, { from: null, to: null, supplier: null });
      if (token !== generation.current) return;
      original.current = full;
      existing.current = new Map(rows.map(r => [r.id, r]));
      setEditingId(full.id);
      setForm(full);
      const nextBlocks = rows.length ? rows.map(recordToBlock) : [newBlock()];
      setBlocks(nextBlocks);
      baseline.current = snapshot(full, nextBlocks as unknown as Record<string, unknown>[]);
      const d = readDraft(draftKey(uid, full.id));
      if (d && hasContent(d)) { promptRef.current = true; setDraftPrompt(d); }
      if (refresh) toast.success("Loaded existing product");
    } catch {
      if (token !== generation.current) return;
      toast.error("Could not load the product and its prices. Please retry.");
      onOpenChange(false);
    } finally {
      if (token === generation.current) setLoading(false);
    }
  }

  useEffect(() => {
    if (!open) return;
    request.current = crypto.randomUUID();
    original.current = null;
    existing.current.clear();
    setLoading(false);
    setEditingId(null);
    setBlocks([]);
    if (product) {
      void loadExisting(product);
    } else {
      const t = (initialName ?? "").trim();
      const isCode = /^\d{6,}$/.test(t);
      const init = { ...EMPTY_PRODUCT, name: isCode ? "" : t, barcode: isCode ? t : EMPTY_PRODUCT.barcode };
      setForm(init);
      setBlocks([newBlock()]);
      baseline.current = snapshot(init, [newBlock()] as unknown as Record<string, unknown>[]);
      const d = readDraft(draftKey(uid, null));
      if (d && hasContent(d)) { promptRef.current = true; setDraftPrompt(d); }
    }
    void listSuppliers().then(setSuppliers).catch(() => setSuppliers([]));
    return () => { generation.current++; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product]);

  // Search products as user types name (only when not already editing a loaded product)
  useEffect(() => {
    if (!open) return;
    const q = (debouncedName ?? "").trim();
    if (!canEdit || editingId || !nameFocused || q.length < 1) { setNameLoading(false); setNameOptions([]); return; }
    let cancelled = false;
    setNameLoading(true);
    searchProducts({ q, limit: 8 })
      .then((rows) => { if (!cancelled) setNameOptions(rows); })
      .catch(() => { if (!cancelled) setNameOptions([]); })
      .finally(() => { if (!cancelled) setNameLoading(false); });
    return () => { cancelled = true; };
  }, [debouncedName, nameFocused, open, canEdit, editingId]);

  function setField<K extends keyof PCProductInput>(k: K, v: PCProductInput[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }
  function updateBlock(key: string, patch: Partial<PurchaseBlock>) {
    setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  }
  function removeBlock(key: string) {
    setBlocks((bs) => {
      const target = bs.find((b) => b.key === key);
      if (!target) return bs;
      if (target.id) return bs.map((b) => (b.key === key ? { ...b, _deleted: true } : b));
      return bs.filter((b) => b.key !== key);
    });
  }
  function addBlock() {
    setBlocks((bs) => [...bs.map((b) => ({ ...b, collapsed: true })), newBlock()]);
  }
  function toggleCollapse(key: string) {
    setBlocks((bs) => bs.map((b) => (b.key === key ? { ...b, collapsed: !b.collapsed } : b)));
  }

  async function pickExistingProduct(p: PCProduct) {
    setNameFocused(false);
    setNameOptions([]);
    if (canEdit) await loadExisting(p, true);
  }

  const [cleaning, setCleaning] = useState(false);
  const [zoomImg, setZoomImg] = useState<string | null>(null);
  const searchImgFn = useServerFn(searchProductImages);
  const saveImgFn = useServerFn(saveRemoteProductImage);
  const [finding, setFinding] = useState(false);
  const childClosedAt = useRef(0);
  const autoKeyRef = useRef("");
  /** 1st tap: find + attach the best picture in the background. Same name again → show the earlier pictures. */
  async function onFindImage() {
    if (!form.name.trim()) { toast.error("Enter Product Name first"); return; }
    const key = imageCacheKey(form.name, form.brand, form.barcode);
    // already tried for this name, or the product already has a picture → show the choices instead of replacing it
    if (autoKeyRef.current === key || (form.image_url && !autoKeyRef.current)) { setFindOpen(true); return; }
    setFinding(true);
    try {
      const url = await autoFindProductImage({ search: searchImgFn, save: saveImgFn }, { name: form.name, brand: form.brand, barcode: form.barcode });
      autoKeyRef.current = key;
      if (url) { setField("image_url", url); setPhotoAlt(null); toast.success("Picture added — tap Find image again for others"); }
      else { toast.message("No good picture found — pick one"); setFindOpen(true); }
    } catch (e: any) { toast.error(e?.message ?? "Image search failed"); }
    finally { setFinding(false); }
  }
  const [photoAlt, setPhotoAlt] = useState<{ clean: string; original: string; showing: "clean" | "original" } | null>(null);
  useEffect(() => { if (!open) { setPhotoAlt(null); autoKeyRef.current = ""; } }, [open]);
  async function onImageFile(file: File | null) {
    if (!file) return;
    setUploadingImage(true);
    setPhotoAlt(null);
    try {
      const url = await uploadProductImage(file);
      setField("image_url", url);
      // AI: remove the background → white square. The original stays one tap away.
      setCleaning(true);
      try {
        const clean = await cleanProductImage(url);
        setField("image_url", clean);
        setPhotoAlt({ clean, original: url, showing: "clean" });
      } catch {
        toast.message("Kept the original photo (background could not be removed)");
      } finally { setCleaning(false); }
    } catch (e: any) { toast.error(e?.message ?? "Upload failed"); }
    finally { setUploadingImage(false); }
  }

  async function onMemoFile(key: string, file: File | null) {
    if (!file) return;
    const previous = blocks.find(b => b.key === key);
    updateBlock(key, { memo_url: "__uploading__" });
    try {
      const url = await uploadMemo(file);
      updateBlock(key, { memo_url: url, memo_mime: file.type || null });
    } catch (e: any) {
      toast.error(e?.message ?? "Upload failed");
      updateBlock(key, { memo_url: previous?.memo_url ?? null, memo_mime: previous?.memo_mime ?? null });
    }
  }

  async function submit() {
    const name = form.name.trim();
    if (!name) { toast.error("Product name is required"); return; }

    if (busy.current || loading || uploadingImage || cleaning || memoPending) return;
    if (editingId ? !canEdit : !canCreate) return;
    if (form.pcs_per_ctn != null && String(form.pcs_per_ctn) && (!Number.isInteger(Number(form.pcs_per_ctn)) || Number(form.pcs_per_ctn) < 1)) {
      toast.error("Pieces per carton must be a positive whole number"); return;
    }
    if (!Number.isFinite(Number(form.sale_price ?? 0)) || Number(form.sale_price) < 0) {
      toast.error("Invalid sale price"); return;
    }
    const changes: PriceChange[] = [];
    for (const b of blocks) {
      if (b._deleted) {
        if (!canDel) return;
        if (b.id) changes.push({ id: b.id, action: "delete" });
        continue;
      }
      if (!b.id && !b.company_name.trim() && !b.purchase_price && !b.memo_url) continue;
      const old = b.id ? existing.current.get(b.id) : undefined;
      const values = {
        record_date: b.memo_date, supplier_name: b.company_name.trim() || null,
        purchase_price: Number(b.purchase_price), image_url: b.memo_url,
      };
      const patch = changedFields(old ?? {}, values);
      if (old && !Object.keys(patch).length) continue;
      if (!values.supplier_name && !old?.market_name) { toast.error("Company name is required for each purchase"); return; }
      if (!Number.isFinite(values.purchase_price) || values.purchase_price <= 0) { toast.error("Purchase price is required for each purchase"); return; }
      if (!b.memo_date) { toast.error("Invoice date is required for each purchase"); return; }
      if (old) changes.push({ id: old.id, ...patch });
      else if (canCreate) changes.push({ ...values, price_unit: form.sale_price_unit ?? "ctn" });
      else { toast.error("Adding prices is not allowed"); return; }
    }
    busy.current = true;
    setSaving(true);
    try {
      const payload: PCProductInput = {
        name,
        barcode: form.barcode?.toString().trim() || null,
        category: form.category,
        brand: form.brand,
        unit: form.unit,
        notes: form.notes,
        image_url: form.image_url || null,
        sale_price: form.sale_price != null && String(form.sale_price) !== ""
          ? Number(form.sale_price) : null,
        sale_price_unit: form.sale_price_unit ?? "ctn",
        pcs_per_ctn: Number(form.pcs_per_ctn) > 0 ? Math.round(Number(form.pcs_per_ctn)) : null,
        ar_reading: form.ar_reading?.trim() || null,
      };
      const patch = original.current ? changedFields<PCProductInput>(original.current, payload) : payload;
      const saved = await saveProductPrices(request.current, editingId, patch, changes);
      resetSearchIndex();
      clearDraft(draftKey(uid, editingId));
      onSaved(saved);
      onOpenChange(false);
      toast.success(editingId ? "Product updated" : "Product added");
    } catch (e: any) {
      if (!handleEntryRuleError(e)) toast.error(e?.message ?? "Failed to save");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const visibleBlocks = blocks.filter((b) => !b._deleted);

  // Autosave the draft after the user stops typing (no database request). Never clears a draft by itself.
  useEffect(() => {
    if (!open || loading || promptRef.current || !baseline.current) return;
    const t = setTimeout(() => {
      if (promptRef.current) return;
      const key = draftKey(uid, editingId);
      if (snapshot(form, blocks as unknown as Record<string, unknown>[]) === baseline.current) { clearDraft(key); return; }
      writeDraft(key, { form: stripForDraft(form), blocks: stripBlocksForDraft(blocks) });
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form, blocks, open, loading, editingId, uid]);

  function requestClose() {
    if (saving || memoPending || uploadingImage || cleaning || childOpen) return;
    if (snapshot(form, blocks as unknown as Record<string, unknown>[]) !== baseline.current) { setUnsavedOpen(true); return; }
    onOpenChange(false);
  }

  const memoPending = visibleBlocks.some(b => b.memo_url === "__uploading__");
  const childOpen = findOpen || scanOpen || !!addCoFor || !!zoomImg;
  const wasChild = useRef(false);
  useEffect(() => { if (wasChild.current && !childOpen) childClosedAt.current = Date.now(); wasChild.current = childOpen; }, [childOpen]);

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => {
        // A popup on top (Find image, scanner, add company) or one that just closed must not close this form too
        // (phone taps / Back / swipe on the small popup used to fall through to the form).
        if (!v && (saving || memoPending || uploadingImage || cleaning || childOpen || Date.now() - childClosedAt.current < 700)) return;
        if (!v) { requestClose(); return; }
        onOpenChange(v);
      }}>
        <DialogContent className="max-w-lg h-[100dvh] sm:h-auto sm:max-h-[92dvh] flex flex-col p-0 gap-0 overflow-hidden" onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => { if (childOpen || Date.now() - childClosedAt.current < 700) e.preventDefault(); }}
          onEscapeKeyDown={(e) => { if (childOpen || Date.now() - childClosedAt.current < 700) e.preventDefault(); }}>
          <DialogHeader className="px-5 pt-4 pb-3">
            <DialogTitle className="text-lg font-semibold tracking-tight">
              {loading ? "Loading product…" : editingId ? "Edit Product" : "Add Product"}
            </DialogTitle>
          </DialogHeader>

          <div inert={loading || saving} aria-busy={loading || saving} className="flex-1 overflow-y-auto px-4 pb-4 pt-1 space-y-4" hidden={loading}>
            {/* Product */}
            <section className="space-y-3">
              <div className="flex items-start gap-3">
                <div className="relative h-[78px] w-[78px] shrink-0">
                  {form.image_url ? (
                    <>
                      <img src={thumbUrl(form.image_url, 240)} onError={thumbFallback(form.image_url)} alt="" onClick={() => setZoomImg(form.image_url)} className="h-full w-full object-cover border bg-white cursor-zoom-in" style={{ borderRadius: 18 }} />
                      {cleaning && (
                        <div className="absolute inset-0 grid place-items-center bg-background/70 text-center text-[10px] font-bold text-primary" style={{ borderRadius: 18 }}>
                          <span className="flex flex-col items-center gap-1"><Sparkles className="h-4 w-4 animate-pulse" />Working…</span>
                        </div>
                      )}
                      <button type="button" onClick={() => setField("image_url", null)} aria-label="Remove image"
                        className="absolute -top-1.5 -right-1.5 h-6 w-6 grid place-items-center rounded-full bg-black/75 text-white shadow">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="h-full w-full grid place-items-center border-2 border-dashed bg-muted/40" style={{ borderRadius: 18 }}>
                      {uploadingImage ? <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /> : <ImagePlus className="h-6 w-6 text-muted-foreground" />}
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Product name *</Label>
                  <Popover open={nameFocused && (nameOptions.length > 0 || nameLoading)}>
                    <PopoverAnchor asChild>
                      <div className="relative">
                        <Search className="h-3.5 w-3.5 text-muted-foreground absolute left-3 top-[15px] pointer-events-none" />
                        <textarea
                          rows={1}
                          value={form.name}
                          ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = `${Math.max(44, el.scrollHeight + 2)}px`; } }}
                          onChange={(e) => { setField("name", e.target.value.replace(/\n/g, " "));  }}
                          onFocus={() => setNameFocused(true)}
                          onBlur={() => setTimeout(() => setNameFocused(false), 150)}
                          placeholder="Search or type new name"
                          className="block w-full resize-none overflow-hidden rounded-xl border border-input bg-transparent text-base leading-snug focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                          style={{ padding: "11px 12px 11px 36px", minHeight: 44, borderRadius: 12 }}
                        />
                        {nameLoading && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground absolute right-3 top-[15px]" />
                        )}
                      </div>
                    </PopoverAnchor>
                    <PopoverContent
                      align="start"
                      onOpenAutoFocus={(e) => e.preventDefault()}
                      className="p-1 w-[var(--radix-popover-trigger-width)] max-h-64 overflow-y-auto"
                    >
                      {nameOptions.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => pickExistingProduct(p)}
                          className="w-full flex items-center gap-2 rounded-md px-2 py-2 text-left hover:bg-accent"
                        >
                          {p.image_url ? (
                            <img src={thumbUrl(p.image_url, 96)} onError={thumbFallback(p.image_url)} alt="" className="h-8 w-8 rounded object-cover border" />
                          ) : (
                            <div className="h-8 w-8 rounded bg-muted grid place-items-center">
                              <Package className="h-3.5 w-3.5 text-muted-foreground" />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <div className="text-sm truncate">{p.name}</div>
                            <div className="text-[11px] text-muted-foreground truncate">
                              {p.barcode ?? p.brand ?? p.category ?? "Existing product"}
                            </div>
                          </div>
                        </button>
                      ))}
                      {!nameLoading && nameOptions.length === 0 && (
                        <div className="px-2 py-3 text-xs text-muted-foreground">No matches</div>
                      )}
                    </PopoverContent>
                  </Popover>
                  <div className="mt-3 space-y-1.5">
                    <Label className="text-xs font-medium text-muted-foreground">Arabic reading (Bangla letters)</Label>
                    <Input
                      value={form.ar_reading ?? ""}
                      onChange={(e) => setField("ar_reading", e.target.value)}
                      placeholder="AI fills this · you can edit"
                      className="h-11 rounded-xl"
                    />
                  </div>
                </div>
              </div>

              {form.image_url && (
                <div className="-mt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                  {photoAlt && <span className="font-bold text-primary">✨ {photoAlt.showing === "clean" ? "Background removed" : "Original photo"}</span>}
                  {photoAlt && (
                    <button type="button" className="rounded-full bg-muted px-2.5 py-1 font-bold" disabled={cleaning}
                      onClick={() => {
                        const next = photoAlt.showing === "clean" ? "original" : "clean";
                        setPhotoAlt({ ...photoAlt, showing: next });
                        setField("image_url", next === "clean" ? photoAlt.clean : photoAlt.original);
                      }}>
                      {photoAlt.showing === "clean" ? "Use original" : "Use cleaned"}
                    </button>
                  )}
                  {!photoAlt && (
                    <button type="button" className="rounded-full bg-primary/10 px-2.5 py-1 font-bold text-primary" disabled={cleaning || uploadingImage}
                      onClick={async () => {
                        const orig = form.image_url!;
                        setCleaning(true);
                        try { const clean = await cleanProductImage(orig); setField("image_url", clean); setPhotoAlt({ clean, original: orig, showing: "clean" }); }
                        catch { toast.error("Background could not be removed"); }
                        finally { setCleaning(false); }
                      }}>
                      ✨ Clean background
                    </button>
                  )}
                  <button type="button" className="rounded-full bg-muted px-2.5 py-1 font-bold" disabled={cleaning || uploadingImage}
                    onClick={async () => {
                      setCleaning(true);
                      try {
                        const url = await rotateImageUrl(form.image_url!);
                        setField("image_url", url);
                        if (photoAlt) setPhotoAlt(photoAlt.showing === "clean" ? { ...photoAlt, clean: url } : { ...photoAlt, original: url });
                      } catch { toast.error("Could not rotate the photo"); }
                      finally { setCleaning(false); }
                    }}>
                    ↻ Rotate
                  </button>
                </div>
              )}
              <input ref={galleryRef} type="file" accept="image/*" className="hidden"
                onChange={(e) => { onImageFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden"
                onChange={(e) => { onImageFile(e.target.files?.[0] ?? null); e.target.value = ""; }} />
              <div className="grid grid-cols-[1fr_1fr_1.25fr] gap-2">
                <Button type="button" variant="outline" disabled={uploadingImage}
                  onClick={() => cameraRef.current?.click()} className="h-10 rounded-xl gap-1.5 px-2 text-[13px] font-bold">
                  <Camera className="h-4 w-4" /> Camera
                </Button>
                <Button type="button" variant="outline" disabled={uploadingImage}
                  onClick={() => galleryRef.current?.click()} className="h-10 rounded-xl gap-1.5 px-2 text-[13px] font-bold">
                  <Upload className="h-4 w-4" /> Gallery
                </Button>
                <Button type="button" variant="outline" disabled={uploadingImage || finding}
                  onClick={() => void onFindImage()}
                  className="h-10 rounded-xl gap-1.5 px-2 text-[13px] font-bold border-primary/50 bg-primary/5 text-primary hover:bg-primary/10">
                  {finding ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />} Find image
                </Button>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Barcode</Label>
                <div className="flex gap-2">
                  <Input
                    value={form.barcode ?? ""}
                    onChange={(e) => setField("barcode", e.target.value)}
                    placeholder="Scan or type"
                    className="h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-primary/40"
                  />
                  <Button type="button" variant="secondary" size="icon" onClick={() => setScanOpen(true)}
                    title="Scan barcode" className="h-11 w-11 rounded-xl shrink-0">
                    <ScanLine className="h-4 w-4" />
                  </Button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Pcs in 1 carton</Label>
                  <Input
                    type="number" inputMode="numeric" step="1" min="1"
                    value={form.pcs_per_ctn ?? ""}
                    onChange={(e) => setField("pcs_per_ctn", e.target.value === "" ? null : Number(e.target.value))}
                    placeholder="e.g. 24"
                    className="h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-primary/40"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">Prices per</Label>
                  <div className="flex h-11 rounded-xl bg-muted p-1">
                    {(["ctn", "pc"] as const).map((u) => (
                      <button key={u} type="button" onClick={() => setField("sale_price_unit", u)}
                        className={cn("flex-1 rounded-[9px] text-[13px] font-bold transition",
                          (form.sale_price_unit ?? "ctn") === u ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}>
                        {u === "ctn" ? "Carton" : "Piece"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Sale price / {(form.sale_price_unit ?? "ctn") === "pc" ? "piece" : "carton"}</Label>
                <Input
                  type="number" inputMode="decimal" step="0.01"
                  value={form.sale_price ?? ""}
                  onChange={(e) => setField("sale_price", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="0.00"
                  className="h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-primary/40"
                />
                <ConvHint price={Number(form.sale_price) || 0} unit={form.sale_price_unit ?? "ctn"} pcs={form.pcs_per_ctn} />
              </div>
            </section>

            {/* Company prices */}
            <section className="space-y-2">
              <div className="flex items-center justify-between px-0.5 pt-1">
                <h3 className="text-sm font-extrabold">Company prices</h3>
                <span className="text-xs font-semibold text-muted-foreground">{visibleBlocks.length}</span>
              </div>

              {visibleBlocks.map((b, idx) => (
                <PurchaseCard
                  key={b.key}
                  block={b}
                  index={idx}
                  canRemove={b.id ? canDel : visibleBlocks.length > 1}
                  suppliers={suppliers}
                  pcs={form.pcs_per_ctn ?? null}
                  unit={b.id ? b.price_unit : (form.sale_price_unit ?? "ctn")}
                  onToggle={() => toggleCollapse(b.key)}
                  onChange={(patch) => updateBlock(b.key, patch)}
                  onRemove={() => removeBlock(b.key)}
                  onAddCompany={() => setAddCoFor(b.key)}
                  onFile={(f) => onMemoFile(b.key, f)}
                />
              ))}

              <button hidden={!canCreate} disabled={!canCreate} type="button" onClick={addBlock}
                className="w-full h-12 rounded-xl border-2 border-dashed border-primary/30 text-primary font-bold text-sm hover:bg-primary/5 flex items-center justify-center gap-1.5">
                <Plus className="h-4 w-4" /> Add another company
              </button>
            </section>

            {editingId && product && editingId === product.id && onDelete && (
              <Button
                type="button"
                variant="outline"
                onClick={onDelete}
                className="w-full h-12 rounded-xl border-destructive/40 text-destructive hover:bg-destructive/5 font-semibold"
              >
                <Trash2 className="h-4 w-4 mr-1.5" /> Delete Product
              </Button>
            )}
          </div>

          <DialogFooter className="p-3 border-t bg-background sm:justify-end gap-2">
            <Button variant="outline" onClick={requestClose} disabled={saving || uploadingImage || cleaning || memoPending} className="rounded-xl">
              Cancel
            </Button>
            <Button onClick={submit} disabled={loading || saving || memoPending || uploadingImage || cleaning} className="rounded-xl min-w-32">
              {saving ? (<><Loader2 className="h-4 w-4 mr-1.5 animate-spin" /> Saving…</>) : (editingId ? "Update Product" : "Save Product")}
            </Button>
          </DialogFooter>
          {zoomImg && (
            <div className="absolute inset-0 z-50 grid place-items-center bg-black/90 p-3" onClick={() => setZoomImg(null)}>
              <button type="button" onClick={() => setZoomImg(null)} aria-label="Close" className="absolute top-3 right-3 h-10 w-10 grid place-items-center rounded-full bg-white/15 text-white"><X className="h-5 w-5" /></button>
              <img src={zoomImg} alt="" className="max-h-full max-w-full rounded-xl bg-white" style={{ touchAction: "pinch-zoom" }} />
            </div>
          )}
        </DialogContent>
      </Dialog>
      {/* Resume an unfinished draft */}
      <Sheet open={!!draftPrompt} onOpenChange={(o) => { if (!o) { promptRef.current = false; setDraftPrompt(null); } }}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader><SheetTitle>Unfinished product</SheetTitle></SheetHeader>
          <p className="mt-1 text-sm text-muted-foreground">You did not finish the last form. Pick one:</p>
          <div className="mt-4 grid gap-2">
            <Button className="h-12 rounded-xl" onClick={() => {
              if (!draftPrompt) return;
              setForm(draftPrompt.form as PCProductInput);
              setBlocks(draftPrompt.blocks as PurchaseBlock[]);
              promptRef.current = false; setDraftPrompt(null);
            }}>Resume Previous Draft</Button>
            <Button variant="outline" className="h-12 rounded-xl" onClick={() => {
              clearDraft(draftKey(uid, editingId));
              promptRef.current = false; setDraftPrompt(null);
              if (product) void loadExisting(product);
              else { setForm(EMPTY_PRODUCT); setBlocks([newBlock()]); baseline.current = snapshot(EMPTY_PRODUCT, [newBlock()] as unknown as Record<string, unknown>[]); }
            }}>Start New</Button>
            <Button variant="outline" className="h-12 rounded-xl text-destructive" onClick={() => {
              clearDraft(draftKey(uid, editingId));
              promptRef.current = false; setDraftPrompt(null);
              onOpenChange(false);
            }}>Discard Draft</Button>
          </div>
        </SheetContent>
      </Sheet>

      {/* Closing with unsaved changes */}
      <Sheet open={unsavedOpen} onOpenChange={setUnsavedOpen}>
        <SheetContent side="bottom" className="rounded-t-2xl">
          <SheetHeader><SheetTitle>Unsaved Changes</SheetTitle></SheetHeader>
          <div className="mt-4 grid gap-2">
            <Button className="h-12 rounded-xl" onClick={() => setUnsavedOpen(false)}>Continue Editing</Button>
            <Button variant="outline" className="h-12 rounded-xl" onClick={() => {
              writeDraft(draftKey(uid, editingId), { form: stripForDraft(form), blocks: stripBlocksForDraft(blocks) });
              setUnsavedOpen(false); onOpenChange(false); toast.success("Draft saved");
            }}>Save Draft & Close</Button>
            <Button variant="outline" className="h-12 rounded-xl text-destructive" onClick={() => {
              clearDraft(draftKey(uid, editingId));
              setUnsavedOpen(false); onOpenChange(false);
            }}>Discard Changes</Button>
          </div>
        </SheetContent>
      </Sheet>

      {addCoFor && <SupplierFormDialog value="new" onClose={() => setAddCoFor(null)} onSaved={(n) => { updateBlock(addCoFor, { company_name: n }); }} />}

      <BarcodeScanner
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={(code) => { setField("barcode", code); setScanOpen(false); }}
        mode="single"
        title="Scan barcode"
      />

      <FindProductImageDialog
        open={findOpen}
        onOpenChange={setFindOpen}
        name={form.name}
        barcode={form.barcode}
        brand={form.brand}
        onPicked={(url) => setField("image_url", url)}
      />
    </>
  );
}

/* ---------- Purchase Card ---------- */

function PurchaseCard({
  block, index, canRemove, suppliers, pcs, unit,
  onToggle, onChange, onRemove, onFile, onAddCompany,
}: {
  pcs: number | null;
  unit: "ctn" | "pc";
  block: PurchaseBlock;
  index: number;
  canRemove: boolean;
  suppliers: string[];
  onToggle: () => void;
  onChange: (p: Partial<PurchaseBlock>) => void;
  onRemove: () => void;
  onFile: (f: File | null) => void;
  onAddCompany?: () => void;
}) {



  const memoUrl = useMemoUrl(block.memo_url);
  const isPdf = !!(block.memo_url && (block.memo_mime === "application/pdf" || /\.pdf(\?|$)/i.test(block.memo_url)));

  return (
    <div className="relative rounded-2xl border bg-card p-2.5 space-y-2">
      {canRemove && (
        <button type="button" onClick={onRemove} title="Remove"
          className="absolute -top-2 -right-2 z-10 h-7 w-7 grid place-items-center rounded-full border bg-background text-destructive shadow-sm">
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
      <CompanyCombo value={block.company_name} onChange={(v) => onChange({ company_name: v })} extra={suppliers} onAddNew={onAddCompany} />
      <div className="grid grid-cols-2 gap-2">
        <Input
          type="number" inputMode="decimal" step="0.01"
          value={block.purchase_price}
          onChange={(e) => onChange({ purchase_price: e.target.value })}
          placeholder={`Buy / ${unit === "pc" ? "piece" : "carton"}`}
          aria-label="Purchase price"
          className="h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-primary/40"
        />
        <Input
          type="date"
          value={block.memo_date}
          onChange={(e) => onChange({ memo_date: e.target.value })}
          aria-label="Invoice date"
          className="h-11 rounded-xl focus-visible:ring-2 focus-visible:ring-primary/40"
        />
      </div>
      <div className="flex items-center justify-between gap-2 min-h-6">
        <ConvHint price={Number(block.purchase_price) || 0} unit={unit} pcs={pcs} className="min-w-0" />
        {block.memo_url === "__uploading__" ? (
          <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Uploading…</span>
        ) : block.memo_url ? (
          <span className="ml-auto flex items-center gap-1.5">
            <a href={memoUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-bold text-primary">
              {isPdf ? <FileText className="h-4 w-4" /> : <img src={memoUrl} alt="" className="h-7 w-7 rounded-md object-cover border" />}
              Invoice
            </a>
            <button type="button" onClick={() => onChange({ memo_url: null, memo_mime: null })} className="h-6 w-6 grid place-items-center rounded-md text-muted-foreground hover:bg-muted" aria-label="Remove invoice">
              <X className="h-3.5 w-3.5" />
            </button>
          </span>
        ) : (
          <label className="ml-auto flex cursor-pointer items-center gap-1 text-xs font-bold text-primary">
            <Paperclip className="h-3.5 w-3.5" /> Invoice photo
            <input type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
          </label>
        )}
      </div>
    </div>
  );
}
