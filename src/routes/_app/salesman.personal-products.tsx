import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Plus, Search, Pencil, Trash2, Package, PackagePlus, TrendingUp, Wallet, ShoppingBag, ScanLine } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { ProductGalleryUpload } from "@/components/product-gallery-upload";
import { BarcodeScanner } from "@/components/barcode-scanner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useSalesmanPermissions } from "@/hooks/use-salesman-permissions";
import { SAR_WHOLE } from "@/lib/format";
import {
  usePersonalProducts, usePersonalStats,
  createPersonalProduct, updatePersonalProduct, deletePersonalProduct,
  insertPersonalStockMovement,
  type PersonalProductWithStock,
} from "@/lib/personal-business";

export const Route = createFileRoute("/_app/salesman/personal-products")({
  component: SalesmanPersonalProducts,
});


function SalesmanPersonalProducts() {
  const { user } = useAuth();
  const uid = user?.id;
  const { can } = useSalesmanPermissions();
  const qc = useQueryClient();

  const { data: products = [], isLoading } = usePersonalProducts(uid);
  const stats = usePersonalStats(uid);

  const [q, setQ] = useState("");
  const [editing, setEditing] = useState<PersonalProductWithStock | null>(null);
  const [creating, setCreating] = useState(false);
  const [stockFor, setStockFor] = useState<PersonalProductWithStock | null>(null);
  const [deleting, setDeleting] = useState<PersonalProductWithStock | null>(null);

  const filtered = useMemo(() => {
    const n = q.trim().toLowerCase();
    if (!n) return products;
    return products.filter((p) =>
      p.name.toLowerCase().includes(n) ||
      (p.brand ?? "").toLowerCase().includes(n) ||
      (p.category ?? "").toLowerCase().includes(n) ||
      (p.barcode ?? "").toLowerCase().includes(n),
    );
  }, [products, q]);

  if (!can("sp_allow_personal_business")) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-10">
        <Card className="flex flex-col items-center gap-3 border-dashed p-10 text-center">
          <div className="rounded-full bg-muted p-4"><Package className="h-6 w-6 text-muted-foreground" /></div>
          <p className="font-medium">Personal Product Business is disabled</p>
          <p className="text-xs text-muted-foreground">Ask your admin to enable this permission in Salesman Settings.</p>
        </Card>
      </div>
    );
  }

  const bump = () => {
    qc.invalidateQueries({ queryKey: ["personal-products", uid] });
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4">
      {/* Stats */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard icon={Package}     label="Products"   value={String(stats.totalProducts)} />
        <StatCard icon={PackagePlus} label="Stock Qty"  value={String(stats.currentStockQty)} />
        <StatCard icon={Wallet}      label="Investment" value={SAR_WHOLE(stats.investment)} tone="violet" />
        <StatCard icon={TrendingUp}  label="Profit"     value={SAR_WHOLE(stats.totalProfit)} tone="green" />
      </div>

      <Card className="border-border/60 p-2.5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, brand, category, barcode…" className="h-9 pl-8" />
          </div>
          <Button size="sm" className="gap-1.5 rounded-full" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> New Personal Product
          </Button>
        </div>
      </Card>

      {isLoading ? (
        <Card className="p-6 text-center text-sm text-muted-foreground">Loading…</Card>
      ) : filtered.length === 0 ? (
        <Card className="flex flex-col items-center gap-3 border-dashed p-10 text-center">
          <div className="rounded-full bg-primary/10 p-4"><ShoppingBag className="h-6 w-6 text-primary" /></div>
          <p className="font-medium">{products.length === 0 ? "No personal products yet" : "No matches"}</p>
          <p className="text-xs text-muted-foreground">
            {products.length === 0
              ? "Add your first product to start your personal business."
              : "Try a different search."}
          </p>
        </Card>
      ) : (
        <div className="space-y-2">
          {filtered.map((p) => (
            <Card key={p.id} className="rounded-xl border-border/60 p-3">
              <div className="flex items-start gap-3">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                  {p.image_url
                    ? <img src={p.image_url} alt="" className="h-full w-full object-cover" />
                    : <Package className="h-5 w-5 text-muted-foreground" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <p className="truncate text-sm font-semibold">{p.name}</p>
                    <Badge variant="outline" className="h-5 rounded-full border-violet-500/30 bg-violet-500/10 px-1.5 text-[10px] font-medium text-violet-600 dark:text-violet-300">Personal</Badge>
                    {p.brand && <span className="text-[11px] text-muted-foreground">· {p.brand}</span>}
                  </div>
                  <p className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                    Stock <span className={p.current_stock <= 0 ? "text-rose-600" : "text-foreground"}>{p.current_stock}</span> {p.unit ?? "PCS"}
                    {" · "}Buy {SAR_WHOLE(p.purchase_price)} · Sell {SAR_WHOLE(p.selling_price)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  <Button size="sm" variant="outline" className="h-7 gap-1 rounded-full px-2 text-[11px]" onClick={() => setStockFor(p)} disabled={!can("sp_allow_personal_stock_update")}>
                    <PackagePlus className="h-3.5 w-3.5" /> Stock
                  </Button>
                  <div className="flex gap-1">
                    <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setEditing(p)} disabled={!can("sp_allow_personal_product_edit")}>
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button size="icon" variant="ghost" className="h-7 w-7 text-rose-500" onClick={() => setDeleting(p)} disabled={!can("sp_allow_personal_product_delete")}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      {creating && <ProductFormDialog uid={uid!} onClose={() => { setCreating(false); bump(); }} />}
      {editing && <ProductFormDialog uid={uid!} product={editing} onClose={() => { setEditing(null); bump(); }} />}
      {stockFor && <StockUpdateDialog uid={uid!} product={stockFor} onClose={() => { setStockFor(null); bump(); }} />}

      <AlertDialog open={!!deleting} onOpenChange={(v) => !v && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete "{deleting?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>The product is hidden and will no longer be available for sale. Historical sales are preserved.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-rose-600 hover:bg-rose-700"
              onClick={async () => {
                if (!deleting) return;
                try {
                  await deletePersonalProduct(deleting.id);
                  toast.success("Product deleted");
                  bump();
                } catch (e: any) {
                  toast.error(e?.message ?? "Failed to delete");
                } finally {
                  setDeleting(null);
                }
              }}
            >Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatCard({ icon: Icon, label, value, tone }: { icon: any; label: string; value: string; tone?: "violet" | "green" }) {
  return (
    <Card className="border-border/60 p-3">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
        <Icon className={
          tone === "violet" ? "h-3.5 w-3.5 text-violet-500" :
          tone === "green" ? "h-3.5 w-3.5 text-emerald-500" :
          "h-3.5 w-3.5 text-muted-foreground"
        } />
      </div>
      <p className="mt-1 text-lg font-semibold tabular-nums">{value}</p>
    </Card>
  );
}

/* --------------------------------------------------------------------- */
/* Product form                                                          */
/* --------------------------------------------------------------------- */

function ProductFormDialog({ uid, product, onClose }: { uid: string; product?: PersonalProductWithStock; onClose: () => void }) {
  const isEdit = !!product;
  const [editing, setEditing] = useState<any>(() => product ?? {
    name: "", name_bn: "", name_ar: "", item_code: "", barcode: "",
    image_url: null, gallery_image_urls: [],
    price: undefined, purchase_price: undefined, compare_price: null,
    tax_rate: 15, stock: undefined, min_stock: undefined,
    category_id: null, category_ids: [],
    description: "", is_visible: true, is_featured: false, show_stock: true,
    unit: "PCS", brand: "", supplier: "", expiry_date: null, notes: "",
  });
  const [saving, setSaving] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);

  const cats = useQuery({
    queryKey: ["shop-categories"],
    queryFn: async () => {
      const { data } = await supabase.from("shop_categories").select("id, name").order("sort_order");
      return (data ?? []) as { id: string; name: string }[];
    },
  });

  const set = (patch: any) => setEditing({ ...editing, ...patch });

  function handleProductScan(code: string) {
    set({ item_code: code, barcode: code });
    setScannerOpen(false);
  }

  async function save() {
    if (!editing.name?.trim()) return toast.error("Name is required");
    const buyN = Number(editing.purchase_price);
    if (!Number.isFinite(buyN) || buyN < 0) return toast.error("Purchase price is required");
    setSaving(true);
    try {
      const payload: any = {
        salesman_id: uid,
        name: String(editing.name).trim(),
        name_bn: editing.name_bn?.trim() || null,
        name_ar: editing.name_ar?.trim() || null,
        item_code: editing.item_code?.trim() || null,
        barcode: editing.barcode?.trim() || editing.item_code?.trim() || null,
        image_url: editing.image_url || null,
        gallery_image_urls: Array.isArray(editing.gallery_image_urls) ? editing.gallery_image_urls : [],
        purchase_price: buyN,
        selling_price: Math.max(0, Number(editing.price) || 0),
        compare_price: editing.compare_price === null || editing.compare_price === "" || editing.compare_price === undefined ? null : Number(editing.compare_price),
        tax_rate: Number.isFinite(Number(editing.tax_rate)) ? Number(editing.tax_rate) : 15,
        opening_stock: Math.max(0, Number(editing.stock) || 0),
        min_stock: Math.max(0, Number(editing.min_stock) || 0),
        category_id: editing.category_id ?? null,
        category_ids: Array.isArray(editing.category_ids) ? editing.category_ids : [],
        description: editing.description?.trim() || null,
        is_visible: !!editing.is_visible,
        is_featured: !!editing.is_featured,
        show_stock: editing.show_stock ?? true,
        unit: (editing.unit || "PCS").trim(),
        brand: editing.brand?.trim() || null,
        supplier: editing.supplier?.trim() || null,
        expiry_date: editing.expiry_date || null,
        notes: editing.notes?.trim() || null,
        category: editing.category?.trim?.() || null,
      };
      if (isEdit) {
        const { opening_stock: _os, salesman_id: _sid, ...patch } = payload;
        await updatePersonalProduct(product!.id, patch);
        toast.success("Product updated");
      } else {
        await createPersonalProduct(payload);
        toast.success("Product created");
      }
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save");
    } finally { setSaving(false); }
  }

  return (
    <>
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent className="flex max-h-[92vh] max-w-lg flex-col overflow-hidden p-0">
          <DialogHeader className="border-b px-6 pb-3 pt-5">
            <DialogTitle>{isEdit ? "Edit product" : "New product"}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 overflow-y-auto overscroll-contain px-6 py-4" style={{ WebkitOverflowScrolling: "touch" }}>
            <Field label="Product images">
              <ProductGalleryUpload
                mainUrl={editing.image_url}
                gallery={editing.gallery_image_urls ?? []}
                onMainChange={(url: string | null) => set({ image_url: url })}
                onGalleryChange={(urls: string[]) => set({ gallery_image_urls: urls })}
                searchHints={{ name: editing.name, barcode: editing.barcode, itemCode: editing.item_code }}
              />
            </Field>

            <Field label="Product name (English) *">
              <Input value={editing.name ?? ""} onChange={(e) => set({ name: e.target.value })} autoComplete="off" />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Name (Bengali)">
                <Input value={editing.name_bn ?? ""} onChange={(e) => set({ name_bn: e.target.value })} />
              </Field>
              <Field label="Name (Arabic)">
                <Input dir="rtl" className="text-right" value={editing.name_ar ?? ""} onChange={(e) => set({ name_ar: e.target.value })} />
              </Field>
            </div>

            <Field label="Product Barcode">
              <div className="flex gap-1.5">
                <Input
                  value={editing.item_code ?? ""}
                  onChange={(e) => set({ item_code: e.target.value, barcode: e.target.value })}
                  placeholder="Scan or type barcode / SKU"
                />
                <Button type="button" variant="outline" size="icon" onClick={() => setScannerOpen(true)} title="Scan product barcode">
                  <ScanLine className="h-4 w-4" />
                </Button>
              </div>
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Sale price (SAR, VAT incl.)">
                <Input type="number" step="0.01" value={editing.price ?? ""} onChange={(e) => set({ price: e.target.value === "" ? undefined : Number(e.target.value) })} />
              </Field>
              <Field label="Purchase price (SAR)">
                <Input type="number" step="0.01" value={editing.purchase_price ?? ""} onChange={(e) => set({ purchase_price: e.target.value === "" ? undefined : Number(e.target.value) })} />
              </Field>
            </div>

            <Field label="Other Company Price (SAR) — optional, shown to customers as strike-through">
              <Input
                type="number"
                step="0.01"
                value={editing.compare_price ?? ""}
                placeholder="Leave empty to hide comparison"
                onChange={(e) => set({ compare_price: e.target.value === "" ? null : Number(e.target.value) })}
              />
            </Field>

            <div className="grid grid-cols-3 gap-3">
              <Field label="Tax %">
                <Input type="number" step="0.01" value={editing.tax_rate ?? 15} onChange={(e) => set({ tax_rate: Number(e.target.value) })} />
              </Field>
              <Field label="Stock">
                <Input type="number" value={editing.stock ?? ""} onChange={(e) => set({ stock: e.target.value === "" ? undefined : Number(e.target.value) })} />
              </Field>
              <Field label="Min stock">
                <Input type="number" value={editing.min_stock ?? ""} onChange={(e) => set({ min_stock: e.target.value === "" ? undefined : Number(e.target.value) })} />
              </Field>
            </div>

            <Field label="Categories (select one or more)">
              <div className="flex max-h-40 flex-wrap gap-1.5 overflow-y-auto rounded-lg border border-border p-2">
                {(cats.data ?? []).length === 0 && (
                  <span className="text-xs text-muted-foreground">No categories yet.</span>
                )}
                {(cats.data ?? []).map((c) => {
                  const ids = new Set<string>(Array.isArray(editing.category_ids) ? editing.category_ids : (editing.category_id ? [editing.category_id] : []));
                  const on = ids.has(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        on ? ids.delete(c.id) : ids.add(c.id);
                        const arr = Array.from(ids);
                        set({ category_ids: arr, category_id: arr[0] ?? null });
                      }}
                      className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${on ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background hover:bg-muted"}`}
                    >
                      {c.name}
                    </button>
                  );
                })}
              </div>
            </Field>

            <Field label="Description">
              <Textarea rows={2} value={editing.description ?? ""} onChange={(e) => set({ description: e.target.value })} />
            </Field>

            <div className="grid grid-cols-3 gap-2">
              <ToggleRow label="Website visible" value={editing.is_visible ?? true} onChange={(v) => set({ is_visible: v })} />
              <ToggleRow label="Featured" value={editing.is_featured ?? false} onChange={(v) => set({ is_featured: v })} />
              <ToggleRow label="Show stock" value={editing.show_stock ?? true} onChange={(v) => set({ show_stock: v })} />
            </div>

            <p className="rounded-lg bg-muted/40 px-3 py-2 text-[11px] text-muted-foreground">
              Sale price is the final price customers pay — 15% VAT is already included.
              If you enter <b>SAR 15</b>, the customer sees <b>SAR 15</b>.
            </p>
          </div>
          <DialogFooter className="border-t px-6 py-3">
            <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
            <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BarcodeScanner
        open={scannerOpen}
        onOpenChange={setScannerOpen}
        mode="single"
        title="Scan product barcode"
        onDetected={handleProductScan}
      />
    </>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
      <span className="text-xs">{label}</span>
      <Switch checked={value} onCheckedChange={onChange} />
    </div>
  );
}


function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={"flex flex-col gap-1 " + (className ?? "")}>
      <Label className="text-[11px] text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

/* --------------------------------------------------------------------- */
/* Stock update                                                          */
/* --------------------------------------------------------------------- */

function StockUpdateDialog({ uid, product, onClose }: { uid: string; product: PersonalProductWithStock; onClose: () => void }) {
  const [type, setType] = useState<"add" | "damage" | "adjustment">("add");
  const [qty, setQty] = useState("");
  const [cost, setCost] = useState(String(product.purchase_price ?? 0));
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  async function save() {
    const n = Number(qty);
    if (!Number.isFinite(n) || n === 0) return toast.error("Enter a non-zero quantity");
    setSaving(true);
    try {
      // sign convention: add = positive; damage = negative; adjustment = signed as entered.
      const signed = type === "add" ? Math.abs(n) : type === "damage" ? -Math.abs(n) : n;
      await insertPersonalStockMovement({
        salesman_id: uid,
        product_id: product.id,
        type,
        qty: signed,
        unit_cost: Math.max(0, Number(cost) || 0),
        note: note.trim() || undefined,
      });
      toast.success("Stock updated");
      onClose();
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to update stock");
    } finally { setSaving(false); }
  }

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="flex max-h-[90vh] max-w-md flex-col overflow-hidden p-0">
        <DialogHeader className="border-b px-6 pb-3 pt-5"><DialogTitle>Update Stock — {product.name}</DialogTitle></DialogHeader>
        <div className="grid gap-3 overflow-y-auto overscroll-contain px-6 py-4" style={{ WebkitOverflowScrolling: "touch" }}>
          <div className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
            Current stock: <span className="font-semibold tabular-nums text-foreground">{product.current_stock} {product.unit ?? "PCS"}</span>
          </div>
          <Field label="Movement">
            <Select value={type} onValueChange={(v) => setType(v as any)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="add">Add Stock</SelectItem>
                <SelectItem value="damage">Damage / Loss</SelectItem>
                <SelectItem value="adjustment">Adjustment (+/-)</SelectItem>
              </SelectContent>
            </Select>
          </Field>
          <Field label={type === "adjustment" ? "Quantity (use - for reduction)" : "Quantity"}>
            <Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value)} />
          </Field>
          <Field label="Unit Cost">
            <Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} />
          </Field>
          <Field label="Note">
            <Textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
        <DialogFooter className="border-t px-6 py-3">

          <Button variant="outline" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
