// Price Compare → "Import from Invoice": photo of a supplier invoice, AI lists every
// product line (name, qty, unit price) + company + invoice date. The review table lets
// you edit everything, attach the invoice photo as the memo and find product pictures.
// Same-name products are detected: no price change → unchecked by default (skip),
// different price → flagged as update. Nothing is saved until "Save import".
import { useEffect, useMemo, useRef, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { CompanyCombo } from "@/components/company/company-combo";
import {
  Camera, Image as ImageIcon, Loader2, Sparkles, Plus, Save, FileText,
  RefreshCcw, Check, SkipForward, Building2, Package,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchase-tax/suppliers";
import { SupplierFormDialog, type SupplierPrefill } from "@/components/purchase-tax/supplier-form";
import { FindProductImageDialog } from "@/components/find-product-image-dialog";
import { ProductPickerDialog } from "@/components/price-compare/product-picker-dialog";
import { CompanyPickList, companyShort } from "@/components/price-compare/company-pick-list";
import { searchProductImages, saveRemoteProductImage } from "@/lib/find-product-image.functions";
import { aiScanInvoiceItems, type InvoiceItemsResult } from "@/lib/ai.functions";
import { handleEntryRuleError } from "@/lib/entry-rules";
import { uploadAttachmentFile } from "@/lib/image-upload";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";
import {
  createProduct, updateProduct, createRecord, loadRecords, searchProducts, loadInvoiceRules,
  loadNameAliases, saveNameAlias, aliasKey, getProductById,
  type PCProduct, type InvoiceImportRule,
} from "@/lib/price-compare/queries";
import { riyadhToday } from "@/lib/riyadh-time";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Called after a successful save so the caller can refresh its lists. */
  onImported?: () => void;
};

type ImportRow = {
  key: string;
  /** Name exactly as read from the invoice (used for the name memory). */
  invoiceName: string;
  /** AI-read product name — fully editable. */
  name: string;
  /** AI-read unit price — fully editable. */
  price: string;
  /** Manual sale price (optional, stored on the product). */
  sale: string;
  /** Memo date, default = invoice date — editable. */
  date: string;
  /** Include this row in the save. */
  include: boolean;
  /** Product picture found via Find product image. */
  img: string | null;
  /** Auto image-search state for this row. */
  imgState: "idle" | "busy" | "found" | "none";
  /** Existing product with the same (normalized) name, if any. */
  match: PCProduct | null;
  /** Matched product's price records, newest first (company + price). */
  recs: { s: string | null; p: number }[];
  /** Matched through the name memory or linked by hand (not by same name). */
  linked: boolean;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Latest price this company charged for the matched product (0 = none from this company). */
/** Product-name key that ignores spaces, dashes, brackets and symbols ("ARIEL 6X(1.5KG) AUTOMATIC" = "ARIEL 6X(1.5KG)AUTOMATIC"). */
const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]+/g, "");
/** Search word for the product lookup: the first real word of the name. */
const firstWord = (s: string) => (s.match(/[A-Za-z\u0600-\u06ff]{2,}/)?.[0] ?? s.trim()).slice(0, 40);
let coAlias: (s: string) => string = (s) => norm(s);
const lastFor = (r: { recs: { s: string | null; p: number }[] }, co: string) =>
  r.recs.find((x) => coAlias(x.s ?? "") === coAlias(co))?.p ?? 0;

/** Canvas → JPEG data URL, longest side ≤ max (same limits as the memo scanner). */
function canvasToDataUrl(c: HTMLCanvasElement, max = 1400, q = 0.8): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL("image/jpeg", q);
  const o = document.createElement("canvas"); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext("2d")!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/jpeg", q);
}

