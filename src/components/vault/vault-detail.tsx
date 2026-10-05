// Company Vault — document detail sheet + in-app file preview.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import {
  Download, Share2, Pencil, RefreshCcw, FileUp, Plus, Bell, Star, Archive, ArchiveRestore, Trash2, Eye,
  FileText, Hash, Building2, CalendarDays, User2, Tags, FolderOpen, Clock, ListTodo, CheckCircle2, Receipt, History, Lock, X, Loader2,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { DetailRow, DetailSection } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import { SAR } from "@/lib/format";
import {
  STATUS_STYLE, docStatus, fmtDate, isImageMime, isPdfMime, logVaultEvent, nextReminder, reminderDates,
  remainingText, statusText, vaultSignedUrl, friendlyVaultError,
  type VaultAction, type VaultDoc, type VaultTxn, type VaultVersion,
} from "@/lib/vault";
import type { VaultData } from "./vault-data";

export function StatusBadge({ doc, className }: { doc: VaultDoc; className?: string }) {
  return <span className={cn("inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold", STATUS_STYLE[docStatus(doc)], className)}>{statusText(doc)}</span>;
}

export async function downloadVersion(doc: VaultDoc, v: VaultVersion | undefined) {
  if (!v?.file_path) { toast.error("No file attached"); return; }
  try {
    await logVaultEvent(doc.id, "download", { file: v.file_name });
    const url = await vaultSignedUrl(v.file_path, v.file_name ?? true);
    const a = document.createElement("a"); a.href = url; a.rel = "noreferrer"; a.click();
  } catch (e) { toast.error(friendlyVaultError(e)); }
}

export async function shareVersion(doc: VaultDoc, v: VaultVersion | undefined) {
  if (!v?.file_path) { toast.error("No file attached"); return; }
  try {
    await logVaultEvent(doc.id, "share", { file: v.file_name });
    const url = await vaultSignedUrl(v.file_path);
    const nav = navigator as any;
    try {
      const blob = await (await fetch(url)).blob();
      const file = new File([blob], v.file_name ?? "document", { type: v.mime ?? blob.type });
      if (nav.canShare?.({ files: [file] })) { await nav.share({ files: [file], title: doc.name }); return; }
    } catch { /* fall back to link */ }
    if (nav.share) { await nav.share({ title: doc.name, text: `${doc.name} (link valid for 1 hour)`, url }); return; }
    await navigator.clipboard.writeText(url);
    toast.success("Secure link copied", { description: "The link stops working after 1 hour." });
  } catch (e: any) { if (e?.name !== "AbortError") toast.error(friendlyVaultError(e)); }
}

