// One invoice scan, two uses: Price Compare → Import from Invoice hands the already-read
// invoice (company, invoice no., date, total + memo photo) to Purchase Tax → New Entry.
import type { MemoScanResult } from "@/lib/ai.functions";

let pending: { r: MemoScanResult; file: File } | null = null;
export function setPtHandoff(r: MemoScanResult, file: File) { pending = { r, file }; }
export function hasPtHandoff() { return !!pending; }
export function takePtHandoff() { const p = pending; pending = null; return p; }
