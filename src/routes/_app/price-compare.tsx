import { MemoThumbnail, useMemoUrl } from "@/lib/price-compare/memos";
import { thumbUrl, thumbFallback } from "@/lib/thumb";
import { usePricePermissions } from "@/lib/price-compare/permissions";
import { handleEntryRuleError } from "@/lib/entry-rules";
import { SwipeClosePanel } from "@/components/swipe-close-panel";
import { useBackClose } from "@/hooks/use-back-close";
import { useSalesDeliveryPermissions } from "@/hooks/use-sales-delivery-permissions";
import { SD_MESSAGES } from "@/lib/sales-delivery-permissions";
// Price Compare — standalone independent module.
// No dependency on shop/wholesale/warehouse/purchase-history.
import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  MoreVertical, Package, RefreshCcw, FileText, FileSpreadsheet, Printer, Share2,
  Search, Plus, Pencil, Trash2,
  Tag, ArrowDown, ArrowUp, Building2, ArrowLeft,
  Languages, SlidersHorizontal, Image as ImageIcon, FileIcon, Upload, BookOpenText, X, User, Database, Store, ScanBarcode,
  Wand2, Mic, Camera, Loader2, ChevronRight,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
} from "@/components/ui/sheet";
import { ProductPickerDialog } from "@/components/price-compare/product-picker-dialog";
import { ProductFormDialog } from "@/components/price-compare/product-form-dialog";
import { RecordFormDialog } from "@/components/price-compare/record-form-dialog";
import { InvoiceImportDialog } from "@/components/price-compare/invoice-import-dialog";
import { InvoiceRulesDialog } from "@/components/price-compare/invoice-rules-dialog";
import { MatchRulesDialog } from "@/components/price-compare/match-rules-dialog";
import { useCompanyLabel } from "@/components/company/company-combo";
import { companyLines, findCompany, useCompanyDirectory } from "@/lib/company-directory";
import { useAuth } from "@/hooks/use-auth";
import { LName, useLocalName, prefetchReadings, cachedLocalName } from "@/lib/local-names";
import { useI18n } from "@/lib/i18n";

/** Product title by language. Bangla: the Arabic-sound reading is the main name (owner's edit first, else AI), English small under it. English: unchanged. */
function useTitle() {
  const { lang } = useI18n();
  const ln = useLocalName();
  return (p: { name: string; ar_reading?: string | null }): { main: string; sub: string | null } => {
    if (lang !== "bn") return { main: p.name, sub: null };
    const main = p.ar_reading?.trim() || ln(p.name) || p.name;
    return { main, sub: main !== p.name ? p.name : null };
  };
}
import { SupplierFormDialog } from "@/components/purchase-tax/supplier-form";
import { BarcodeScanner } from "@/components/barcode-scanner";
import {
  cheapestFirst, getProductById, loadRecords, computeSummary, bySupplier, withDeltas,
  findProductByBarcode, deleteRecord, deleteProduct,
  searchProducts, loadProductSummaries, viewRecords, convPrice, unitLabel, packName, packMismatch, type PUnit,
  saveProductPrices, type PCFilters, type PCProduct, type PCProductInput, type PCRecord, companyView, newestFirst, type CompareMode,
} from "@/lib/price-compare/queries";
import { supabase as sbClean } from "@/integrations/supabase/client";
import { cleanProductImage, isUncleanedUpload } from "@/lib/image-upload";
import { smartSearch, resetSearchIndex } from "@/lib/price-compare/smart-search";
import { aiTranscribe, aiIdentifyProduct, aiMatchVoice } from "@/lib/ai.functions";
import { kickTagQueue } from "@/lib/price-compare/tag-queue";
import { EMPTY_SCAN, SCAN_COOLDOWN_MS, changeQty, removeCode, scanCode, scanCounts, undoLast, type ScanState } from "@/lib/price-compare/scan-session";
import { Sheet as ScanSheet, SheetContent as ScanSheetContent, SheetHeader as ScanSheetHeader, SheetTitle as ScanSheetTitle } from "@/components/ui/sheet";
import { nativeSpeechAvailable, nativeListen, nativeStop, loadVoiceMemory, learnedMatch, learnVoice, startCleanRecording, voiceCandidates, alike, voiceKey, type VoiceMemory } from "@/lib/price-compare/voice";
import { useUnitView } from "@/lib/price-compare/unit-view";
const pcExport = () => import("@/lib/price-compare/export");
import { SAR } from "@/lib/format";
import { cn } from "@/lib/utils";
import { FeatureHint } from "@/components/feature-hint";
import { TutorialButton } from "@/components/tutorial-button";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";

import { toast } from "sonner";

/** Newest cached product-price summaries (any product list), used as a stand-in while the list reloads. */
/** Phone keyboard open (visible screen much shorter than the window) — floating buttons hide so they don't cover the list. */
function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const vv = typeof window !== "undefined" ? window.visualViewport : null;
    const check = () => {
      const a = document.activeElement as HTMLElement | null;
      const typing = !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA") && (a as HTMLInputElement).type !== "file";
      setOpen(typing && (!vv || vv.height < window.innerHeight * 0.8 || window.matchMedia("(pointer: coarse)").matches));
    };
    const later = () => setTimeout(check, 50);
    vv?.addEventListener("resize", check);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => { vv?.removeEventListener("resize", check); document.removeEventListener("focusin", check); document.removeEventListener("focusout", later); };
  }, []);
  return open;
}

export const Route = createFileRoute("/_app/price-compare")({
  head: () => ({
    meta: [
      { title: "Price Compare — Independent Product Price Tracker" },
      { name: "description", content: "Track and compare purchase, selling and offer prices of your products across markets and companies." },
    ],
  }),
  component: PriceComparePage,
});

// Price history is always shown in full (the date / company filters were removed).
const ALL_RECORDS: PCFilters = { from: null, to: null, supplier: null };



export function PriceComparePage() {
  const { user } = useAuth();
  const sd = useSalesDeliveryPermissions();
  if (!sd.can("view_purchase_rate")) {
    return (
      <div className="mx-auto mt-10 max-w-md rounded-xl border border-border/60 bg-muted/30 p-6 text-center text-sm text-muted-foreground">
        <p className="font-semibold text-foreground">{SD_MESSAGES.view_purchase_rate.title}</p>
        <p className="mt-1">Price Compare shows purchase rates, so it is not available for your account.</p>
      </div>
    );
  }
  return <PriceCompareInner key={user?.id} />;
}

