import { uploadMemo, MemoLink, MemoThumbnail, useMemoUrl } from "@/lib/price-compare/memos";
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
  RefreshCcw, Check, SkipForward, Building2, Package, ChevronLeft, Search, ScanLine, CalendarDays, ScanBarcode,
  X as XIcon,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchase-tax/suppliers";
import { SupplierFormDialog, type SupplierPrefill } from "@/components/purchase-tax/supplier-form";
import { FindProductImageDialog, autoFindProductImage, imageCacheKey } from "@/components/find-product-image-dialog";
import { ProductPickerDialog } from "@/components/price-compare/product-picker-dialog";
import { InvoiceReadingAnim } from "./invoice-reading-anim";
import { UnitChips, ConvHint } from "./unit-chips";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { bestLookalike, prepareRules } from "@/lib/price-compare/fuzzy-match";
import { CompanyPickList, companyShort } from "@/components/price-compare/company-pick-list";
import { DocScanCamera } from "@/components/doc-scan-camera";
import { setPtHandoff } from "@/lib/pt-handoff";
import { nativeScan, nativeScannerAvailable } from "@/lib/native-doc-scan";
import { useNavigate } from "@tanstack/react-router";
import { searchProductImages, saveRemoteProductImage } from "@/lib/find-product-image.functions";
import { aiScanInvoiceItems, type InvoiceItemsResult } from "@/lib/ai.functions";
import { resetSearchIndex } from "@/lib/price-compare/smart-search";
import { handleEntryRuleError, parseEntryRuleError } from "@/lib/entry-rules";
import { uploadProductImage, cleanProductImage } from "@/lib/image-upload";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";
import {
  saveProductPrices, changedFields, type PCProductInput, loadRecords, searchProducts, loadInvoiceRules,
  loadNameAliases, saveNameAlias, aliasKey, getProductById, findImport, listImports, logImport, type PCImport,
  codeKey, saveCorrections, correctionExamples, type PCCorrection,
  type PCProduct, type InvoiceImportRule,
  saveImportDraft, listImportDrafts, deleteImportDraft, loadMatchRules, type PCImportDraft, convPrice, packName, packFromName, type PUnit,
} from "@/lib/price-compare/queries";
import { riyadhToday } from "@/lib/riyadh-time";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  /** Called after a successful save so the caller can refresh its lists. */
  onImported?: () => void;
};

type ImportRow = {
  requestId: string;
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
  recs: { s: string | null; p: number; u: PUnit }[];
  /** Unit the price is for (read from the invoice: CTN / PCS) — owner can switch it. */
  unit: PUnit;
  /** Pieces in one carton read from the invoice (Packing) or typed; empty = use the product's own number. */
  pack: number | null;
  /** Matched through the name memory or linked by hand (not by same name). */
  linked: boolean;
  /** Price was corrected from the printed line total. */
  note: string | null;
  /** What the AI read (to learn from the owner's corrections). */
  aiName: string;
  aiPrice: string;
  /** Supplier item code / barcode printed on the line. */
  code: string | null;
  qty: number | null;
  /** Product barcode (scanned or typed in Check prices); saved to the product. */
  barcode: string;
  /** Not the same name, but looks like this existing product (owner links it with one tap). */
  suggest?: { p: PCProduct; score: number } | null;
};

const uid = () => Math.random().toString(36).slice(2, 10);
const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
/** Latest price this company charged for the matched product (0 = none from this company). */
/** Product-name key that ignores spaces, dashes, brackets and symbols ("ARIEL 6X(1.5KG) AUTOMATIC" = "ARIEL 6X(1.5KG)AUTOMATIC"). */
const nameKey = (s: string) => s.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, "");
/** Search word for the product lookup: the first real word of the name. */
const firstWord = (s: string) => (s.match(/[A-Za-z\u0600-\u06ff]{2,}/)?.[0] ?? s.trim()).slice(0, 40);
let coAlias: (s: string) => string = (s) => norm(s);
type RecLike = { recs: { s: string | null; p: number; u: PUnit }[]; unit: PUnit; pack: number | null; match: PCProduct | null };
/** Pieces per carton for this line: invoice Packing first, else the product's own number. */
const rowPcs = (r: Pick<RecLike, "pack" | "match">) => r.pack ?? r.match?.pcs_per_ctn ?? null;
/** An older price of this product in the line's unit (0 when it can't be converted). */
const recIn = (r: RecLike, x?: { p: number; u: PUnit }) => (x ? convPrice(x.p, x.u, rowPcs(r), r.unit) ?? 0 : 0);
const lastFor = (r: RecLike, co: string) => recIn(r, r.recs.find((x) => coAlias(x.s ?? "") === coAlias(co)));

/** Canvas → JPEG data URL, longest side ≤ max (same limits as the memo scanner). */
function canvasToDataUrl(c: HTMLCanvasElement, max = 1400, q = 0.8): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL("image/jpeg", q);
  const o = document.createElement("canvas"); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext("2d")!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/jpeg", q);
}

/** Variance of a Laplacian on a small grey copy — low = blurry photo. */
const BLUR_LIMIT = 60;
function sharpness(c: HTMLCanvasElement): number {
  const w = 500, h = Math.max(1, Math.round((c.height / c.width) * w));
  const o = document.createElement("canvas"); o.width = w; o.height = h;
  const g = o.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(c, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const grey = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) grey[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  let sum = 0, sum2 = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const l = 4 * grey[i] - grey[i - 1] - grey[i + 1] - grey[i - w] - grey[i + w];
    sum += l; sum2 += l * l; n++;
  }
  const m = sum / n;
  return sum2 / n - m * m;
}

/** PDF → one canvas per page (max 6), via the PDF.js the app already uses. */
async function pdfToCanvases(file: File): Promise<HTMLCanvasElement[]> {
  const pdfjs: any = await import("pdfjs-dist");
  const worker: any = await import("pdfjs-dist/build/pdf.worker.min.mjs?url");
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
  const out: HTMLCanvasElement[] = [];
  for (let i = 1; i <= Math.min(pdf.numPages, 6); i++) {
    const page = await pdf.getPage(i);
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: Math.min(3, 1800 / Math.max(vp0.width, vp0.height)) });
    const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    out.push(c);
  }
  return out;
}

/** All pages stacked into one JPEG (the memo attachment). */
/** Small JPEG of a page for the reading animation. */
function previewOf(c?: HTMLCanvasElement): string | null {
  if (!c) return null;
  try {
    const w = 260, h = Math.round((c.height / c.width) * w);
    const o = document.createElement("canvas"); o.width = w; o.height = h;
    o.getContext("2d")!.drawImage(c, 0, 0, w, h);
    return o.toDataURL("image/jpeg", 0.7);
  } catch { return null; }
}

async function stitchPages(pages: HTMLCanvasElement[]): Promise<File> {
  const W = Math.min(1400, Math.max(...pages.map((p) => p.width)));
  const hs = pages.map((p) => Math.round(p.height * (W / p.width)));
  const H = Math.min(14000, hs.reduce((a, b) => a + b, 0));
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const g = c.getContext("2d")!; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
  let y = 0;
  pages.forEach((p, i) => { g.drawImage(p, 0, y, W, hs[i]); y += hs[i]; });
  const blob: Blob = await new Promise((ok) => c.toBlob((b) => ok(b!), "image/jpeg", 0.82));
  return new File([blob], `invoice-${Date.now()}.jpg`, { type: "image/jpeg" });
}

