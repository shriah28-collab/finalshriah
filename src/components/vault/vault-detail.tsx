// Company Vault — document detail sheet + in-app file preview.
import { useEffect, useState } from "react";
import { SwipeClosePanel } from "@/components/swipe-close-panel";
import { toast } from "sonner";
import {
  Download, Share2, Pencil, RefreshCcw, FileUp, Plus, Bell, Star, Archive, ArchiveRestore, Trash2, Eye,
  FileText, Hash, Building2, CalendarDays, User2, Tags, FolderOpen, Clock, ChevronDown, ListTodo, CheckCircle2, Receipt, History, Lock, X, Loader2,
} from "lucide-react";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { DetailRow, DetailSection } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import { SAR } from "@/lib/format";
import {
  STATUS_STYLE, docStatus, daysUntil, fmtDate, isImageMime, isPdfMime, logVaultEvent, nextReminder, reminderDates,
  remainingText, statusText, vaultSignedUrl, friendlyVaultError,
  type VaultAction, type VaultDoc, type VaultTxn, type VaultVersion,
} from "@/lib/vault";
import type { VaultData } from "./vault-data";
import { requestVaultShare } from "./vault-share";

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

export function shareVersion(doc: VaultDoc, v: VaultVersion | undefined) {
  if (!v?.file_path) { toast.error("No file attached"); return; }
  requestVaultShare([{ doc, version: v }]);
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
    <SwipeClosePanel onClose={onClose} className="fixed inset-0 z-[60] flex flex-col bg-background/95 backdrop-blur-sm animate-in fade-in-0">
      <div className="flex items-center gap-2 border-b border-border/60 px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-sm font-bold">{doc.name}</p>
          <p className="truncate text-[11px] text-muted-foreground">{sel?.version_label ?? "—"}{sel?.is_current ? " · Current" : ""} · {sel?.file_name ?? "No file"}</p>
        </div>
        <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full border border-border/60 bg-muted/70" aria-label="Close"><X className="h-4 w-4" /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto p-3">
        <FilePreview version={sel} className="h-full min-h-[60dvh]" />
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
        {can("replace_attachment") && <Button variant="outline" className="rounded-[16px]" onClick={onReplace}><FileUp className="mr-1 h-4 w-4" />Replace</Button>}
        <Button variant="outline" className="rounded-[16px]" onClick={() => setShowVers((s) => !s)}><History className="mr-1 h-4 w-4" />Versions ({versions.length})</Button>
      </div>
    </SwipeClosePanel>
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
  const folder = doc ? data.shops.find((f) => f.id === doc.shop_id) : null;
  const fav = doc ? data.favorites.has(doc.id) : false;
  const next = doc ? nextReminder(doc) : null;
  const lastRenewal = versions.find((v) => v.kind === "renewal");
  const [openSec, setOpenSec] = useState<string | null>(null);
  useEffect(() => { setOpenSec(null); }, [doc?.id]);
  const toggle = (k: string, el: HTMLElement | null) => {
    setOpenSec((cur) => (cur === k ? null : k));
    setTimeout(() => el?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 220);
  };

  if (!doc) return <Sheet open={false} onOpenChange={() => {}}><SheetContent side="bottom" className="hidden" /></Sheet>;

  const st = docStatus(doc);
  const days = daysUntil(doc.expiry_date);
  const pending = actions.filter((a) => !a.is_done);
  const nextAct = [...pending].sort((a, b) => (a.due_date ?? "9999").localeCompare(b.due_date ?? "9999"))[0];
  const ext = (current?.file_name ?? current?.file_path ?? "").split(".").pop()?.toUpperCase();
  const txnTotal = txns.reduce((s, t) => s + Number(t.amount || 0), 0);
  const rel = (iso: string) => {
    const n = -(daysUntil(iso.slice(0, 10)) ?? 0);
    return n <= 0 ? "today" : n === 1 ? "yesterday" : `${n} days ago`;
  };

  // attention banner
  let alert: { text: string; tone: "danger" | "warning"; btn?: { label: string; onClick: () => void } } | null = null;
  if (!doc.is_archived) {
    if (st === "expired") alert = { text: statusText(doc), tone: "danger", btn: can("edit_documents") ? { label: "Renew Now", onClick: on.renew } : undefined };
    else if (st === "expiring") alert = { text: statusText(doc), tone: "warning", btn: can("edit_documents") ? { label: "Renew Now", onClick: on.renew } : undefined };
    else if (doc.renewal_fee_pending) alert = { text: "Renewal fee pending", tone: "warning", btn: can("add_transactions") ? { label: "Add Payment", onClick: on.addTxn } : undefined };
    else if (nextAct?.due_date && (daysUntil(nextAct.due_date) ?? 99) <= 7) {
      const n = daysUntil(nextAct.due_date)!;
      alert = { text: `${nextAct.action_type} ${n < 0 ? `overdue by ${-n} day${n === -1 ? "" : "s"}` : n === 0 ? "due today" : n === 1 ? "due tomorrow" : `due in ${n} days`}`, tone: n < 0 ? "danger" : "warning",
        btn: can("edit_documents") ? { label: "Mark Complete", onClick: () => on.toggleAction(nextAct) } : undefined };
    }
  }

  const remSummary = [
    next ? `Next ${fmtDate(next)}` : (reminderDates(doc).length ? "No upcoming reminder" : "No reminders"),
    pending.length ? `${pending.length} pending action${pending.length > 1 ? "s" : ""}` : "No pending action",
  ].join(" • ");

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] w-full max-w-2xl overflow-y-auto p-0">
        <div className="space-y-3 px-4 pb-6 pt-7">
          {/* 1. Header */}
          <div className="flex items-center gap-3 pr-10">
            <div className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-primary/10 text-primary"><FileText className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1">
              <SheetTitle className="truncate font-display text-base font-bold leading-tight">{doc.name}</SheetTitle>
              <p className="truncate text-[11px] text-muted-foreground">{[cat?.name, folder?.name].filter(Boolean).join(" • ") || "Uncategorized"}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                <StatusBadge doc={doc} />
                {doc.is_sensitive && <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[10px]"><Lock className="h-3 w-3" />Restricted</span>}
                {fav && <Star className="h-3.5 w-3.5 fill-warning text-warning" />}
              </div>
            </div>
          </div>

          {/* 2. Preview */}
          <button type="button" onClick={on.preview} className="relative block w-full overflow-hidden rounded-[18px] text-left">
            <FilePreview version={current} className="pointer-events-none h-56 max-h-[260px]" />
            {current?.file_path && (
              <span className="absolute bottom-2 left-2 right-2 flex items-center gap-2 rounded-full bg-background/85 px-3 py-1.5 text-[11px] backdrop-blur">
                {ext && <span className="rounded bg-muted px-1.5 font-semibold">{ext}</span>}
                <span className="min-w-0 flex-1 truncate">{current.file_name}</span>
                <span className="font-semibold text-primary">Open</span>
              </span>
            )}
          </button>

          {/* 3. Quick actions */}
          <div className="grid grid-cols-4 gap-1.5">
            <QuickBtn icon={Eye} label="Preview" onClick={on.preview} />
            {can("download") && <QuickBtn icon={Download} label="Download" onClick={() => downloadVersion(doc, current)} />}
            {can("share") && <QuickBtn icon={Share2} label="Share" onClick={() => shareVersion(doc, current)} />}
            <QuickBtn icon={Star} label={fav ? "Unpin" : "Favorite"} onClick={on.fav} active={fav} />
            {can("edit_documents") && <QuickBtn icon={Pencil} label="Edit" onClick={on.edit} />}
            {can("edit_documents") && <QuickBtn icon={RefreshCcw} label="Renew" onClick={on.renew} />}
            {can("replace_attachment") && <QuickBtn icon={FileUp} label="Replace" onClick={on.replace} />}
            {can("add_transactions") && <QuickBtn icon={Receipt} label="Add Txn" onClick={on.addTxn} />}
          </div>

          {/* 4. Attention banner */}
          {alert && (
            <div className={cn("flex items-center gap-3 rounded-[16px] border px-3 py-2.5",
              alert.tone === "danger" ? "border-destructive/30 bg-destructive/10 text-destructive" : "border-warning/40 bg-warning/15 text-warning-foreground dark:text-warning")}>
              <Bell className="h-4 w-4 shrink-0" />
              <p className="min-w-0 flex-1 truncate text-sm font-semibold">{alert.text}</p>
              {alert.btn && <button onClick={alert.btn.onClick} className="shrink-0 rounded-full bg-background px-3 py-1 text-[11px] font-semibold text-foreground shadow-sm">{alert.btn.label}</button>}
            </div>
          )}

          {/* 5. Accordion */}
          <div className="overflow-hidden rounded-[20px] border border-border/60 bg-card shadow-sm divide-y divide-border/60">
            <Acc k="overview" icon={FolderOpen} title="Overview" open={openSec} toggle={toggle}
              summary={[doc.expiry_date ? fmtDate(doc.expiry_date) : "No expiry", folder?.name, cat?.name].filter(Boolean).join(" • ")}>
              <KV label="Status"><StatusBadge doc={doc} /></KV>
              {doc.doc_number && <KV label="Document No.">{doc.doc_number}</KV>}
              {cat && <KV label="Category">{cat.name}</KV>}
              {folder && <KV label="Shop">{folder.name}</KV>}
              {doc.issued_by && <KV label="Issued By">{doc.issued_by}</KV>}
              {doc.issue_date && <KV label="Issue Date">{fmtDate(doc.issue_date)}</KV>}
              <KV label="Expiry Date" tone={st === "expired" ? "danger" : st === "expiring" ? "warning" : undefined}>{doc.expiry_date ? fmtDate(doc.expiry_date) : "No expiry"}</KV>
              {days !== null && <KV label="Remaining">{remainingText(doc.expiry_date)}</KV>}
              {doc.renewal_date && <KV label="Last Renewed">{fmtDate(doc.renewal_date)}{lastRenewal?.renewal_cost ? ` · ${SAR(lastRenewal.renewal_cost)}` : ""}</KV>}
              {doc.responsible_user_id && <KV label="Responsible">{name(doc.responsible_user_id)}</KV>}
            </Acc>

            <Acc k="rem" icon={Bell} title="Reminders & Actions" open={openSec} toggle={toggle} summary={remSummary}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Reminder schedule</p>
              {(doc.reminder_days?.length ?? 0) + (doc.custom_reminders?.length ?? 0) === 0 ? <Empty>No reminders configured</Empty> : (
                <div className="flex flex-wrap gap-1.5">
                  {[...(doc.reminder_days ?? [])].sort((a, b) => b - a).map((n) => <span key={n} className="rounded-full bg-muted px-2.5 py-0.5 text-[11px]">{n} day{n === 1 ? "" : "s"}</span>)}
                  {(doc.custom_reminders ?? []).map((d) => <span key={d} className="rounded-full border border-border px-2.5 py-0.5 text-[11px]">{fmtDate(d)}</span>)}
                </div>
              )}
              {next && <p className="mt-2 text-xs text-muted-foreground">Next reminder: <b className="text-foreground">{fmtDate(next)}</b></p>}
              <p className="mb-1.5 mt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Actions</p>
              {actions.length === 0 && <Empty>No actions</Empty>}
              <div className="space-y-1.5">
                {actions.map((a) => (
                  <div key={a.id} className={cn("flex items-start gap-3 rounded-[14px] bg-muted/40 px-3 py-2", a.is_done && "opacity-60")}>
                    <button disabled={!can("edit_documents")} onClick={() => on.toggleAction(a)} className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full border", a.is_done ? "border-success bg-success text-success-foreground" : "border-border bg-background")} aria-label="Toggle done">
                      {a.is_done && <CheckCircle2 className="h-4 w-4" />}
                    </button>
                    <button className="min-w-0 flex-1 text-left" onClick={() => can("edit_documents") && on.addAction(a)}>
                      <p className={cn("text-sm font-semibold", a.is_done && "line-through")}>{a.action_type}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {a.due_date ? `Due ${fmtDate(a.due_date)}` : "No due date"}{a.responsible_user_id ? ` · ${name(a.responsible_user_id)}` : ""}
                        {a.is_done && a.done_at ? ` · Done ${fmtDate(a.done_at)} by ${name(a.done_by)}` : ""}
                      </p>
                      {a.notes && <p className="mt-0.5 whitespace-pre-wrap break-words text-xs">{a.notes}</p>}
                    </button>
                  </div>
                ))}
              </div>
              {can("edit_documents") && (
                <div className="mt-2 flex gap-2">
                  <SmallBtn icon={Pencil} onClick={on.edit}>Edit Reminder</SmallBtn>
                  <SmallBtn icon={Plus} onClick={() => on.addAction()}>Add Action</SmallBtn>
                </div>
              )}
            </Acc>

            {can("view_transactions") && (
              <Acc k="txn" icon={Receipt} title="Transactions" open={openSec} toggle={toggle}
                summary={txns.length ? `${txns.length} transaction${txns.length > 1 ? "s" : ""} • ${SAR(txnTotal)}` : "No linked transactions"}>
                {txns.length === 0 && <Empty>No transactions linked</Empty>}
                <div className="space-y-1.5">
                  {txns.map((t) => (
                    <button key={t.id} onClick={() => on.openTxn(t)} className="flex w-full items-center gap-3 rounded-[14px] bg-muted/40 px-3 py-2 text-left">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold">{t.title}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{[fmtDate(t.txn_date), t.party, t.payment_method, t.receipt_path ? "Receipt attached" : null].filter(Boolean).join(" · ")}</p>
                      </div>
                      <span className={cn("shrink-0 text-sm font-bold", t.txn_type === "receipt" ? "text-success" : "text-destructive")}>{SAR(t.amount)}</span>
                    </button>
                  ))}
                </div>
                {can("add_transactions") && <div className="mt-2"><SmallBtn icon={Plus} onClick={on.addTxn}>Add Transaction</SmallBtn></div>}
              </Acc>
            )}

            <Acc k="notes" icon={Tags} title="Notes & Tags" open={openSec} toggle={toggle}
              summary={[doc.tags?.length ? `${doc.tags.length} tag${doc.tags.length > 1 ? "s" : ""}` : null, doc.notes ? "Notes available" : "No notes"].filter(Boolean).join(" • ")}>
              {doc.tags?.length > 0 && <div className="mb-2 flex flex-wrap gap-1.5">{doc.tags.map((t) => <span key={t} className="rounded-full bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-primary">{t}</span>)}</div>}
              {doc.notes ? <p className="whitespace-pre-wrap break-words rounded-[14px] bg-muted/40 px-3 py-2 text-sm">{doc.notes}</p> : <Empty>No notes added yet.</Empty>}
            </Acc>

            <Acc k="ver" icon={History} title="Versions & Files" open={openSec} toggle={toggle}
              summary={[ext || (current?.file_path ? "File" : "No file"), versions.length > 1 ? `Current + ${versions.length - 1} previous` : versions.length ? "Original version" : null].filter(Boolean).join(" • ")}>
              {current && (
                <div className="mb-2 rounded-[14px] bg-muted/40 px-3 py-2">
                  <KV label="File">{current.file_name ?? "No file"}</KV>
                  {ext && <KV label="Type">{ext}</KV>}
                  <KV label="Version">{current.version_label ?? "Current"}</KV>
                  <KV label="Uploaded">{fmtDate(current.created_at)} · {name(current.created_by)}</KV>
                  <div className="mt-2 flex gap-2">
                    <SmallBtn icon={Eye} onClick={on.preview}>Preview</SmallBtn>
                    {current.file_path && can("download") && <SmallBtn icon={Download} onClick={() => downloadVersion(doc, current)}>Download</SmallBtn>}
                    {can("replace_attachment") && <SmallBtn icon={FileUp} onClick={on.replace}>Replace</SmallBtn>}
                  </div>
                </div>
              )}
              {versions.filter((v) => v.id !== current?.id).length === 0 ? <Empty>No previous versions</Empty> : (
                <div className="divide-y divide-border/60">
                  {versions.filter((v) => v.id !== current?.id).map((v) => (
                    <div key={v.id} className="flex items-center gap-3 py-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{v.version_label ?? "Version"}</p>
                        <p className="truncate text-[11px] text-muted-foreground">{[fmtDate(v.created_at), name(v.created_by), v.expiry_date ? `exp ${fmtDate(v.expiry_date)}` : null, v.renewal_cost ? SAR(v.renewal_cost) : null, v.file_name ?? "no file"].filter(Boolean).join(" · ")}</p>
                      </div>
                      {v.file_path && can("download") && <button onClick={() => downloadVersion(doc, v)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted" aria-label="Download version"><Download className="h-4 w-4" /></button>}
                    </div>
                  ))}
                </div>
              )}
            </Acc>

            <Acc k="access" icon={Lock} title="Access & Security" open={openSec} toggle={toggle}
              summary={doc.is_sensitive ? `Restricted${doc.allowed_roles?.length ? ` • ${doc.allowed_roles.join(" + ")}` : ""}` : "Standard Access"}>
              <KV label="Access">{doc.is_sensitive ? "Restricted / Sensitive" : "Standard"}</KV>
              {doc.is_sensitive ? (
                <>
                  <KV label="Roles">{doc.allowed_roles?.length ? doc.allowed_roles.join(", ") : "Admins only"}</KV>
                  <KV label="Users">{doc.allowed_users?.length ? doc.allowed_users.map(name).join(", ") : "—"}</KV>
                  <p className="mt-1 text-[11px] text-muted-foreground">Admins and the uploader always have access. Download and share follow each person's Company Vault permissions.</p>
                </>
              ) : <p className="mt-1 text-[11px] text-muted-foreground">Anyone with Company Vault access can view. Download and share follow each person's permissions.</p>}
            </Acc>

            <Acc k="activity" icon={Clock} title="Activity & History" open={openSec} toggle={toggle}
              summary={`Updated ${rel(doc.updated_at)}${doc.updated_by ? ` by ${name(doc.updated_by)}` : ""}`}>
              <KV label="Created">{fmtDate(doc.created_at)} · {name(doc.created_by)}</KV>
              <KV label="Last updated">{fmtDate(doc.updated_at)} · {name(doc.updated_by)}</KV>
              {lastRenewal && <KV label="Renewed">{fmtDate(lastRenewal.created_at)} · {name(lastRenewal.created_by)}</KV>}
              {doc.is_archived && <KV label="Archived">{fmtDate(doc.archived_at)} · {name(doc.archived_by)}</KV>}
            </Acc>
          </div>

          {(can("delete_documents") || isAdmin) && (
            <div className="flex gap-3 [&>*]:h-11 [&>*]:flex-1 [&>*]:rounded-[16px]">
              <Button variant="outline" onClick={on.archive}>{doc.is_archived ? <><ArchiveRestore className="mr-1.5 h-4 w-4" />Unarchive</> : <><Archive className="mr-1.5 h-4 w-4" />Archive</>}</Button>
              <Button variant="destructive" onClick={on.del}><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

function Acc({ k, icon: Icon, title, summary, open, toggle, children }: {
  k: string; icon: React.ElementType; title: string; summary: string; open: string | null;
  toggle: (k: string, el: HTMLElement | null) => void; children: React.ReactNode;
}) {
  const isOpen = open === k;
  return (
    <div>
      <button type="button" onClick={(e) => toggle(k, e.currentTarget)} className="flex min-h-[52px] w-full items-center gap-3 px-3.5 py-2 text-left hover:bg-muted/40">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground"><Icon className="h-4 w-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{title}</span>
          <span className="block truncate text-[11px] text-muted-foreground">{summary}</span>
        </span>
        <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", isOpen && "rotate-180")} />
      </button>
      <div className={cn("grid transition-[grid-template-rows] duration-200 ease-out", isOpen ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}>
        <div className="overflow-hidden"><div className="px-3.5 pb-3.5 pt-1">{children}</div></div>
      </div>
    </div>
  );
}
function KV({ label, children, tone }: { label: string; children: React.ReactNode; tone?: "danger" | "warning" }) {
  return (
    <div className="flex items-start justify-between gap-3 py-1 text-sm">
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={cn("min-w-0 break-words text-right font-medium", tone === "danger" && "text-destructive", tone === "warning" && "text-warning-foreground dark:text-warning")}>{children}</span>
    </div>
  );
}
function Empty({ children }: { children: React.ReactNode }) {
  return <p className="text-sm text-muted-foreground">{children}</p>;
}
function SmallBtn({ icon: Icon, onClick, children }: { icon: React.ElementType; onClick: () => void; children: React.ReactNode }) {
  return <button onClick={onClick} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-3 py-1.5 text-[11px] font-semibold text-primary"><Icon className="h-3.5 w-3.5" />{children}</button>;
}

function QuickBtn({ icon: Icon, label, onClick, active }: { icon: React.ElementType; label: string; onClick: () => void; active?: boolean }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-1 rounded-[16px] border border-border/60 bg-card px-1 py-2 text-[11px] font-medium shadow-sm hover:bg-muted">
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
