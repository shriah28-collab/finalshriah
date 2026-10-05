import { createFileRoute, Navigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import {
  FileText, FileSpreadsheet, FileArchive, Download, ShieldCheck,
  Loader2, CheckCircle2, ArrowLeft, Info,
} from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useUserAccess } from "@/hooks/use-user-access";
import {
  downloadBusinessSummary, downloadBusinessData, downloadFullBackup,
  formatBytes, type ExportResult,
} from "@/lib/business-export";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/business-export")({
  component: Page,
});

type Kind = "pdf" | "excel" | "zip";

const CARDS: Record<Kind, {
  title: string;
  subtitle: string;
  desc: string;
  color: string;
  icon: React.ComponentType<{ className?: string }>;
  bullets: string[];
  filenameHint: string;
}> = {
  pdf: {
    title: "Business Summary",
    subtitle: "Professional PDF report",
    desc: "A polished, printable overview of every part of the business — company info, sales, collections, stock, dues, payables, salaries, cash and profit.",
    color: "from-rose-500 to-orange-500",
    icon: FileText,
    bullets: [
      "Company & report metadata",
      "Sales, collections, expenses, profit",
      "Shop, wholesale & retail summaries",
      "Low / out-of-stock lists",
      "Customer dues & supplier payables",
      "Employee salary summary",
      "Warehouse, branch & company roll-up",
      "Page numbers & clean tables",
    ],
    filenameHint: "Business_Summary_YYYY-MM-DD_HH-MM.pdf",
  },
  excel: {
    title: "Business Data",
    subtitle: "Full Excel workbook",
    desc: "Every important business table on its own worksheet — original IDs, relationships, dates, quantities, prices and balances preserved. Ready for future re-import.",
    color: "from-emerald-500 to-teal-500",
    icon: FileSpreadsheet,
    bullets: [
      "One sheet per table (all business data)",
      "Original IDs & relationships kept",
      "Auto-sized columns, bold frozen header",
      "Metadata sheet with row counts",
      "UTF-8 safe for Arabic / Bangla / English",
    ],
    filenameHint: "Business_Data_YYYY-MM-DD_HH-MM.xlsx",
  },
  zip: {
    title: "Full Backup",
    subtitle: "Complete archive (ZIP)",
    desc: "Everything in one compressed archive — the PDF summary, the Excel workbook, company info, logo, and a machine-readable manifest for future recovery.",
    color: "from-indigo-500 to-violet-600",
    icon: FileArchive,
    bullets: [
      "Business_Summary.pdf",
      "Business_Data.xlsx",
      "company_information.json + logo",
      "backup_manifest.json (app & DB version)",
      "README with restore instructions",
      "Structured for future import feature",
    ],
    filenameHint: "Business_Backup_YYYY-MM-DD_HH-MM.zip",
  },
};

function Page() {
  const access = useUserAccess();
  if (access.loading) {
    return <div className="py-12 text-center text-sm text-muted-foreground">Loading…</div>;
  }
  if (!access.isAdmin) {
    return <Navigate to={access.primaryRoute as any} />;
  }
  return <BusinessExportCenter />;
}