export function InvoiceImportDialog({ open, onOpenChange, onImported }: Props) {
  const scan = useServerFn(aiScanInvoiceItems);
  const navigate = useNavigate();
  const imgSearch = useServerFn(searchProductImages);
  const imgSave = useServerFn(saveRemoteProductImage);
  const companiesQ = useCompanies(open);
  const companies = (companiesQ.data as any[]) ?? [];
  const [stage, setStage] = useState<"pick" | "review" | "done">("pick");
  const [result, setResult] = useState<InvoiceItemsResult | null>(null);
  const [companyName, setCompanyName] = useState("");
  /** Master memo date: edited once, applied to every row. */
  const [masterDate, setMasterDate] = useState("");
  const [attachment, setAttachment] = useState<string | null>(null);
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [dedupBusy, setDedupBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickBusy, setPickBusy] = useState(false);
  const [scanRow, setScanRow] = useState<string | null>(null);
  const [multiPick, setMultiPick] = useState<File[] | null>(null);
  const [batch, setBatch] = useState<{ at: number; total: number } | null>(null);
  const savingRef = useRef(false);
  const [bcWarn, setBcWarn] = useState<Record<string, string>>({});
  const [readPrev, setReadPrev] = useState<{ src: string | null; pages: number } | null>(null);
  const [addCo, setAddCo] = useState(false);
  const [findImgRow, setFindImgRow] = useState<string | null>(null);
  const triedImg = useRef(new Set<string>());
  const childClosedAt = useRef(0);
  const allGenRef = useRef(-1);
  /** Tap the picture: first time → find + attach the best one; after that → show the found pictures to choose. */
  async function rowFindImage(key: string) {
    const r = rowsRef.current.find((x) => x.key === key);
    if (!r || !r.name.trim() || r.imgState === "busy") return;
    const k = imageCacheKey(r.name.trim(), null, null);
    if (r.img || triedImg.current.has(k)) { setFindImgRow(key); return; }
    setRow(key, { imgState: "busy" });
    try {
      const url = await autoFindProductImage({ search: imgSearch, save: imgSave }, { name: r.name.trim(), limit: 4 });
      triedImg.current.add(k);
      if (url) setRow(key, { img: url, imgState: "found" });
      else { setRow(key, { imgState: "none" }); setFindImgRow(key); }
    } catch { setRow(key, { imgState: "none" }); setFindImgRow(key); }
  }
  const [linkRow, setLinkRow] = useState<string | null>(null);
  /** Company picked BEFORE the scan ("auto" = let the AI find it). */
  const [pickedCo, setPickedCo] = useState("");
  const [rule, setRule] = useState<InvoiceImportRule | null>(null);
  const rulesQ = useQuery({ queryKey: ["pc-invoice-rules"], enabled: open, queryFn: () => loadInvoiceRules() });
  const matchQ = useQuery({ queryKey: ["pc-match-rules"], enabled: open, queryFn: () => loadMatchRules() });
  const matchRef = useRef(prepareRules([]));
  matchRef.current = useMemo(() => prepareRules(matchQ.data ?? []), [matchQ.data]);
  const draftsQ = useQuery({ queryKey: ["pc-import-drafts"], enabled: open, queryFn: () => listImportDrafts() });
  const [draftId, setDraftId] = useState<string | null>(null);
  const draftIdRef = useRef<string | null>(null);
  const draftSkip = useRef(false);
  const draftChain = useRef<Promise<unknown>>(Promise.resolve());
  const aliasesRef = useRef<Map<string, string>>(new Map());
  const pagesRef = useRef<HTMLCanvasElement[]>([]);
  const addPageRef = useRef<HTMLInputElement>(null);
  const [blurPending, setBlurPending] = useState<File[] | null>(null);
  const [coSheet, setCoSheet] = useState(false);
  const [view, setView] = useState<"save" | "all" | "skip" | "warn">("save");
  const [scanCamState, setScanCamState] = useState<null | "new" | "append">(null);
  const scanCam = scanCamState;
  /** Android app → Google's document scanner (page only, straight, clean); browser → web scanner. */
  const setScanCam = (mode: null | "new" | "append") => {
    if (!mode) { setScanCamState(null); return; }
    if (!pickedCo) { toast.error("Pick the company first."); return; }
    if (nativeScannerAvailable()) {
      void nativeScan(6).then((pages) => { if (pages.length) void onPages(pages, { append: mode === "append" }); })
        .catch((e: any) => { toast.error(e?.message ?? "Scanner failed — using the camera instead"); setScanCamState(mode); });
      return;
    }
    setScanCamState(mode);
  };
  const [dup, setDup] = useState<PCImport | null>(null);
  const [salePct, setSalePct] = useState("15");
  const [done, setDone] = useState<{ saved: number; up: { name: string; old: number; now: number; sale: number | null }[] } | null>(null);
  const [viewMemo, setViewMemo] = useState<{ url: string; title: string } | null>(null);
  const viewUrl = useMemoUrl(viewMemo?.url);
  const [photoBusy, setPhotoBusy] = useState<Record<string, boolean>>({});
  /** Camera photo for one line: same as Add Product — upload, remove background, straighten, white square. */
  async function rowPhoto(key: string, file: File | null) {
    if (!file) return;
    setPhotoBusy((b) => ({ ...b, [key]: true }));
    try {
      const url = await uploadProductImage(file);
      let finalUrl = url;
      try { finalUrl = await cleanProductImage(url); } catch { toast.message("Kept the original photo (background could not be removed)"); }
      setRow(key, { img: finalUrl, imgState: "found" });
    } catch (e: any) { toast.error(e?.message ?? "Photo upload failed"); }
    finally { setPhotoBusy((b) => { const n = { ...b }; delete n[key]; return n; }); }
  }
  const historyQ = useQuery({ queryKey: ["pc-imports"], enabled: open, queryFn: () => listImports(15) });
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
    if (open) { draftIdRef.current = null; draftSkip.current = false; setDraftId(null); setStage("pick"); setResult(null); setRows([]); setAttachment(null); setCompanyName(""); setMasterDate(""); setRule(null); setDup(null); setBlurPending(null); setDone(null); pagesRef.current = []; }
  }, [open]);

  // Draft: every change in Check prices is kept (any device can continue it); removed after a full save.
  useEffect(() => {
    if (!open || stage !== "review" || !result || !rows.length || draftSkip.current) return;
    const t = setTimeout(() => {
      const state = {
        v: 1, result, companyName, masterDate, attachment, pickedCo, salePct,
        rows: rows.map((r) => ({ ...r, imgState: r.imgState === "busy" ? "idle" : r.imgState })),
      };
      const coId = pickedCo && pickedCo !== "auto" ? pickedCo : null;
      draftChain.current = draftChain.current.then(() =>
        saveImportDraft(draftIdRef.current, { company_id: coId, company_name: companyName || null, invoice_no: result.invoice_no ?? null, line_count: rows.length, state })
          .then((id) => { if (!draftSkip.current) { draftIdRef.current = id; setDraftId(id); } })
          .catch(() => {}));
    }, 1200);
    return () => clearTimeout(t);
  }, [open, stage, result, rows, companyName, masterDate, attachment, salePct, pickedCo]);

  async function resumeDraft(d: PCImportDraft) {
    const st = d.state ?? {};
    if (!st.result || !Array.isArray(st.rows)) { toast.error("This draft could not be opened."); return; }
    genRef.current++;
    draftSkip.current = false; draftIdRef.current = d.id; setDraftId(d.id);
    pagesRef.current = [];
    setResult(st.result); setCompanyName(st.companyName ?? ""); setMasterDate(st.masterDate ?? "");
    setAttachment(st.attachment ?? null); setPickedCo(st.pickedCo ?? ""); setSalePct(st.salePct ?? "15");
    setRows((st.rows as ImportRow[]).map((r) => ({ ...r, requestId: r.requestId ?? crypto.randomUUID(), unit: r.unit ?? "ctn", pack: r.pack ?? packFromName(r.name ?? ""), recs: (r.recs ?? []).map((x: any) => ({ ...x, u: x.u ?? "ctn" })) })));
    setBcWarn({}); setView("save");
    const coId = st.pickedCo && st.pickedCo !== "auto" ? st.pickedCo : d.company_id;
    setRule(coId ? rulesQ.data?.get(coId) ?? null : null);
    aliasesRef.current = coId ? await loadNameAliases(coId).catch(() => new Map()) : new Map();
    setDup(null);
    if (coId && st.result.invoice_no) findImport(coId, st.result.invoice_no).then(setDup).catch(() => {});
    setStage("review");
    if (st.needsCheck) { const gen = genRef.current; void dedup(st.rows as ImportRow[], st.companyName ?? "").then(() => autoFindImages(gen)); }
  }
  async function discardDraft(id: string) {
    try { await deleteImportDraft(id); toast.success("Draft removed"); } catch (e: any) { toast.error(e?.message ?? "Could not remove the draft"); }
    void draftsQ.refetch();
  }

  useEffect(() => { if (open && stage === "pick") void draftsQ.refetch(); }, [open, stage]); // eslint-disable-line react-hooks/exhaustive-deps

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

  /** Files picked (photos, several pages, or a PDF) → pages → blur check → one stitched memo
   *  attachment → AI reads every page → review rows. `append` adds pages to the current review. */
  async function onPick(files: File[], opts: { append?: boolean; force?: boolean; asOne?: boolean } = {}) {
    if (!files.length) return;
    if (files.length > 1 && !opts.append && !opts.asOne && !opts.force) { setMultiPick(files); return; }
    const pages: HTMLCanvasElement[] = [];
    try {
      setPickBusy(true);
      for (const f of files) {
        if (f.type === "application/pdf" || /\.pdf$/i.test(f.name)) pages.push(...await pdfToCanvases(f));
        else if (!f.type || f.type.startsWith("image/") || /\.(heic|heif)$/i.test(f.name)) pages.push(await fileToCanvas(await toJpegIfHeic(f), 4000));
        else { toast.error(`${f.name}: only photos or PDF work here.`); return; }
      }
    } catch (e: any) { toast.error(e?.message ?? "Could not open the file"); return; }
    finally { setPickBusy(false); }
    if (!pages.length) { toast.error("No pages found in that file."); return; }
    if (!opts.force && pages.some((c) => sharpness(c) < BLUR_LIMIT)) { setBlurPending(files); return; }
    setBlurPending(null);
    await onPages(pages, opts);
  }

  /** Several separate invoices at once: each photo (or PDF) is read on its own and kept as a draft. */
  async function readMany(files: File[]) {
    setMultiPick(null);
    let ok = 0, failed = 0;
    for (let i = 0; i < files.length; i++) {
      setBatch({ at: i + 1, total: files.length });
      const f = files[i];
      try {
        const pages = f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? await pdfToCanvases(f) : [await fileToCanvas(await toJpegIfHeic(f), 4000)];
        if (await onPages(pages.slice(0, 6), { batch: true })) ok++; else failed++;
      } catch { failed++; }
    }
    setBatch(null);
    void draftsQ.refetch();
    if (ok) toast.success(`${ok} invoice(s) read — open each one under “Unfinished” to check and save.`);
    if (failed) toast.error(`${failed} invoice(s) could not be read — try them again one by one.`);
  }

  /** Pages (scanned or opened) → AI reads every page → review rows. */
  async function onPages(pages: HTMLCanvasElement[], opts: { append?: boolean; batch?: boolean } = {}): Promise<boolean> {
    if (!pages.length) return false;
    if (!pickedCo) { toast.error("Pick the company first."); return false; }
    // Background refresh (e.g. coming back from the gallery) must not block the scan: use the list we have,
    // and only wait for it when there is no list yet.
    let coList = companies as any[];
    if (!coList.length) {
      const r = await companiesQ.refetch();
      coList = (r.data as any[]) ?? [];
      if (!coList.length) { toast.error("Company list could not load — check the internet and try again."); return false; }
    }
    if ((opts.append ? pagesRef.current.length : 0) + pages.length > 6) { toast.error("Max 6 pages per invoice."); return false; }
    setPickBusy(true);
    setReadPrev({ src: previewOf(pages[0]), pages: pages.length });
    try {
      const allPages = opts.append ? [...pagesRef.current, ...pages] : pages;
      pagesRef.current = allPages;
      // One memo attachment for the whole invoice: all pages stacked.
      const memoUpload = uploadMemo(await stitchPages(allPages)).catch(() => null);

      const rules = rulesQ.data ?? ((await loadInvoiceRules().catch(() => new Map())) as Map<string, InvoiceImportRule>);
      let pc = pickedCo !== "auto" ? coList.find((c) => c.id === pickedCo) : null;
      let ru = pc ? rules.get(pc.id) ?? null : null;
      const exCache = new Map<string, string[]>();
      const examples = async (id: string) => exCache.get(id) ?? (exCache.set(id, await correctionExamples(id).catch(() => [])), exCache.get(id)!);
      const one = async (image: string, c: any, rr: InvoiceImportRule | null) => scan({ data: c
        ? { image, companies: [], examples: await examples(c.id), company: { k: c.id, n: c.name, a: c.arabic_name || undefined, v: c.vat_number || undefined, rule: rr?.instructions || undefined } }
        : { image, companies: aiCompanies, rules: [...rules.values()].map((x) => ({ k: x.company_id, text: x.instructions })) } });

      const results: InvoiceItemsResult[] = [];
      for (const pg of pages) {
        const image = canvasToDataUrl(pg);
        let r: InvoiceItemsResult = await one(image, pc, ru);
        if (!pc && r.company_key) {
          const c2 = coList.find((c) => c.id === r.company_key);
          const ru2 = rules.get(r.company_key) ?? null;
          if (c2) {
            pc = c2; ru = ru2; if (!opts.batch) setPickedCo(c2.id);
            // AI found a taught company → read again focused on that company's rules (much more exact).
            if (ru2) r = await one(image, c2, ru2);
          }
        }
        results.push(r);
      }
      if (!opts.batch) setRule(ru);
      const coId = pc?.id ?? null;
      if (!opts.append && !opts.batch) aliasesRef.current = coId ? await loadNameAliases(coId).catch(() => new Map()) : new Map();

      const head = results[0];
      const merged: InvoiceItemsResult = opts.append && result
        ? { ...result, items: [...result.items, ...results.flatMap((x) => x.items)], total_after_tax: result.total_after_tax ?? head.total_after_tax }
        : {
            ...head,
            company_key: coId ?? head.company_key,
            invoice_no: results.map((x) => x.invoice_no).find(Boolean) ?? null,
            invoice_date: results.map((x) => x.invoice_date).find(Boolean) ?? null,
            total_after_tax: [...results].reverse().map((x) => x.total_after_tax).find((x) => x != null) ?? null,
            items: results.flatMap((x) => x.items),
            totals_match: results.every((x) => x.totals_match !== false),
          };
      if (!opts.batch) setResult(merged);
      const co = opts.append ? companyName : (pc?.name ?? head.company_text ?? "");
      if (!opts.append && !opts.batch) setCompanyName(co);
      const date = opts.append ? (masterDate || riyadhToday()) : (merged.invoice_date || riyadhToday());
      if (!opts.append && !opts.batch) setMasterDate(date);
      const fresh = results.flatMap((x) => x.items).map((it): ImportRow => {
        // Line check: qty × unit price must equal the printed line amount; if not, trust the line amount.
        let price = it.unit_price;
        let note: string | null = null;
        if (it.line_total != null && it.line_total > 0) {
          const q = it.qty && it.qty > 0 ? it.qty : 1;
          const want = Math.round((it.line_total / q) * 100) / 100;
          if (price == null || Math.abs(price * q - it.line_total) > Math.max(0.05, it.line_total * 0.02)) {
            note = price == null ? `from line total ${it.line_total.toFixed(2)} ÷ ${q}` : `fixed: ${price.toFixed(2)} × ${q} ≠ line total ${it.line_total.toFixed(2)}`;
            price = want;
          }
        }
        return {
          requestId: crypto.randomUUID(), key: uid(), invoiceName: it.name, name: it.name,
          price: price != null ? String(price) : "", sale: "", date,
          include: true, img: null, imgState: "idle", match: null, recs: [], linked: false, note,
          aiName: it.name, aiPrice: price != null ? String(price) : "", code: it.code ?? null, qty: it.qty ?? null, barcode: "",
          unit: it.unit ?? "ctn", pack: it.packing ?? packFromName(it.name),
        };
      });
      const att = await memoUpload;
      if (!att) throw new Error("Invoice upload failed. Please retry the scan.");
      if (opts.batch) {
        // Several separate invoices: each one becomes a draft, checked later from "Unfinished".
        await saveImportDraft(null, {
          company_id: coId, company_name: co || null, invoice_no: merged.invoice_no ?? null, line_count: fresh.length,
          state: { v: 1, result: merged, companyName: co, masterDate: date, attachment: att, pickedCo: coId ?? pickedCo, salePct, rows: fresh, needsCheck: true },
        });
        return true;
      }
      genRef.current++;
      const gen = genRef.current;
      if (!opts.append) { draftIdRef.current = null; setDraftId(null); draftSkip.current = false; }
      setRows((rs) => (opts.append ? [...rs, ...fresh] : fresh));
      setStage("review");
      setAttachment(att);
      // Same invoice imported before?
      setDup(null);
      if (!opts.append && coId && merged.invoice_no) findImport(coId, merged.invoice_no).then(setDup).catch(() => {});
      void dedup(fresh, co).then(() => autoFindImages(gen));
      return true;
    } catch (e: any) {
      toast.error(e?.message ?? "Could not read this invoice");
      return false;
    } finally { setPickBusy(false); setReadPrev(null); }
  }

  /** Same-name products already in the list? Same price from this company → unchecked (skip);
   *  different price or first price from this company → checked as update. */
  async function checkRows(list: ImportRow[], co: string) {
    const names = [...new Set(list.map((r) => nameKey(r.name)).filter(Boolean))];
    const found = new Map<string, PCProduct | null>();
    const pool = new Map<string, PCProduct[]>();
    await Promise.all(names.map(async (n) => {
      const src = list.find((r) => nameKey(r.name) === n)!;
      const res = await searchProducts({ q: firstWord(src.name), limit: 200 }).catch(() => [] as PCProduct[]);
      found.set(n, res.find((p) => nameKey(p.name) === n) ?? null);
      pool.set(n, res);
    }));
    await Promise.all(list.map(async (r) => {
      const aliasId = (r.code ? aliasesRef.current.get(codeKey(r.code)) : undefined)
        ?? aliasesRef.current.get(aliasKey(r.invoiceName)) ?? aliasesRef.current.get(aliasKey(r.name));
      const viaAlias = aliasId ? await getProductById(aliasId).catch(() => null) : null;
      const m = viaAlias ?? found.get(nameKey(r.name)) ?? null;
      const recs = m
        ? (await loadRecords(m.id, { from: null, to: null, supplier: null }).catch(() => [])).map((x) => ({ s: x.supplier_name, p: Number(x.purchase_price), u: x.price_unit }))
        : [];
      const rl: RecLike = { recs, unit: r.unit, pack: r.pack, match: m };
      const last = m ? lastFor(rl, co) : 0;
      const same = !!m && last > 0 && Math.abs(Number(r.price) - last) < 0.005;
      const ref = last || recIn(rl, recs[0]);
      const odd = ref > 0 && Math.abs(Number(r.price) - ref) / ref > 0.3;
      const suggest = m ? null : bestLookalike(r.name, pool.get(nameKey(r.name)) ?? [], matchRef.current);
      setRows((rs) => rs.map((x) => x.key === r.key ? { ...x, match: m, recs, include: !same && !odd, linked: !!viaAlias, barcode: x.barcode || m?.barcode || "", suggest } : x));
    }));
  }
  /** Barcode already used by another product? Warn (the owner decides). */
  async function checkBarcode(key: string, code: string) {
    const c = code.trim();
    const row = rowsRef.current.find((x) => x.key === key);
    if (!c || !row) { setBcWarn((w) => ({ ...w, [key]: "" })); return; }
    const hit = (await searchProducts({ q: c, category: null, limit: 5 }).catch(() => [])).find((p) => (p.barcode ?? "") === c);
    const other = hit && hit.id !== row.match?.id ? hit : null;
    const dupInList = rowsRef.current.some((x) => x.key !== key && x.barcode.trim() === c);
    setBcWarn((w) => ({ ...w, [key]: other ? `This barcode is already on "${other.name}" — link to it instead?` : dupInList ? "Same barcode is on another line of this invoice." : "" }));
  }
  /** Owner links an invoice line to an existing product by hand (remembered on save). */
  async function linkTo(key: string, p: PCProduct) {
    const recs = (await loadRecords(p.id, { from: null, to: null, supplier: null }).catch(() => [])).map((x) => ({ s: x.supplier_name, p: Number(x.purchase_price), u: x.price_unit }));
    setRows((rs) => rs.map((x) => {
      if (x.key !== key) return x;
      const last = lastFor({ recs, unit: x.unit, pack: x.pack, match: p }, companyName);
      return { ...x, match: p, recs, linked: true, suggest: null, include: !(last > 0 && Math.abs(Number(x.price) - last) < 0.005), img: x.img ?? p.image_url ?? null, barcode: x.barcode || p.barcode || "" };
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
  async function autoFindImages(gen: number, search = false) {
    for (const key of rowsRef.current.map((r) => r.key)) {
      if (genRef.current !== gen || !openRef.current) return;
      const r = rowsRef.current.find((x) => x.key === key);
      if (!r || !r.include || !r.name.trim() || r.img || (!r.match && r.suggest)) continue; // unchecked rows and look-alikes cost no image credit
      if (r.match) { // product already exists → use its picture, never search again
        setRow(r.key, r.match.image_url ? { img: r.match.image_url, imgState: "found" } : { imgState: "none" });
        continue;
      }
      if (!search) continue; // new products: only when the user taps Find / Find all images
      if (triedImg.current.has(imageCacheKey(r.name.trim(), null, null))) continue;
      setRow(r.key, { imgState: "busy" });
      try {
        // same as Add Product → Find image: best picture, results cached so the picker shows them again
        const url = await autoFindProductImage({ search: imgSearch, save: imgSave }, { name: r.name.trim(), limit: 4 });
        triedImg.current.add(imageCacheKey(r.name.trim(), null, null));
        if (genRef.current !== gen || !openRef.current) return;
        setRow(r.key, url ? { img: url, imgState: "found" } : { imgState: "none" });
      } catch {
        setRow(r.key, { imgState: "none" });
      }
    }
  }

  function rowStatus(r: ImportRow): { label: string; tone: "new" | "skip" | "update" | "odd" } {
    if (!r.match) return { label: "New product", tone: "new" };
    const last = lastFor(r, companyName);
    const u = r.unit === "pc" ? "/pc" : "/ctn";
    if (last > 0 && Math.abs(Number(r.price) - last) < 0.005) return { label: "Already added, same price — skip", tone: "skip" };
    if (!last && r.recs.some((x) => coAlias(x.s ?? "") === coAlias(companyName)) && !rowPcs(r))
      return { label: "Last price was in another unit — set Packing to compare", tone: "update" };
    const ref = last || recIn(r, r.recs[0]);
    if (ref > 0 && Math.abs(Number(r.price) - ref) / ref > 0.3)
      return { label: `Check price! Was ${ref.toFixed(2)}${u} — tick to save`, tone: "odd" };
    return { label: last > 0 ? `${Number(r.price) > last ? "↑" : "↓"} was ${last.toFixed(2)}${u} — update` : "Exists — first price from this company", tone: "update" };
  }

  /** One row: existing product → add its price record + merge sale/image; new → create both. */
  async function saveOne(r: ImportRow, co: string | null): Promise<void> {
    const coId = (companies as any[]).find((c) => norm(c.name) === norm(co ?? ""))?.id ?? null;
    const sale = r.sale.trim() !== "" ? Number(r.sale) : null;
    if (sale != null && (!Number.isFinite(sale) || sale < 0)) throw new Error("Invalid sale price");
    const rec = {
      record_date: masterDate || r.date,
      market_name: null,
      supplier_name: co,
      purchase_price: Number(r.price),
      price_unit: r.unit,
      selling_price: null,
      offer_price: null,
      notes: null,
      image_url: attachment,
    };
    const update: Partial<PCProductInput> = {
      ...(sale != null ? { sale_price: sale, sale_price_unit: r.unit } : {}),
      ...(r.pack && !r.match?.pcs_per_ctn ? { pcs_per_ctn: r.pack } : {}),
      ...(r.img ? { image_url: r.img } : {}),
      ...(r.barcode.trim() ? { barcode: r.barcode.trim() } : {}),
    };
    const product = await saveProductPrices(r.requestId, r.match?.id ?? null,
      r.match ? changedFields<Partial<PCProductInput>>(r.match, update) :
        { ...update, name: r.name.trim(), sale_price_unit: r.unit }, [rec]);
    if (coId && (r.code || nameKey(r.invoiceName) !== nameKey(product.name))) {
      await saveNameAlias(coId, r.invoiceName, product.id, r.code).catch(() => {});
    }
  }

  // Approval requests are not committed prices. Keep those rows in the draft.
  /** One save at a time — a double tap used to save the whole invoice twice. */
  async function saveAll(toPt = false) {
    if (savingRef.current) return;
    savingRef.current = true;
    try { await saveAllOnce(toPt); } finally { savingRef.current = false; }
  }
  async function saveAllOnce(toPt = false) {
    // Name memory also for linked rows that are skipped (same price).
    const coIdNow = (companies as any[]).find((c) => norm(c.name) === norm(companyName))?.id ?? null;
    if (coIdNow) await Promise.all(rows.filter((r) => !r.include && r.match && (r.linked || r.code) && (r.code || nameKey(r.invoiceName) !== nameKey(r.match.name)))
      .map((r) => saveNameAlias(coIdNow, r.invoiceName, r.match!.id, r.code).catch(() => {})));
    const toSave = rows.filter((r) => r.include && r.name.trim());
    if (!toSave.length) {
      if (toPt) { await toPurchaseTax(); return; }
      toast.error("Nothing to save — tick the rows you want to import."); return;
    }
    if (!companyName.trim()) { toast.error("Pick the company first."); return; }
    if (result?.invoice_date && masterDate && masterDate !== result.invoice_date
      && !window.confirm(`Invoice shows ${fmtDate(result.invoice_date)} but you picked ${fmtDate(masterDate)}. Save anyway?`)) return;
    const bad = toSave.find((r) => !Number.isFinite(Number(r.price)) || !(Number(r.price) > 0) || !(masterDate || r.date));
    if (bad) { toast.error(`“${bad.name}” still needs a buy price and an invoice date.`); return; }
    setSaving(true);
    const co = companyName.trim() || null;
    const out = { ok: 0, pending: 0, blocked: 0, failed: [] as string[] };
    for (const r of toSave) {
      try {
        await saveOne(r, co);
        out.ok++;
      } catch (e: any) {
        const rule = parseEntryRuleError(e);
        if (rule?.kind === "approval") out.pending++;
        if (rule?.kind === "blocked") out.blocked++;
        handleEntryRuleError(e);
        out.failed.push(r.key);
      }
    }
    setSaving(false);
    const coLabel = co ? ` from ${co}` : "";
    if (out.ok) {
      resetSearchIndex();
      onImported?.();
      // Learn: what the owner changed before saving (read errors, not product links).
      const corr: PCCorrection[] = [];
      let fixedLines = 0;
      for (const r of toSave) {
        if (out.failed.includes(r.key)) continue;
        let fixed = false;
        if (r.aiPrice && r.price.trim() && Math.abs(Number(r.price) - Number(r.aiPrice)) > 0.004) {
          corr.push({ field: "price", ai_value: r.aiPrice, final_value: r.price, line_text: r.invoiceName }); fixed = true;
        }
        if (!r.linked && nameKey(r.name) !== nameKey(r.aiName)) { corr.push({ field: "name", ai_value: r.aiName, final_value: r.name, line_text: r.invoiceName }); fixed = true; }
        if (fixed) fixedLines++;
      }
      if (coIdNow && corr.length) void saveCorrections(coIdNow, corr).catch(() => {});
      void logImport({
        company_id: coIdNow, company_name: co, invoice_no: result?.invoice_no ?? null, invoice_date: masterDate || null,
        total: result?.total_after_tax ?? null, lines_saved: out.ok, lines_skipped: rows.length - toSave.length, attachment_url: attachment,
        lines_total: rows.length - out.failed.length, lines_corrected: fixedLines,
      } as any).then(() => historyQ.refetch()).catch(() => {});
    }
    if (out.failed.length) {
      // Keep only the rows that did not save, so they can be fixed and saved again.
      setRows((rs) => rs.filter((x) => out.failed.includes(x.key)));
      toast.error(`${out.ok} saved${coLabel}, ${out.pending} awaiting approval, ${out.blocked} blocked, ${out.failed.length - out.pending - out.blocked} failed. Retry remaining rows after review.`);
      return;
    }
    toast.success(`Imported ${out.ok} product price(s)${coLabel}.`);
    draftSkip.current = true;
    const doneDraft = draftIdRef.current;
    draftIdRef.current = null; setDraftId(null);
    if (doneDraft) void draftChain.current.then(() => deleteImportDraft(doneDraft)).catch(() => {}).then(() => draftsQ.refetch());
    // Price went up vs the last known price → show a short list so the sale price can be checked.
    const up = toSave.filter((r) => r.match).map((r) => {
      const old = lastFor(r, companyName) || recIn(r, r.recs[0]);
      return { name: r.match!.name, old, now: Number(r.price), sale: r.sale.trim() ? Number(r.sale) : r.match!.sale_price ?? null };
    }).filter((x) => x.old > 0 && x.now > x.old + 0.004);
    if (toPt) {
      if (up.length) toast.warning(`${up.length} product(s) got more expensive — check their sale price later.`);
      await toPurchaseTax(); return;
    }
    if (up.length) { setDone({ saved: out.ok, up }); setStage("done" as any); return; }
    onOpenChange(false);
  }

  /** Fill empty Sale price boxes: buy price + N %. */
  function applySalePct() {
    const pct = Number(salePct);
    if (!(pct >= 0)) { toast.error("Type a percent, e.g. 15"); return; }
    setRows((rs) => rs.map((r) => (r.sale.trim() || !(Number(r.price) > 0)) ? r
      : { ...r, sale: (Math.round(Number(r.price) * (1 + pct / 100) * 100) / 100).toFixed(2) }));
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

  /** Cheapest latest price from ANOTHER company for this row's product. */
  function cheaper(r: ImportRow): { co: string; p: number } | null {
    if (!r.match || !(Number(r.price) > 0)) return null;
    const seen = new Set<string>();
    let best: { co: string; p: number } | null = null;
    for (const x of r.recs) { // newest first → first per company = its latest price
      const k = coAlias(x.s ?? ""); if (!x.s || seen.has(k)) continue; seen.add(k);
      if (k === coAlias(companyName)) continue;
      const xp = recIn(r, x);
      if (xp > 0 && xp < Number(r.price) - 0.004 && (!best || xp < best.p)) {
        const c = (companies as any[]).find((c) => [c.code, c.name, c.legal_name, c.arabic_name].some((v) => v && norm(v) === norm(x.s!)));
        best = { co: companyShort(c) || x.s, p: xp };
      }
    }
    return best;
  }

  /** Hand this invoice to Purchase Tax → New Entry (same scan, no second AI call). */
  async function toPurchaseTax() {
    if (!result) return;
    const coId = (companies as any[]).find((c) => norm(c.name) === norm(companyName))?.id ?? result.company_key ?? null;
    const sum = rows.reduce((t, r) => t + (Number(r.price) || 0) * (r.qty && r.qty > 0 ? r.qty : 1), 0);
    const file = pagesRef.current.length ? await stitchPages(pagesRef.current) : null;
    if (!file) { toast.error("Scan the invoice again first."); return; }
    setPtHandoff({
      company_text: result.company_text, company_key: coId, vat_number: result.vat_number, invoice_no: result.invoice_no,
      invoice_date: masterDate || result.invoice_date, total_before_tax: null, vat_amount: null,
      total_after_tax: result.total_after_tax ?? (sum > 0 ? Math.round(sum * 100) / 100 : null),
      item: null, seller: result.seller, by: result.by,
    }, file);
    onOpenChange(false);
    void navigate({ to: "/purchase-tax" as any });
  }

  const linkRowObj = rows.find((r) => r.key === linkRow) ?? null;
  const findRow = rows.find((r) => r.key === findImgRow) ?? null;
  const included = rows.filter((r) => r.include).length;
  const existing = rows.filter((r) => r.match).length;

  const pickedObj = pickedCo && pickedCo !== "auto" ? (companies as any[]).find((c) => c.id === pickedCo) : null;
  const ruled = new Set(rulesMap ? [...rulesMap.keys()] : []);
  const dateOff = !!(result?.invoice_date && masterDate && masterDate !== result.invoice_date);
  const coObj = (companies as any[]).find((c) => norm(c.name) === norm(companyName)) ?? null;
  const kNew = rows.filter((r) => !r.match).length;
  const kChanged = rows.filter((r) => { const t = rowStatus(r).tone; return t === "update" || t === "odd"; }).length;
  const kSame = rows.filter((r) => rowStatus(r).tone === "skip").length;
  const kWarn = rows.filter((r) => rowStatus(r).tone === "odd" || !!r.note).length;
  const shown = rows.filter((r) => view === "all" ? true : view === "save" ? r.include : view === "skip" ? !r.include : (rowStatus(r).tone === "odd" || !!r.note));
  const fmtDate = (d: string) => d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "—";
  const stepOn = stage === "pick" ? 1 : stage === "review" ? 2 : 3;

  return (
    <>
      <Dialog open={open} onOpenChange={(v) => {
        // a small popup on top (or one that just closed) must not close the whole import
        if (!v && (savingRef.current || linkRow || findImgRow || addCo || coSheet || Date.now() - childClosedAt.current < 700)) return;
        onOpenChange(v);
      }}>
        <DialogContent className="max-w-2xl h-[92dvh] sm:max-h-[92dvh] p-0 flex flex-col gap-0 overflow-hidden bg-background" data-no-swipe
          onOpenAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => { if (linkRow || findImgRow || addCo || coSheet) e.preventDefault(); }}>
          {/* Header */}
          <DialogHeader className="px-4 pt-4 pb-3 space-y-3 text-left">
            <div className="flex items-center gap-3 pr-8">
              {stage === "review"
                ? <button type="button" aria-label="Back" disabled={saving} onClick={() => setStage("pick")} className="h-9 w-9 shrink-0 rounded-xl bg-muted grid place-items-center"><ChevronLeft className="h-5 w-5" /></button>
                : <div className="h-9 w-9 shrink-0 rounded-xl bg-primary/10 text-primary grid place-items-center"><Sparkles className="h-4.5 w-4.5" /></div>}
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold tracking-tight leading-tight">{stage === "review" ? "Check prices" : "Import from Invoice"}</DialogTitle>
                <p className="text-[11.5px] text-muted-foreground truncate">
                  {stage === "review" && result ? `${companyShort(coObj) || companyName || "—"}${result.invoice_no ? ` · Inv ${result.invoice_no}` : ""}` : "Scan → check → save"}
                </p>
              </div>
            </div>
            <div className="flex gap-1.5">{[1, 2, 3].map((n) => <div key={n} className={cn("h-1 flex-1 rounded-full", n <= stepOn ? "bg-primary" : "bg-muted")} />)}</div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
            {stage === "pick" && (
              <>
                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1 pt-1">1 · Whose invoice?</div>
                <button type="button" disabled={pickBusy} onClick={() => setCoSheet(true)}
                  className="flex w-full items-center gap-3 rounded-2xl border bg-card px-3 py-2.5 text-left shadow-sm">
                  {pickedCo === "auto" ? (
                    <><div className="h-9 w-9 shrink-0 rounded-xl bg-primary text-primary-foreground grid place-items-center"><Sparkles className="h-4 w-4" /></div>
                      <div className="min-w-0 flex-1"><div className="text-sm font-semibold">Not sure — try AI</div><div className="text-[11px] text-muted-foreground">AI finds the company from the invoice</div></div></>
                  ) : pickedObj ? (
                    <><div className={cn("h-9 w-9 shrink-0 rounded-xl grid place-items-center text-xs font-bold", ruled.has(pickedObj.id) ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>{companyShort(pickedObj).slice(0, 2).toUpperCase()}</div>
                      <div className="min-w-0 flex-1"><div className="truncate text-sm font-semibold">{companyShort(pickedObj)}</div><div className="truncate text-[11px] text-muted-foreground">{pickedObj.legal_name || pickedObj.name}</div></div></>
                  ) : (
                    <><Search className="h-4.5 w-4.5 text-muted-foreground" /><span className="flex-1 text-sm text-muted-foreground">Tap to pick the company</span></>
                  )}
                  {pickedCo && <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">Change</span>}
                </button>

                <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1 pt-1">2 · Add the invoice</div>
                {pickBusy && readPrev ? <InvoiceReadingAnim preview={readPrev.src} pages={readPrev.pages} /> : (
                <button type="button" disabled={pickBusy} onClick={() => setScanCam("new")}
                  className={cn("flex w-full items-center gap-4 rounded-3xl px-5 py-6 text-left text-primary-foreground shadow-lg shadow-primary/25 bg-gradient-to-br from-primary to-teal-500 transition",
                    (!pickedCo || pickBusy) && "opacity-60")}>
                  <div className="h-14 w-14 shrink-0 rounded-2xl bg-white/20 grid place-items-center">
                    {pickBusy ? <Loader2 className="h-7 w-7 animate-spin" /> : <ScanLine className="h-7 w-7" />}
                  </div>
                  <div>
                    <div className="text-lg font-bold">{pickBusy ? "Reading invoice…" : "Scan invoice"}</div>
                    <div className="text-xs opacity-90">{pickBusy ? "Takes a few seconds" : "Page only · straight · clean"}</div>
                  </div>
                </button>
                )}
                <div className="grid grid-cols-2 gap-2">
                  <Button variant="outline" className="h-11 gap-2 rounded-2xl bg-card" disabled={pickBusy} onClick={() => { if (!pickedCo) { toast.error("Pick the company first."); return; } galRef.current?.click(); }}>
                    <ImageIcon className="h-4 w-4" /> Gallery
                  </Button>
                  <Button variant="outline" className="h-11 gap-2 rounded-2xl bg-card" disabled={pickBusy} onClick={() => { if (!pickedCo) { toast.error("Pick the company first."); return; } galRef.current?.click(); }}>
                    <FileText className="h-4 w-4" /> PDF
                  </Button>
                </div>
                <input ref={camRef} type="file" accept="image/*" capture="environment" className="hidden"
                  onChange={(e) => { void onPick([...(e.target.files ?? [])]); e.target.value = ""; }} />
                <input ref={galRef} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden"
                  onChange={(e) => { void onPick([...(e.target.files ?? [])]); e.target.value = ""; }} />
                {blurPending && (
                  <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                    <div className="text-sm font-semibold text-amber-700 dark:text-amber-400">⚠ Photo looks blurry — AI may misread prices</div>
                    <div className="text-[11px] text-muted-foreground">Retake it straight, in good light, with the whole page inside.</div>
                    <div className="grid grid-cols-2 gap-2">
                      <Button variant="outline" className="h-10 rounded-xl" onClick={() => { setBlurPending(null); setScanCam("new"); }}>Retake</Button>
                      <Button variant="outline" className="h-10 rounded-xl" disabled={pickBusy} onClick={() => void onPick(blurPending, { force: true, asOne: true })}>Use anyway</Button>
                    </div>
                  </div>
                )}
                {multiPick && (
                  <div className="rounded-2xl border border-primary/40 bg-primary/5 p-3 space-y-2">
                    <div className="text-sm font-semibold">{multiPick.length} files picked — what are they?</div>
                    <div className="grid grid-cols-1 gap-2">
                      <Button className="h-11 rounded-xl justify-start gap-2" disabled={pickBusy} onClick={() => void readMany(multiPick)}>
                        <FileText className="h-4 w-4" /> {multiPick.length} separate invoices
                      </Button>
                      <Button variant="outline" className="h-11 rounded-xl justify-start gap-2" disabled={pickBusy || multiPick.length > 6}
                        onClick={() => { const f = multiPick; setMultiPick(null); void onPick(f, { asOne: true }); }}>
                        <ImageIcon className="h-4 w-4" /> Pages of ONE invoice{multiPick.length > 6 ? " (max 6)" : ""}
                      </Button>
                      <button type="button" className="text-[11px] font-semibold text-muted-foreground" onClick={() => setMultiPick(null)}>Cancel</button>
                    </div>
                    <div className="text-[11px] text-muted-foreground">Separate invoices are read one by one and wait under “Unfinished” for you to check and save.</div>
                  </div>
                )}
                {batch && (
                  <div className="rounded-2xl border bg-card px-3 py-2 text-sm font-semibold">
                    Reading invoice {batch.at} of {batch.total}… <span className="text-[11px] font-normal text-muted-foreground">keep this page open</span>
                  </div>
                )}
                {!!draftsQ.data?.length && (
                  <>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 px-1 pt-1">Unfinished</div>
                    <div className="space-y-1.5">
                      {draftsQ.data.map((d) => {
                        const dc = (companies as any[]).find((c) => c.id === d.company_id);
                        return (
                          <div key={d.id} className="flex items-center gap-2.5 rounded-2xl border border-amber-500/40 bg-amber-500/5 px-3 py-2">
                            <div className="h-8 w-8 shrink-0 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-400 grid place-items-center text-[11px] font-bold">{(companyShort(dc) || d.company_name || "?").slice(0, 2).toUpperCase()}</div>
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-semibold">{companyShort(dc) || d.company_name || "—"}{d.invoice_no ? ` · Inv ${d.invoice_no}` : ""}</div>
                              <div className="text-[10.5px] text-muted-foreground">{d.line_count} lines · {new Date(d.updated_at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</div>
                            </div>
                            <button type="button" onClick={() => void discardDraft(d.id)} className="shrink-0 rounded-full px-2 py-1 text-[11px] font-semibold text-muted-foreground">Discard</button>
                            <button type="button" onClick={() => void resumeDraft(d)} className="shrink-0 rounded-full bg-primary px-3 py-1 text-[11px] font-bold text-primary-foreground">Continue</button>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
                {!!historyQ.data?.length && (
                  <>
                    <div className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground px-1 pt-1">Recent</div>
                    <div className="space-y-1.5">
                      {historyQ.data.slice(0, 6).map((h) => {
                        const hc = (companies as any[]).find((c) => c.id === h.company_id);
                        return (
                          <button key={h.id} type="button" disabled={!h.attachment_url}
                            onClick={() => h.attachment_url && setViewMemo({ url: h.attachment_url, title: `${h.invoice_no ? `Inv ${h.invoice_no} · ` : ""}${companyShort(hc) || h.company_name || ""}` })}
                            className="w-full text-left flex items-center gap-3 rounded-2xl border bg-card px-3 py-2 active:bg-accent/60 disabled:opacity-100">
                            {h.attachment_url && !/\.pdf(\?|$)/i.test(h.attachment_url)
                              ? <MemoThumbnail value={h.attachment_url} className="h-10 w-10 shrink-0 object-cover border rounded-xl" />
                              : <div className="h-10 w-10 shrink-0 rounded-[10px] bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 grid place-items-center text-[11px] font-bold">{(companyShort(hc) || h.company_name || "?").slice(0, 2).toUpperCase()}</div>}
                            <div className="min-w-0 flex-1">
                              <div className="truncate text-[12.5px] font-semibold">{h.invoice_no ? `Inv ${h.invoice_no} · ` : ""}{companyShort(hc) || h.company_name || "—"}</div>
                              <div className="text-[10.5px] text-muted-foreground">{new Date(h.created_at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} · {h.lines_saved} saved</div>
                            </div>
                            {h.attachment_url ? <span className="shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[10.5px] font-bold text-primary">View</span> : <span className="shrink-0 text-[10.5px] text-muted-foreground">no photo</span>}
                          </button>
                        );
                      })}
                    </div>
                  </>
                )}
              </>
            )}

            {stage === "review" && result && (
              <>
                {/* Invoice card: company + memo date */}
                <div className="rounded-3xl border bg-card p-3 space-y-2.5 shadow-sm">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 shrink-0 rounded-xl bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 grid place-items-center text-xs font-bold">
                      {(companyShort(coObj) || companyName || "?").slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <CompanyCombo value={companyName} onChange={setCompanyName} placeholder="Pick the company" />
                    </div>
                    {result.seller && !coObj && (
                      <Button type="button" size="sm" variant="outline" className="shrink-0 h-9 rounded-xl gap-1" onClick={() => setAddCo(true)}>
                        <Plus className="h-3.5 w-3.5" /> Add
                      </Button>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground px-0.5">
                    {result.invoice_no && <span>Inv <b className="text-foreground">{result.invoice_no}</b></span>}
                    {result.total_after_tax != null && <span>Total <b className="text-foreground">{result.total_after_tax.toFixed(2)}</b></span>}
                    {attachment ? <MemoLink value={attachment} label="view scan" className="text-primary underline underline-offset-2" /> : <span className="text-amber-600">memo not attached</span>}
                  </div>
                  <label className={cn("flex items-center gap-2.5 rounded-2xl px-3 py-2", dateOff ? "bg-amber-500/15 ring-1 ring-amber-500/50" : "bg-muted/60")}>
                    <CalendarDays className="h-4.5 w-4.5 text-primary shrink-0" />
                    <div className="min-w-0 flex-1">
                      <div className="text-[10.5px] font-semibold text-muted-foreground">Invoice date · applies to all</div>
                      <div className="text-sm font-bold">{fmtDate(masterDate)}</div>
                    </div>
                    {result.invoice_date && masterDate !== result.invoice_date && (
                      <button type="button" className="shrink-0 rounded-full bg-background px-2 py-1 text-[10.5px] font-semibold" onClick={(e) => { e.preventDefault(); applyAllDates(result.invoice_date!); }}>invoice date</button>
                    )}
                    <span className="relative shrink-0 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                      Change
                      <input type="date" value={masterDate} onChange={(e) => applyAllDates(e.target.value)} className="absolute inset-0 opacity-0 cursor-pointer" aria-label="Invoice date" />
                    </span>
                  </label>
                  {dateOff && (
                    <div className="px-1 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                      ⚠ Invoice says {fmtDate(result.invoice_date!)} — you picked {fmtDate(masterDate)}. Check the date.
                    </div>
                  )}
                  {!result.invoice_date && <div className="px-1 text-[11px] text-muted-foreground">Date not found on the invoice — set the invoice date yourself.</div>}
                </div>

                {dup && (
                  <div className="rounded-2xl bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive">
                    ⛔ Already imported on {new Date(dup.created_at).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} ({dup.lines_saved} lines). Saving again adds the prices twice.
                  </div>
                )}
                {layout && (
                  <div className={cn("rounded-2xl px-3 py-2 text-xs font-semibold",
                    layout.tone === "red" && "bg-destructive/10 text-destructive",
                    layout.tone === "amber" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                    layout.tone === "info" && "bg-muted text-muted-foreground",
                    layout.tone === "ok" && "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>
                    {layout.tone === "red" ? "⛔ " : layout.tone === "amber" ? "⚠ " : layout.tone === "ok" ? "✓ " : ""}{layout.text}
                    {result.totals_match === false && <div className="mt-0.5 text-amber-700 dark:text-amber-400">⚠ Lines don&apos;t add up to the total — check prices.</div>}
                  </div>
                )}

                {/* KPIs */}
                <div className="grid grid-cols-4 gap-1.5">
                  {[["lines", rows.length, ""], ["new", kNew, "text-sky-600"], ["changed", kChanged, "text-amber-600"], ["same", kSame, "text-muted-foreground"]].map(([l, n, c]) => (
                    <div key={l as string} className="rounded-2xl border bg-card py-1.5 text-center">
                      <div className={cn("text-base font-extrabold tabular-nums", c as string)}>{n as number}</div>
                      <div className="text-[10px] font-semibold text-muted-foreground">{l as string}</div>
                    </div>
                  ))}
                </div>

                {/* Filters + tools */}
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  {([["save", `To save ${included}`], ["all", "All"], ["skip", "Skipped"], ["warn", `⚠ ${kWarn}`]] as const).map(([v, l]) => (
                    <button key={v} type="button" onClick={() => setView(v)}
                      className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[11.5px] font-bold", view === v ? "bg-foreground text-background border-foreground" : "bg-card text-muted-foreground")}>{l}</button>
                  ))}
                  <div className="ml-auto flex shrink-0 items-center gap-1">
                    <button type="button" title="Scan another page" onClick={() => setScanCam("append")} disabled={pickBusy} className="h-8 w-8 rounded-full border bg-card grid place-items-center">{pickBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}</button>
                    <button type="button" title="Page from file" onClick={() => addPageRef.current?.click()} disabled={pickBusy} className="h-8 w-8 rounded-full border bg-card grid place-items-center"><Plus className="h-3.5 w-3.5" /></button>
                  </div>
                  <input ref={addPageRef} type="file" accept="image/*,application/pdf,.pdf" multiple className="hidden"
                    onChange={(e) => { void onPick([...(e.target.files ?? [])], { append: true, force: true }); e.target.value = ""; }} />
                </div>
                {(() => {
                  const need = rows.filter((r) => r.include && !r.match && !r.img && r.name.trim()).length;
                  const busy = rows.some((r) => r.imgState === "busy");
                  return need > 0 || busy ? (
                    <button type="button" disabled={busy}
                      onClick={() => { allGenRef.current = genRef.current; void autoFindImages(genRef.current, true); }}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-primary/30 bg-primary/5 py-2.5 text-[13px] font-bold text-primary disabled:opacity-70">
                      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                      {busy ? "Finding pictures…" : `Find all images (${need})`}
                    </button>
                  ) : null;
                })()}

                {dedupBusy && (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Checking which products already exist…
                  </div>
                )}

                {/* Rows */}
                <div className="space-y-2">
                  {shown.map((r) => {
                    const st = rowStatus(r);
                    const ch = cheaper(r);
                    return (
                      <div key={r.key} className={cn("rounded-3xl border bg-card p-2.5 space-y-2", !r.include && "opacity-60")}>
                        <div className="flex items-start gap-2">
                          <button type="button" onClick={() => setRow(r.key, { include: !r.include })} aria-label={r.include ? "Uncheck" : "Check"}
                            className={cn("mt-0.5 h-6 w-6 shrink-0 rounded-lg border-2 grid place-items-center", r.include ? "bg-primary border-primary text-primary-foreground" : "bg-card border-muted-foreground/30")}>
                            {r.include && <Check className="h-4 w-4" />}
                          </button>
                          <textarea value={r.name} rows={1}
                            ref={(el) => { if (el) { el.style.height = "auto"; el.style.height = el.scrollHeight + "px"; } }}
                            onChange={(e) => { e.target.style.height = "auto"; e.target.style.height = e.target.scrollHeight + "px"; setRow(r.key, { name: e.target.value, match: null, recs: [] }); }}
                            onBlur={(e) => { e.currentTarget.style.borderColor = "transparent"; const v = e.target.value; if (v.trim()) void checkRows([{ ...r, name: v }], companyName); }}
                            placeholder="Product name" style={{ borderColor: "transparent", boxShadow: "none", minHeight: 0 }}
                            onFocus={(e) => { e.currentTarget.style.borderColor = ""; }}
                            className="min-w-0 flex-1 resize-none overflow-hidden rounded-lg border border-transparent bg-transparent px-1 py-0.5 text-[13.5px] font-bold leading-snug outline-none focus:border-input focus:bg-background" />
                          {r.unit === "ctn" && rowPcs(r) && packName(r.name, rowPcs(r), "ctn") !== r.name && (
                            <span className="mt-1 shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[11px] font-bold text-primary">×{rowPcs(r)} pcs</span>
                          )}
                        </div>
                        <div className="flex gap-2.5">
                          <div className="flex w-16 shrink-0 flex-col items-center gap-1">
                            <button type="button" onClick={() => { if (r.img) setViewMemo({ url: r.img, title: r.name }); else if (!r.match) void rowFindImage(r.key); }}
                              title="Find product image" aria-label="Find product image" style={{ borderRadius: 14 }}
                              className="relative h-16 w-16 rounded-2xl bg-muted grid place-items-center overflow-hidden">
                              {r.img ? <img src={r.img} alt="" className="h-full w-full object-contain bg-white" />
                                : r.imgState === "busy" ? <Loader2 className="h-4 w-4 animate-spin text-primary" /> : <ImageIcon className="h-4 w-4 text-muted-foreground" />}
                              {photoBusy[r.key] && <span className="absolute inset-0 grid place-items-center bg-background/75 text-[9px] font-bold text-primary"><Loader2 className="h-4 w-4 animate-spin" /></span>}
                            </button>
                            {!r.match && (
                              <button type="button" disabled={r.imgState === "busy"} onClick={() => void rowFindImage(r.key)}
                                className="flex h-7 w-16 items-center justify-center gap-1 rounded-lg border border-primary/30 bg-primary/5 text-[10.5px] font-bold text-primary active:bg-primary/10 disabled:opacity-60">
                                {r.imgState === "busy" ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}Find
                              </button>
                            )}
                            <label title="Take a photo" aria-label="Take a photo"
                              className={cn("flex h-7 w-16 cursor-pointer items-center justify-center gap-1 rounded-lg border bg-card text-[10.5px] font-bold text-primary active:bg-muted", photoBusy[r.key] && "pointer-events-none opacity-60")}>
                              <Camera className="h-3.5 w-3.5" />Photo
                              <input type="file" accept="image/*" capture="environment" className="hidden"
                                onChange={(e) => { void rowPhoto(r.key, e.target.files?.[0] ?? null); e.target.value = ""; }} />
                            </label>
                          </div>
                          <div className="min-w-0 flex-1 space-y-1.5">
                            <div className="grid grid-cols-2 gap-1.5">
                              <label className="flex items-center gap-1 rounded-xl border bg-muted/40 px-2">
                                <span className="text-[9.5px] font-bold text-muted-foreground">BUY</span>
                                <Input type="number" inputMode="decimal" step="0.01" value={r.price} onChange={(e) => setRow(r.key, { price: e.target.value })}
                                  placeholder="0.00" className="h-8 min-w-0 border-0 bg-transparent px-1 text-sm font-bold shadow-none focus-visible:ring-0" />
                              </label>
                              <label className="flex items-center gap-1 rounded-xl border bg-muted/40 px-2">
                                <span className="text-[9.5px] font-bold text-muted-foreground">SALE</span>
                                <Input type="number" inputMode="decimal" step="0.01" value={r.sale} onChange={(e) => setRow(r.key, { sale: e.target.value })}
                                  placeholder="—" className="h-8 min-w-0 border-0 bg-transparent px-1 text-sm font-bold shadow-none focus-visible:ring-0" />
                              </label>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <UnitChips size="sm" value={r.unit} onChange={(u) => setRow(r.key, { unit: u })} />
                              <label className="flex items-center gap-1 text-[11px] text-muted-foreground">
                                Packing
                                <input type="number" inputMode="numeric" min={1} value={r.pack ?? r.match?.pcs_per_ctn ?? ""} placeholder="?"
                                  onChange={(e) => setRow(r.key, { pack: Number(e.target.value) > 0 ? Math.round(Number(e.target.value)) : null })}
                                  style={{ padding: "0 4px", minHeight: 0 }} className="h-7 w-14 rounded-lg border bg-background text-center text-xs font-bold" />
                                pcs
                              </label>
                            </div>
                            <ConvHint price={Number(r.price) || 0} unit={r.unit} pcs={rowPcs(r)} />
                            {r.match?.pcs_per_ctn && r.pack && r.pack !== r.match.pcs_per_ctn && (
                              <div className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">⚠ Product says {r.match.pcs_per_ctn} pcs/ctn, invoice says {r.pack}</div>
                            )}
                            {r.pack && !r.match?.pcs_per_ctn && <div className="text-[10.5px] text-primary">✓ {r.pack} pcs/ctn will be saved to the product</div>}
                            <div className="flex items-center gap-2 text-[10.5px]">
                              {!dedupBusy ? (
                                <span className={cn("inline-flex min-w-0 items-center truncate rounded-full px-2 py-0.5 font-bold",
                                  st.tone === "new" && "bg-sky-500/10 text-sky-700 dark:text-sky-400",
                                  st.tone === "update" && "bg-amber-500/15 text-amber-700 dark:text-amber-400",
                                  st.tone === "skip" && "bg-muted text-muted-foreground",
                                  st.tone === "odd" && "bg-destructive/10 text-destructive")}>{st.label === "New product" ? "New" : st.label}</span>
                              ) : <span />}
                              <button type="button" className="ml-auto shrink-0 rounded-full border border-primary/30 px-2.5 py-0.5 font-semibold text-primary" onClick={() => setLinkRow(r.key)}>{r.match ? "Change" : "Link existing"}</button>
                            </div>
                          </div>
                        </div>
                        {!r.match && r.suggest && (
                          <div className="ml-[74px] flex items-center gap-2 rounded-xl bg-sky-500/10 px-2.5 py-1.5">
                            <div className="min-w-0 flex-1 text-[11px] leading-snug">
                              <span className="font-semibold text-sky-700 dark:text-sky-400">💡 Looks like: </span>
                              <span className="font-semibold">{r.suggest.p.name}</span>
                              <span className="text-muted-foreground"> ({Math.round(r.suggest.score * 100)}%)</span>
                            </div>
                            <button type="button" onClick={() => void linkTo(r.key, r.suggest!.p)} className="shrink-0 rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-bold text-white">Link</button>
                            <button type="button" onClick={() => setRow(r.key, { suggest: null })} aria-label="Not this product" className="shrink-0 px-1 text-[13px] text-muted-foreground">✕</button>
                          </div>
                        )}
                        <div className="flex items-center gap-1.5 pl-[74px]">
                          <div className="relative min-w-0 flex-1">
                            <Input value={r.barcode} inputMode="numeric" placeholder="Barcode" aria-label="Barcode"
                              onChange={(e) => setRow(r.key, { barcode: e.target.value.replace(/\s+/g, "") })}
                              onBlur={(e) => void checkBarcode(r.key, e.target.value)}
                              className="h-8 rounded-xl bg-muted/40 px-2.5 text-xs font-semibold tracking-wide" />
                          </div>
                          <button type="button" onClick={() => setScanRow(r.key)} aria-label="Scan barcode" title="Scan barcode"
                            className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><ScanBarcode className="h-4 w-4" /></button>
                        </div>
                        {bcWarn[r.key] && <div className="pl-[74px] text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">⚠ {bcWarn[r.key]}</div>}
                        {(r.match && r.linked || r.note || ch || r.code) && (
                          <div className="space-y-0.5 pl-[74px]">
                            {r.match && r.linked && <div className="truncate text-[10.5px] text-muted-foreground">→ {r.match.name}</div>}
                            {r.note && <div className="text-[10.5px] font-semibold text-amber-700 dark:text-amber-400">⚠ Price {r.note}</div>}
                            {ch && <div className="text-[10.5px] font-semibold text-emerald-700 dark:text-emerald-400">💡 Cheaper at {ch.co}: {ch.p.toFixed(2)}</div>}
                            {r.code && <div className="text-[10px] text-muted-foreground">Item code {r.code}</div>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {!shown.length && <div className="py-6 text-center text-xs text-muted-foreground">Nothing here</div>}
                </div>
              </>
            )}

            {stage === "done" && done && (
              <div className="space-y-3 pt-4">
                <div className="text-center">
                  <div className="mx-auto h-14 w-14 rounded-full bg-emerald-500/15 text-emerald-600 grid place-items-center"><Check className="h-7 w-7" /></div>
                  <div className="mt-2 text-lg font-bold">{done.saved} price(s) saved</div>
                  <div className="text-xs text-muted-foreground">These got more expensive — check their sale price</div>
                </div>
                <div className="rounded-3xl border bg-card divide-y">
                  {done.up.map((u, i) => (
                    <div key={i} className="flex items-center gap-2 px-3 py-2.5 text-xs">
                      <span className="min-w-0 flex-1 truncate font-semibold">{u.name}</span>
                      <span className="tabular-nums text-muted-foreground">{u.old.toFixed(2)} → <b className="text-destructive">{u.now.toFixed(2)}</b></span>
                      <span className={cn("tabular-nums rounded-md px-1.5 py-0.5", u.sale != null && u.sale <= u.now ? "bg-destructive/10 text-destructive font-bold" : "bg-muted")}>Sale {u.sale != null ? u.sale.toFixed(2) : "—"}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="p-3 border-t bg-background flex-row gap-2 sm:justify-end">
            {stage === "review" ? (
              <>
                <Button variant="secondary" onClick={() => void saveAll(true)} disabled={saving || dedupBusy || pickBusy} className="h-12 flex-1 sm:flex-none rounded-2xl font-bold">Save + Tax</Button>
                <Button onClick={() => void saveAll()} disabled={saving || dedupBusy} className="h-12 flex-1 sm:flex-none sm:min-w-44 rounded-2xl gap-2 font-bold">
                  {saving ? <><Loader2 className="h-4 w-4 animate-spin" /> Saving…</> : <>Save {included} price{included === 1 ? "" : "s"}</>}
                </Button>
              </>
            ) : stage === "done" ? (
              <Button onClick={() => onOpenChange(false)} className="h-12 w-full rounded-2xl font-bold">Done</Button>
            ) : (
              <Button variant="outline" onClick={() => onOpenChange(false)} disabled={pickBusy} className="h-11 w-full rounded-2xl">Cancel</Button>
            )}
          </DialogFooter>
          {viewMemo && (
            <div className="absolute inset-0 z-50 flex flex-col bg-black/95" onClick={() => setViewMemo(null)}>
              <div className="flex items-center gap-2 px-3 py-2 text-white" onClick={(e) => e.stopPropagation()}>
                <div className="min-w-0 flex-1 truncate text-sm font-semibold">{viewMemo.title}</div>
                <a href={viewUrl} target="_blank" rel="noreferrer" className="rounded-full bg-white/15 px-3 py-1.5 text-xs font-bold">Open</a>
                <button type="button" onClick={() => setViewMemo(null)} className="h-9 w-9 grid place-items-center rounded-full bg-white/15" aria-label="Close"><XIcon className="h-4 w-4" /></button>
              </div>
              <div className="flex-1 overflow-auto" style={{ touchAction: "pinch-zoom pan-x pan-y" }} onClick={(e) => e.stopPropagation()}>
                {/\.pdf(\?|$)/i.test(viewMemo.url)
                  ? <iframe src={viewUrl} title="Invoice" className="h-full w-full bg-white" />
                  : <img src={viewUrl} alt="Invoice" className="mx-auto w-full max-w-none" />}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <BarcodeScanner
        open={!!scanRow}
        onOpenChange={(o) => { if (!o) setScanRow(null); }}
        onDetected={(code) => { const k = scanRow; setScanRow(null); if (k) { setRow(k, { barcode: code }); void checkBarcode(k, code); } }}
        mode="single"
        title="Scan barcode"
      />

      {/* Company picker sheet: search on top, "Not sure — try AI" always first */}
      <Dialog open={coSheet} onOpenChange={setCoSheet}>
        <DialogContent className="max-w-md p-4 pt-8 gap-3" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="text-base font-bold">Whose invoice?</DialogTitle>
          <CompanyPickList companies={companies as any[]} value={pickedCo} ruled={ruled} allowAuto
            onChange={(id) => { setPickedCo(id); setCoSheet(false); }} />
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

      {/* Live scanner: page edge found → auto scan (straight + clean) */}
      <DocScanCamera open={!!scanCam} onClose={() => setScanCam(null)}
        onDone={(pages) => { const mode = scanCam; setScanCam(null); void onPages(pages, { append: mode === "append" }); }} />

      {/* Link an invoice line to an existing product (remembered for this company) */}
      <ProductPickerDialog
        open={!!linkRowObj}
        onOpenChange={(v) => { if (!v) { setLinkRow(null); childClosedAt.current = Date.now(); } }}
        onSelect={(p: PCProduct) => { if (linkRowObj) void linkTo(linkRowObj.key, p); setLinkRow(null); }}
        recent={[]}
      />

      {/* Per-row picture finder (same credit-saving search as Find Product Image) */}
      <FindProductImageDialog
        open={!!findRow}
        onOpenChange={(v) => { if (!v) { setFindImgRow(null); childClosedAt.current = Date.now(); } }}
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
