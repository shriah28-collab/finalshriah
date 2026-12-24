// Company Vault — gesture-safe sharing (single and multiple documents).
// Files are fetched first; the native share sheet is opened only by the user's
// tap on "Share now", so the browser never rejects the request.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Share2, Download, Link2, Loader2, FileText, AlertTriangle, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ModalHeader, ModalBody, ModalActions } from "@/components/ui/detail-modal";
import { logVaultEvent, vaultSignedUrl, friendlyVaultError, type VaultDoc, type VaultVersion } from "@/lib/vault";

export type ShareEntry = { doc: VaultDoc; version: VaultVersion | undefined };
type Prepared = { doc: VaultDoc; name: string; url: string; file: File | null };

let listener: ((e: ShareEntry[]) => void) | null = null;
/** Open the share dialog for one or many documents. */
export function requestVaultShare(entries: ShareEntry[]) {
  if (!entries.length) return;
  listener?.(entries);
}

export function VaultShareHost() {
  const [entries, setEntries] = useState<ShareEntry[] | null>(null);
  const [ready, setReady] = useState<Prepared[]>([]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => { listener = setEntries; return () => { listener = null; }; }, []);

  useEffect(() => {
    if (!entries) return;
    let on = true;
    setReady([]); setSkipped([]); setLoading(true);
    (async () => {
      const ok: Prepared[] = []; const bad: string[] = [];
      for (const { doc, version } of entries) {
        if (!version?.file_path) { bad.push(`${doc.name} — no file attached`); continue; }
        try {
          const url = await vaultSignedUrl(version.file_path);
          let file: File | null = null;
          try {
            const blob = await (await fetch(url)).blob();
            file = new File([blob], version.file_name ?? `${doc.name}`, { type: version.mime ?? blob.type });
          } catch { /* link-only */ }
          ok.push({ doc, name: version.file_name ?? doc.name, url, file });
        } catch { bad.push(`${doc.name} — you are not allowed to share this paper`); }
      }
      if (on) { setReady(ok); setSkipped(bad); setLoading(false); }
    })();
    return () => { on = false; };
  }, [entries]);

  const close = () => setEntries(null);
  const nav = typeof navigator !== "undefined" ? (navigator as any) : null;
  const files = ready.map((r) => r.file).filter(Boolean) as File[];
  const canFiles = !!nav?.share && files.length === ready.length && files.length > 0 && (nav.canShare ? nav.canShare({ files }) : false);
  const title = new Set(ready.map((r) => r.doc.id)).size === 1 ? ready[0].doc.name : `${ready.length} documents`;

  const log = () => Promise.all(ready.map((r) => logVaultEvent(r.doc.id, "share", { file: r.name, batch: ready.length }).catch(() => {})));

  // Called synchronously from the button tap — exactly one share request.
  function shareNow() {
    if (!nav?.share || busy) return;
    setBusy(true);
    const payload = canFiles
      ? { files, title }
      : { title, text: ready.map((r) => `${r.doc.name}: ${r.url}`).join("\n") + "\n(links valid for 1 hour)" };
    nav.share(payload)
      .then(() => { log(); close(); })
      .catch((e: any) => { if (e?.name !== "AbortError") toast.error("Sharing isn't available here. Use Download or Copy links."); })
      .finally(() => setBusy(false));
  }
  async function copyLinks() {
    try {
      await navigator.clipboard.writeText(ready.map((r) => `${r.doc.name}: ${r.url}`).join("\n"));
      log(); toast.success("Secure links copied", { description: "Links stop working after 1 hour." });
    } catch (e) { toast.error(friendlyVaultError(e)); }
  }
  async function downloadAll() {
    for (const r of ready) {
      const a = document.createElement("a");
      a.href = r.file ? URL.createObjectURL(r.file) : r.url; a.download = r.name; a.rel = "noreferrer"; a.click();
      logVaultEvent(r.doc.id, "download", { file: r.name }).catch(() => {});
      await new Promise((res) => setTimeout(res, 350));
    }
  }

  return (
    <Dialog open={!!entries} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-w-md gap-0 p-0">
        <ModalHeader icon={Share2} tone="info" title={entries && entries.length > 1 ? `Share ${entries.length} Files` : "Share Document"} subtitle="Secure share from Company Vault" />
        <ModalBody className="space-y-2">
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Preparing files…</div>
          ) : (
            <>
              {ready.map((r) => (
                <div key={r.url} className="flex items-center gap-2.5 rounded-[14px] border border-border/60 px-3 py-2 text-sm">
                  <FileText className="h-4 w-4 shrink-0 text-primary" /><span className="min-w-0 flex-1 truncate">{ready.filter((x) => x.doc.id === r.doc.id).length > 1 ? `${r.doc.name} — ${r.name}` : r.doc.name}</span>
                </div>
              ))}
              {skipped.map((s) => (
                <div key={s} className="flex items-center gap-2.5 rounded-[14px] border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                  <AlertTriangle className="h-4 w-4 shrink-0" /><span className="min-w-0 flex-1">{s} — will not be shared</span><X className="h-3.5 w-3.5 opacity-60" />
                </div>
              ))}
              {ready.length > 0 && !canFiles && (
                <p className="pt-1 text-[11px] text-muted-foreground">This device can't share these files directly — secure links will be shared instead, or use Download.</p>
              )}
            </>
          )}
        </ModalBody>
        <ModalActions className="flex-col sm:flex-row">
          <Button variant="outline" disabled={loading || !ready.length} onClick={downloadAll}><Download className="mr-1.5 h-4 w-4" />Download</Button>
          <Button variant="outline" disabled={loading || !ready.length} onClick={copyLinks}><Link2 className="mr-1.5 h-4 w-4" />Copy links</Button>
          {nav?.share && <Button disabled={loading || !ready.length || busy} onClick={shareNow}><Share2 className="mr-1.5 h-4 w-4" />Share now</Button>}
        </ModalActions>
      </DialogContent>
    </Dialog>
  );
}
