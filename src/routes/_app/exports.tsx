import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Package, FileText, FileSpreadsheet, FileArchive, FileType2,
  Loader2, ArrowLeft, CheckCircle2, ExternalLink, Share2, Download, Printer,
  Calendar,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { useUserAccess } from "@/hooks/use-user-access";
import {
  buildBusinessExport, buildFilter, openBlob, saveBlob, printPdfBlob, shareBlobs,
  REPORT_LABEL, type ReportId, type FormatId, type BuildResult, type FilterMode,
} from "@/lib/business-export-center";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/exports")({
  component: Page,
});

const ALL_REPORTS: ReportId[] = ["shop", "wholesale", "company", "employee"];
const ALL_FORMATS: FormatId[] = ["pdf", "xlsx", "csv", "zip"];

const FORMAT_META: Record<FormatId, { label: string; ext: string; icon: any; hint: string }> = {
  pdf:  { label: "PDF",        ext: ".pdf",  icon: FileText,        hint: "One combined printable A4 file" },
  xlsx: { label: "Excel",      ext: ".xlsx", icon: FileSpreadsheet, hint: "One workbook, one sheet per report" },
  csv:  { label: "CSV",        ext: ".csv",  icon: FileType2,       hint: "ZIP of CSVs (one per report)" },
  zip:  { label: "ZIP Backup", ext: ".zip",  icon: FileArchive,     hint: "PDF + Excel + CSV folder in one archive" },
};

function Page() {
  const access = useUserAccess();
  if (access.loading) {
    return <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>;
  }
  if (!access.isAdmin) {
    return <Navigate to={access.primaryRoute as any} />;
  }
  return <ExportCenter />;
}

function todayIso() { return new Date().toISOString().slice(0, 10); }

