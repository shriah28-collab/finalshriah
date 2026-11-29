import { useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { useQueryClient } from "@tanstack/react-query";
import { Download, FileSpreadsheet, Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { supabase as sb } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FeatureHint } from "@/components/feature-hint";
import { cn } from "@/lib/utils";
import { saudiCrFormat, saudiVatFormat, SUPPLIER_TYPES, VAT_STATUSES, type SupplierRow } from "./supplier-form";
import { riyadhToday } from "@/lib/riyadh-time";

/** Importable supplier fields and their accepted spreadsheet headers. */
const FIELDS: { key: string; label: string; headers: string[] }[] = [
  { key: "code", label: "Short Name", headers: ["short name", "code", "short_name"] },
  { key: "legal_name", label: "Full Legal Name", headers: ["full legal name", "legal name", "name", "legal_name", "company"] },
  { key: "arabic_name", label: "Arabic Legal Name", headers: ["arabic legal name", "arabic name", "arabic_name"] },
  { key: "supplier_type", label: "Company Type", headers: ["company type", "supplier type", "supplier_type", "type"] },
  { key: "vat_status", label: "VAT Status", headers: ["vat status", "vat_status"] },
  { key: "vat_number", label: "VAT Number", headers: ["vat number", "vat_number", "vat"] },
  { key: "cr_number", label: "CR Number", headers: ["cr number", "cr_number", "cr"] },
  { key: "country", label: "Country", headers: ["country"] },
  { key: "city", label: "City", headers: ["city"] },
  { key: "full_address", label: "Full Address", headers: ["full address", "address", "full_address"] },
  { key: "contact_person", label: "Contact Person", headers: ["contact person", "contact_person", "contact"] },
  { key: "mobile_number", label: "Mobile Number", headers: ["mobile", "mobile number", "mobile_number", "phone"] },
  { key: "whatsapp_number", label: "WhatsApp Number", headers: ["whatsapp", "whatsapp number", "whatsapp_number"] },
  { key: "email", label: "Email", headers: ["email", "email address"] },
  { key: "website", label: "Website", headers: ["website", "web"] },
];

const TYPE_ALIASES: Record<string, string> = {
  "saudi company": "saudi_company", "saudi individual establishment": "saudi_individual", "saudi individual": "saudi_individual",
  "foreign supplier": "foreign_supplier", foreign: "foreign_supplier", "government entity": "government_entity", government: "government_entity", other: "other",
};
const STATUS_ALIASES: Record<string, string> = {
  "vat registered": "registered", registered: "registered", "not vat registered": "not_registered", "not registered": "not_registered",
  "unknown / not provided": "unknown", unknown: "unknown", "pending verification": "pending_verification", pending: "pending_verification",
};

type ParsedRow = { raw: Record<string, string>; mapped: Record<string, string>; errors: string[]; dupeOf?: string };

export function SupplierImportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ParsedRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [importing, setImporting] = useState(false);
  const [done, setDone] = useState<{ inserted: number; skipped: number } | null>(null);

  async function parse(file: File) {
    setDone(null);
    try {
      const buf = await file.arrayBuffer();
      const wb = XLSX.read(buf, { type: "array" });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const json = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "", raw: false });
      if (!json.length) return toast.error("The file has no data rows.");
      if (json.length > 500) return toast.error("Import is limited to 500 rows at a time.");

      // Auto-map headers to supplier fields.
      const headers = Object.keys(json[0]);
      const mapping: Record<string, string> = {};
      for (const f of FIELDS) {
        const hit = headers.find((h) => f.headers.includes(h.trim().toLowerCase()));
        if (hit) mapping[f.key] = hit;
      }
      if (!mapping.legal_name && !mapping.code) return toast.error("Could not find a Name or Short Name column. Check the header row.");

      // Existing suppliers for duplicate detection.
      const { data: existing } = await sb.from("purchaser_companies").select("name,code,vat_number,cr_number,arabic_name");
      const ex = existing ?? [];
      const seen = new Set<string>();

      const parsed: ParsedRow[] = json.map((r) => {
        const mapped: Record<string, string> = {};
        for (const f of FIELDS) mapped[f.key] = mapping[f.key] ? String(r[mapping[f.key]] ?? "").trim() : "";
        const errors: string[] = [];
        if (!mapped.legal_name) errors.push("Legal name is required");
        if (!mapped.code) errors.push("Short name is required");
        if (mapped.supplier_type) {
          const t = TYPE_ALIASES[mapped.supplier_type.toLowerCase()];
          if (t) mapped.supplier_type = t; else errors.push(`Unknown company type "${mapped.supplier_type}"`);
        } else mapped.supplier_type = "saudi_company";
        if (mapped.vat_status) {
          const s = STATUS_ALIASES[mapped.vat_status.toLowerCase()];
          if (s) mapped.vat_status = s; else errors.push(`Unknown VAT status "${mapped.vat_status}"`);
        } else mapped.vat_status = "unknown";
        const vat = mapped.vat_number.replace(/\s/g, "");
        if (mapped.vat_status === "registered" && !vat) errors.push("VAT number required (VAT Registered)");
        else if (vat && mapped.supplier_type !== "foreign_supplier") { const chk = saudiVatFormat(vat); if (chk.error) errors.push(chk.error); }
        const cr = mapped.cr_number.replace(/\s/g, "");
        if (cr) { const chk = saudiCrFormat(cr); if (chk.error) errors.push(chk.error); }
        if (mapped.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mapped.email)) errors.push("Invalid email");

        // Duplicate detection: against the database and within the file.
        const nameN = mapped.legal_name.toLowerCase();
        const codeN = mapped.code.toLowerCase();
        let dupeOf: string | undefined;
        const hit = ex.find((e: any) =>
          (nameN && String(e.name).trim().toLowerCase() === nameN) ||
          (codeN && String(e.code ?? "").trim().toLowerCase() === codeN) ||
          (vat && String(e.vat_number ?? "") === vat) ||
          (cr && String(e.cr_number ?? "") === cr));
        if (hit) dupeOf = (hit as any).name;
        const fp = `${nameN}|${codeN}|${vat}|${cr}`;
        if (!dupeOf && seen.has(fp)) dupeOf = "another row in this file";
        seen.add(fp);
        return { raw: r, mapped, errors, dupeOf };
      });
      setRows(parsed);
      setFileName(file.name);
    } catch (e: any) {
      toast.error(`Could not read the file: ${e?.message ?? "unknown error"}`);
    }
  }

  const valid = useMemo(() => rows.filter((r) => !r.errors.length && !r.dupeOf), [rows]);
  const problemCount = rows.length - valid.length;

  async function importRows() {
    if (!valid.length) return;
    setImporting(true);
    const payload = valid.map((r) => ({
      name: r.mapped.legal_name.replace(/\s+/g, " "), legal_name: r.mapped.legal_name, code: r.mapped.code || null,
      arabic_name: r.mapped.arabic_name || null, supplier_type: r.mapped.supplier_type, vat_status: r.mapped.vat_status,
      vat_number: r.mapped.vat_number.replace(/\s/g, "") || null, cr_number: r.mapped.cr_number.replace(/\s/g, "") || null,
      country: r.mapped.country || (r.mapped.supplier_type === "foreign_supplier" ? null : "Saudi Arabia"),
      city: r.mapped.city || null, full_address: r.mapped.full_address || null,
      contact_person: r.mapped.contact_person || null, mobile_number: r.mapped.mobile_number || null,
      phone: r.mapped.mobile_number || null, whatsapp_number: r.mapped.whatsapp_number || null,
      email: r.mapped.email || null, website: r.mapped.website || null, is_active: true,
    }));
    const { error } = await sb.from("purchaser_companies").insert(payload);
    setImporting(false);
    if (error) return toast.error(error.code === "23505" ? "A row conflicts with an existing company name or short name — it was not imported." : error.message);
    setDone({ inserted: valid.length, skipped: problemCount });
    toast.success(`${valid.length} supplier${valid.length === 1 ? "" : "s"} imported`);
    qc.invalidateQueries({ queryKey: ["pt", "companies"] });
  }

  function reset() { setRows([]); setFileName(""); setDone(null); }

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) { reset(); onClose(); } }}>
      <DialogContent className="max-h-[92dvh] max-w-2xl overflow-y-auto rounded-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><FileSpreadsheet className="h-5 w-5 text-emerald-600" />Import Companies<FeatureHint id="pt.s.import" /></DialogTitle>
          <DialogDescription>CSV or XLSX, up to 500 rows. Records are previewed and validated before anything is saved; duplicates are never overwritten.</DialogDescription>
        </DialogHeader>
        {!rows.length ? (
          <div className="space-y-3">
            <button type="button" onClick={() => fileRef.current?.click()}
              className="flex w-full flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-border p-8 text-sm text-muted-foreground hover:border-emerald-400 hover:text-foreground">
              <Upload className="h-8 w-8" />Choose a CSV or Excel file
            </button>
            <input ref={fileRef} type="file" accept=".csv,.xlsx,.xls" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) parse(f); e.target.value = ""; }} />
            <p className="text-xs text-muted-foreground">Recognized columns: Short Name, Full Legal Name, Arabic Legal Name, Company Type, VAT Status, VAT Number, CR Number, Country, City, Full Address, Contact Person, Mobile, WhatsApp, Email, Website.</p>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold">{fileName}</span>
              <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 font-semibold text-emerald-600">{valid.length} ready</span>
              {problemCount > 0 && <span className="rounded-full bg-amber-500/10 px-2 py-0.5 font-semibold text-amber-600">{problemCount} skipped (errors or duplicates)</span>}
              <Button variant="ghost" size="sm" className="ml-auto h-7 rounded-lg text-xs" onClick={reset}>Choose another file</Button>
            </div>
            <div className="max-h-72 overflow-auto rounded-xl border border-border/60">
              <table className="w-full text-xs">
                <thead className="sticky top-0 bg-muted"><tr>
                  <th className="p-2 text-left">#</th><th className="p-2 text-left">Legal Name</th><th className="p-2 text-left">Short</th>
                  <th className="p-2 text-left">VAT No.</th><th className="p-2 text-left">Status</th>
                </tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i} className={cn("border-t border-border/40", (r.errors.length || r.dupeOf) && "bg-amber-50/60 dark:bg-amber-500/5")}>
                      <td className="p-2 text-muted-foreground">{i + 1}</td>
                      <td className="max-w-40 truncate p-2 font-medium">{r.mapped.legal_name || "—"}</td>
                      <td className="p-2">{r.mapped.code || "—"}</td>
                      <td className="p-2 tabular-nums">{r.mapped.vat_number || "—"}</td>
                      <td className="p-2">
                        {r.errors.length ? <span className="text-destructive">{r.errors.join("; ")}</span>
                          : r.dupeOf ? <span className="text-amber-600">Duplicate of {r.dupeOf} — skipped</span>
                          : <span className="text-emerald-600">Ready</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {done ? (
              <p className="rounded-xl bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                Imported {done.inserted} supplier{done.inserted === 1 ? "" : "s"}. {done.skipped} row{done.skipped === 1 ? "" : "s"} skipped.
              </p>
            ) : (
              <Button className="h-11 w-full rounded-xl bg-emerald-600 text-white hover:bg-emerald-700" disabled={!valid.length || importing} onClick={importRows}>
                {importing ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}Import {valid.length} Company{valid.length === 1 ? "" : "s"}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Export the supplier list to CSV or XLSX, respecting the rows passed in (already filtered by the caller). */
export function exportSuppliers(rows: SupplierRow[], format: "csv" | "xlsx") {
  if (!rows.length) return toast.error("No companies to export.");
  const data = rows.map((c) => ({
    "Short Name": c.code ?? "", "Full Legal Name": c.legal_name ?? c.name, "Arabic Legal Name": c.arabic_name ?? "",
    "Company Type": SUPPLIER_TYPES[c.supplier_type ?? ""] ?? c.supplier_type ?? "", "VAT Status": VAT_STATUSES[c.vat_status ?? ""] ?? c.vat_status ?? "",
    "VAT Number": c.vat_number ?? "", "CR Number": c.cr_number ?? "",
    Country: c.country ?? "", City: c.city ?? "", "Full Address": c.full_address ?? "",
    "Contact Person": c.contact_person ?? "", Mobile: c.mobile_number ?? c.phone ?? "", WhatsApp: c.whatsapp_number ?? "",
    Email: c.email ?? "", Website: c.website ?? "", Active: c.is_active ? "Yes" : "No",
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Companies");
  XLSX.writeFile(wb, `Suppliers_${riyadhToday()}.${format}`, { bookType: format });
  toast.success(`Exported ${rows.length} supplier${rows.length === 1 ? "" : "s"} as ${format.toUpperCase()}`);
}
