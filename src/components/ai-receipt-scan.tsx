import { useRef, useState } from "react";
import { ScanLine, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { aiReadReceipt } from "@/lib/ai.functions";
import { fileToAiDataUrl } from "@/lib/ai-client";

export type ReceiptData = {
  amount: number | null; date: string | null; party: string | null;
  invoice_no: string | null; vat: number | null; description: string; confidence: string;
};

/** "Scan with AI" button: photo of a receipt/invoice -> fields. The caller decides what to fill. */
export function AiReceiptScan({ onResult, label = "Scan receipt with AI" }: {
  onResult: (d: ReceiptData, file: File) => void; label?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function pick(f: File | undefined) {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("Please choose a photo (not PDF)");
    setBusy(true);
    try {
      const imageDataUrl = await fileToAiDataUrl(f);
      const d = await aiReadReceipt({ data: { imageDataUrl } });
      if (d.amount == null && !d.description) toast.error("Could not read this photo clearly");
      else {
        onResult(d, f);
        toast.success(d.confidence === "low" ? "Filled (please double-check)" : "Filled from photo - please check");
      }
    } catch (e: any) {
      toast.error(e?.message || "AI could not read the photo");
    } finally { setBusy(false); if (ref.current) ref.current.value = ""; }
  }

  return (
    <>
      <input ref={ref} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      <button
        type="button" disabled={busy} onClick={() => ref.current?.click()}
        className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-primary/50 bg-primary/5 px-3 py-2.5 text-xs font-semibold text-primary active:scale-[0.99] disabled:opacity-60"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScanLine className="h-4 w-4" />}
        {busy ? "Reading photo..." : label}
      </button>
    </>
  );
}