function BusinessExportCenter() {
  const [confirming, setConfirming] = useState<Kind | null>(null);
  const [busy, setBusy] = useState<Kind | null>(null);
  const [progress, setProgress] = useState({ pct: 0, msg: "" });
  const [result, setResult] = useState<(ExportResult & { kind: Kind }) | null>(null);

  const runners: Record<Kind, (onP: (m: string, p: number) => void) => Promise<ExportResult>> = {
    pdf: downloadBusinessSummary,
    excel: downloadBusinessData,
    zip: downloadFullBackup,
  };

  const doExport = async (kind: Kind) => {
    setConfirming(null);
    setBusy(kind);
    setProgress({ pct: 0, msg: "Preparing data…" });
    setResult(null);
    try {
      const r = await runners[kind]((msg, pct) => setProgress({ pct, msg }));
      setResult({ ...r, kind });
      toast.success(`${CARDS[kind].title} exported`);
    } catch (e: any) {
      toast.error(e?.message ?? "Export failed");
    } finally {
      setBusy(null);
      setProgress({ pct: 0, msg: "" });
    }
  };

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
          <h1 className="font-display text-2xl font-bold leading-tight sm:text-3xl">
            Backup &amp; Export Center
          </h1>
          <p className="mt-1 text-[13px] text-muted-foreground">
            Keep a complete offline copy of your business data. Choose an export format below.
          </p>
        </div>
        <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-emerald-500/10 px-2.5 py-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
          <ShieldCheck className="h-3 w-3" /> Admin only
        </span>
      </div>

      {/* Progress */}
      {busy && (
        <Card className="border-primary/30 bg-primary/5 p-4">
          <div className="mb-2 flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
            <p className="flex-1 truncate text-sm font-medium">
              {progress.msg || `Preparing ${CARDS[busy].title}…`}
            </p>
            <span className="text-xs font-semibold text-primary">{progress.pct}%</span>
          </div>
          <Progress value={progress.pct} className="h-2" />
        </Card>
      )}

      {/* Success */}
      {result && !busy && (
        <Card className="border-emerald-500/40 bg-emerald-500/5 p-4">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold">Backup completed successfully</p>
              <div className="mt-1 grid gap-x-4 gap-y-0.5 text-[12px] text-muted-foreground sm:grid-cols-3">
                <span>Exported: <span className="font-medium text-foreground">{new Date(result.generatedAt).toLocaleString()}</span></span>
                <span>File size: <span className="font-medium text-foreground">{formatBytes(result.size)}</span></span>
                <span>Records: <span className="font-medium text-foreground">{result.records.toLocaleString()}</span></span>
              </div>
              <p className="mt-1 truncate font-mono text-[11px] text-muted-foreground">{result.fileName}</p>
            </div>
            <Button
              size="sm"
              variant="outline"
              onClick={() => doExport(result.kind)}
              disabled={!!busy}
            >
              <Download className="mr-1.5 h-4 w-4" /> Download again
            </Button>
          </div>
        </Card>
      )}

      {/* Export cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.keys(CARDS) as Kind[]).map((k) => {
          const c = CARDS[k];
          const Icon = c.icon;
          const isBusy = busy === k;
          return (
            <Card
              key={k}
              className={cn(
                "group relative flex flex-col overflow-hidden p-5 transition-shadow hover:shadow-lg",
                isBusy && "ring-2 ring-primary/40",
              )}
            >
              <div className={cn("absolute inset-x-0 top-0 h-1 bg-gradient-to-r", c.color)} />
              <div className="flex items-start gap-3">
                <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm", c.color)}>
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{c.subtitle}</p>
                  <h3 className="font-display text-lg font-bold leading-tight">{c.title}</h3>
                </div>
              </div>
              <p className="mt-3 text-[13px] leading-relaxed text-muted-foreground">{c.desc}</p>
              <ul className="mt-3 space-y-1.5">
                {c.bullets.map((b) => (
                  <li key={b} className="flex items-start gap-1.5 text-[12px] text-foreground/80">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-500" />
                    <span>{b}</span>
                  </li>
                ))}
              </ul>
              <div className="mt-4 flex items-center gap-1.5 rounded-md bg-muted/40 px-2 py-1.5 text-[10px] text-muted-foreground">
                <Info className="h-3 w-3 shrink-0" />
                <span className="truncate font-mono">{c.filenameHint}</span>
              </div>
              <Button
                onClick={() => setConfirming(k)}
                disabled={!!busy}
                className="mt-4 w-full"
              >
                {isBusy ? (
                  <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> Exporting…</>
                ) : (
                  <><Download className="mr-1.5 h-4 w-4" /> Export {c.title}</>
                )}
              </Button>
            </Card>
          );
        })}
      </div>

      {/* Info footer */}
      <Card className="bg-muted/30 p-4">
        <div className="flex items-start gap-2">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
          <div className="text-[12px] leading-relaxed text-muted-foreground">
            <p className="mb-1 font-medium text-foreground">Why keep offline backups?</p>
            Exports let you retain a complete copy of your business records outside this application.
            If the app, server, or database ever becomes unavailable, you can still open the files,
            review every record, and re-enter or re-import the data into another system. Files are
            generated locally in your browser — no third-party servers involved.
          </div>
        </div>
      </Card>

      {/* Confirmation dialog */}
      <AlertDialog open={!!confirming} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent className="max-w-sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Create backup?</AlertDialogTitle>
            <AlertDialogDescription>
              This will create an offline backup of your business data
              {confirming && <> as a <strong>{CARDS[confirming].title}</strong> ({CARDS[confirming].subtitle.toLowerCase()})</>}.
              The file downloads directly to this device.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => confirming && doExport(confirming)}>
              Start Export
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
