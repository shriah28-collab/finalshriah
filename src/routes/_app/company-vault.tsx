import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import {
  Plus, Receipt, Search, FileText, Image as ImageIcon, AlertTriangle, Bell, Wallet, ShieldCheck, Store, StickyNote,
  Pencil, Trash2, User2, Hash, Lock, Pin, Check, Undo2, ChevronRight,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalHeader, ModalBody, SummaryCard, DetailSection, DetailRow, ModalActions } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import { SAR } from "@/lib/format";
import {
  dayLabel, daysUntil, docStatus, fmtDate, friendlyVaultError, isImageMime, useVaultPermissions,
  type VaultDoc, type VaultNote, type VaultTxn,
} from "@/lib/vault";
import { useVaultData, useVaultRefresh } from "@/components/vault/vault-data";
import { requireDeleteReason, handleEntryRuleError } from "@/lib/entry-rules";
import { EntryDialog, RenewDialog, type EntryKind, type EntryState } from "@/components/vault/vault-forms";
import { DocumentDetailSheet, PreviewOverlay, StatusBadge } from "@/components/vault/vault-detail";
import { FileStrip } from "@/components/vault/vault-files";
import { CopyButton, FieldRows } from "@/components/vault/vault-copy";
import { VaultShareHost } from "@/components/vault/vault-share";
import { VaultPermissionsPanel } from "@/components/vault-permissions-panel";
import { ModuleSettingsSheet } from "@/components/module-settings-sheet";