function ExportCenter() {
  const [formats, setFormats] = useState<Set<FormatId>>(new Set());
  const [reports, setReports] = useState<Set<ReportId>>(new Set());
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState({ pct: 0, msg: "" });
  const [result, setResult] = useState<BuildResult | null>(null);

  // Filter state
  const [mode, setMode] = useState<FilterMode>("all");
  const [day, setDay] = useState(todayIso());
  const now = new Date();
  const [year, setYear] = useState<number>(now.getFullYear());
  const [month, setMonth] = useState<number>(now.getMonth() + 1);
  const [from, setFrom] = useState(todayIso());
  const [to, setTo] = useState(todayIso());

  const toggle = <T extends string>(set: Set<T>, setter: (s: Set<T>) => void, v: T) => {
    const next = new Set(set);
    if (next.has(v)) next.delete(v); else next.add(v);
    setter(next);
  };

  const selectedFormats = useMemo(() => Array.from(formats), [formats]);
  const selectedReports = useMemo(() => Array.from(reports), [reports]);
  const canRun = selectedReports.length > 0 && selectedFormats.length > 0 && !busy;

  const currentFilter = useMemo(
    () => buildFilter(mode, { day, year, month, from, to }),
    [mode, day, year, month, from, to],
  );

  const runExport = async () => {
    setBusy(true);
    setResult(null);
    setProgress({ pct: 0, msg: "Preparing…" });
    try {
      const r = await buildBusinessExport({
        reports: selectedReports,
        formats: selectedFormats,
        filter: currentFilter,
        onProgress: (msg, pct) => setProgress({ msg, pct }),
      });
      setResult(r);
      if (r.empty) toast.message("Export ready — no data available for the selected filter.");
      else toast.success("Export ready");
    } catch (e: any) {
      console.error("[BusinessExportCenter]", e);
      toast.error(e?.message ?? "Export failed");
    } finally {
      setBusy(false);
    }
  };

  const monthOptions = [
    "January","February","March","April","May","June",
    "July","August","September","October","November","December",
  ];
  const yearOptions: number[] = [];
  for (let y = now.getFullYear() + 1; y >= now.getFullYear() - 6; y--) yearOptions.push(y);

  return (
    <div className="mx-auto w-full max-w-5xl space-y-5 px-3 pb-16 sm:px-5 animate-in fade-in-0 duration-300">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Link
          to="/settings"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-border/50 text-muted-foreground transition hover:bg-muted/60 hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl flex items-center gap-2">
            <Package className="h-6 w-6 text-primary" /> Business Export Center
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Combine any selected reports into one PDF, one Excel workbook, one CSV bundle or one full ZIP.
          </p>
        </div>
      </div>

      {/* Filter */}
      <Card className="p-4">
        <div className="mb-3 flex items-center gap-2">
          <Calendar className="h-4 w-4 text-primary" />
          <h3 className="text-sm font-semibold">Report Filter</h3>
          <span className="ml-auto rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">
            {currentFilter.label}
          </span>
        </div>
        <div className="grid gap-3 sm:grid-cols-4">
          {(["daily","monthly","custom","all"] as FilterMode[]).map((m) => (
            <label
              key={m}
              className={cn(
                "flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm transition",
                mode === m ? "border-primary bg-primary/5" : "border-border/60 hover:bg-muted/40",
              )}
            >
              <input
                type="radio" name="filterMode"
                className="accent-primary" checked={mode === m}
                onChange={() => setMode(m)}
              />
              <span className="capitalize">{m === "custom" ? "Custom Range" : m === "all" ? "All Data" : m}</span>
            </label>
          ))}
        </div>
        {mode !== "all" && (
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {mode === "daily" && (
              <div className="sm:col-span-1">
                <label className="text-[11px] text-muted-foreground">Date</label>
                <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} />
              </div>
            )}
            {mode === "monthly" && (
              <>
                <div>
                  <label className="text-[11px] text-muted-foreground">Month</label>
                  <Select value={String(month)} onValueChange={(v) => setMonth(Number(v))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {monthOptions.map((m, i) => (
                        <SelectItem key={m} value={String(i + 1)}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">Year</label>
                  <Select value={String(year)} onValueChange={(v) => setYear(Number(v))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {yearOptions.map((y) => (
                        <SelectItem key={y} value={String(y)}>{y}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </>
            )}
            {mode === "custom" && (
              <>
                <div>
                  <label className="text-[11px] text-muted-foreground">From</label>
                  <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
                </div>
                <div>
                  <label className="text-[11px] text-muted-foreground">To</label>
                  <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
                </div>
              </>
            )}
          </div>
        )}
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {/* Formats */}
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Export Format</h3>
            <Button
              size="sm" variant="ghost"
              onClick={() =>
                setFormats(formats.size === ALL_FORMATS.length ? new Set() : new Set(ALL_FORMATS))
              }
            >
              {formats.size === ALL_FORMATS.length ? "Clear" : "Select all"}
            </Button>
          </div>
          <div className="grid gap-2">
            {ALL_FORMATS.map((f) => {
              const M = FORMAT_META[f];
              const Icon = M.icon;
              const checked = formats.has(f);
              return (
                <label
                  key={f}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition",
                    checked ? "border-primary bg-primary/5" : "border-border/60 hover:bg-muted/40",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(formats, setFormats, f)}
                  />
                  <Icon className="h-4 w-4 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{M.label}</p>
                    <p className="text-[11px] text-muted-foreground">{M.hint}</p>
                  </div>
                  <span className="font-mono text-[10px] text-muted-foreground">{M.ext}</span>
                </label>
              );
            })}
          </div>
        </Card>

        {/* Reports */}
        <Card className="p-4">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold">Report Selection</h3>
            <Button
              size="sm" variant="ghost"
              onClick={() =>
                setReports(reports.size === ALL_REPORTS.length ? new Set() : new Set(ALL_REPORTS))
              }
            >
              {reports.size === ALL_REPORTS.length ? "Clear" : "Select all"}
            </Button>
          </div>
          <div className="grid gap-2">
            {ALL_REPORTS.map((r) => {
              const checked = reports.has(r);
              return (
                <label
                  key={r}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition",
                    checked ? "border-primary bg-primary/5" : "border-border/60 hover:bg-muted/40",
                  )}
                >
                  <Checkbox
                    checked={checked}
                    onCheckedChange={() => toggle(reports, setReports, r)}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium">{REPORT_LABEL[r]}</p>
                  </div>
                </label>
              );
            })}
          </div>
        </Card>
      </div>

      {/* Run */}
      <Card className="p-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1 text-sm">
            <p className="font-medium">
              {selectedReports.length} report{selectedReports.length === 1 ? "" : "s"} · {selectedFormats.length} format{selectedFormats.length === 1 ? "" : "s"}
            </p>
            <p className="text-[12px] text-muted-foreground">
              {canRun ? "Ready to generate a unified export." : "Select at least one format and one report."}
            </p>
          </div>
          <Button className="sm:w-56" disabled={!canRun} onClick={runExport}>
            {busy ? (
              <><Loader2 className="mr-2 h-4 w-4 animate-spin" /> Generating…</>
            ) : (
              <><Download className="mr-2 h-4 w-4" /> Generate Export</>
            )}
          </Button>
        </div>
        {busy && (
          <div className="mt-3">
            <div className="mb-1 flex items-center justify-between text-[12px]">
              <span className="truncate text-muted-foreground">{progress.msg}</span>
              <span className="font-semibold text-primary">{progress.pct}%</span>
            </div>
            <Progress value={progress.pct} className="h-2" />
          </div>
        )}
      </Card>

      {/* Result */}
      {result && (
        <Card className="border-emerald-500/40 bg-emerald-500/5 p-4">
          <div className="mb-3 flex items-center gap-2">
            <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            <p className="text-sm font-semibold">
              Export completed · {result.reports.length} report{result.reports.length === 1 ? "" : "s"} · {result.filter.label}
            </p>
          </div>
          <div className="grid gap-2">
            {result.files.map((f) => {
              const isPdf = f.mime.includes("pdf");
              const isXlsx = f.mime.includes("spreadsheet");
              const isZip = f.mime.includes("zip");
              const Icon = isPdf ? FileText : isXlsx ? FileSpreadsheet : isZip ? FileArchive : FileType2;
              return (
                <div key={f.fileName} className="rounded-xl border bg-card p-3">
                  <div className="flex items-center gap-3">
                    <Icon className="h-4 w-4 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">{f.fileName}</p>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Button size="sm" variant="outline" onClick={() => openBlob(f.blob)}>
                      <ExternalLink className="mr-1.5 h-4 w-4" /> Open
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => saveBlob(f.blob, f.fileName)}>
                      <Download className="mr-1.5 h-4 w-4" /> Save
                    </Button>
                    <Button
                      size="sm" variant="outline"
                      onClick={() => shareBlobs([{ blob: f.blob, fileName: f.fileName, mime: f.mime }], f.fileName)}
                    >
                      <Share2 className="mr-1.5 h-4 w-4" /> Share
                    </Button>
                    {isPdf ? (
                      <Button size="sm" variant="outline" onClick={() => printPdfBlob(f.blob)}>
                        <Printer className="mr-1.5 h-4 w-4" /> Print
                      </Button>
                    ) : (
                      <span />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
