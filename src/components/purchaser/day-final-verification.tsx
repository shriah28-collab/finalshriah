// Shop + Date Final Verification: shared progress (pm_day_verification), one evidence image, Final Verify Day (pm_final_verify_day).
// Review only — never creates, changes or deducts any financial entry.
import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, CheckCircle2, ImageIcon, Loader2, LockOpen, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { friendlyLedgerError } from "@/lib/purchaser/ledger-api";
import { formatPmTime } from "@/lib/purchaser/money";
import { FeatureHint } from "@/components/feature-hint";
import { cn } from "@/lib/utils";

const sb = supabase as any;
const BUCKET = "purchaser-verification";
const MAX = 10 * 1024 * 1024;
const OK = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

export type DayState = { total: number; verified: number; pending: number; rejected: number; status: "pending" | "in_progress" | "final_verified" | "review_required"; final: any; can_final: boolean; can_reopen: boolean; can_view_image: boolean };

export function useDayVerification(shop?: string, date?: string) {
  return useQuery<DayState>({
    queryKey: ["pm", "ledger", "day-verify", shop, date], enabled: !!shop && !!date, refetchInterval: 15_000,
    queryFn: async () => { const { data, error } = await sb.rpc("pm_day_verification", { _shop: shop, _date: date }); if (error) throw error; return data; },
  });
}

const LABEL = { pending: "Pending", in_progress: "In Progress", final_verified: "Final Verified", review_required: "Review Required" } as const;