export const Route = createFileRoute("/_app/company-vault")({
  head: () => ({
    meta: [
      { title: "Company Vault — Documents, Expiry & Renewals" },
      { name: "description", content: "Store company papers, track expiry dates and renewals, and record occasional company payments." },
      { property: "og:title", content: "Company Vault — Documents, Expiry & Renewals" },
      { property: "og:description", content: "Store company papers, track expiry dates and renewals, and record occasional company payments." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: CompanyVaultPage,
});

type Tab = EntryKind;
const sb = supabase as any;
const CHIPS: Record<Tab, [string, string][]> = {
  doc: [["all", "All"], ["soon", "Expiring"], ["expired", "Expired"], ["archived", "Archived"]],
  txn: [["all", "All"], ["payment", "Paid"], ["receipt", "Received"]],
  note: [["all", "All"], ["reminders", "Reminders"], ["pinned", "Pinned"]],
};
const ringing = (n: VaultNote) => {
  const d = daysUntil(n.remind_date);
  return d !== null && !n.is_done && d <= Math.max(0, ...n.remind_days);
};
const needsRenewal = (d: VaultDoc) => { const n = daysUntil(d.expiry_date); return !d.is_archived && n !== null && n <= 30; };
const whenText = (date: string) => { const n = daysUntil(date)!; return n < 0 ? `${-n}d overdue` : n === 0 ? "Today" : n === 1 ? "Tomorrow" : `${n} days left`; };

function CompanyVaultPage() {
  const perm = useVaultPermissions();
  const can = perm.can;
  const data = useVaultData(!perm.loading && can("view"));
  const refresh = useVaultRefresh();
  const confirm = useConfirm();
  const { user } = useAuth();

  const [tab, setTab] = useState<Tab>("doc");
  const [chip, setChip] = useState("all");
  /** "*" = all shops, "" = company-wide (no shop). */
  const [shop, setShop] = useState("*");
  const [q, setQ] = useState("");
  const [entry, setEntry] = useState<EntryState | null>(null);
  const [renew, setRenew] = useState<{ doc: VaultDoc | null; mode: "renew" | "replace" }>({ doc: null, mode: "renew" });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [txnView, setTxnView] = useState<VaultTxn | null>(null);
  const [noteId, setNoteId] = useState<string | null>(null);
  const [permissionsOpen, setPermissionsOpen] = useState(false);

  const docsById = useMemo(() => new Map(data.docs.map((d) => [d.id, d])), [data.docs]);
  const detail = detailId ? docsById.get(detailId) ?? null : null;
  const preview = previewId ? docsById.get(previewId) ?? null : null;
  const noteView = noteId ? data.notes.find((n) => n.id === noteId) ?? null : null;
  const userName = (id: string | null) => (id ? data.users.find((u) => u.id === id)?.name ?? "Unknown" : "—");
  const shopName = (id: string | null) => (id ? data.shops.find((x) => x.id === id)?.name ?? "Shop" : "Company-wide");
  const currentVersion = (docId: string) => data.versions.find((v) => v.document_id === docId && v.is_current) ?? data.versions.find((v) => v.document_id === docId);

  const inShop = (x: { shop_id: string | null }) => shop === "*" || (x.shop_id ?? "") === shop;
  const qq = q.trim().toLowerCase();
  const hit = (...parts: unknown[]) => !qq || parts.filter(Boolean).join(" ").toLowerCase().includes(qq);

  const docs = data.docs.filter((d) => inShop(d) && hit(d.name, d.doc_number, d.notes, d.issued_by, (d.tags ?? []).join(" "), shopName(d.shop_id), d.expiry_date));
  const txns = can("view_transactions")
    ? data.txns.filter((t) => inShop(t) && hit(t.title, t.party, t.reference, t.notes, t.payment_method, t.amount, shopName(t.shop_id), t.txn_date, docsById.get(t.document_id ?? "")?.name))
    : [];
  const notes = data.notes.filter((n) => inShop(n) && hit(n.title, n.body, shopName(n.shop_id), n.remind_date, ...n.fields.flatMap((f) => [f.name, f.value])));

  // ---------- actions ----------
  async function toggleArchive(doc: VaultDoc) {
    if (!doc.is_archived && !(await confirm({ title: "Archive this document?", description: "It will move to the Archived list and stay searchable.", confirmText: "Archive", tone: "warning" }))) return;
    const { error } = await sb.from("vault_documents").update({ is_archived: !doc.is_archived }).eq("id", doc.id);
    if (error) toast.error(friendlyVaultError(error)); else { toast.success(doc.is_archived ? "Document restored" : "Document archived"); refresh(); }
  }
  const binIt = () => confirm({ title: "Move to Recycle Bin?", description: "An admin can restore it from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" });
  async function softRemove(table: string, id: string, done: () => void) {
    const { error } = await sb.from(table).update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: user?.id }).eq("id", id);
    if (error) { if (!handleEntryRuleError(error)) toast.error(friendlyVaultError(error)); } else { toast.success("Moved to Recycle Bin"); done(); refresh(); }
  }
  async function deleteDoc(doc: VaultDoc) {
    if (!(await binIt())) return;
    try { await requireDeleteReason("vault_documents", doc.id, "company_vault"); } catch (e: any) { toast.warning(e?.message ?? "Cancelled"); return; }
    await softRemove("vault_documents", doc.id, () => setDetailId(null));
  }
  async function deleteTxn(t: VaultTxn) { if (await binIt()) await softRemove("vault_transactions", t.id, () => setTxnView(null)); }
  async function deleteNote(n: VaultNote) { if (await binIt()) await softRemove("vault_notes", n.id, () => setNoteId(null)); }
  async function patchNote(n: VaultNote, change: Partial<VaultNote>) {
    const { error } = await sb.from("vault_notes").update(change).eq("id", n.id);
    if (error) toast.error(friendlyVaultError(error)); else refresh();
  }

  // ---------- gates ----------
  if (perm.loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!can("view")) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <h2 className="font-display text-xl font-semibold">Access Restricted</h2>
        <p className="mt-1 text-sm text-muted-foreground">Ask an admin to give your role access to the Company Vault.</p>
      </div>
    );
  }

  const tabs: [Tab, string][] = [["doc", "Documents"], ...(can("view_transactions") ? [["txn", "Transactions"] as [Tab, string]] : []), ["note", "Notes"]];
  const allowed = { doc: can("add_documents"), txn: can("add_transactions"), note: true };

  const openDetail = (d: VaultDoc) => {
    if (can("view_details", d)) setDetailId(d.id);
    else toast.error("You don't have permission to perform this action.");
  };

  const card = (key: string, onClick: () => void, icon: React.ReactNode, iconClass: string, title: string, sub: React.ReactNode, right: React.ReactNode) => (
    <button key={key} type="button" onClick={onClick} className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-card p-3 text-left shadow-sm active:scale-[0.99]">
      <span className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-[14px]", iconClass)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words text-sm font-semibold">{title}</span>
        <span className="block text-[11px] text-muted-foreground">{sub}</span>
      </span>
      <span className="shrink-0 text-right">{right}</span>
    </button>
  );
  const docCard = (d: VaultDoc) => {
    const v = currentVersion(d.id);
    const s = docStatus(d);
    return card(d.id, () => openDetail(d),
      v?.file_path && isImageMime(v.mime, v.file_path) ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />,
      s === "expired" ? "bg-destructive/10 text-destructive" : s === "expiring" ? "bg-warning/15 text-warning-foreground dark:text-warning" : "bg-muted text-muted-foreground",
      d.name,
      <span className="mt-1 flex flex-wrap items-center gap-1.5"><StatusBadge doc={d} />{d.expiry_date && <span>{fmtDate(d.expiry_date)}</span>}{d.is_sensitive && <Lock className="h-3 w-3" />}</span>,
      null);
  };
  const txnCard = (t: VaultTxn) => card(t.id, () => setTxnView(t), <Receipt className="h-5 w-5" />,
    t.txn_type === "receipt" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive", t.title,
    [fmtDate(t.txn_date), t.party].filter(Boolean).join(" · "),
    <span className={cn("text-sm font-bold", t.txn_type === "receipt" ? "text-success" : "text-destructive")}>{t.txn_type === "receipt" ? "+" : "−"} {SAR(t.amount)}</span>);
  const noteHead = (n: VaultNote) => card(n.id, () => setNoteId(n.id), <StickyNote className="h-5 w-5" />, "bg-muted text-muted-foreground", n.title,
    <>
      <span className="line-clamp-1">{n.body}</span>
      {(n.remind_date || n.is_done) && (
        <span className="mt-1 flex flex-wrap items-center gap-1.5">
          {n.is_done ? <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">Done</span>
            : <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", ringing(n) ? "bg-destructive/10 text-destructive" : "bg-muted text-muted-foreground")}>{whenText(n.remind_date!)}</span>}
          {n.remind_date && <span className="flex items-center gap-1"><Bell className="h-3 w-3" />{fmtDate(n.remind_date)}</span>}
        </span>
      )}
    </>,
    n.pinned ? <Pin className="h-3.5 w-3.5 text-primary" /> : null);
  /** Copy fields sit under the card so they can be copied without opening it. */
  const noteCard = (n: VaultNote) => n.fields.length === 0 ? noteHead(n) : (
    <div key={n.id} className="space-y-1.5 rounded-2xl border border-border/60 bg-card p-1.5 shadow-sm">
      {noteHead(n)}
      <FieldRows fields={n.fields} />
    </div>
  );

  /** When all shops are shown, the list is split shop by shop. */
  function grouped<T extends { shop_id: string | null }>(list: T[], render: (x: T) => React.ReactNode) {
    if (shop !== "*") return <div className="space-y-2">{list.map(render)}</div>;
    const known = new Set(data.shops.map((s) => s.id));
    return [...known, ""].map((id) => {
      const g = list.filter((x) => (x.shop_id && known.has(x.shop_id) ? x.shop_id : "") === id);
      return g.length ? (
        <section key={id || "company"} className="space-y-2">
          <h3 className="flex items-center gap-1.5 px-1 pt-2 text-[13px] font-semibold"><Store className="h-3.5 w-3.5 text-primary" />{id ? shopName(id) : "Company-wide"}<span className="font-normal text-muted-foreground">{g.length}</span></h3>
          {g.map(render)}
        </section>
      ) : null;
    });
  }

  function listing() {
    if (data.loading) return <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-2xl bg-muted" />)}</div>;
    if (qq) {
      // One search box for all three kinds.
      if (!docs.length && !txns.length && !notes.length) return <Empty text="Nothing found." />;
      const block = (title: string, n: number, body: React.ReactNode) => n > 0 && (
        <div className="mb-3"><p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</p>{body}</div>
      );
      return <>{block("Documents", docs.length, grouped(docs, docCard))}{block("Transactions", txns.length, grouped(txns, txnCard))}{block("Notes", notes.length, grouped(notes, noteCard))}</>;
    }
    if (tab === "doc") {
      const list = docs.filter((d) => {
        if (chip === "archived") return d.is_archived;
        if (d.is_archived) return false;
        const n = daysUntil(d.expiry_date);
        if (chip === "soon") return n !== null && n >= 0 && n <= 90;
        if (chip === "expired") return n !== null && n < 0;
        if (chip === "renewal") return needsRenewal(d);
        return true;
      }).sort((a, b) => (a.expiry_date ?? "9999").localeCompare(b.expiry_date ?? "9999"));
      const bad = docs.filter(needsRenewal).length;
      return (
        <>
          {chip === "all" && bad > 0 && <Alert icon={AlertTriangle} text={`${bad} document${bad > 1 ? "s" : ""} need renewal`} onClick={() => setChip("renewal")} />}
          {list.length ? grouped(list, docCard) : <Empty text="No documents here." />}
        </>
      );
    }
    if (tab === "txn") {
      const list = txns.filter((t) => chip === "all" || t.txn_type === chip);
      const sum = (k: string) => list.filter((t) => t.txn_type === k).reduce((s, t) => s + Number(t.amount), 0);
      return list.length ? (
        <>
          <p className="px-1 text-xs text-muted-foreground"><span>Paid</span> <b className="text-destructive">{SAR(sum("payment"))}</b> · <span>Received</span> <b className="text-success">{SAR(sum("receipt"))}</b></p>
          {grouped(list, txnCard)}
        </>
      ) : <Empty text="No transactions yet." />;
    }
    const list = notes.filter((n) => chip === "reminders" ? !!n.remind_date && !n.is_done : chip === "pinned" ? n.pinned : chip === "due" ? ringing(n) : true)
      .sort((a, b) => Number(b.pinned) - Number(a.pinned));
    const due = notes.filter(ringing).length;
    return (
      <>
        {chip === "all" && due > 0 && <Alert icon={Bell} text={`${due} reminder${due > 1 ? "s" : ""} due`} onClick={() => setChip("due")} />}
        {list.length ? grouped(list, noteCard) : <Empty text="No notes yet." />}
      </>
    );
  }

  const pill = (on: boolean) => cn("h-11 shrink-0 rounded-full border px-3.5 text-xs font-semibold", on ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground");

  return (
    <div className="mx-auto w-full max-w-3xl px-3 pb-32 sm:px-5">
      {perm.isAdmin && <ModuleSettingsSheet open={permissionsOpen} onOpenChange={setPermissionsOpen} title="Company Vault permissions"><VaultPermissionsPanel /></ModuleSettingsSheet>}
      <h1 className="mb-2 px-1 font-display text-2xl font-semibold tracking-tight">Company Vault</h1>

      <div className="sticky top-[var(--mobile-topbar-height)] z-10 -mx-3 md:top-14 space-y-2 bg-background/95 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <div className="flex gap-1 rounded-full bg-muted p-1">
          {tabs.map(([k, l]) => (
            <button key={k} type="button" onClick={() => { setTab(k); setChip("all"); setQ(""); }}
              className={cn("h-10 flex-1 rounded-full text-[13px] font-semibold", tab === k && !qq ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
        <div className="relative">
          <Search className="absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search documents, payments, notes…" className="h-11 rounded-full pl-10" />
        </div>
        <div className="flex gap-1.5 overflow-x-auto">
          {[["*", "All Shops"], ...data.shops.map((s) => [s.id, s.name]), ["", "Company-wide"]].map(([k, l]) => (
            <button key={k || "company"} type="button" onClick={() => setShop(k)} className={cn(pill(shop === k), shop === k && "!border-foreground !bg-foreground !text-background")}>{l}</button>
          ))}
        </div>
        {!qq && (
          <div className="flex gap-1.5 overflow-x-auto">
            {CHIPS[tab].map(([k, l]) => <button key={k} type="button" onClick={() => setChip(k)} className={pill(chip === k)}>{l}</button>)}
          </div>
        )}
      </div>

      <div className="mt-1 space-y-2">{listing()}</div>

      <button type="button" onClick={() => setEntry({ kind: tab, shop: shop === "*" ? "" : shop })}
        className="fixed right-4 z-30 inline-flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 active:scale-95 sm:right-8"
        style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 5.5rem)" }}>
        <Plus className="h-5 w-5" />Add<FeatureHint id="g:/company-vault|+ Add" className="text-primary-foreground/70" />
      </button>

      <VaultShareHost />
      <EntryDialog state={entry} allowed={allowed} data={data} onClose={() => { setEntry(null); refresh(); }}
        onSaved={(kind, savedShop) => { setTab(kind); setChip("all"); setQ(""); if (shop !== "*") setShop(savedShop); }} />
      <RenewDialog open={!!renew.doc} onOpenChange={(o) => !o && setRenew((s) => ({ ...s, doc: null }))} doc={renew.doc} mode={renew.mode} canAddTxn={can("add_transactions")} onSaved={refresh} />

      <DocumentDetailSheet doc={detail} data={data} can={(c) => can(c, detail)} isAdmin={perm.isAdmin} onClose={() => setDetailId(null)} on={{
        preview: () => { if (detail) { setPreviewId(detail.id); setDetailId(null); } },
        edit: () => detail && setEntry({ kind: "doc", doc: detail }),
        renew: () => detail && setRenew({ doc: detail, mode: "renew" }),
        replace: () => detail && setRenew({ doc: detail, mode: "replace" }),
        addTxn: () => detail && setEntry({ kind: "txn", docId: detail.id, shop: detail.shop_id ?? "" }),
        archive: () => detail && toggleArchive(detail),
        del: () => detail && deleteDoc(detail),
        openTxn: (t) => setTxnView(t),
      }} />

      {preview && (
        <PreviewOverlay doc={preview} version={currentVersion(preview.id)} versions={data.versions.filter((v) => v.document_id === preview.id)}
          onClose={() => setPreviewId(null)} can={(c) => can(c, preview)}
          onDetails={() => { openDetail(preview); setPreviewId(null); }} onReplace={() => { setRenew({ doc: preview, mode: "replace" }); setPreviewId(null); }} />
      )}

      <TxnDetail txn={txnView} onClose={() => setTxnView(null)} docName={txnView?.document_id ? docsById.get(txnView.document_id)?.name : undefined}
        shopName={shopName(txnView?.shop_id ?? null)} userName={userName}
        canEdit={can("edit_transactions")} canDelete={can("delete_transactions")}
        onOpenDoc={() => { if (txnView?.document_id) { setDetailId(txnView.document_id); setTxnView(null); } }}
        onEdit={() => { setEntry({ kind: "txn", txn: txnView }); setTxnView(null); }}
        onDelete={() => txnView && deleteTxn(txnView)} />

      <Dialog open={!!noteView} onOpenChange={(o) => !o && setNoteId(null)}>
        <DialogContent className="max-w-md gap-0 p-0">
          {noteView && <>
            <ModalHeader icon={StickyNote} tone="info" title={noteView.title} subtitle={shopName(noteView.shop_id)} />
            <ModalBody className="space-y-3">
              <FieldRows fields={noteView.fields} />
              {noteView.body && (
                <div className="space-y-2">
                  <p className="whitespace-pre-wrap break-words text-sm" data-no-translate>{noteView.body}</p>
                  <CopyButton text={noteView.body} label="Copy text" />
                </div>
              )}
              {noteView.remind_date && (
                <DetailSection>
                  <DetailRow icon={Bell} label="Reminder">{fmtDate(noteView.remind_date)} · {noteView.remind_time.slice(0, 5)}</DetailRow>
                  <DetailRow icon={Bell} label="Notify">{[...noteView.remind_days].sort((a, b) => b - a).map(dayLabel).join(", ")}</DetailRow>
                </DetailSection>
              )}
              {noteView.files.length > 0 && <FileStrip files={noteView.files} />}
              <div className="grid grid-cols-2 gap-2">
                {noteView.remind_date && (
                  <Button variant="outline" className="h-11 rounded-xl" onClick={() => patchNote(noteView, { is_done: !noteView.is_done })}>
                    {noteView.is_done ? <><Undo2 className="mr-1.5 h-4 w-4" />Not done</> : <><Check className="mr-1.5 h-4 w-4" />Done</>}
                  </Button>
                )}
                <Button variant="outline" className="h-11 rounded-xl" onClick={() => patchNote(noteView, { pinned: !noteView.pinned })}><Pin className="mr-1.5 h-4 w-4" />{noteView.pinned ? "Unpin" : "Pin"}</Button>
              </div>
            </ModalBody>
            <ModalActions>
              <Button variant="outline" onClick={() => { setEntry({ kind: "note", note: noteView }); setNoteId(null); }}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
              <Button variant="destructive" onClick={() => deleteNote(noteView)}><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>
            </ModalActions>
          </>}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Alert({ icon: Icon, text, onClick }: { icon: React.ElementType; text: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center gap-2 rounded-2xl bg-destructive/10 px-3 text-sm font-semibold text-destructive">
      <Icon className="h-4 w-4" /><span className="flex-1 text-left">{text}</span><ChevronRight className="h-4 w-4" />
    </button>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{text}</div>;
}

function TxnDetail({ txn, onClose, docName, shopName, userName, canEdit, canDelete, onOpenDoc, onEdit, onDelete }: {
  txn: VaultTxn | null; onClose: () => void; docName?: string; shopName: string; userName: (id: string | null) => string;
  canEdit: boolean; canDelete: boolean; onOpenDoc: () => void; onEdit: () => void; onDelete: () => void;
}) {
  return (
    <Dialog open={!!txn} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md gap-0 p-0">
        {txn && <>
          <ModalHeader icon={Receipt} tone={txn.txn_type === "receipt" ? "success" : "danger"} title={txn.title} subtitle={txn.txn_type === "receipt" ? "Money received" : "Money paid"} />
          <ModalBody>
            <SummaryCard tone={txn.txn_type === "receipt" ? "success" : "danger"} label={txn.txn_type === "receipt" ? "Amount received" : "Amount paid"} amount={SAR(txn.amount)} meta={fmtDate(txn.txn_date)} status="Recorded" />
            <DetailSection>
              <DetailRow icon={Wallet} label="Method">{txn.payment_method}</DetailRow>
              {txn.party && <DetailRow icon={User2} label={txn.txn_type === "receipt" ? "Received from" : "Paid to"}>{txn.party}</DetailRow>}
              <DetailRow icon={Store} label="Shop">{shopName}</DetailRow>
              {txn.reference && <DetailRow icon={Hash} label="Reference">{txn.reference}</DetailRow>}
              {docName && <DetailRow icon={FileText} label="Document" tone="info"><button className="text-primary underline-offset-2 hover:underline" onClick={onOpenDoc}>{docName}</button></DetailRow>}
              <DetailRow icon={User2} label="Entered by">{userName(txn.created_by)}</DetailRow>
              {txn.notes && <DetailRow icon={FileText} label="Notes" multiline>{txn.notes}</DetailRow>}
            </DetailSection>
            <FileStrip files={[...(txn.receipt_path ? [{ path: txn.receipt_path, name: "Receipt", mime: txn.receipt_mime }] : []), ...(txn.extra_files ?? [])]} />
          </ModalBody>
          <ModalActions>
            {canEdit || canDelete ? <>
              {canEdit && <Button variant="outline" onClick={onEdit}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>}
              {canDelete && <Button variant="destructive" onClick={onDelete}><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>}
            </> : <Button variant="outline" onClick={onClose}>Close</Button>}
          </ModalActions>
        </>}
      </DialogContent>
    </Dialog>
  );
}