export function InvoiceImportDialog({ open, onOpenChange, onImported }: Props) {
  const scan = useServerFn(aiScanInvoiceItems);
  const imgSearch = useServerFn(searchProductImages);
  const imgSave = useServerFn(saveRemoteProductImage);
  const companiesQ = useCompanies(open);
  const companies = (companiesQ.data as any[]) ?? [];
  const [stage, setStage] = useState<"pick" | "review">("pick");
  const [result, setResult] = useState<InvoiceItemsResult | null>(null);
  const [companyName, setCompanyName] = useState("");
  /** Master memo date: edited once, applied to every row. */
  const [masterDate, setMasterDate] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [dedupBusy, setDedupBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickBusy, setPickBusy] = useState(false);
  const [addCo, setAddCo] = useState(false);
  const [findImgRow, setFindImgRow] = useState<string | null>(null);
  const [linkRow, setLinkRow] = useState<string | null>(null);
  /** Company picked BEFORE the scan ("auto" = let the AI find it). */
  const [pickedCo, setPickedCo] = useState("");
  const [rule, setRule] = useState<InvoiceImportRule | null>(null);
  const rulesQ = useQuery({ queryKey: ["pc-invoice-rules"], enabled: open, queryFn: () => loadInvoiceRules() });
  const aliasesRef = useRef<Map<string, string>>(new Map());
  // Records may hold the short name, the English name or the Arabic name — compare by company.
  coAlias = (x: string) => {
    const n = norm(x);
    const c = (companies as any[]).find((c) => [c.code, c.name, c.legal_name, c.arabic_name].some((v) => v && norm(v) === n));
    return c ? `#${c.id}` : n;
  };
  const camRef = useRef<HTMLInputElement>(null);
  const galRef = useRef<HTMLInputElement>(null);
  /** Bumps every time the scan result is replaced — running image searches stop. */
  const genRef = useRef(0);
  const openRef = useRef(open);
  openRef.current = open;
  const rowsRef = useRef<ImportRow[]>([]);
  rowsRef.current = rows;

  // Fresh dialog on every open
  useEffect(() => {
    if (!open) genRef.current++; // stop background picture searches
    if (open) { setStage("pick"); setResult(null); setRows([]); setAttachment(null); setCompanyName(""); setMasterDate(""); setRule(null); }
  }, [open]);

  const aiCompanies = useMemo(() =>
    (companies as any[]).filter((c) => c.is_active && (!c.review_status || c.review_status === "approved"))
      .map((c) => ({ k: c.id, n: c.name, a: c.arabic_name || undefined, v: c.vat_number || undefined })),
    [companies]);

  function setRow(key: string, patch: Partial<ImportRow>) {
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  }

  /** The one shared invoice date: changing it updates every row's memo date. */
  function applyAllDates(v: string) {
    setMasterDate(v);
    if (!v) return;
    setRows((rs) => rs.map((r) => ({ ...r, date: v })));
  }

  /** Photo picked → upload it as the memo attachment + ask the AI for every line. */
  async function onPick(file: File | undefined) {
    if (!file) return;
    if (!pickedCo) { toast.error("Pick the company first."); return; }
    if (file.type && !file.type.startsWith("image/")) {
      toast.error("Only a photo of the invoice works here. For a PDF, take a photo of the first page.");
      return;
    }
    if (companiesQ.isFetching) {
      toast.error("Company list is still loading — try in a second.");
      return;
    }
    setPickBusy(true);
    try {
      const jpeg = await toJpegIfHeic(file);
      const [photo, uploaded] = await Promise.all([
        fileToCanvas(jpeg, 4000),
        uploadAttachmentFile(jpeg).catch(() => null), // optional — AI still runs if this fails
      ]);
      setAttachment(uploaded);
      const image = canvasToDataUrl(photo);
      // Company-specific layout rules (taught from a sample invoice), if any exist.
      const rules = rulesQ.data ?? ((await loadInvoiceRules().catch(() => new Map())) as Map<string, InvoiceImportRule>);
      const pc = pickedCo !== "auto" ? (companies as any[]).find((c) => c.id === pickedCo) : null;
      const ru = pc ? rules.get(pc.id) ?? null : null;
      setRule(ru);
      let r: InvoiceItemsResult = await scan({
        data: pc
          ? { image, companies: [], company: { k: pc.id, n: pc.name, a: pc.arabic_name || undefined, v: pc.vat_number || undefined, rule: ru?.instructions || undefined } }
          : { image, companies: aiCompanies, rules: [...rules.values()].map((x) => ({ k: x.company_id, text: x.instructions })) },
      });
      let coId = pc?.id ?? r.company_key ?? null;
      if (!pc && r.company_key && rules.get(r.company_key)) {
        // AI found a taught company → read again focused on that company's rules (much more exact).
        const c2 = (companies as any[]).find((c) => c.id === r.company_key);
        const ru2 = rules.get(r.company_key)!;
        if (c2) {
          r = await scan({ data: { image, companies: [], company: { k: c2.id, n: c2.name, a: c2.arabic_name || undefined, v: c2.vat_number || undefined, rule: ru2.instructions } } });
          setRule(ru2);
          setPickedCo(c2.id);
          coId = c2.id;
        }
      }
      aliasesRef.current = coId ? await loadNameAliases(coId).catch(() => new Map()) : new Map();
      setResult(r);
      const co = r.company_key
        ? ((companies as any[]).find((c) => c.id === r.company_key)?.name ?? r.company_text ?? "")
        : (r.company_text ?? "");
      setCompanyName(co);
      const date = r.invoice_date || riyadhToday();
      setMasterDate(date);
      const fresh = r.items.map((it): ImportRow => ({
        key: uid(),
        invoiceName: it.name,
        name: it.name,
        price: it.unit_price != null ? String(it.unit_price) : "",
        sale: "",
        date,
        include: true,
        img: null,
        imgState: "idle",
        match: null,
        recs: [],
        linked: false,
      }));
      genRef.current++;
      const gen = genRef.current;
      setRows(fresh);
      setStage("review");
      void dedup(fresh, co).then(() => autoFindImages(gen));
    } catch (e: any) {
      toast.error(e?.message ?? "Could not read this invoice");
    } finally { setPickBusy(false); }
  }

  /** Same-name products already in the list? Same price from this company → unchecked (skip);
   *  different price or first price from this company → checked as update. */
  async function checkRows(list: ImportRow[], co: string) {
    const names = [...new Set(list.map((r) => nameKey(r.name)).filter(Boolean))];
    const found = new Map<string, PCProduct | null>();
    await Promise.all(names.map(async (n) => {
      const src = list.find((r) => nameKey(r.name) === n)!;
      const res = await searchProducts({ q: firstWord(src.name), limit: 200 }).catch(() => [] as PCProduct[]);
      found.set(n, res.find((p) => nameKey(p.name) === n) ?? null);
    }));
    await Promise.all(list.map(async (r) => {
      const aliasId = aliasesRef.current.get(aliasKey(r.invoiceName)) ?? aliasesRef.current.get(aliasKey(r.name));
      const viaAlias = aliasId ? await getProductById(aliasId).catch(() => null) : null;
      const m = viaAlias ?? found.get(nameKey(r.name)) ?? null;
      const recs = m
        ? (await loadRecords(m.id, { from: null, to: null, supplier: null }).catch(() => [])).map((x) => ({ s: x.supplier_name, p: Number(x.purchase_price) }))
        : [];
      const last = m ? lastFor({ recs }, co) : 0;
      const same = !!m && last > 0 && Number(r.price) === last;
      const ref = last || recs[0]?.p || 0;
      const odd = ref > 0 && Math.abs(Number(r.price) - ref) / ref > 0.3;
      setRows((rs) => rs.map((x) => x.key === r.key ? { ...x, match: m, recs, include: !same && !odd, linked: !!viaAlias } : x));
    }));
  }
  /** Owner links an invoice line to an existing product by hand (remembered on save). */
  async function linkTo(key: string, p: PCProduct) {
    const recs = (await loadRecords(p.id, { from: null, to: null, supplier: null }).catch(() => [])).map((x) => ({ s: x.supplier_name, p: Number(x.purchase_price) }));
    setRows((rs) => rs.map((x) => {
      if (x.key !== key) return x;
      const last = lastFor({ recs }, companyName);
      return { ...x, match: p, recs, linked: true, include: !(last > 0 && Number(x.price) === last), img: x.img ?? p.image_url ?? null };
    }));
  }
  async function dedup(list: ImportRow[], co: string) {
    setDedupBusy(true);
    try { await checkRows(list, co); } finally { setDedupBusy(false); }
  }

  /**
   * After dedup, fill each row's product picture automatically:
   *  - an existing (matched) product keeps the picture it already has, or finds one
   *  - a new product searches the image engine for the first result and saves it
   * Runs in the background; per-row state shows "finding…" then the result.
   * Stops if the user rescans (gen changes) or closes the dialog.
   */
  async function autoFindImages(gen: number) {
    for (const key of rowsRef.current.map((r) => r.key)) {
      if (genRef.current !== gen || !openRef.current) return;
      const r = rowsRef.current.find((x) => x.key === key);
      if (!r || !r.include || !r.name.trim() || r.img) continue; // unchecked rows cost no image credit
      if (r.match) { // product already exists → use its picture, never search again
        setRow(r.key, r.match.image_url ? { img: r.match.image_url, imgState: "found" } : { imgState: "none" });
        continue;
      }
      setRow(r.key, { imgState: "busy" });
      try {
        let url: string | null = null;
        if (!url) {
          const res: any = await imgSearch({ data: { name: r.name.trim(), limit: 4 } });
          if (genRef.current !== gen || !openRef.current) return;
          const sugg = (res?.suggestions as any[])?.[0];
          if (sugg) {
            try {
              const saved: any = await imgSave({ data: { url: sugg.image, fallbackUrl: sugg.thumbnail && sugg.thumbnail !== sugg.image ? sugg.thumbnail : undefined, queryText: r.name.trim(), title: sugg.title || r.name.trim() } });
              url = saved?.url ?? null;
            } catch { /* blocked or no credit — row just has no picture */ }
          }
        }
        setRow(r.key, url ? { img: url, imgState: "found" } : { imgState: "none" });
      } catch {
        setRow(r.key, { imgState: "none" });
      }
    }
  }

  function rowStatus(r: ImportRow): { label: string; tone: "new" | "skip" | "update" | "odd" } {
    if (!r.match) return { label: "New product", tone: "new" };
    const last = lastFor(r, companyName);
    if (last > 0 && Number(r.price) === last) return { label: "Already added, same price — skip", tone: "skip" };
    const ref = last || r.recs[0]?.p || 0;
    if (ref > 0 && Math.abs(Number(r.price) - ref) / ref > 0.3)
      return { label: `Check price! Was ${ref.toFixed(2)} — tick to save`, tone: "odd" };
    return { label: last > 0 ? `Price changed (last ${last.toFixed(2)}) — update` : "Exists — first price from this company", tone: "update" };
  }

  /** One row: existing product → add its price record + merge sale/image; new → create both. */
  async function saveOne(r: ImportRow, co: string | null): Promise<void> {
    const coId = (companies as any[]).find((c) => norm(c.name) === norm(co ?? ""))?.id ?? null;
    const sale = r.sale.trim() !== "" ? Number(r.sale) : null;
    const rec = {
      record_date: r.date,
      market_name: null,
      supplier_name: co,
      purchase_price: Number(r.price),
      selling_price: null,
      offer_price: null,
      notes: null,
      image_url: attachment,
    };
    if (r.match) {
      await updateProduct(r.match.id, {
        sale_price: sale ?? r.match.sale_price,
        image_url: r.img ?? r.match.image_url,
      });
      await createRecord({ ...rec, product_id: r.match.id });
      if (coId && nameKey(r.invoiceName) !== nameKey(r.match.name)) await saveNameAlias(coId, r.invoiceName, r.match.id).catch(() => {});
    } else {
      const p = await createProduct({
        name: r.name.trim(), barcode: null, category: null, brand: null, unit: null,
        notes: null, image_url: r.img ?? null, sale_price: sale,
      });
      await createRecord({ ...rec, product_id: p.id });
      if (coId && nameKey(r.invoiceName) !== nameKey(p.name)) await saveNameAlias(coId, r.invoiceName, p.id).catch(() => {});
    }
  }

  /** Save every checked row sequentially — an entry-rule approval pause mid-way
   *  retried only for the row it stopped on. */
  async function saveAll() {
    // Name memory also for linked rows that are skipped (same price).
    const coIdNow = (companies as any[]).find((c) => norm(c.name) === norm(companyName))?.id ?? null;
    if (coIdNow) await Promise.all(rows.filter((r) => !r.include && r.linked && r.match && nameKey(r.invoiceName) !== nameKey(r.match.name))
      .map((r) => saveNameAlias(coIdNow, r.invoiceName, r.match!.id).catch(() => {})));
    const toSave = rows.filter((r) => r.include && r.name.trim());
    if (!toSave.length) { toast.error("Nothing to save — tick the rows you want to import."); return; }
    if (!companyName.trim()) { toast.error("Pick the company first."); return; }
    const bad = toSave.find((r) => !(Number(r.price) > 0) || !r.date);
    if (bad) { toast.error(`“${bad.name}” still needs a buy price and a memo date.`); return; }
    setSaving(true);
    const co = companyName.trim() || null;
    const out = { ok: 0, failed: [] as string[] };
    for (const r of toSave) {
      try {
        await saveOne(r, co);
        out.ok++;
      } catch (e: any) {
        if (handleEntryRuleError(e, () => saveOne(r, co))) out.ok++;
        else out.failed.push(r.key);
      }
    }
    setSaving(false);
    const coLabel = co ? ` from ${co}` : "";
    if (out.ok) onImported?.();
    if (out.failed.length) {
      // Keep only the rows that did not save, so they can be fixed and saved again.
      setRows((rs) => rs.filter((x) => out.failed.includes(x.key)));
      toast.error(`${out.ok} saved${coLabel}, ${out.failed.length} failed — they are still here, try again.`);
      return;
    }
    toast.success(`Imported ${out.ok} product price(s)${coLabel}.`);
    onOpenChange(false);
  }

  /** Does the scanned invoice look like the company's taught sample? */
  const layout = useMemo(() => {
    if (!result || pickedCo === "auto" || !pickedCo) return null;
    const co = (companies as any[]).find((c) => c.id === pickedCo);
    const fp = rule?.fingerprint ?? null;
    const wantVat = (fp?.vat_number || co?.vat_number || "").replace(/\D/g, "");
    const seenVat = (result.vat_number || "").replace(/\D/g, "");
    if (wantVat.length === 15 && seenVat.length === 15 && wantVat !== seenVat)
      return { tone: "red" as const, text: `This invoice's VAT no. (${seenVat}) is not ${co?.name ?? "this company"}'s (${wantVat}). Wrong company? Rescan with the right one.` };
    if (!rule) return { tone: "info" as const, text: "No rules taught for this company yet — prices are a best guess. Check them, or teach it in Invoice Rules." };
    const colKey = (x: string) => x.toLowerCase().replace(/[^a-z0-9\u0600-\u06ff]/g, "");
    const want = (fp?.columns ?? []).map(colKey).filter(Boolean);
    const seen = new Set((result.columns ?? []).map(colKey).filter(Boolean));
    if (want.length >= 3 && seen.size > 0) {
      const hit = want.filter((c) => seen.has(c)).length;
      if (hit / want.length < 0.6)
        return { tone: "amber" as const, text: `Layout differs from the sample (columns: ${(result.columns ?? []).join(" · ")}). Check every price; update the rules if the company changed its invoice.` };
    }
    return { tone: "ok" as const, text: "Layout matches the sample — company rules applied." };
  }, [result, pickedCo, rule, companies]);

  const rulesMap = rulesQ.data;
  const sortedCos = useMemo(() => {
    const act = (companies as any[]).filter((c) => c.is_active);
    return [...act].sort((a, b) => Number(!!rulesMap?.has(b.id)) - Number(!!rulesMap?.has(a.id)) || String(a.name).localeCompare(String(b.name)));
  }, [companies, rulesMap]);

  const linkRowObj = rows.find((r) => r.key === linkRow) ?? null;
  const findRow = rows.find((r) => r.key === findImgRow) ?? null;
  const included = rows.filter((r) => r.include).length;
  const existing = rows.filter((r) => r.match).length;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl h-[92dvh] sm:max-h-[92dvh] p-0 flex flex-col gap-0 overflow-hidden" data-no-swipe
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => { if (linkRow || findImgRow || addCo) e.preventDefault(); }}>
          <DialogHeader className="px-5 py-4 border-b bg-gradient-to-b from-muted/40 to-transparent">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Sparkles className="h-5 w-5 text-primary" /> Import from Invoice
            </DialogTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Photo of a supplier invoice → AI lists every product. Review, edit, then save.
            </p>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-muted/20">
            {stage === "pick" && (
              <div className="space-y-3">
                <div className="rounded-2xl border bg-card p-3 space-y-2">
                  <Label className="text-xs font-semibold">1. Whose invoice is this?</Label>
                  <CompanyPickList companies={companies as any[]} value={pickedCo} onChange={setPickedCo}
                    ruled={new Set(rulesMap ? [...rulesMap.keys()] : [])} allowAuto disabled={pickBusy} />
                </div>
                <Label className="text-xs font-semibold block px-1">2. Add the invoice photo</Label>
                <div className={cn(
                  "rounded-2xl border-2 border-dashed p-4 text-center space-y-3",
                  pickBusy ? "border-primary/40 bg-primary/5" : "border-border/70 bg-card",
                )}>
                  {pickBusy ? (
                    <>
                      <Loader2 className="h-6 w-6 mx-auto animate-spin text-primary" />
                      <div className="text-sm font-semibold">Reading invoice…</div>
                      <div className="text-[11px] text-muted-foreground">Works with any company&apos;s layout. Takes a few seconds.</div>
                    </>
                  ) : (
                    <>
                      <div className="h-10 w-10 mx-auto rounded-full bg-primary/10 text-primary grid place-items-center">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="text-sm font-semibold">Add a photo of the supplier invoice</div>
                      <div className="text-[11px] text-muted-foreground">
                        The photo is attached to the saved prices as the memo. For a PDF, photograph page 1 instead.
                      </div>
                    </>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11 gap-2 rounded-xl" disabled={pickBusy || !pickedCo} onClick={() => camRef.current?.click()}>
                    <Camera className="h-4 w-4" /> Take photo
                  </Button>
                  <Button variant="outline" className="h-11 gap-2 rounded-xl" disabled={pickBusy || !pickedCo} onClick={() => galRef.current?.click()}>
                    <ImageIcon className="h-4 w-4" /> From gallery
                  </Button>
                </div>
                <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden"
                  onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
                <input ref={galRef} type="file" accept="image/*" className="hidden"
                  onChange={(e) => { void onPick(e.target.files?.[0]); e.target.value = ""; }} />
              </div>
            )}

            {stage === "review" && result && (
              <>
                {layout && (
                  <div className={cn("rounded-xl px-3 py-2 text-xs font-semibold",
                    layout.tone === "red" && "bg-destructive/10 text-destructive",
                    layout.tone === "amber" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                    layout.tone === "info" && "bg-muted text-muted-foreground",
                    layout.tone === "ok" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>
                    {layout.tone === "red" ? "⛔ " : layout.tone === "amber" ? "⚠ " : layout.tone === "ok" ? "✓ " : ""}{layout.text}
                  </div>
                )}
                {/* Invoice summary */}
                <div className="rounded-2xl border bg-card p-3.5 space-y-2">
                  <div className="flex items-center gap-3">
                    <div className="h-9 w-9 shrink-0 rounded-lg bg-primary/10 text-primary grid place-items-center">
                      <Building2 className="h-4 w-4" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <Label className="text-[11px]">Company (on all prices)</Label>
                      <CompanyCombo value={companyName} onChange={setCompanyName} placeholder="Pick the company" />
                    </div>
                    {result.seller && (
                      <Button type="button" size="sm" variant="outline" className="shrink-0 h-9 rounded-lg gap-1"
                        onClick={() => setAddCo(true)}>
                        <Plus className="h-3.5 w-3.5" /> Add company
                      </Button>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <Label className="text-[11px] shrink-0">Memo date (all rows)</Label>
                    <Input type="date" value={masterDate}
                      onChange={(e) => applyAllDates(e.target.value)}
                      className="h-9 rounded-lg" />
                    {result.invoice_date && masterDate !== result.invoice_date && (
                      <button type="button"
                        className="shrink-0 rounded-lg bg-muted px-2 py-1 text-[11px] font-semibold text-foreground"
                        onClick={() => applyAllDates(result.invoice_date!)}>
                        use invoice date ({result.invoice_date})
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                    {result.invoice_no && <span>Inv <b className="text-foreground">{result.invoice_no}</b></span>}
                    {result.total_after_tax != null && <span>Total <b className="text-foreground">SAR {result.total_after_tax.toFixed(2)}</b></span>}
                    {result.by_rule && <span className="inline-flex items-center gap-1 text-emerald-600"><Check className="h-3 w-3" /> company rules applied</span>}
                    {result.totals_match === false && (
                      <span className="inline-flex items-center gap-1 font-semibold text-amber-600">
                        ⚠ lines don't add up to the total — check the prices before saving
                      </span>
                    )}
                    {attachment
                      ? <span className="inline-flex items-center gap-1 text-emerald-600"><Check className="h-3 w-3" /> invoice attached as memo</span>
                      : <span className="text-amber-600">memo photo not attached — prices still save without it</span>}
                    <button className="ml-auto inline-flex items-center gap-1 rounded-lg bg-muted px-2 py-1 font-semibold text-foreground" onClick={() => setStage("pick")}>
                      <RefreshCcw className="h-3 w-3" /> Rescan
                    </button>
                  </div>
                </div>

                {/* Rows */}
                <div className="space-y-2.5">
                  {dedupBusy && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking which products already exist…
                    </div>
                  )}
                  {rows.map((r, i) => {
                    const st = rowStatus(r);
                    return (
                      <div key={r.key} className={cn("rounded-2xl border bg-card p-3 space-y-2", !r.include && "opacity-55")}>
                        <div className="flex items-start gap-2.5">
                          <button
                            type="button"
                            onClick={() => setRow(r.key, { include: !r.include })}
                            aria-label={r.include ? "Uncheck" : "Check"}
                            className={cn(
                              "mt-0.5 h-5 w-5 shrink-0 rounded-md border grid place-items-center transition",
                              r.include ? "bg-primary border-primary text-primary-foreground" : "bg-card",
                            )}>
                            {r.include && <Check className="h-3.5 w-3.5" />}
                          </button>
                          <div className="flex-1 min-w-0 space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-bold text-muted-foreground w-4 shrink-0">{i + 1}</span>
                              <Input value={r.name}
                                onChange={(e) => setRow(r.key, { name: e.target.value, match: null, recs: [] })}
                                onBlur={(e) => { const v = e.target.value; if (v.trim()) void checkRows([{ ...r, name: v }], companyName); }}
                                placeholder="Product name" className="h-9 rounded-lg text-sm font-medium" />
                              <button
                                type="button"
                                disabled={!!r.match}
                                onClick={() => { if (!r.match) setFindImgRow(r.key); }}
                                title={r.imgState === "busy" ? "Finding a picture…" : "Find product image"}
                                aria-label="Find product image"
                                className={cn(
                                  "relative h-9 w-9 shrink-0 rounded-lg border grid place-items-center overflow-hidden",
                                  r.img ? "border-primary/40" : "bg-muted",
                                )}>
                                {r.img
                                  ? <img src={r.img} alt="" className="h-full w-full object-cover" />
                                  : r.imgState === "busy"
                                    ? <Loader2 className="h-4 w-4 animate-spin text-primary" />
                                    : <ImageIcon className="h-3.5 w-3.5 text-muted-foreground" />}
                              </button>
                            </div>
                            <div className="grid grid-cols-3 gap-1.5">
                              <div>
                                <Label className="text-[10.5px]">Purchase price (VAT incl.) *</Label>
                                <Input type="number" inputMode="decimal" step="0.01" value={r.price}
                                  onChange={(e) => setRow(r.key, { price: e.target.value })}
                                  placeholder="0.00" className="h-9 rounded-lg" />
                              </div>
                              <div>
                                <Label className="text-[10.5px]">Sale price</Label>
                                <Input type="number" inputMode="decimal" step="0.01" value={r.sale}
                                  onChange={(e) => setRow(r.key, { sale: e.target.value })}
                                  placeholder="optional" className="h-9 rounded-lg" />
                              </div>
                              <div>
                                <Label className="text-[10.5px]">Memo date</Label>
                                <Input type="date" value={r.date}
                                  onChange={(e) => setRow(r.key, { date: e.target.value })}
                                  className="h-9 rounded-lg" />
                              </div>
                            </div>
                            {!dedupBusy && (
                              <div className="flex items-center gap-2 text-[11px]">
                                <span className={cn(
                                  "inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-bold",
                                  st.tone === "new" && "bg-primary/10 text-primary",
                                  st.tone === "update" && "bg-amber-500/10 text-amber-700 dark:text-amber-400",
                                  st.tone === "skip" && "bg-muted text-muted-foreground",
                                  st.tone === "odd" && "bg-destructive/10 text-destructive",
                                )}>
                                  {st.tone === "skip" ? <SkipForward className="h-3 w-3" /> : st.tone === "update" ? <RefreshCcw className="h-3 w-3" /> : <Package className="h-3 w-3" />}
                                  {st.label}
                                </span>
                                {r.match && r.linked && (
                                  <span className="truncate text-muted-foreground">→ {r.match.name}</span>
                                )}
                                <button className="ml-auto shrink-0 text-primary underline underline-offset-2"
                                  onClick={() => setLinkRow(r.key)}>
                                  {r.match ? "change product" : "link to existing"}
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

              </>
            )}
          </div>

          <DialogFooter className="p-3 border-t bg-background sm:justify-between gap-2">
            {stage === "review" ? (
              <>
                <div className="text-[11px] text-muted-foreground sm:pr-2">
                  {included} to save · {existing} already in your list
                </div>
                <div className="flex gap-2">
                  <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving} className="rounded-xl">Close</Button>
                  <Button onClick={saveAll} disabled={saving || dedupBusy} className="rounded-xl min-w-40 gap-2">
                    {saving
                      ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</>
                      : <><Save className="h-4 w-4" /> Save import</>}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <div className="text-[11px] text-muted-foreground sm:pr-2">Nothing is saved until you press Save import.</div>
                <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pickBusy} className="rounded-xl">Cancel</Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* "Add company" — pre-filled from what the AI read from the invoice header */}
      {addCo && result?.seller && (
        <SupplierFormDialog
          value="new"
          onClose={() => setAddCo(false)}
          prefill={sellerPrefill(result.seller, result)}
          onSaved={(n) => { setCompanyName(n); setAddCo(false); }}
        />
      )}

      {/* Link an invoice line to an existing product (remembered for this company) */}
      <ProductPickerDialog
        open={!!linkRowObj}
        onOpenChange={(v) => { if (!v) setLinkRow(null); }}
        onSelect={(p: PCProduct) => { if (linkRowObj) void linkTo(linkRowObj.key, p); setLinkRow(null); }}
        recent={[]}
      />

      {/* Per-row picture finder (same credit-saving search as Find Product Image) */}
      <FindProductImageDialog
        open={!!findRow}
        onOpenChange={(v) => { if (!v) setFindImgRow(null); }}
        name={findRow?.name}
        onPicked={(url) => { if (findRow) setRow(findRow.key, { img: url }); }}
      />
    </>
  );
}

function sellerPrefill(s: NonNullable<InvoiceItemsResult["seller"]>, r: InvoiceItemsResult): SupplierPrefill {
  return {
    code: s.short_name ?? "",
    legal_name: s.name_en ?? (/[a-z]/i.test(r.company_text ?? "") ? r.company_text! : ""),
    arabic_name: s.name_ar ?? (/[؀-ۿ]/.test(r.company_text ?? "") ? r.company_text! : ""),
    vat_number: r.vat_number ?? "",
    cr_number: s.cr_number ? String(s.cr_number) : "",
    city: s.city ?? "",
    district: s.district ?? "",
    street_name: s.street ?? "",
    building_number: s.building_number ? String(s.building_number) : "",
    postal_code: s.postal_code ?? "",
    mobile_number: s.phone ?? "",
  };
}