export function DayProgress({ d }: { d?: DayState }) {
  if (!d) return null;
  const pct = d.total ? Math.round((d.verified / d.total) * 100) : 0;
  return (
    <div className="rounded-2xl border border-border/60 bg-card p-3">
      <div className="flex items-center gap-2 text-xs">
        <span className="flex-1 font-semibold">Day progress <FeatureHint id="pm.final.progress" /> · {d.verified}/{d.total} verified · {d.pending} pending{d.rejected ? ` · ${d.rejected} need correction` : ""}</span>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold uppercase", d.status === "final_verified" ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : d.status === "review_required" ? "bg-destructive/10 text-destructive" : d.status === "in_progress" ? "bg-amber-500/10 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>{LABEL[d.status]}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className="h-full bg-primary transition-all" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

export function DayFinalVerification({ shop, shopName, date, name }: { shop: string; shopName: string; date: string; name: (id: string) => string }) {
  const qc = useQueryClient();
  const { data: d } = useDayVerification(shop, date);
  const cam = useRef<HTMLInputElement>(null); const gal = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState("");
  const [path, setPath] = useState(""); const [busy, setBusy] = useState<"" | "upload" | "final" | "reopen">("");
  const [confirm, setConfirm] = useState(false); const [img, setImg] = useState("");
  if (!d) return null;
  const refresh = () => qc.invalidateQueries({ queryKey: ["pm", "ledger"] });

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!OK.includes(f.type)) return toast.error("Choose a JPG, PNG, WEBP or HEIC image.");
    if (f.size > MAX) return toast.error("Image must be 10 MB or smaller.");
    setFile(f); setPreview(URL.createObjectURL(f)); setPath(""); setBusy("upload");
    try {
      const { data: u } = await supabase.auth.getUser();
      const p = `${u.user?.id}/${shop}/${date}/${crypto.randomUUID()}.${f.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"}`;
      const { error } = await supabase.storage.from(BUCKET).upload(p, f, { contentType: f.type, upsert: false });
      if (error) throw error;
      setPath(p); toast.success("Image uploaded");
    } catch (e: any) { toast.error(`Upload failed: ${e?.message ?? e}`); setFile(null); setPreview(""); }
    finally { setBusy(""); }
  };
  const clear = () => { setFile(null); setPreview(""); setPath(""); };
  const finalize = async () => {
    setBusy("final");
    const { error } = await sb.rpc("pm_final_verify_day", { _shop: shop, _date: date, _image: path });
    setBusy(""); setConfirm(false); refresh();
    if (error) return toast.error(friendlyLedgerError(error));
    toast.success("Daily verification completed successfully."); clear();
  };
  const reopen = async () => {
    const reason = window.prompt("Reason for reopening this Final Verification?");
    if (!reason?.trim()) return;
    setBusy("reopen");
    const { error } = await sb.rpc("pm_reopen_day_verification", { _shop: shop, _date: date, _reason: reason });
    setBusy(""); refresh();
    if (error) toast.error(friendlyLedgerError(error)); else toast.success("Final Verification reopened. History is kept.");
  };
  const viewImage = async () => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(d.final.image_path, 600);
    if (error) return toast.error(error.message); setImg(data.signedUrl);
  };

  const f = d.final;
  const ready = d.total > 0 && d.pending === 0 && d.rejected === 0;
  const blocker = !d.total ? "No entries for this shop and date." : d.pending ? `${d.pending} entries still pending.` : d.rejected ? `${d.rejected} entries need correction.` : !path ? "Attach a verification image." : "";

  return (
    <section className="space-y-3 rounded-xl border border-border/60 bg-card p-3 shadow-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Final Verification<FeatureHint id="pm.final" /></p>
          <p className="truncate text-[11px] text-muted-foreground">Attach daily verification evidence<FeatureHint id="pm.final.evidence" /></p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{d.verified}/{d.total} verified<FeatureHint id="pm.final.progress" /></span>
      </div>
      <p className="truncate text-[11px] text-muted-foreground">{shopName} · {date} · {d.pending} pending</p>

      {f ? (
        <div className={cn("rounded-xl border-l-2 bg-muted/40 p-3 text-xs", d.status === "review_required" ? "border-destructive" : "border-emerald-500")}>
          <p className={cn("flex items-center gap-1.5 font-semibold", d.status === "review_required" ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>
            {d.status === "review_required" ? <ShieldAlert className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {d.status === "review_required" ? "Review Required — entries changed after Final Verification" : "Final Verified"}<FeatureHint id="pm.final.status" />
          </p>
          <p className="mt-1 text-muted-foreground">By {name(f.final_by)} · {formatPmTime(f.final_at)} · {f.total_entries} entries · revision {f.revision}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {d.can_view_image && <Button size="sm" variant="outline" className="h-8 rounded-lg" onClick={viewImage}><ImageIcon className="mr-1 h-3.5 w-3.5" />View Image<FeatureHint id="pm.final.view" /></Button>}
            {d.can_reopen && <Button size="sm" variant="outline" className="h-8 rounded-lg" disabled={!!busy} onClick={reopen}><LockOpen className="mr-1 h-3.5 w-3.5" />Reopen<FeatureHint id="pm.final.reopen" /></Button>}
          </div>
        </div>
      ) : d.can_final ? (
        <>
          <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={gal} type="file" accept="image/*" className="hidden" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          {preview ? (
            <div className="relative overflow-hidden rounded-xl border border-border">
              <img src={preview} alt="Verification evidence" className="max-h-48 w-full bg-muted object-contain" />
              {busy === "upload" && <div className="absolute inset-0 flex items-center justify-center bg-background/70 text-xs font-semibold"><Loader2 className="mr-1 h-4 w-4 animate-spin" />Uploading…</div>}
              <button aria-label="Remove image" onClick={clear} className="absolute right-2 top-2 rounded-full bg-background/90 p-1"><X className="h-4 w-4" /><FeatureHint id="pm.final.remove" /></button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-auto flex-col gap-1 rounded-xl py-3 text-xs" onClick={() => cam.current?.click()}><Camera className="h-5 w-5 text-primary" />Take Photo<FeatureHint id="pm.final.camera" /></Button>
              <Button variant="outline" className="h-auto flex-col gap-1 rounded-xl py-3 text-xs" onClick={() => gal.current?.click()}><ImageIcon className="h-5 w-5 text-primary" />Choose Image<FeatureHint id="pm.final.gallery" /></Button>
            </div>
          )}
          {preview && busy !== "upload" && <Button variant="ghost" size="sm" className="h-8" onClick={() => gal.current?.click()}>Replace image<FeatureHint id="pm.final.replace" /></Button>}
          <Button className="h-11 w-full rounded-xl" disabled={!ready || !path || !!busy} onClick={() => setConfirm(true)}>Final Verify Day<FeatureHint id="pm.final" /></Button>
          {blocker && <p className="text-center text-[11px] text-muted-foreground">{blocker}</p>}
        </>
      ) : <p className="text-xs text-muted-foreground">You don't have permission to complete Final Verification for this shop.</p>}

      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Complete Daily Verification?</AlertDialogTitle>
            <AlertDialogDescription>
              Shop: {shopName} · Date: {date} · Verified Entries: {d.verified}/{d.total} · Evidence: {file ? 1 : 0} Image Attached.
              <br />All required entries have been verified. Are you sure you want to complete the final verification for this shop and date?
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel<FeatureHint id="pm.close.dialog" /></AlertDialogCancel>
            <AlertDialogAction disabled={busy === "final"} onClick={(e) => { e.preventDefault(); finalize(); }}>Confirm Final Verification<FeatureHint id="pm.final" /></AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {img && <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/90 p-4" onClick={() => setImg("")}><img src={img} alt="Final verification evidence" className="max-h-full max-w-full rounded-xl" /></div>}
    </section>
  );
}
