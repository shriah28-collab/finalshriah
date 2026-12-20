// Full-screen product picker for Price Compare — independent module with Add/Edit/Delete.
import { thumbUrl, thumbFallback } from "@/lib/thumb";
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Badge } from "@/components/ui/badge";
import { Search, ScanLine, Star, StarOff, X, Package, Plus, Pencil, Trash2 } from "lucide-react";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import {
  searchProducts, findProductByBarcode, listCategories, deleteProduct,
  type PCProduct,
} from "@/lib/price-compare/queries";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { ProductFormDialog } from "@/components/price-compare/product-form-dialog";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { usePricePermissions } from "@/lib/price-compare/permissions";
import { resetSearchIndex } from "@/lib/price-compare/smart-search";
import { LName } from "@/lib/local-names";
import { useUnitView } from "@/lib/price-compare/unit-view";
import { packName } from "@/lib/price-compare/queries";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onSelect: (p: PCProduct) => void;
  recent: PCProduct[];
};

const FAV_KEY = "pc:favorites";
const PAGE = 40;

export function ProductPickerDialog({ open, onOpenChange, onSelect, recent }: Props) {
  const { user } = useAuth();
  const { canCreate, canEdit, canDel } = usePricePermissions();
  const favoriteKey = FAV_KEY + ":" + user?.id;
  const [q, setQ] = useState("");
  const debouncedQ = useDebouncedValue(q, 250);
  const [category, setCategory] = useState<string | null>(null);
  const [cats, setCats] = useState<string[]>([]);
  const [items, setItems] = useState<PCProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [end, setEnd] = useState(false);
  const [offset, setOffset] = useState(0);
  const [scanOpen, setScanOpen] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<PCProduct | null>(null);
  const [confirmDel, setConfirmDel] = useState<PCProduct | null>(null);
  const [favIds, setFavIds] = useState<string[]>(() => {
    try { return JSON.parse(localStorage.getItem(favoriteKey) || "[]"); } catch { return []; }
  });
  useEffect(() => {
    try { setFavIds(JSON.parse(localStorage.getItem(favoriteKey) || "[]")); } catch { setFavIds([]); }
  }, [favoriteKey]);
  const version = useRef(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    void listCategories().then(setCats).catch(() => setCats([]));
  }, [open, items.length]);

  useEffect(() => {
    if (!open) return;
    setItems([]); setOffset(0); setEnd(false);
    void loadPage(0, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, debouncedQ, category]);

  async function loadPage(off: number, reset = false) {
    const token = ++version.current;
    setLoading(true);
    try {
      const rows = await searchProducts({ q: debouncedQ, category, limit: PAGE, offset: off });
      if (token !== version.current) return;
      setItems((prev) => (reset ? rows : [...prev, ...rows]));
      setOffset(off + rows.length);
      if (rows.length < PAGE) setEnd(true);
    } catch { toast.error("Could not load products"); } finally { if (token === version.current) setLoading(false); }
  }

  const favSet = useMemo(() => new Set(favIds), [favIds]);
  function toggleFav(id: string) {
    const next = favSet.has(id) ? favIds.filter((x) => x !== id) : [id, ...favIds].slice(0, 50);
    setFavIds(next);
    try { localStorage.setItem(favoriteKey, JSON.stringify(next)); } catch { toast.error("Could not save favorites"); }
  }

  async function onScanned(code: string) {
    let p;
    try { p = await findProductByBarcode(code); } catch { toast.error("Could not look up barcode"); return; }
    if (p) { setScanOpen(false); onSelect(p); return; }
    toast.error("No product matches this barcode");
  }

  async function doDelete(p: PCProduct) {
    try {
      if (!canDel) return;
      await deleteProduct(p.id);
      resetSearchIndex();
      setItems((prev) => prev.filter((x) => x.id !== p.id));
      toast.success("Product deleted");
    } catch (e: any) {
      toast.error(e?.message ?? "Delete failed");
    } finally { setConfirmDel(null); }
  }

  const showRecent = !debouncedQ && !category && recent.length > 0;
  const favProducts = items.filter((p) => favSet.has(p.id));

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent hideClose className="max-w-full sm:max-w-3xl h-[100dvh] sm:h-[90dvh] p-0 flex flex-col gap-0" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader className="p-4 pb-2 border-b">
            <div className="flex items-center gap-2">
              <DialogTitle className="text-base">Select Product</DialogTitle>
              {canCreate && <Button size="sm" variant="default" className="ml-auto h-8" onClick={() => { setEditing(null); setFormOpen(true); }}>
                <Plus className="h-4 w-4 mr-1" /> Add
              </Button>}
              <Button aria-label="Close" size="icon" variant="ghost" className="h-8 w-8" onClick={() => onOpenChange(false)}>
                <X className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex items-center gap-2 mt-2">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search name, barcode, brand…"
                  className="pl-8"
                />
              </div>
              <Button variant="outline" size="icon" onClick={() => setScanOpen(true)} title="Scan barcode">
                <ScanLine className="h-4 w-4" />
              </Button>
            </div>
            {cats.length > 0 && (
              <div className="flex gap-1.5 overflow-x-auto mt-2 pb-1 -mx-1 px-1">
                <Chip active={!category} onClick={() => setCategory(null)}>All</Chip>
                {cats.map((c) => (
                  <Chip key={c} active={category === c} onClick={() => setCategory(c)}>
                    {c}
                  </Chip>
                ))}
              </div>
            )}
          </DialogHeader>

          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto p-3 space-y-4"
            onScroll={(e) => {
              const el = e.currentTarget;
              if (!end && !loading && el.scrollTop + el.clientHeight >= el.scrollHeight - 200) {
                void loadPage(offset);
              }
            }}
          >
            {showRecent && (
              <Section title="Recently Compared">
                {recent.map((p) => (
                  <ProductRow key={"r-" + p.id} p={p} onSelect={onSelect}
                    isFav={favSet.has(p.id)} onFav={toggleFav}
                    onEdit={canEdit ? (pp) => { setEditing(pp); setFormOpen(true); } : undefined}
                    onDelete={canDel ? setConfirmDel : undefined} />
                ))}
              </Section>
            )}
            {favProducts.length > 0 && (
              <Section title="Favorites">
                {favProducts.map((p) => (
                  <ProductRow key={"f-" + p.id} p={p} onSelect={onSelect}
                    isFav onFav={toggleFav}
                    onEdit={canEdit ? (pp) => { setEditing(pp); setFormOpen(true); } : undefined}
                    onDelete={canDel ? setConfirmDel : undefined} />
                ))}
              </Section>
            )}
            <Section title={debouncedQ ? "Results" : "All Products"}>
              {items.map((p) => (
                <ProductRow key={p.id} p={p} onSelect={onSelect}
                  isFav={favSet.has(p.id)} onFav={toggleFav}
                  onEdit={canEdit ? (pp) => { setEditing(pp); setFormOpen(true); } : undefined}
                  onDelete={canDel ? setConfirmDel : undefined} />
              ))}
              {loading && Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-16 w-full" />)}
              {!loading && !items.length && (
                <div className="text-center text-sm text-muted-foreground py-8">
                  <Package className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  No products found.
                </div>
              )}
              {end && items.length > 0 && (
                <div className="text-center text-xs text-muted-foreground py-3">End of list</div>
              )}
            </Section>
          </div>
        </DialogContent>
      </Dialog>

      <BarcodeScanner
        open={scanOpen}
        onOpenChange={setScanOpen}
        onDetected={(code) => { void onScanned(code); }}
        mode="single"
        title="Scan product"
      />

      <ProductFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        product={editing}
        onSaved={(p) => {
          setItems((prev) => {
            const idx = prev.findIndex((x) => x.id === p.id);
            if (idx >= 0) { const c = [...prev]; c[idx] = p; return c; }
            return [p, ...prev];
          });
        }}
      />

      <AlertDialog open={!!confirmDel} onOpenChange={(o) => !o && setConfirmDel(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this product?</AlertDialogTitle>
            <AlertDialogDescription>
              "{confirmDel?.name}" and all its price records will be permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirmDel && doDelete(confirmDel)}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{title}</div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={
        "shrink-0 text-xs rounded-full px-3 py-1 border transition-colors " +
        (active ? "bg-primary text-primary-foreground border-primary" : "bg-background hover:bg-accent")
      }
    >
      {children}
    </button>
  );
}

function ProductRow({
  p, onSelect, isFav, onFav, onEdit, onDelete,
}: {
  p: PCProduct; onSelect: (p: PCProduct) => void;
  isFav: boolean; onFav: (id: string) => void;
  onEdit?: (p: PCProduct) => void; onDelete?: (p: PCProduct) => void;
}) {
  const unitView = useUnitView();
  return (
    <div className="flex items-center gap-2 rounded-lg border bg-card p-2 hover:bg-accent/40 transition-colors">
      <button className="flex items-center gap-3 flex-1 min-w-0 text-left" onClick={() => onSelect(p)}>
        <div className="h-12 w-12 rounded-md bg-muted overflow-hidden shrink-0 flex items-center justify-center">
          {p.image_url ? (
            <img src={thumbUrl(p.image_url, 128)} onError={thumbFallback(p.image_url)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
          ) : (
            <Package className="h-5 w-5 text-muted-foreground" />
          )}
        </div>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate"><LName text={p.name} />{unitView === "ctn" && packName(p.name, p.pcs_per_ctn, "ctn") !== p.name && <span className="ml-1 text-primary">×{p.pcs_per_ctn} pcs</span>}</div>
          <div className="text-[11px] text-muted-foreground truncate">
            {p.barcode ? `Barcode: ${p.barcode}` : "No barcode"}
            {p.brand ? ` · ${p.brand}` : ""}
            {p.unit ? ` · ${p.unit}` : ""}
          </div>
        </div>
        {p.category ? <Badge variant="secondary" className="shrink-0">{p.category}</Badge> : null}
      </button>
      <Button aria-label={isFav ? "Remove favorite" : "Add favorite"} size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => onFav(p.id)}>
        {isFav ? <Star className="h-4 w-4 fill-yellow-400 text-yellow-500" /> : <StarOff className="h-4 w-4" />}
      </Button>
      {onEdit && <Button aria-label="Edit product" size="icon" variant="ghost" className="h-8 w-8 shrink-0" onClick={() => onEdit(p)}>
        <Pencil className="h-3.5 w-3.5" />
      </Button>}
      {onDelete && <Button aria-label="Delete product" size="icon" variant="ghost" className="h-8 w-8 shrink-0 text-destructive" onClick={() => onDelete(p)}>
        <Trash2 className="h-3.5 w-3.5" />
      </Button>}
    </div>
  );
}
