import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { FeatureHint } from "@/components/feature-hint";
import { showActionError } from "@/lib/permission-warning";

export function ReasonDialog({ state, onClose }: { state: { title: string; desc: string; label: string; required: boolean; action: string; fn: (reason: string) => Promise<unknown>; ok: string } | null; onClose: () => void }) {
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => setReason(""), [state]);
  if (!state) return null;
  const submit = async () => {
    if (busy || (state.required && !reason.trim())) return;
    setBusy(true);
    try { await state.fn(reason); toast.success(state.ok); onClose(); }
    catch (error) { showActionError(error, "Could not complete action"); }
    finally { setBusy(false); }
  };
  return <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
    <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
      <DialogHeader><DialogTitle>{state.title}<FeatureHint id="pt.reason" /></DialogTitle><DialogDescription className="whitespace-pre-line">{state.desc}</DialogDescription></DialogHeader>
      <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">{state.label}<FeatureHint id="pt.reason" /></span><Textarea value={reason} onChange={(event) => setReason(event.target.value)} rows={3} /></label>
      <Button className="h-11 w-full rounded-xl" variant="destructive" disabled={busy || (state.required && !reason.trim())} onClick={submit}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{state.action}</Button>
    </DialogContent>
  </Dialog>;
}