function PriceCompareInner() {
  const { canCreate, canEdit, canDel, isAdmin } = usePricePermissions();
  // Resume the AI tag job for products still waiting (a closed tab simply pauses it).
  useEffect(() => { void kickTagQueue(); }, []);
  const qc = useQueryClient();
  const cleaningRef = useRef(false);
  async function cleanOldPhotos() {
    if (cleaningRef.current) return;
    const { data, error } = await (sbClean as any).from("price_compare_products").select("id,name,image_url");
    if (error) { toast.error(error.message); return; }
    const todo = ((data ?? []) as { id: string; name: string; image_url: string | null }[]).filter((p) => isUncleanedUpload(p.image_url));
    if (!todo.length) { toast.success("All product photos are already clean"); return; }
    if (!window.confirm(`Remove the background of ${todo.length} product photo(s)? The old photos are kept in storage.`)) return;
    cleaningRef.current = true;
    const t = toast.loading(`Cleaning photos… 0 / ${todo.length}`);
    let ok = 0, bad = 0;
    for (const [i, p] of todo.entries()) {
      try {
        const url = await cleanProductImage(p.image_url!);
        const { error: e2 } = await (sbClean as any).from("price_compare_products").update({ image_url: url }).eq("id", p.id);
        if (e2) throw e2;
        ok++;
      } catch { bad++; }
      toast.loading(`Cleaning photos… ${i + 1} / ${todo.length}`, { id: t });
    }
    cleaningRef.current = false;
    toast.success(`Cleaned ${ok} photo(s)${bad ? ` · ${bad} failed` : ""}`, { id: t });
    qc.invalidateQueries({ queryKey: ["price-compare"] });
    qc.invalidateQueries();
  }
  const [pickerOpen, setPickerOpen] = useState(false);
  const [product, setProduct] = useState<PCProduct | null>(null);
  // Phone Back / swipe while a product is open: go back to the product list, not to the previous page.
  useBackClose(!!product, (o) => { if (!o) setProduct(null); });
  const [productFormOpen, setProductFormOpen] = useState(false);
  const [readingOpen, setReadingOpen] = useState(false);
  const [recordFormOpen, setRecordFormOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<PCRecord | null>(null);
  const [confirmDelRecord, setConfirmDelRecord] = useState<PCRecord | null>(null);
  const [confirmDelProduct, setConfirmDelProduct] = useState(false);
  const coLabel = useCompanyLabel();
  const { user } = useAuth();
  const myProfiles = useProfileMap();
  const companyDir = useCompanyDirectory();
  const [addCompanyOpen, setAddCompanyOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [matchOpen, setMatchOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  // Scan: choose Single or Multi, then Multi keeps a session (list) until it is cleared
  const [scanMode, setScanMode] = useState<"single" | "multi">("single");
  const [session, setSession] = useState<ScanState>(EMPTY_SCAN);
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [sessionOpen, setSessionOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const [lightbox, setLightbox] = useState<string | null>(null);
  const lightboxUrl = useMemoUrl(lightbox);
  const [quick, setQuick] = useState<PCProduct | null>(null);

  // Landing (list) state
  const [listQuery, setListQuery] = useState("");
  const [listCategory, setListCategory] = useState<string | null>(null);
  const [newProductOpen, setNewProductOpen] = useState(false);
  const [newProductName, setNewProductName] = useState("");
  const debouncedListQuery = useDebouncedValue(listQuery, 150);

  const historyQuery = useQuery({
    queryKey: ["price-compare", product?.id, user?.id],
    queryFn: () => loadRecords(product!.id, ALL_RECORDS),
    enabled: !!product,
    staleTime: 60_000,
  });

  const kbOpen = useKeyboardOpen();
  const unitView = useUnitView();
  const rawRows = useMemo(() => historyQuery.data ?? [], [historyQuery.data]);
  // Every price shown in the chosen unit (carton / piece). Prices that can't be converted (pieces per
  // carton unknown) stay as entered and are left out of lowest / latest / highest.
  const viewed = useMemo(() => viewRecords(rawRows, product?.pcs_per_ctn, unitView), [rawRows, product?.pcs_per_ctn, unitView]);
  const rows = useMemo(() => viewed.filter((r) => !r.unit_off), [viewed]);
  const offRows = useMemo(() => viewed.filter((r) => r.unit_off), [viewed]);
  const saleShown = useMemo(() => {
    if (!product?.sale_price) return 0;
    return convPrice(product.sale_price, product.sale_price_unit ?? "ctn", product.pcs_per_ctn, unitView) ?? 0;
  }, [product, unitView]);
  const summary = useMemo(() => computeSummary(rows, saleShown), [rows, saleShown]);
  const history = useMemo(() => withDeltas(rows), [rows]);
  const sortedRows = useMemo(() => [...rows].sort(cheapestFirst), [rows]);
  const [compareMode, setCompareMode] = useState<CompareMode>("latest");
  const companyRows = useMemo(() => companyView(rows, compareMode), [rows, compareMode]);
  const listRows = useMemo(() => [...companyRows, ...offRows], [companyRows, offRows]);
  const localName = useLocalName();
  const titleFor = useTitle();
  const suppliers = useMemo(() => bySupplier(rows), [rows]);

  // Helpers for the summary cards (company + date of latest/lowest/highest records).
  const latestRow = rows[0];
  const lowestRow = sortedRows[0];
  const highestRow = sortedRows.find(r => r.purchase_price === summary.highest);
  const lastUpdated = rawRows[0]?.record_date;
  const offSale = product?.sale_price && product.sale_price_unit === "pc" && !product.pcs_per_ctn;
  const shareTitle = product ? packName(product.name, product.pcs_per_ctn, unitView) + " · SAR/ctn · All dates" : "";

  const handleSelect = useCallback((p: PCProduct) => {
    setProduct(p);
    setPickerOpen(false);
  }, []);

  /** One barcode in Multi Scan: look it up once, add it to the session (repeats within the cooldown are ignored). */
  async function multiScan(code: string) {
    const last = sessionRef.current.lastSeen[code];
    if (last !== undefined && Date.now() - last < SCAN_COOLDOWN_MS) return;
    let found: PCProduct | null = null;
    try { found = await findProductByBarcode(code); }
    catch { toast.error("Barcode lookup failed. Scan it again."); return; }
    setSession((st) => scanCode(st, code, found, Date.now()).state);
  }

  async function onScanned(code: string) {
    let p;
    try { p = await findProductByBarcode(code); } catch { toast.error("Barcode lookup failed. Please retry."); return; }
    if (p) { setScanOpen(false); handleSelect(p); return; }
    toast.error("No product matches this barcode");
  }

  function refreshPrices() {
    resetSearchIndex();
    // New or renamed products get their AI search tags in the background (no waiting here).
    void kickTagQueue();
    void qc.invalidateQueries({ predicate: q => /^(pc-landing-|pc-quick$|price-compare)/.test(String(q.queryKey[0])) });
  }

  async function refresh() {
    refreshPrices();
    if (!product) return;
    try {
      const fresh = await getProductById(product.id);
      setProduct(current => current?.id === product.id ? fresh : current);
    } catch { toast.error("Could not refresh product"); }
  }

  async function doDeleteRecord(r: PCRecord) {
    try {
      await deleteRecord(r.id);
      toast.success("Record deleted");
      refreshPrices();
    } catch (e: any) {
      { if (!handleEntryRuleError(e)) toast.error(e?.message ?? "Delete failed"); }
    } finally { setConfirmDelRecord(null); }
  }

  async function doDeleteProduct() {
    if (!product) return;
    const gone = product;
    // Go back to the list at once and hide the product there; the delete runs in the background.
    setConfirmDelProduct(false);
    setProduct(null);
    qc.setQueriesData({ queryKey: ["pc-landing-products"] }, (old: any) => Array.isArray(old) ? old.filter((p: any) => p.id !== gone.id) : old);
    try {
      await deleteProduct(gone.id);
      toast.success("Product deleted");
    } catch (e: any) {
      { if (!handleEntryRuleError(e)) toast.error(e?.message ?? "Delete failed"); }
    } finally {
      refreshPrices();
    }
  }

  const moreMenu = (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="rounded-full" aria-label="Product actions"><MoreVertical className="h-5 w-5" /></Button>
            </DropdownMenuTrigger>
            <FeatureHint id="g:/price-compare|Export & share" />
            <DropdownMenuContent align="end">
              {product && (<>
              <DropdownMenuItem
                disabled={!product || !history.length}
                onClick={() => pcExport().then((m) => m.exportPriceComparePDF(packName(product!.name, product!.pcs_per_ctn, unitView), summary, history, suppliers, product!.pcs_per_ctn))}
              ><FileText className="h-4 w-4 mr-2" />Export PDF</DropdownMenuItem>
              <DropdownMenuItem
                disabled={!product || !history.length}
                onClick={() => pcExport().then((m) => m.exportPriceCompareExcel(packName(product!.name, product!.pcs_per_ctn, unitView), history, suppliers, product!.pcs_per_ctn))}
              ><FileSpreadsheet className="h-4 w-4 mr-2" />Export Excel</DropdownMenuItem>
              <DropdownMenuItem disabled={!product} onClick={() => window.print()}>
                <Printer className="h-4 w-4 mr-2" />Print
              </DropdownMenuItem>
              <DropdownMenuItem
                disabled={!product || !history.length}
                onClick={() => {
                  const lbl = (r: PCRecord | null | undefined) => (r ? coLabel(r.supplier_name || r.market_name) : "");
                  void import("@/lib/price-compare/share-image").then((m) => m.sharePriceCompareImage({
                    productName: shareTitle,
                    imageUrl: product!.image_url,
                    salePrice: summary.currentSell || saleShown || 0,
                    lowest: { price: summary.lowest, sub: lbl(lowestRow) },
                    latest: { price: latestRow?.purchase_price ?? 0, sub: latestRow?.record_date ? shortDate(latestRow.record_date) : "" },
                    highest: { price: summary.highest, sub: lbl(highestRow) },
                    companies: sortedRows.map((r) => {
                      const raw = r.supplier_name || r.market_name || "—";
                      const l = companyLines(findCompany(companyDir.data, raw), raw);
                      return { name: l.top || raw, full: l.sub || null, price: r.purchase_price, date: r.record_date };
                    }),
                    sharedBy: user?.id ? displayProfile(myProfiles[user.id]) : "",
                    pcs: product!.pcs_per_ctn,
                  }));
                }}
              ><Share2 className="h-4 w-4 mr-2" />Share on WhatsApp</DropdownMenuItem>
              </>)}
              {product && (canEdit || canDel) && <DropdownMenuSeparator />}
              {product && canEdit && (
                <DropdownMenuItem onClick={() => setProductFormOpen(true)}>
                  <Pencil className="h-4 w-4 mr-2" />Edit Full Product
                </DropdownMenuItem>
              )}
              {product && canEdit && (
                <DropdownMenuItem onClick={() => setReadingOpen(true)}>
                  <Languages className="h-4 w-4 mr-2" />Arabic reading (Bangla)
                </DropdownMenuItem>
              )}
              {product && canDel && (
                <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setConfirmDelProduct(true)}>
                  <Trash2 className="h-4 w-4 mr-2" />Delete Product
                </DropdownMenuItem>
              )}
              <DropdownMenuSeparator />
              {canCreate && (
                <>
                  <DropdownMenuItem onClick={() => setImportOpen(true)}>
                    <Upload className="h-4 w-4 mr-2" />Import from Invoice
                  </DropdownMenuItem>
                  {isAdmin && (<>
                    <DropdownMenuItem onClick={() => setRulesOpen(true)}>
                      <BookOpenText className="h-4 w-4 mr-2" />Invoice Rules (teach a company)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setMatchOpen(true)}>
                      <SlidersHorizontal className="h-4 w-4 mr-2" />Matching Rules (voice & names)
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => void cleanOldPhotos()}>
                      <Wand2 className="h-4 w-4 mr-2" />Clean old product photos
                    </DropdownMenuItem>
                  </>)}
                </>
              )}
              <DropdownMenuItem onClick={() => setAddCompanyOpen(true)}>
                <Building2 className="h-4 w-4 mr-2" />Add Company
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => void refresh()}>
                <RefreshCcw className="h-4 w-4 mr-2" />Refresh
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-muted/30 to-background print:bg-white pb-28">
      {addCompanyOpen && <SupplierFormDialog value="new" onClose={() => setAddCompanyOpen(false)} />}
      {/* Top bar */}
      <div className={cn("sticky top-0 z-30 backdrop-blur bg-background/85 border-b print:hidden", !product && "hidden")}>
        <div className="max-w-3xl -mx-1.5 sm:mx-auto flex items-center gap-2 sm:px-4 py-2.5">
          <Button variant="ghost" size="icon" className="h-10 w-9 shrink-0 rounded-full" aria-label="Back to products" onClick={() => setProduct(null)}><ArrowLeft className="h-5 w-5" /></Button>
          <div className="h-10 w-10 shrink-0 rounded-[13px] bg-primary/10 text-primary grid place-items-center">
            <Database className="h-5 w-5" />
          </div>
          <div role="heading" aria-level={1} className="flex-1 min-w-0 truncate text-xl font-extrabold leading-tight tracking-tight">Product Prices</div>
          <TutorialButton id="price_compare" className="h-10 px-3 text-sm gap-1.5" />
          {moreMenu}
        </div>
      </div>

      <div className="max-w-3xl -mx-1.5 sm:mx-auto sm:px-4">
        {!product ? (
          <LandingView
            query={listQuery}
            onQueryChange={setListQuery}
            debouncedQuery={debouncedListQuery}
            category={listCategory}
            onCategoryChange={setListCategory}
            onSelect={handleSelect}
            onScan={() => { setScanMode("single"); setScanOpen(true); }}
            onAdd={(name?: string) => { setNewProductName(name ?? ""); setNewProductOpen(true); }}
            canAdd={canCreate}
            menu={moreMenu}
            onViewImage={(u) => setLightbox(u)}
            onQuick={(p) => setQuick(p)}
          />
        ) : (
          <>
            {/* Product header */}
            <div className="pt-3 rounded-[22px]">
              <div className="rounded-[22px] border bg-card p-3.5 flex gap-3.5">
                <button
                  disabled={!product.image_url} aria-label="View product photo" onClick={() => product.image_url && setLightbox(product.image_url)}
                  className="h-[76px] w-[76px] shrink-0 rounded-2xl bg-muted overflow-hidden grid place-items-center"
                >
                  {product.image_url
                    ? <img src={thumbUrl(product.image_url, 240)} onError={thumbFallback(product.image_url)} alt={product.name} className="h-full w-full object-cover" />
                    : <Package className="h-7 w-7 text-muted-foreground" />}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-base font-bold leading-tight line-clamp-2">{titleFor(product).main}{unitView === "ctn" && packName(product.name, product.pcs_per_ctn, "ctn") !== product.name && <span className="ml-1 text-primary">×{product.pcs_per_ctn} pcs</span>}</div>
                  {packMismatch(product.name, product.pcs_per_ctn) && <div className="mt-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">⚠ Name says another pack size than {product.pcs_per_ctn} pcs/ctn</div>}
                  {titleFor(product).sub && (
                    <div className="mt-0.5 text-xs text-muted-foreground truncate">{titleFor(product).sub}</div>
                  )}
                  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="inline-flex items-center gap-1.5 rounded-lg bg-primary/10 text-primary px-2.5 py-1 text-xs font-semibold">
                      Sale <b className="tabular-nums">{summary.currentSell ? SAR(summary.currentSell) : offSale ? SAR(product.sale_price) + "/pc" : "—"}</b>{(summary.currentSell || saleShown) ? <span className="text-[10px] font-bold">/{unitLabel(unitView)}</span> : null}
                      {(summary.currentSell || saleShown) && product.pcs_per_ctn ? <span className="ml-1 text-[11px] font-extrabold text-orange-700 dark:text-orange-400 tabular-nums">PC {((summary.currentSell || saleShown) / product.pcs_per_ctn).toFixed(2)}</span> : null}
                    </span>
                    <UserTag id={product.user_id} name={product.created_by_name} />
                  </div>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-muted-foreground">
                    <span className="truncate">{lastUpdated ? `Updated ${shortDate(lastUpdated)}` : historyQuery.isError ? "Price data unavailable" : historyQuery.isSuccess ? "No price records yet." : "Loading prices…"}</span>
                    {product.barcode && <span className="inline-flex items-center gap-1 max-w-full break-all"><Tag className="h-3 w-3" />{product.barcode}</span>}
                    {canEdit && (
                      <button onClick={() => setProductFormOpen(true)} className="ml-auto shrink-0 inline-flex items-center gap-1 rounded-lg bg-primary/10 px-2 py-1 text-xs font-semibold text-primary active:scale-95">
                        <Pencil className="h-3.5 w-3.5" />Edit Full Product
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Pieces per carton (the Carton / Piece tab was removed: prices are per carton, piece price beside) */}
            <div className="mt-3 flex items-center gap-2">
              {product.pcs_per_ctn
                ? <span className="shrink-0 rounded-xl bg-primary/10 px-2.5 py-2 text-xs font-bold text-primary">📦 {product.pcs_per_ctn} pcs / ctn</span>
                : <button type="button" disabled={!canEdit} onClick={() => setProductFormOpen(true)} className="shrink-0 rounded-xl bg-amber-500/15 px-2.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-400">Set pcs / ctn</button>}
            </div>

            {!!offRows.length && <p className="mt-3 text-sm text-amber-700" role="status">Set pieces per carton to include per-piece prices in comparisons, exports and shares.</p>}
            {/* Lowest / latest / highest in one strip */}
            <div className="mt-3 grid grid-cols-3 rounded-[20px] border bg-card divide-x">
              <PriceStat pcs={product.pcs_per_ctn} label={`Lowest /${unitLabel(unitView)}`} icon={<ArrowDown className="h-3 w-3" />} value={summary.lowest} tone="green"
                sub={lowestRow ? coLabel(lowestRow.supplier_name || lowestRow.market_name) : "—"} />
              <PriceStat pcs={product.pcs_per_ctn} label={`Latest /${unitLabel(unitView)}`} value={latestRow?.purchase_price ?? 0}
                sub={latestRow?.record_date ? shortDate(latestRow.record_date) : "—"} />
              <PriceStat pcs={product.pcs_per_ctn} label={`Highest /${unitLabel(unitView)}`} icon={<ArrowUp className="h-3 w-3" />} value={summary.highest} tone="red"
                sub={highestRow ? coLabel(highestRow.supplier_name || highestRow.market_name) : "—"} />
            </div>

            {/* Companies: today's prices (default) or each company's all-time lowest */}
            <div className="mt-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div role="tablist" aria-label="Price comparison mode" className="flex flex-1 rounded-2xl bg-muted p-1">
                  {(["latest", "historical"] as CompareMode[]).map((m) => (
                    <button key={m} type="button" role="tab" aria-selected={compareMode === m} onClick={() => setCompareMode(m)}
                      className={cn("flex-1 h-10 rounded-xl px-2 text-[13px] font-semibold transition-colors",
                        compareMode === m ? "bg-card text-foreground shadow-sm" : "text-muted-foreground")}>
                      {m === "latest" ? "Latest Prices" : "Historical Lowest"}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-baseline justify-between mb-2 px-1">
                <h2 className="text-sm font-bold">Companies</h2>
                <span className="text-[11px] text-muted-foreground">{compareMode === "latest" ? "Best current price first" : "All-time low first"}</span>
              </div>
              {historyQuery.isError ? <LoadFailed onRetry={() => void historyQuery.refetch()} />
              : listRows.length ? (
                <div className="rounded-[20px] border bg-card overflow-hidden divide-y">
                  {listRows.map((r, i) => (
                    <CompanyRow
                      key={r.id}
                      r={r}
                      rank={i + 1}
                      best={companyRows[0]?.purchase_price ?? 0}
                      view={unitView}
                      pcs={product.pcs_per_ctn ?? null}
                      canEdit={canEdit}
                      canDel={canDel}
                      onEdit={() => { setEditingRecord(rawRows.find((x) => x.id === r.id) ?? r); setRecordFormOpen(true); }}
                      onDelete={() => setConfirmDelRecord(r)}
                      past={(rawRows ?? []).filter((x) => x.id !== r.id && (x.supplier_name || x.market_name || "—") === (r.supplier_name || r.market_name || "—")).sort(newestFirst)}
                      onOpenFile={(u) => setLightbox(u)}
                    />
                  ))}
                </div>
              ) : (
                <div className="rounded-[20px] border bg-card p-8 text-center text-sm text-muted-foreground">
                  {!historyQuery.isSuccess ? (
                    <div className="space-y-2.5" aria-busy="true">
                      {[0, 1, 2].map((i) => <div key={i} className="h-14 rounded-2xl bg-muted/50 animate-pulse" />)}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <ImageIcon className="h-8 w-8 mx-auto opacity-40" />
                      <div>No price records yet.</div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Bottom action */}
      {product ? (canCreate &&
        <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+var(--mobile-bottom-nav-height))] md:bottom-0 z-40 print:hidden bg-gradient-to-t from-background via-background/95 to-transparent px-3 pt-6 pb-3">
          <div className="max-w-3xl mx-auto">
            <Button
              onClick={() => { setEditingRecord(null); setRecordFormOpen(true); }}
              className="w-full h-12 rounded-2xl gap-2 text-sm font-bold shadow-lg"
            >
              <Plus className="h-5 w-5" /> Add Another Company Price
            </Button>
          </div>
        </div>
      ) : canCreate && !kbOpen && (
        <button
          onClick={() => { setNewProductName(""); setNewProductOpen(true); }}
          className="fixed bottom-[calc(env(safe-area-inset-bottom,0px)+var(--mobile-bottom-nav-height)+0.75rem)] right-4 md:bottom-5 z-40 h-13 px-5 py-3.5 rounded-2xl inline-flex items-center gap-2 shadow-xl bg-primary text-primary-foreground font-bold text-sm hover:scale-105 transition-all print:hidden"
          aria-label="Add Product"
        >
          <Plus className="h-5 w-5" /> Add Product
          <FeatureHint id="g:/price-compare|Add product / Add price record" className="text-primary-foreground/70" />
        </button>
      )}

      {quick && (
        <ProductQuickView
          product={quick}
          onClose={() => setQuick(null)}
          onOpen={() => { const p = quick; setQuick(null); handleSelect(p); }}
          sharedBy={user?.id ? displayProfile(myProfiles[user.id]) : ""}
        />
      )}

      {/* Attachment lightbox */}
      {lightbox && (
        <SwipeClosePanel onClose={() => setLightbox(null)} className="fixed inset-0 z-[60] bg-black/90 grid place-items-center p-4" onClick={() => setLightbox(null)}>
          <button className="absolute top-4 right-4 h-10 w-10 rounded-full bg-white/10 grid place-items-center text-white" onClick={() => setLightbox(null)}>
            <X className="h-5 w-5" />
          </button>
          {/\.pdf($|\?)/i.test(lightbox)
            ? <iframe src={lightboxUrl} className="w-full h-full max-w-3xl bg-white rounded-lg" />
            : <img src={lightboxUrl} alt="" className="max-h-full max-w-full rounded-lg" />}
        </SwipeClosePanel>
      )}

      <ProductPickerDialog
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        onSelect={handleSelect}
        recent={[]}
      />
      <MatchRulesDialog open={matchOpen} onOpenChange={setMatchOpen} />
      <InvoiceRulesDialog
        open={rulesOpen}
        onOpenChange={setRulesOpen}
      />
      <InvoiceImportDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImported={refreshPrices}
      />
      <ProductFormDialog
        open={productFormOpen}
        onOpenChange={setProductFormOpen}
        product={product}
        onSaved={(p) => { setProduct(p); refreshPrices(); }}
        onDelete={canDel ? () => { setProductFormOpen(false); setConfirmDelProduct(true); } : undefined}
      />
      <ProductFormDialog
        open={newProductOpen}
        onOpenChange={setNewProductOpen}
        product={null}
        initialName={newProductName}
        onSaved={(p) => {
          setNewProductOpen(false); refreshPrices();
          handleSelect(p);
        }}
      />
      {product && (
        <RecordFormDialog
          pcs={product?.pcs_per_ctn ?? null}
          unit={product?.sale_price_unit ?? "ctn"}
          open={recordFormOpen}
          onOpenChange={setRecordFormOpen}
          productId={product.id}
          record={editingRecord}
          onSaved={refreshPrices}
        />
      )}
      {product && (
        <ReadingSheet
          open={readingOpen}
          onOpenChange={setReadingOpen}
          product={product}
          onSaved={() => { resetSearchIndex(); refreshPrices(); }}
        />
      )}

      <BarcodeScanner
        open={scanOpen}
        onOpenChange={(v) => {
          setScanOpen(v);
          // Finish Scanning (closing the camera) shows the summary when something was scanned
          if (!v && scanMode === "multi" && scanCounts(sessionRef.current).scanned > 0) setSessionOpen(true);
        }}
        onDetected={(c) => { if (scanMode === "multi") void multiScan(c); else void onScanned(c); }}
        mode={scanMode === "multi" ? "continuous" : "single"}
        onModeChange={(m) => setScanMode(m === "continuous" ? "multi" : "single")}
        title={scanMode === "multi" ? "Multi Scan" : "Scan product"}
        statusBadge={scanMode === "multi" ? { label: `Scanned ${scanCounts(session).scanned} · Matched ${scanCounts(session).matched} · Not found ${scanCounts(session).notFound}` } : null}
        cartPreview={scanMode === "multi" ? {
          items: session.items.map((i) => ({ id: i.code, name: i.product ? packName(i.product.name, i.product.pcs_per_ctn, unitView) : `Not found · ${i.code}`, qty: i.qty, image_url: i.product?.image_url ?? null })),
          onInc: (id) => setSession((st) => changeQty(st, id, 1)),
          onDec: (id) => setSession((st) => changeQty(st, id, -1)),
          onRemove: (id) => setSession((st) => removeCode(st, id)),
        } : null}
      />

      {/* Multi Scan list: review, undo, clear, and prices side by side */}
      <ScanSheet open={sessionOpen} onOpenChange={(o) => { setSessionOpen(o); if (!o) setConfirmClear(false); }}>
        <ScanSheetContent side="bottom" className="rounded-t-2xl max-h-[88dvh] overflow-y-auto">
          <ScanSheetHeader><ScanSheetTitle>Scanned products</ScanSheetTitle></ScanSheetHeader>
          <ScanSummary session={session} onRemove={(c) => setSession((st) => removeCode(st, c))} onAddProduct={(c) => { setSessionOpen(false); setNewProductName(c); setNewProductOpen(true); }} onOpen={(p) => { setSessionOpen(false); handleSelect(p); }} />
          <div className="mt-4 grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11 rounded-xl" disabled={!session.items.length} onClick={() => setSession((st) => undoLast(st))}>Undo last scan</Button>
            <Button variant="outline" className="h-11 rounded-xl text-destructive" disabled={!session.items.length} onClick={() => setConfirmClear(true)}>Clear all</Button>
            <Button className="h-11 rounded-xl col-span-2" onClick={() => setSessionOpen(false)}>Done</Button>
          </div>
          {confirmClear && (
            <div className="mt-3 rounded-xl border border-destructive/40 p-3 space-y-2">
              <p className="text-sm">Clear all {session.items.length} scanned products? This cannot be undone.</p>
              <div className="flex gap-2">
                <Button variant="outline" className="flex-1 rounded-xl" onClick={() => setConfirmClear(false)}>Keep</Button>
                <Button variant="destructive" className="flex-1 rounded-xl" onClick={() => { setSession(EMPTY_SCAN); setConfirmClear(false); }}>Clear all</Button>
              </div>
            </div>
          )}
        </ScanSheetContent>
      </ScanSheet>
      <AlertDialog open={!!confirmDelRecord} onOpenChange={(o) => !o && setConfirmDelRecord(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this price record?</AlertDialogTitle>
            <AlertDialogDescription>This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDelRecord && doDeleteRecord(confirmDelRecord)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={confirmDelProduct} onOpenChange={setConfirmDelProduct}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this product?</AlertDialogTitle>
            <AlertDialogDescription>All price records for this product will also be removed. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={doDeleteProduct}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/* ---------- Small UI helpers ---------- */

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-12-12" → "12 Dec". */
function shortDate(ymd?: string | null): string {
  if (!ymd) return "—";
  const [year, m, d] = ymd.slice(0, 10).split("-");
  return m && d ? `${d} ${MONTHS[Number(m) - 1] ?? m} ${year}` : ymd;
}
/** ISO time → "11 Dec 4:20 PM" in Saudi time. */
function riyadhClock(iso?: string | null): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    const day = d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "Asia/Riyadh" });
    const time = d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Riyadh" });
    return `${day} ${time}`;
  } catch { return ""; }
}

/** Small person icon + user name (who added it). */
function UserTag({ id, name, className }: { id?: string | null; name?: string | null; className?: string }) {
  const profiles = useProfileMap();
  const label = name || (id ? displayProfile(profiles[id]) : "");
  if (!label) return null;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1 text-[11px] font-semibold text-muted-foreground", className)}>
      <User className="h-3 w-3 shrink-0" /><span className="truncate">{label}</span>
    </span>
  );
}

function PriceStat({ label, value, sub, icon, tone, pcs }: { label: string; value: number; sub: string; icon?: React.ReactNode; tone?: "green" | "red"; pcs?: number | null }) {
  return (
    <div className="min-w-0 px-3 py-2.5">
      <div className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">{icon}{label}</div>
      <div className={cn("mt-1 text-[15px] font-bold tabular-nums truncate",
        tone === "green" && "text-emerald-600 dark:text-emerald-400",
        tone === "red" && "text-red-600 dark:text-red-400")}>
        {value ? value.toFixed(2) : "—"}
      </div>
      <div className={cn("text-[11px] font-extrabold tabular-nums", pcs && value ? "text-orange-700 dark:text-orange-400" : "text-muted-foreground/60")}>PC {pcs && value ? (value / pcs).toFixed(2) : "—"}</div>
      <div className="mt-0.5 text-[10.5px] text-muted-foreground truncate">{sub || "—"}</div>
    </div>
  );
}

function CompanyRow({ r, rank, best, view, pcs, canEdit, canDel, past, onEdit, onDelete, onOpenFile }: {
  r: PCRecord; rank: number; best: number; view: PUnit; pcs: number | null; canEdit: boolean; canDel: boolean;
  past: PCRecord[]; onEdit: () => void; onDelete: () => void; onOpenFile: (url: string) => void;
}) {
  const profiles = useProfileMap();
  const [showPast, setShowPast] = useState(false);
  const off = !!r.unit_off;
  const isBest = !off && (rank === 1 || r.purchase_price === best);
  const diff = r.purchase_price - best;
  const entered = r.entered_price ?? r.purchase_price;
  const other: PUnit = view === "ctn" ? "pc" : "ctn";
  const otherVal = off ? null : convPrice(entered, r.price_unit, pcs, other);
  const editor = r.updated_by ? displayProfile(profiles[r.updated_by]) : "";
  return (
    <div className="p-3">
    <div className="flex items-start gap-3">
      <div className={cn("mt-0.5 h-8 w-8 shrink-0 rounded-[10px] grid place-items-center text-[13px] font-bold",
        isBest ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-muted text-muted-foreground")}>
        {rank}
      </div>
      <div className="flex-1 min-w-0">
        <CompanyLine name={r.supplier_name || r.market_name} userId={r.user_id} />
        <div className="mt-1 flex items-center gap-1.5 whitespace-nowrap overflow-hidden text-[11.5px] text-muted-foreground">
          <span>{shortDate(r.record_date)}</span>
          {r.invoice_no && (
            <>
              <span className="h-[3px] w-[3px] rounded-full bg-muted-foreground/50 shrink-0" />
              <span className="shrink-0 font-semibold text-foreground/80">Inv {r.invoice_no}</span>
            </>
          )}
          {editor && (
            <>
              <span className="h-[3px] w-[3px] rounded-full bg-muted-foreground/50 shrink-0" />
              <span className="inline-flex min-w-0 items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                <Pencil className="h-3 w-3 shrink-0" />
                <span className="truncate">{editor}{r.updated_at ? ` · ${riyadhClock(r.updated_at)}` : ""}</span>
              </span>
            </>
          )}
        </div>
        {(
          <span className="mt-1 inline-block rounded-md bg-sky-500/10 px-1.5 py-0.5 text-[10.5px] font-semibold text-sky-700 dark:text-sky-400">
            entered per {r.price_unit === "pc" ? "piece" : "carton"}: {entered.toFixed(2)}{off ? " · set pcs/ctn to compare" : ""}
          </span>
        )}
        {r.notes && <div className="mt-1 text-[11px] text-muted-foreground line-clamp-2">{r.notes}</div>}
        {r.image_url && (
          <button
            onClick={() => onOpenFile(r.image_url!)}
            className="mt-2 h-11 w-11 rounded-lg bg-muted overflow-hidden grid place-items-center border"
          >
            {/\.pdf($|\?)/i.test(r.image_url)
              ? <FileIcon className="h-4 w-4 text-muted-foreground" />
              : <MemoThumbnail value={r.image_url} className="h-full w-full object-cover" />}
          </button>
        )}
      </div>
      <div className="shrink-0 text-right">
        <div className="text-[15px] font-bold tabular-nums"><span className="mr-0.5 text-[10.5px] font-semibold text-muted-foreground">SAR</span>{r.purchase_price.toFixed(2)}<span className="ml-0.5 text-[10px] font-bold text-muted-foreground">/{unitLabel(off ? r.price_unit : view)}</span></div>
        {!off && <div className={cn("text-[11px] font-extrabold tabular-nums", otherVal != null ? "text-orange-700 dark:text-orange-400" : "text-muted-foreground/60")}>{unitLabel(other).toUpperCase()} {otherVal != null ? otherVal.toFixed(2) : "—"}</div>}
        {off ? null : isBest
          ? <span className="mt-1 inline-block rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10.5px] font-bold text-emerald-600 dark:text-emerald-400">Best price</span>
          : <div className="mt-1 text-[11px] font-semibold text-red-600 dark:text-red-400 tabular-nums">+{diff.toFixed(2)}</div>}
      </div>
      {(canEdit || canDel) && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="-mr-1 h-10 w-10 shrink-0 grid place-items-center rounded-xl bg-muted text-foreground active:scale-95" aria-label="More">
              <MoreVertical className="h-5 w-5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {canEdit && <DropdownMenuItem onClick={onEdit}><Pencil className="h-4 w-4 mr-2" />Edit</DropdownMenuItem>}
            {canDel && <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={onDelete}><Trash2 className="h-4 w-4 mr-2" />Delete</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
    {past.length > 0 && (
      <div className="mt-2 ml-11">
        <button onClick={() => setShowPast((v) => !v)} className="text-[11.5px] font-semibold text-primary">
          {showPast ? "▴ Hide" : "▾ Show"} earlier purchases ({past.length})
        </button>
        {showPast && (
          <div className="mt-1.5 divide-y rounded-xl border bg-muted/30">
            {past.map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11.5px]">
                <div className="min-w-0 text-muted-foreground">
                  <span className="font-semibold text-foreground">{shortDate(h.record_date)}</span>
                  {h.invoice_no && <span> · Inv {h.invoice_no}</span>}
                  {h.updated_by && <span> · {displayProfile(profiles[h.updated_by])}</span>}
                </div>
                <div className="shrink-0 font-bold tabular-nums">SAR {h.purchase_price.toFixed(2)}<span className="text-[10px] text-muted-foreground">/{unitLabel(h.price_unit)}</span></div>
              </div>
            ))}
          </div>
        )}
      </div>
    )}
    </div>
  );
}

/** Company short name + who added the price on one line, full name below. */
function CompanyLine({ name, userId }: { name?: string | null; userId?: string | null }) {
  const dir = useCompanyDirectory();
  const ln = useLocalName();
  const l = companyLines(findCompany(dir.data, name), name);
  return (
    <div className="min-w-0">
      <div className="flex min-w-0 items-center gap-2">
        <span className="truncate text-sm font-bold">{ln(l.top)}</span>
        <UserTag id={userId} className="shrink-0 max-w-[45%]" />
      </div>
      {l.sub && <div className="truncate text-[11px] text-muted-foreground">{ln(l.sub)}</div>}
    </div>
  );
}


/* ---------- Landing (home) view ---------- */

function LandingView({
  query, onQueryChange, debouncedQuery, category,
  onSelect, onScan, onAdd, canAdd = true, menu, onViewImage, onQuick,
}: {
  onViewImage?: (url: string) => void;
  onQuick?: (p: PCProduct) => void;
  query: string;
  onQueryChange: (v: string) => void;
  debouncedQuery: string;
  category: string | null;
  onCategoryChange: (c: string | null) => void;
  onSelect: (p: PCProduct) => void;
  onScan: () => void;
  onAdd: (name?: string) => void;
  canAdd?: boolean;
  menu?: React.ReactNode;
}) {
  const qc = useQueryClient();
  const [voice, setVoice] = useState<"idle" | "rec" | "busy">("idle");
  const [photoBusy, setPhotoBusy] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<{ stop: () => void } | null>(null);
  const [level, setLevel] = useState(0);
  const lastVoiceRef = useRef<{ heard: string; text: string; at: number } | null>(null);
  async function voiceContext() {
    const [prods, mem] = await Promise.all([
      smartSearch("", { limit: 800 }).catch(() => []),
      loadVoiceMemory().catch(() => [] as VoiceMemory),
    ]);
    return { names: prods.map((p) => { const rd = p.ar_reading?.trim() || cachedLocalName(p.name); return rd && rd !== p.name ? `${p.name} (${rd})` : p.name; }), mem, examples: mem.slice(0, 40).map((m) => ({ heard: m.heard, name: m.name })) };
  }
  /** Short list by sound + examples close to what was heard. */
  function forAi(heard: string[], ctx: Awaited<ReturnType<typeof voiceContext>>) {
    const names = voiceCandidates(heard, ctx.names, ctx.mem);
    const ex = [...ctx.mem]
      .map((m) => ({ m, s: Math.max(...heard.map((h) => alike(voiceKey(h), m.key))) }))
      .sort((a, b) => b.s - a.s).slice(0, 25).map(({ m }) => ({ heard: m.heard, name: m.name }));
    return { names, examples: ex };
  }
  const [voiceInfo, setVoiceInfo] = useState<{ heard: string } | null>(null);
  const [fixOpen, setFixOpen] = useState(false);
  const [fbDone, setFbDone] = useState("");
  function applyVoice(text: string, heard: string) {
    onQueryChange(text);
    lastVoiceRef.current = { heard, text, at: Date.now() };
    setVoiceInfo(heard ? { heard } : null);
  }
  async function toggleVoice() {
    if (recRef.current) { recRef.current.stop(); return; }
    // App: the phone's own Google recogniser (best for Bengali / Arabic mix)
    if (nativeSpeechAvailable()) {
      if (voice === "rec") { nativeStop(); return; }
      try {
        setVoice("rec");
        const heard = await nativeListen(setLevel, (t) => onQueryChange(t));
        if (!heard.length) { toast.message("Didn't hear anything — try again"); return; }
        setVoice("busy");
        const ctx = await voiceContext();
        const learned = learnedMatch(heard, ctx.mem);
        if (learned) { applyVoice(learned, heard[0]); return; }
        const r = await aiMatchVoice({ data: { heard, ...forAi(heard, ctx) } });
        applyVoice(r.text, heard[0]);
      } catch (e: any) { toast.error(e?.message ?? "Voice search failed"); }
      finally { setVoice("idle"); }
      return;
    }
    // Browser: clean recording → Whisper
    let rec: ReturnType<typeof startCleanRecording>;
    try { rec = startCleanRecording(setLevel); } catch { toast.error("Microphone not available"); return; }
    recRef.current = rec;
    setVoice("rec");
    let blob: Blob | null = null;
    try { blob = await rec.done; }
    catch { recRef.current = null; setVoice("idle"); toast.error("Microphone not allowed here. Tip: use the 🎤 on your keyboard, or update the app."); return; }
    recRef.current = null;
    if (!blob) { setVoice("idle"); toast.message("Didn't hear anything — try again"); return; }
    setVoice("busy");
    try {
      const b64 = await new Promise<string>((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] ?? ""); fr.onerror = rej; fr.readAsDataURL(blob!); });
      const ctx = await voiceContext();
      const r = await aiTranscribe({ data: { audio: b64, names: ctx.names, examples: ctx.examples } });
      const learned = r.heard ? learnedMatch([r.heard], ctx.mem) : null;
      if (learned) applyVoice(learned, r.heard);
      else if (r.text) applyVoice(r.text, r.heard);
      else toast.message("Didn't catch that — try again");
    } catch (e: any) { toast.error(e?.message ?? "Voice search failed"); }
    finally { setVoice("idle"); }
  }
  async function searchByPhoto(file: File | null) {
    if (!file) return;
    setPhotoBusy(true);
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
      const c = document.createElement("canvas"); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
      const r = await aiIdentifyProduct({ data: { image: c.toDataURL("image/jpeg", 0.82) } });
      const q = r.barcode && r.barcode.length >= 8 && (await smartSearch(r.barcode)).length
        ? r.barcode
        : [r.brand, r.name, r.size].filter(Boolean).join(" ");
      if (q) onQueryChange(q); else toast.message("Could not recognise the product");
    } catch (e: any) { toast.error(e?.message ?? "Photo search failed"); }
    finally { setPhotoBusy(false); }
  }
  const [limit, setLimit] = useState(200);
  useEffect(() => { setLimit(200); }, [debouncedQuery, category]);
  const { user } = useAuth();
  const productsQuery = useQuery({
    queryKey: ["pc-landing-products", user?.id, debouncedQuery, category, limit],
    queryFn: () => debouncedQuery.trim()
      ? smartSearch(debouncedQuery, { category, limit: limit + 1 })
      : searchProducts({ q: debouncedQuery, category, limit: limit + 1 }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const products = useMemo(() => productsQuery.data?.slice(0, limit) ?? [], [productsQuery.data, limit]);
  useEffect(() => { prefetchReadings(products.map((p) => p.name)); }, [products]);
  // 👍 / 👎 feedback: voice → what was heard; typing → what was typed (3+ letters, not a barcode)
  const typed = debouncedQuery.trim();
  const fbTerm = voiceInfo?.heard || (typed.length >= 3 && !/^\d{5,}$/.test(typed) ? typed : "");
  const fbKey = `${fbTerm}|${products[0]?.id ?? ""}`;
  const productIds = useMemo(() => products.map((p) => p.id), [products]);

  const unitView = useUnitView();
  const pcsKey = useMemo(() => products.map((p) => p.pcs_per_ctn ?? 0).join(","), [products]);
  const summariesQuery = useQuery({
    queryKey: ["pc-landing-summaries", user?.id, productIds, unitView, pcsKey],
    enabled: productIds.length > 0,
    queryFn: () => loadProductSummaries(productIds, { pcs: new Map(products.map((p) => [p.id, p.pcs_per_ctn ?? null])), view: unitView }),
    staleTime: 30_000,
    placeholderData: keepPreviousData,
  });

  const summaries = summariesQuery.data;

  // One tap empties the search: results, suggestions and the feedback bar reset, and the list
  // goes back to the default products. The input keeps focus so the keyboard stays open.
  function clearSearch() {
    onQueryChange("");
    setVoiceInfo(null);
    lastVoiceRef.current = null;
    searchRef.current?.focus();
  }

  return (
    <div className="pt-4 pb-8 space-y-4">
      {/* Title + search (barcode scan inside the search box) */}
      <div>
        <div className="flex items-center gap-2.5">
          <div className="h-11 w-11 shrink-0 rounded-[14px] bg-primary/10 text-primary grid place-items-center">
            <Database className="h-5.5 w-5.5" />
          </div>
          <div role="heading" aria-level={1} className="flex-1 min-w-0 truncate text-[22px] font-extrabold leading-tight tracking-tight">Product Prices</div>
          <div className="flex items-center gap-1">
            <TutorialButton id="price_compare" className="h-10 px-3.5 text-sm gap-1.5" />
            {menu}
          </div>
        </div>
        <div className="mt-4 relative">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground pointer-events-none" />
          <Input
            ref={searchRef}
            value={query}
            onChange={(e) => { onQueryChange(e.target.value); setVoiceInfo(null); }}
            placeholder={voice === "rec" ? "Listening… say the product name" : voice === "busy" || photoBusy ? "Understanding…" : "Search name, barcode, company…"}
            className={cn("h-[60px] pl-12 rounded-[20px] bg-card border-border/80 text-base shadow-sm", query ? "pr-[192px]" : "pr-[148px]")}
          />
          <div className="absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
            {query && (
              <button type="button" aria-label="Clear search" onClick={clearSearch}
                className="h-11 w-11 grid place-items-center rounded-[13px] text-muted-foreground hover:bg-muted active:scale-95">
                <X className="h-5 w-5" />
              </button>
            )}
            <button type="button" onClick={toggleVoice} aria-label="Voice search" disabled={voice === "busy"}
              className={cn("h-11 w-10 grid place-items-center rounded-[13px] transition",
                voice === "rec" ? "bg-red-500 text-white" : "text-muted-foreground hover:bg-muted")}>
              {voice === "busy" ? <Loader2 className="h-5 w-5 animate-spin" /> : <Mic className="h-5 w-5" style={voice === "rec" ? { transform: `scale(${1 + level * 0.6})` } : undefined} />}
            </button>
            <button type="button" onClick={() => photoRef.current?.click()} aria-label="Search by photo" disabled={photoBusy}
              className="h-11 w-10 grid place-items-center rounded-[13px] text-muted-foreground hover:bg-muted">
              {photoBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
            </button>
            <Button
              type="button"
              size="icon"
              onClick={onScan}
              aria-label="Scan Barcode"
              className="h-12 w-[52px] rounded-[15px] shadow-sm [&_svg]:size-6"
            >
              <ScanBarcode />
            </Button>
          </div>
          <input ref={photoRef} type="file" accept="image/*" capture="environment" className="hidden"
            onChange={(e) => { void searchByPhoto(e.target.files?.[0] ?? null); e.target.value = ""; }} />
        </div>
        {fbTerm && products.length > 0 && !productsQuery.isFetching && fbDone !== fbKey && (
          <div className="mt-2 flex items-center gap-2 rounded-2xl bg-muted/60 px-3 py-1.5 text-[12.5px]">
            {voiceInfo ? <Mic className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
            <span className="min-w-0 flex-1 truncate text-muted-foreground">
              {voiceInfo ? "Heard" : "Top result right?"} <b className="text-foreground">“{fbTerm}”</b>
            </span>
            <button type="button" aria-label="Right" title="Right — remember this"
              onClick={() => {
                const p = products[0];
                void learnVoice(fbTerm, p.id).then(() => { resetSearchIndex(); toast.success(`Remembered: “${fbTerm}” = ${p.name}`); }).catch(() => toast.error("Could not save"));
                setFbDone(fbKey); setVoiceInfo(null); lastVoiceRef.current = null;
              }}
              className="shrink-0 h-8 w-9 grid place-items-center rounded-full bg-emerald-500/15 text-base active:scale-95">👍</button>
            <button type="button" aria-label="Wrong" title="Wrong — pick the right one" onClick={() => setFixOpen(true)}
              className="shrink-0 h-8 w-9 grid place-items-center rounded-full bg-red-500/10 text-base active:scale-95">👎</button>
            <button type="button" aria-label="Close" onClick={() => { setFbDone(fbKey); setVoiceInfo(null); }} className="shrink-0 text-muted-foreground"><X className="h-4 w-4" /></button>
          </div>
        )}
        <ProductPickerDialog
          open={fixOpen}
          onOpenChange={setFixOpen}
          recent={[]}
          onSelect={(p) => {
            setFixOpen(false);
            const term = fbTerm;
            if (term) void learnVoice(term, p.id).then(() => { resetSearchIndex(); toast.success(`Remembered: “${term}” = ${p.name}`); }).catch(() => {});
            setFbDone(fbKey); lastVoiceRef.current = null; setVoiceInfo(null);
            onSelect(p);
          }}
        />
      </div>

      {/* Product list */}
      <div className="space-y-2.5">
        {productsQuery.isError ? <Button variant="outline" onClick={() => void productsQuery.refetch()}>Could not load products · Retry</Button>
        : productsQuery.isLoading ? (
          <div className="space-y-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="h-20 rounded-2xl bg-muted/50 animate-pulse" />
            ))}
          </div>
        ) : products.length === 0 ? (
          <>
            {canAdd && !productsQuery.isFetching && debouncedQuery === query && debouncedQuery.trim() && (
              <button type="button" onClick={() => onAdd(query.trim())}
                className="w-full flex items-center gap-3 rounded-[18px] border-2 border-dashed border-primary/40 bg-primary/5 p-3 text-left active:bg-primary/10">
                <span className="h-10 w-10 shrink-0 rounded-xl bg-primary text-primary-foreground grid place-items-center"><Plus className="h-5 w-5" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-bold">Add to product list</span>
                  <span className="block text-xs text-muted-foreground break-words">“{query.trim()}”</span>
                </span>
              </button>
            )}
            <EmptyState hasQuery={!!debouncedQuery || !!category} />
          </>
        ) : (
          <div className="space-y-1.5">
            {summariesQuery.isError && <LoadFailed onRetry={() => void summariesQuery.refetch()} />}
            {products.map((p) => (
              <ProductListCard
                key={p.id}
                product={p}
                summary={summaries?.get(p.id)}
                pending={(summariesQuery.isFetching || summariesQuery.isError) && !summaries?.has(p.id)}
                onSelect={() => {
                  const lv = lastVoiceRef.current;
                  // learn: the product opened within 90 s after a voice search is what was meant
                  // opening the product the voice search chose = it was right → remember it (wrong ones are fixed with "Wrong? Pick")
                  if (lv && Date.now() - lv.at < 90_000 && p.name === lv.text) { void learnVoice(lv.heard, p.id).catch(() => {}); lastVoiceRef.current = null; }
                  onSelect(p);
                }}
                onViewImage={onViewImage}
                onQuick={onQuick}
              />
            ))}
            {(productsQuery.data?.length ?? 0) > limit &&
              <Button className="w-full" variant="outline" disabled={productsQuery.isFetching} onClick={() => setLimit(n => n + 200)}>Load more products</Button>}
          </div>
        )}
      </div>
    </div>
  );
}

function ProductListCard({
  product, summary, onSelect, pending, onViewImage, onQuick,
}: { product: PCProduct; summary: import("@/lib/price-compare/queries").PCProductSummary | undefined; onSelect: () => void; pending?: boolean; onViewImage?: (url: string) => void; onQuick?: (p: PCProduct) => void }) {
  const ln = useLocalName();
  const lowest = summary?.lowest ?? 0;
  const coLabel = useCompanyLabel();
  const lowestCompany = summary?.lowestCompany || summary?.lowestMarket || null;
  const lowestDate = summary?.lowestCompanyLastDate ?? "";
  const hasRecords = lowest > 0;
  const titleFor = useTitle();
  const view = useUnitView();
  const shownUnit = summary?.unit ?? view;
  const other: PUnit = shownUnit === "ctn" ? "pc" : "ctn";
  const otherVal = hasRecords ? convPrice(lowest, shownUnit, product.pcs_per_ctn, other) : null;

  return (
    <div className="flex items-center gap-2 px-2.5 py-2 rounded-[18px] border bg-card shadow-sm hover:bg-accent/40">
      {product.image_url ? (
        <button type="button" aria-label={`Quick view ${product.name}`} className="h-11 w-11 shrink-0 rounded-[11px] overflow-hidden"
          onClick={() => onQuick ? onQuick(product) : onViewImage?.(product.image_url!)}>
          <img src={thumbUrl(product.image_url, 128)} onError={thumbFallback(product.image_url)} alt={product.name} className="h-full w-full object-cover" loading="lazy" decoding="async" />
        </button>
      ) : null}
      <button type="button" onClick={onSelect} className="flex items-center gap-2 flex-1 min-w-0 text-left">
      {!product.image_url && <span className="h-11 w-11 shrink-0 rounded-[11px] bg-muted grid place-items-center"><Package className="h-5 w-5 text-muted-foreground" /></span>}
      <div className="flex-1 min-w-0">
        <div className="text-[13.5px] font-extrabold leading-tight break-words">{packName(titleFor(product).main, product.pcs_per_ctn, view)}{packMismatch(product.name, product.pcs_per_ctn) && <span className="ml-1 text-amber-600" title="Name says another pack size">⚠</span>}</div>
        {titleFor(product).sub && <div className="text-[11px] text-muted-foreground truncate">{titleFor(product).sub}</div>}
        <div className="mt-px flex items-center gap-1 whitespace-nowrap overflow-hidden text-[10.5px] text-muted-foreground">
          {lowestCompany && (
            <span className="inline-flex min-w-0 max-w-[55%] shrink-0 items-center gap-1 font-medium text-foreground/80">
              <Store className="h-3 w-3 shrink-0 text-muted-foreground" /><span className="truncate">{coLabel(lowestCompany)}</span>
            </span>
          )}
          {lowestDate && <span className="shrink-0">· {shortDate(lowestDate)}</span>}
          <UserTag id={product.user_id} name={product.created_by_name} className="min-w-0 flex-1 before:content-['·'] before:mr-0.5" />
        </div>
        <div className="mt-1 flex items-center justify-between gap-1.5">
          <div className="flex min-w-0 items-center gap-1 overflow-hidden text-[10px] font-bold whitespace-nowrap">
            {product.pcs_per_ctn
              ? <span className="rounded-md bg-muted px-1.5 py-0.5 text-muted-foreground">📦 {product.pcs_per_ctn} pcs/ctn</span>
              : <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-amber-700 dark:text-amber-400">set pcs/ctn</span>}
            {hasRecords && otherVal != null && (
              <span className={cn("rounded-md px-1.5 py-0.5 tabular-nums", "bg-orange-500/15 text-orange-700 dark:text-orange-400")}>
                {unitLabel(other).toUpperCase()} {otherVal.toFixed(2)}
              </span>
            )}
            {hasRecords && otherVal == null && shownUnit !== view && <span className="text-muted-foreground">pcs not set</span>}
          </div>
          {hasRecords ? (
            <div className="shrink-0 rounded-[11px] bg-primary/10 px-2 py-0.5 text-[14px] font-extrabold tabular-nums text-foreground">
              <span className="mr-0.5 text-[10px] font-bold text-primary">SAR</span>{lowest.toFixed(2)}<span className="ml-0.5 text-[10px] font-bold text-muted-foreground">/{unitLabel(shownUnit)}</span>
            </div>
          ) : pending ? (
            <div className="h-6 w-20 shrink-0 animate-pulse rounded-[11px] bg-muted" />
          ) : (
            <div className="shrink-0 text-[10.5px] font-semibold text-muted-foreground">No price records yet.</div>
          )}
        </div>
      </div>
    </button>
    </div>
  );
}


function EmptyState({ hasQuery }: { hasQuery: boolean }) {
  return (
    <div className="rounded-3xl border-2 border-dashed bg-card/50 p-8 sm:p-10 text-center">
      <div className="mx-auto h-20 w-20 rounded-full bg-primary/10 grid place-items-center mb-4">
        <Package className="h-9 w-9 text-primary/70" />
      </div>
      {hasQuery ? (
        <>
          <div className="text-base font-semibold">No products found.</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Try a different search or add this product using the + button.
          </div>
        </>
      ) : (
        <>
          <div className="text-base font-semibold">No products available.</div>
          <div className="mt-1 text-sm text-muted-foreground">
            Tap the <span className="inline-flex items-center justify-center h-5 w-5 rounded-full bg-primary text-primary-foreground align-middle mx-0.5"><Plus className="h-3 w-3" /></span> button to add your first product.
          </div>
        </>
      )}
    </div>
  );
}



/** Tap a product photo in the list: photo + name + sale + companies (cheapest first, top 3). */
function ProductQuickView({ product, onClose, onOpen, sharedBy }: { product: PCProduct; onClose: () => void; onOpen: () => void; sharedBy: string }) {
  const coLabel = useCompanyLabel();
  const { user } = useAuth();
  const [big, setBig] = useState(false);
  useBackClose(true, (o) => { if (!o) onClose(); });
  const q = useQuery({
    queryKey: ["pc-quick", product.id, user?.id],
    queryFn: () => loadRecords(product.id, { from: null, to: null, supplier: null }),
    staleTime: 60_000,
  });
  const pcs = product.pcs_per_ctn;
  const rows = viewRecords(q.data ?? [], pcs, "ctn");
  // Same historical basis as the list and detail. Show one low per company.
  const comparable = rows.filter(r => !r.unit_off);
  const ordered = [...comparable].sort(cheapestFirst);
  const lows = new Map<string, PCRecord>();
  for (const r of [...ordered, ...rows.filter(r => r.unit_off)]) {
    const key = r.supplier_name || r.market_name || "—";
    if (!lows.has(key)) lows.set(key, r);
  }
  const cos = [...lows.values()];
  const sale = computeSummary(comparable, convPrice(product.sale_price ?? 0, product.sale_price_unit ?? "ctn", pcs, "ctn") ?? 0).currentSell;
  const pieceSale = !sale && !pcs && product.sale_price_unit === "pc" ? product.sale_price : null;
  const pc = (v: number) => (pcs ? (v / pcs).toFixed(2) : null);

  function share() {
    const prices = comparable.map(r => r.purchase_price);
    const lo = ordered[0];
    const hi = ordered.find(r => r.purchase_price === ordered.at(-1)?.purchase_price);
    const newest = comparable[0];
    void import("@/lib/price-compare/share-image").then((m) => m.sharePriceCompareImage({
      productName: packName(product.name, pcs, "ctn") + " · SAR/ctn · All dates",
      imageUrl: product.image_url,
      salePrice: sale,
      lowest: { price: prices.length ? Math.min(...prices) : 0, sub: lo ? coLabel(lo.supplier_name || lo.market_name) : "" },
      latest: { price: newest?.purchase_price ?? 0, sub: newest?.record_date ? shortDate(newest.record_date) : "" },
      highest: { price: prices.length ? Math.max(...prices) : 0, sub: hi ? coLabel(hi.supplier_name || hi.market_name) : "" },
      companies: ordered.map((r) => ({ name: coLabel(r.supplier_name || r.market_name) || "—", full: null, price: r.purchase_price, date: r.record_date })),
      sharedBy,
      pcs,
    }));
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
      <button type="button" aria-label="Close" onClick={onClose} className="absolute top-4 right-4 h-10 w-10 grid place-items-center rounded-xl bg-white/15 text-white"><X className="h-5 w-5" /></button>
      <div className="w-full max-w-sm max-h-[92dvh] overflow-y-auto rounded-3xl bg-card shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={() => setBig((b) => !b)} className="block w-full bg-white" aria-label="Zoom photo">
          {product.image_url
            ? <img src={big ? product.image_url! : thumbUrl(product.image_url, 480)} onError={thumbFallback(product.image_url)} alt={product.name} className={cn("mx-auto w-full object-contain transition-all", big ? "max-h-[70dvh]" : "h-52")} />
            : <div className="h-40 grid place-items-center"><Package className="h-10 w-10 text-muted-foreground" /></div>}
        </button>
        <div className="border-t p-4 space-y-2.5">
          <div className="text-lg font-extrabold leading-tight break-words">{packName(product.name, pcs, "ctn")}</div>
          <div className="flex flex-wrap gap-1.5 text-[12px] font-bold">
            {pcs ? <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">📦 {pcs} pcs/ctn</span>
              : <span className="rounded-lg bg-amber-500/15 px-2 py-0.5 text-amber-700 dark:text-amber-400">set pcs/ctn</span>}
            {!!pieceSale && <span>Sale {pieceSale.toFixed(2)}/pc</span>}
            {sale > 0 && <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">Sale {sale.toFixed(2)}{pc(sale) && <span className="text-orange-700 dark:text-orange-400"> · PC {pc(sale)}</span>}</span>}
            {product.barcode && <span className="rounded-lg bg-muted px-2 py-0.5 text-muted-foreground">▥ {product.barcode}</span>}
          </div>
          <p className="text-xs text-muted-foreground">Lowest recorded price per company · All dates</p>
          {q.isError ? <Button onClick={() => void q.refetch()}>Retry loading prices</Button> : q.isLoading ? (
            <div className="h-24 animate-pulse rounded-2xl bg-muted" />
          ) : cos.length ? (
            <div className="overflow-hidden rounded-2xl border">
              {cos.slice(0, 3).map((r, i) => (
                <div key={r.id} className={cn("flex items-center gap-2.5 border-t px-3 py-2 first:border-t-0", i === 0 && !r.unit_off && "bg-emerald-500/10")}>
                  <span className={cn("h-6 w-6 shrink-0 grid place-items-center rounded-lg text-[11px] font-extrabold", i === 0 && !r.unit_off ? "bg-emerald-600 text-white" : "bg-muted text-muted-foreground")}>{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[13.5px] font-bold">{coLabel(r.supplier_name || r.market_name) || "—"}{i === 0 && !r.unit_off && <span className="ml-1.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-400">BEST</span>}</div>
                    <div className="flex items-center gap-1 text-[11px] text-muted-foreground">{shortDate(r.record_date)} · <UserTag id={r.user_id} className="min-w-0" /></div>
                  </div>
                  <div className="shrink-0 text-right tabular-nums">
                    <div className="text-[15px] font-extrabold">{r.purchase_price.toFixed(2)}{r.unit_off && <span className="ml-0.5 text-[10px] text-muted-foreground">/{r.price_unit === "pc" ? "pc" : "ctn"}</span>}</div>
                    {!r.unit_off && <div className="text-[11px] font-extrabold text-orange-700 dark:text-orange-400">PC {pc(r.purchase_price) ?? "—"}</div>}
                  </div>
                </div>
              ))}
              {cos.length > 3 && (
                <button type="button" onClick={onOpen} className="w-full border-t py-2 text-[12.5px] font-bold text-primary">+{cos.length - 3} more {cos.length - 3 === 1 ? "company" : "companies"} ›</button>
              )}
            </div>
          ) : (
            <div className="rounded-2xl bg-muted/50 p-3 text-center text-sm text-muted-foreground">No price records yet.</div>
          )}
          <div className="flex gap-2 pt-1">
            <Button type="button" variant="secondary" className="h-11 flex-1 rounded-2xl gap-1.5 font-bold" disabled={!ordered.length} onClick={share}><Share2 className="h-4 w-4" />Share</Button>
            <Button type="button" className="h-11 flex-[1.4] rounded-2xl font-bold" onClick={onOpen}>Open details <ChevronRight className="h-4 w-4" /></Button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Shown when prices cannot load: the right message for offline vs. server errors, with a Retry button. */
function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const offline = typeof navigator !== "undefined" && !navigator.onLine;
  return (
    <div className="rounded-[20px] border bg-card p-5 text-center space-y-3" role="alert">
      <p className="text-sm text-muted-foreground">
        {offline ? "You are offline. Connect to the internet and try again." : "Unable to load prices. Please try again."}
      </p>
      <Button variant="outline" className="rounded-xl" onClick={onRetry}>Retry</Button>
    </div>
  );
}

/** Multi Scan review: every scanned product with its best current price, plus not-found barcodes. */
function ScanSummary({ session, onRemove, onAddProduct, onOpen }: {
  session: ScanState; onRemove: (code: string) => void; onAddProduct: (code: string) => void; onOpen: (p: PCProduct) => void;
}) {
  const unitView = useUnitView();
  const counts = scanCounts(session);
  const ids = session.items.filter((i) => i.product).map((i) => i.product!.id);
  const pcs = new Map(session.items.filter((i) => i.product).map((i) => [i.product!.id, i.product!.pcs_per_ctn ?? null]));
  const sums = useQuery({
    queryKey: ["pc-scan-summaries", ids.join(","), unitView],
    enabled: ids.length > 0,
    queryFn: () => loadProductSummaries(ids, { pcs, view: unitView }),
    staleTime: 30_000,
  });
  if (!session.items.length) return <p className="mt-4 text-sm text-muted-foreground">Nothing scanned yet.</p>;
  return (
    <>
      <div className="mt-2 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-xl bg-muted/60 py-2"><div className="text-[11px] text-muted-foreground">Scanned</div><div className="font-bold tabular-nums">{counts.scanned}</div></div>
        <div className="rounded-xl bg-emerald-500/10 py-2"><div className="text-[11px] text-muted-foreground">Matched</div><div className="font-bold tabular-nums">{counts.matched}</div></div>
        <div className="rounded-xl bg-red-500/10 py-2"><div className="text-[11px] text-muted-foreground">Not found</div><div className="font-bold tabular-nums">{counts.notFound}</div></div>
      </div>
      <div className="mt-3 divide-y rounded-xl border overflow-hidden">
        {session.items.map((i) => {
          const sum = i.product ? sums.data?.get(i.product.id) : undefined;
          return (
            <div key={i.code} className="flex items-center gap-2 p-3">
              {i.product ? (
                <button type="button" className="min-w-0 flex-1 text-left" onClick={() => onOpen(i.product!)}>
                  <span className="block truncate text-[13.5px] font-semibold">{packName(i.product.name, i.product.pcs_per_ctn, unitView)} <span className="text-muted-foreground">× {i.qty}</span></span>
                  <span className="block truncate text-[11.5px] text-muted-foreground">
                    {sum?.lowest ? <>Best {SAR(sum.lowest)}{sum.lowestCompany ? ` · ${sum.lowestCompany}` : ""}</> : "No price yet"} · {i.code}
                  </span>
                </button>
              ) : (
                <div className="min-w-0 flex-1">
                  <span className="block text-[13.5px] font-semibold text-red-600">Not found</span>
                  <span className="block text-[11.5px] text-muted-foreground">{i.code} × {i.qty}</span>
                </div>
              )}
              {!i.product && <Button variant="outline" size="sm" className="rounded-lg h-9" onClick={() => onAddProduct(i.code)}>Add Product</Button>}
              <button type="button" aria-label="Remove" onClick={() => onRemove(i.code)} className="h-9 w-9 grid place-items-center rounded-lg text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /></button>
            </div>
          );
        })}
      </div>
    </>
  );
}

/** Arabic-sound reading in Bangla letters: AI suggestion shown, owner can edit or reset. */
function ReadingSheet({ open, onOpenChange, product, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; product: PCProduct; onSaved: () => void;
}) {
  const suggestion = cachedLocalName(product.name);
  const [val, setVal] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) setVal(product.ar_reading ?? suggestion ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, product.id]);

  async function save(v: string | null) {
    setBusy(true);
    try {
      await saveProductPrices(crypto.randomUUID(), product.id, { ar_reading: v } as Partial<PCProductInput>, []);
      toast.success("Saved");
      onSaved();
      onOpenChange(false);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save");
    } finally { setBusy(false); }
  }

  return (
    <ScanSheet open={open} onOpenChange={onOpenChange}>
      <ScanSheetContent side="bottom" className="rounded-t-2xl">
        <ScanSheetHeader><ScanSheetTitle>Arabic reading (Bangla)</ScanSheetTitle></ScanSheetHeader>
        <div className="mt-3 space-y-3">
          <div className="text-xs text-muted-foreground">Product</div>
          <div className="text-sm font-semibold">{product.name}</div>
          <div className="text-xs text-muted-foreground">AI suggestion</div>
          <div className="text-sm">{suggestion || "—"}</div>
          <div className="text-xs font-medium text-muted-foreground">Reading shown in Bangla mode</div>
          <textarea
            value={val}
            onChange={(e) => setVal(e.target.value)}
            rows={2}
            className="w-full rounded-xl border border-input bg-transparent px-3 py-2 text-base focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
          />
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" className="h-11 rounded-xl" disabled={busy || !suggestion} onClick={() => void save(null)}>Use AI suggestion</Button>
            <Button className="h-11 rounded-xl" disabled={busy || !val.trim()} onClick={() => void save(val.trim())}>{busy ? "Saving…" : "Save"}</Button>
          </div>
        </div>
      </ScanSheetContent>
    </ScanSheet>
  );
}
