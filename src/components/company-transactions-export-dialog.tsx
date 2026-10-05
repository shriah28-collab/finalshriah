import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ExternalLink, Share2, Download, Printer, Loader2, FileText } from "lucide-react";
import {
  buildCompanyTransactionsPdf,
  openPdfBlob,
  savePdfBlob,
  printPdfBlob,
  sharePdfBlob,
  type CompanyTxnReportResult,
} from "@/lib/company-transactions-pdf";

export function CompanyTransactionsExportDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<CompanyTxnReportResult | null>(null);

  const handleGenerate = async () => {
    setLoading(true);
    try {
      const r = await buildCompanyTransactionsPdf();
      setResult(r);
      if (r.empty) toast.message("No data available.");
      else toast.success("Report generated");
    } catch (e: any) {
      console.error("[CompanyTxnExport] generate failed", e);
      toast.error(`Failed: ${e?.message ?? e}`);
    } finally {
      setLoading(false);
    }
  };

  const reset = () => setResult(null);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) reset();
        onOpenChange(v);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5" /> Export Company Transactions
          </DialogTitle>
          <DialogDescription>
            Generates a single A4 PDF with every saved transaction, sorted oldest → newest.
          </DialogDescription>
        </DialogHeader>

        {!result ? (
          <div className="py-2">
            <Button className="w-full" onClick={handleGenerate} disabled={loading}>
              {loading ? (
                <>
                  <Loader2 className="me-2 h-4 w-4 animate-spin" /> Generating…
                </>
              ) : (
                <>
                  <FileText className="me-2 h-4 w-4" /> Generate PDF
                </>
              )}
            </Button>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl border bg-muted/40 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Transactions</span>
                <span className="font-medium">{result.count}</span>
              </div>
              <div className="mt-1 border-t pt-1 text-xs text-muted-foreground">
                {result.fileName}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" onClick={() => openPdfBlob(result.blob)}>
                <ExternalLink className="me-2 h-4 w-4" /> Open
              </Button>
              <Button
                variant="outline"
                onClick={() =>
                  sharePdfBlob(result.blob, result.fileName, "Company Transactions")
                }
              >
                <Share2 className="me-2 h-4 w-4" /> Share
              </Button>
              <Button
                variant="outline"
                onClick={() => savePdfBlob(result.blob, result.fileName)}
              >
                <Download className="me-2 h-4 w-4" /> Save
              </Button>
              <Button variant="outline" onClick={() => printPdfBlob(result.blob)}>
                <Printer className="me-2 h-4 w-4" /> Print
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
