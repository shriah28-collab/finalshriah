import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Download, Loader2 } from "lucide-react";
import {
  buildProductWorkbookBlob, downloadBlob, productExportFileName,
  type ExportableProduct,
} from "@/lib/product-export";

type Scope = "all" | "filtered" | "selected";

export function ProductExportDialog({
  open,
  onOpenChange,
  allProducts,
  filteredProducts,
  selectedProducts,
  categoryName,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  allProducts: ExportableProduct[];
  filteredProducts: ExportableProduct[];
  selectedProducts: ExportableProduct[];
  categoryName: (id: string | null | undefined) => string;
}) {
  const [scope, setScope] = useState<Scope>("all");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) setScope(selectedProducts.length > 0 ? "selected" : "all");
  }, [open, selectedProducts.length]);

  const list = useMemo(() => {
    if (scope === "selected") return selectedProducts;
    if (scope === "filtered") return filteredProducts;
    return allProducts;
  }, [scope, allProducts, filteredProducts, selectedProducts]);

  const handleExport = () => {
    const rows = list.filter((p) => (p?.name ?? "").trim().length > 0);
    if (rows.length === 0) {
      toast.warning("No products available to export.");
      return;
    }
    setBusy(true);
    try {
      const blob = buildProductWorkbookBlob(rows, categoryName);
      const fileName = productExportFileName();
      downloadBlob(blob, fileName);
      toast.success("Products exported successfully.", { description: fileName });
      onOpenChange(false);
    } catch (e: any) {
      console.error("[ProductExport] failed", e);
      toast.error(`Export failed: ${e?.message ?? e}`);
    } finally {
      setBusy(false);
    }
  };

  const Row = ({ value, label, count }: { value: Scope; label: string; count: number }) => (
    <label
      htmlFor={`scope-${value}`}
      className="flex cursor-pointer items-center justify-between rounded-xl border border-border/60 px-3 py-2.5 text-sm has-[:checked]:border-primary/60 has-[:checked]:bg-primary/5"
    >
      <span className="flex items-center gap-2">
        <RadioGroupItem id={`scope-${value}`} value={value} />
        <Label htmlFor={`scope-${value}`} className="cursor-pointer font-medium">{label}</Label>
      </span>
      <span className="text-xs tabular-nums text-muted-foreground">{count}</span>
    </label>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Download className="h-5 w-5" /> Export Products
          </DialogTitle>
          <DialogDescription>
            Downloads an Excel file using the same columns the Import system accepts, so you can edit and import it back.
          </DialogDescription>
        </DialogHeader>

        <RadioGroup value={scope} onValueChange={(v) => setScope(v as Scope)} className="space-y-2">
          <Row value="all" label="All products" count={allProducts.length} />
          <Row value="filtered" label="Current filtered products" count={filteredProducts.length} />
          <Row value="selected" label="Selected products" count={selectedProducts.length} />
        </RadioGroup>

        <DialogFooter className="gap-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={handleExport} disabled={busy || list.length === 0}>
            {busy ? <Loader2 className="me-2 h-4 w-4 animate-spin" /> : <Download className="me-2 h-4 w-4" />}
            Export {list.length > 0 ? `(${list.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
