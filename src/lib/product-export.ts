// Product export engine — produces an .xlsx file whose headers are the exact
// aliases understood by the existing Vyapar/generic import parser
// (src/lib/vyapar-import.ts), so the round-trip
//   Export -> edit in Excel -> Import
// updates the same products (matched on barcode -> item code -> name)
// instead of creating duplicates.

import * as XLSX from "xlsx";

export type ExportableProduct = {
  id?: string;
  name: string;
  item_code?: string | null;
  barcode?: string | null;
  price?: number | null;
  purchase_price?: number | null;
  compare_price?: number | null;
  tax_rate?: number | null;
  stock?: number | null;
  min_stock?: number | null;
  location?: string | null;
  description?: string | null;
  category_id?: string | null;
  search_keywords?: string[] | null;
};

// Header order = import alias order. Do NOT rename: the importer matches on these.
export const PRODUCT_EXPORT_HEADERS = [
  "Item Name",
  "Item Code",
  "Barcode",
  "Category",
  "Sale Price",
  "Purchase Price",
  "Other Company Price",
  "Tax %",
  "Current Stock Quantity",
  "Minimum Stock",
  "Item Location",
  "Description",
  "Keywords",
] as const;

const num = (v: unknown) => {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return Number.isFinite(n) ? n : 0;
};

export function buildProductRows(
  products: ExportableProduct[],
  categoryName: (id: string | null | undefined) => string,
): (string | number)[][] {
  return products.map((p) => [
    p.name ?? "",
    p.item_code ?? "",
    p.barcode ?? "",
    categoryName(p.category_id),
    num(p.price),
    num(p.purchase_price),
    p.compare_price == null ? "" : num(p.compare_price),
    num(p.tax_rate ?? 15),
    num(p.stock),
    num(p.min_stock),
    p.location ?? "",
    p.description ?? "",
    Array.isArray(p.search_keywords) ? p.search_keywords.join(", ") : "",
  ]);
}

export function productExportFileName(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `Products_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.xlsx`;
}

export function buildProductWorkbookBlob(
  products: ExportableProduct[],
  categoryName: (id: string | null | undefined) => string,
): Blob {
  const rows = buildProductRows(products, categoryName);
  const aoa = [PRODUCT_EXPORT_HEADERS as unknown as string[], ...rows];
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [
    { wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 18 }, { wch: 12 },
    { wch: 14 }, { wch: 18 }, { wch: 8 }, { wch: 20 }, { wch: 14 },
    { wch: 16 }, { wch: 30 }, { wch: 30 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Products");
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" });
  return new Blob([out], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