export function FilePreview({ version, className }: { version?: VaultVersion; className?: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  useEffect(() => {
    let on = true; setUrl(null); setErr(false);
    if (version?.file_path) vaultSignedUrl(version.file_path).then((u) => on && setUrl(u)).catch(() => on && setErr(true));
    return () => { on = false; };
  }, [version?.file_path]);
  if (!version?.file_path) return <div className={cn("grid place-items-center rounded-[20px] bg-muted/50 text-sm text-muted-foreground", className)}>No file attached</div>;
  if (err) return <div className={cn("grid place-items-center rounded-[20px] bg-muted/50 text-sm text-muted-foreground", className)}>Preview unavailable</div>;
  if (!url) return <div className={cn("grid place-items-center rounded-[20px] bg-muted/50", className)}><Loader2 className="h-5 w-5 animate-spin text-muted-foreground" /></div>;
  if (isImageMime(version.mime, version.file_path)) return <img src={url} alt={version.file_name ?? ""} className={cn("w-full rounded-[20px] bg-muted/40 object-contain", className)} />;
  if (isPdfMime(version.mime, version.file_path)) return <iframe src={url} title="preview" className={cn("w-full rounded-[20px] border border-border/60 bg-background", className)} />;
  return <div className={cn("grid place-items-center gap-2 rounded-[20px] bg-muted/50 text-sm text-muted-foreground", className)}><FileText className="h-8 w-8" />{version.file_name}<span className="text-xs">Preview not supported — use Download</span></div>;
}

export function PreviewOverlay({ doc, version, versions, onClose, can, fav, onFav, onDetails, onReplace }: {
  doc: VaultDoc | null; version?: VaultVersion; versions: VaultVersion[]; onClose: () => void;
  can: (c: any) => boolean; fav: boolean; onFav: () => void; onDetails: () => void; onReplace: () => void;
}) {
  const [sel, setSel] = useState<VaultVersion | undefined>(version);
  const [showVers, setShowVers] = useState(false);
  useEffect(() => { setSel(version); setShowVers(false); }, [version, doc?.id]);
  useEffect(() => { if (doc) logVaultEvent(doc.id, "preview").catch(() => {}); }, [doc?.id]);
  if (!doc) return null;
  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-background/95 backdrop-blur-sm animate-in fade-in-0">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold">{doc.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{sel?.version_label ?? "—"}{sel?.is_current ? " · Current" : ""} · {sel?.file_name ?? "No file"}</p>
        </div>
        <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-muted/70" aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <FilePreview version={sel} className="h-full min-h-[60vh]" />
      </div>
      {showVers && (
        <div className="max-h-48 overflow-y-auto border-t border-border/60 px-3 py-2">
          {versions.map((v) => (
            <button key={v.id} onClick={() => setSel(v)} className={cn("flex w-full items-center justify-between rounded-[12px] px-3 py-2 text-left text-sm", sel?.id === v.id && "bg-muted")}>
              <span>{v.version_label ?? "Version"} {v.is_current && <span className="ml-1 rounded-full bg-success/10 px-2 text-[10px] font-semibold text-success">Current</span>}</span>
              <span className="text-xs text-muted-foreground">{fmtDate(v.created_at)}</span>
            </button>
          ))}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 border-t border-border/60 p-3 sm:grid-cols-6">
        {can("download") && <Button variant="outline" className="rounded-[16px]" onClick={() => downloadVersion(doc, sel)}><Download className="mr-1 h-4 w-4" />Download</Button>}
        {can("share") && <Button variant="outline" className="rounded-[16px]" onClick={() => shareVersion(doc, sel)}><Share2 className="mr-1 h-4 w-4" />Share</Button>}
        <Button variant="outline" className="rounded-[16px]" onClick={onDetails}><Eye className="mr-1 h-4 w-4" />Details</Button>
        <Button variant="outline" className="rounded-[16px]" onClick={onFav}><Star className={cn("mr-1 h-4 w-4", fav && "fill-warning text-warning")} />{fav ? "Unpin" : "Favorite"}</Button>
        {can("edit_documents") && <Button variant="outline" className="rounded-[16px]" onClick={onReplace}><FileUp className="mr-1 h-4 w-4" />Replace</Button>}
        <Button variant="outline" className="rounded-[16px]" onClick={() => setShowVers((s) => !s)}><History className="mr-1 h-4 w-4" />Versions ({versions.length})</Button>
      </div>
    </div>
  );
}

export function DocumentDetailSheet({ doc, data, can, isAdmin, onClose, on }: {
  doc: VaultDoc | null; data: VaultData; can: (c: any) => boolean; isAdmin: boolean; onClose: () => void;
  on: {
    preview: () => void; edit: () => void; renew: () => void; replace: () => void; addTxn: () => void;
    addAction: (a?: VaultAction) => void; toggleAction: (a: VaultAction) => void; fav: () => void;
    archive: () => void; del: () => void; openTxn: (t: VaultTxn) => void;
  };
}) {
  const open = !!doc;
  const name = (id: string | null) => (id ? data.users.find((u) => u.id === id)?.name ?? "Unknown" : "—");
  const versions = doc ? data.versions.filter((v) => v.document_id === doc.id) : [];
  const current = versions.find((v) => v.is_current) ?? versions[0];
  const txns = doc ? data.txns.filter((t) => t.document_id === doc.id) : [];
  const actions = doc ? data.actions.filter((a) => a.document_id === doc.id) : [];
  const cat = doc ? data.categories.find((c) => c.id === doc.category_id) : null;
  const folder = doc ? data.folders.find((f) => f.id === doc.folder_id) : null;
  const fav = doc ? data.favorites.has(doc.id) : false;
  const next = doc ? nextReminder(doc) : null;
  const lastRenewal = versions.find((v) => v.kind === "renewal");
  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto p-0">
        {doc && (
          <div className="space-y-4 px-5 pb-6 pt-8">
            <div className="flex items-start gap-3 pr-10">
              <div className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileText className="h-5 w-5" /></div>
              <div className="min-w-0 flex-1">
                <SheetTitle className="break-words font-display text-lg font-bold leading-tight">{doc.name}</SheetTitle>
                <div className="mt-1 flex flex-wrap items-center gap-1.5">
                  <StatusBadge doc={doc} />
                  {doc.is_sensitive && <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px]"><Lock className="h-3 w-3" />Restricted</span>}
                  {fav && <Star className="h-4 w-4 fill-warning text-warning" />}
                </div>
              </div>
            </div>

            <button type="button" onClick={on.preview} className="block w-full overflow-hidden rounded-[20px] text-left">
              <FilePreview version={current} className="pointer-events-none h-56" />
            </button>

            <div className="grid grid-cols-4 gap-2">
              <QuickBtn icon={Eye} label="Preview" onClick={on.preview} />
              {can("download") && <QuickBtn icon={Download} label="Download" onClick={() => downloadVersion(doc, current)} />}
              {can("share") && <QuickBtn icon={Share2} label="Share" onClick={() => shareVersion(doc, current)} />}
              <QuickBtn icon={Star} label={fav ? "Unpin" : "Favorite"} onClick={on.fav} active={fav} />
              {can("edit_documents") && <QuickBtn icon={Pencil} label="Edit" onClick={on.edit} />}
              {can("edit_documents") && <QuickBtn icon={RefreshCcw} label="Renew" onClick={on.renew} />}
              {can("edit_documents") && <QuickBtn icon={FileUp} label="Replace" onClick={on.replace} />}
              {can("add_transactions") && <QuickBtn icon={Receipt} label="Add Txn" onClick={on.addTxn} />}
            </div>

            <DetailSection>
              <DetailRow icon={CalendarDays} label="Expiry date" tone={docStatus(doc) === "expired" ? "danger" : docStatus(doc) === "expiring" ? "warning" : "neutral"}>
                {fmtDate(doc.expiry_date)}<span className="block text-[11px] font-normal text-muted-foreground">{remainingText(doc.expiry_date)}</span>
              </DetailRow>
              <DetailRow icon={Hash} label="Document no.">{doc.doc_number ?? "—"}</DetailRow>
              <DetailRow icon={FolderOpen} label="Category / Folder">{cat?.name ?? "—"}{folder ? ` · ${folder.name}` : ""}</DetailRow>
              <DetailRow icon={Building2} label="Issued by">{doc.issued_by ?? "—"}</DetailRow>
              <DetailRow icon={CalendarDays} label="Issue date">{fmtDate(doc.issue_date)}</DetailRow>
              <DetailRow icon={RefreshCcw} label="Last renewed">{fmtDate(doc.renewal_date)}{lastRenewal?.renewal_cost ? ` · ${SAR(lastRenewal.renewal_cost)}` : ""}</DetailRow>
              <DetailRow icon={User2} label="Responsible">{name(doc.responsible_user_id)}</DetailRow>
              {doc.tags?.length > 0 && <DetailRow icon={Tags} label="Tags">{doc.tags.join(", ")}</DetailRow>}
              {doc.notes && <DetailRow icon={FileText} label="Notes" multiline>{doc.notes}</DetailRow>}
            </DetailSection>

            <Section title="Reminders" icon={Bell} action={can("edit_documents") ? { label: "Edit", onClick: on.edit } : undefined}>
              <p className="text-sm">Next reminder: <b>{next ? fmtDate(next) : "None scheduled"}</b></p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {reminderDates(doc).map((d) => <span key={d} className="rounded-full border border-border px-2.5 py-0.5 text-[11px] text-muted-foreground">{fmtDate(d)}</span>)}
              </div>
            </Section>

            <Section title="Next Actions" icon={ListTodo} action={can("edit_documents") ? { label: "Add", onClick: () => on.addAction() } : undefined}>
              {actions.length === 0 && <p className="text-sm text-muted-foreground">No actions</p>}
              <div className="space-y-2">
                {actions.map((a) => (
                  <div key={a.id} className={cn("flex items-start gap-3 rounded-[16px] border border-border/60 px-3 py-2.5", a.is_done && "opacity-60")}>
                    <button disabled={!can("edit_documents")} onClick={() => on.toggleAction(a)} className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border", a.is_done ? "border-success bg-success text-success-foreground" : "border-border")} aria-label="Toggle done">
                      {a.is_done && <CheckCircle2 className="h-4 w-4" />}
                    </button>
                    <button className="min-w-0 flex-1 text-left" onClick={() => can("edit_documents") && on.addAction(a)}>
                      <p className={cn("text-sm font-semibold", a.is_done && "line-through")}>{a.action_type}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {a.due_date ? `Due ${fmtDate(a.due_date)}` : "No due date"} · {name(a.responsible_user_id)}
                        {a.is_done && a.done_at ? ` · Done ${fmtDate(a.done_at)} by ${name(a.done_by)}` : ""}
                      </p>
                      {a.notes && <p className="mt-0.5 whitespace-pre-wrap break-words text-xs">{a.notes}</p>}
                    </button>
                  </div>
                ))}
              </div>
            </Section>

            {can("view_transactions") && (
              <Section title="Related Transactions" icon={Receipt} action={can("add_transactions") ? { label: "Add", onClick: on.addTxn } : undefined}>
                {txns.length === 0 && <p className="text-sm text-muted-foreground">No transactions</p>}
                <div className="divide-y divide-border/60">
                  {txns.map((t) => (
                    <button key={t.id} onClick={() => on.openTxn(t)} className="flex w-full items-center gap-3 py-2.5 text-left">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{t.title}</p>
                        <p className="text-[11px] text-muted-foreground">{fmtDate(t.txn_date)} · {t.payment_method} · {name(t.created_by)}{t.receipt_path ? " · Receipt" : ""}</p>
                      </div>
                      <span className={cn("text-sm font-bold", t.txn_type === "receipt" ? "text-success" : "text-destructive")}>{SAR(t.amount)}</span>
                    </button>
                  ))}
                </div>
              </Section>
            )}

            <Section title="Version History" icon={History}>
              <div className="space-y-2">
                {versions.map((v) => (
                  <div key={v.id} className="flex items-center gap-3 rounded-[16px] border border-border/60 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold">{v.version_label ?? "Version"} {v.is_current && <span className="ml-1 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-semibold text-success">Current</span>}</p>
                      <p className="truncate text-[11px] text-muted-foreground">
                        {fmtDate(v.created_at)} · {name(v.created_by)}{v.expiry_date ? ` · exp ${fmtDate(v.expiry_date)}` : ""}{v.renewal_cost ? ` · ${SAR(v.renewal_cost)}` : ""}{v.file_name ? ` · ${v.file_name}` : " · no file"}
                      </p>
                    </div>
                    {v.file_path && can("download") && (
                      <button onClick={() => downloadVersion(doc, v)} className="rounded-full p-2 hover:bg-muted" aria-label="Download version"><Download className="h-4 w-4" /></button>
                    )}
                  </div>
                ))}
              </div>
            </Section>

            <DetailSection>
              <DetailRow icon={User2} label="Uploaded by">{name(doc.created_by)}<span className="block text-[11px] font-normal text-muted-foreground">{fmtDate(doc.created_at)}</span></DetailRow>
              <DetailRow icon={Clock} label="Last updated by">{name(doc.updated_by)}<span className="block text-[11px] font-normal text-muted-foreground">{fmtDate(doc.updated_at)}</span></DetailRow>
              {doc.is_archived && <DetailRow icon={Archive} label="Archived by">{name(doc.archived_by)}</DetailRow>}
            </DetailSection>

            {(can("delete_documents") || isAdmin) && (
              <div className="flex gap-3 [&>*]:h-12 [&>*]:flex-1 [&>*]:rounded-[18px]">
                <Button variant="outline" onClick={on.archive}>{doc.is_archived ? <><ArchiveRestore className="mr-1.5 h-4 w-4" />Unarchive</> : <><Archive className="mr-1.5 h-4 w-4" />Archive</>}</Button>
                <Button variant="destructive" onClick={on.del}><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>
              </div>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function QuickBtn({ icon: Icon, label, onClick, active }: { icon: React.ElementType; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1 rounded-[16px] border border-border/60 bg-card px-1 py-2.5 text-[11px] font-medium shadow-sm hover:bg-muted">
      <Icon className={cn("h-4 w-4", active && "fill-warning text-warning")} />{label}
    </button>
  );
}
function Section({ title, icon: Icon, action, children }: { title: string; icon: React.ElementType; action?: { label: string; onClick: () => void }; children: React.ReactNode }) {
  return (
    <div className="rounded-[22px] border border-border/60 bg-card p-4 shadow-sm">
      <div className="mb-2 flex items-center gap-2">
        <Icon className="h-4 w-4 text-muted-foreground" />
        <p className="flex-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>
        {action && <button onClick={action.onClick} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-semibold text-primary"><Plus className="h-3 w-3" />{action.label}</button>}
      </div>
      {children}
    </div>
  );
}
