import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { MapPin, Store, CheckSquare, Check, X, ChevronDown } from "lucide-react";
import {
  Plus, FilePlus2, Receipt, Search, SlidersHorizontal, Star, MoreVertical, FileText, Image as ImageIcon,
  AlertTriangle, CalendarClock, CalendarRange, Infinity as InfinityIcon, Files, Wallet, FolderCog, ShieldCheck,
  Eye, Download, Share2, Pencil, RefreshCcw, Archive, ArchiveRestore, Trash2, CalendarDays, User2, Hash, FileIcon, Lock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ModalHeader, ModalBody, SummaryCard, DetailSection, DetailRow, ModalActions } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import { SAR } from "@/lib/format";
import {
  attentionItems, nextReminder, daysUntil, docStatus, fmtDate, friendlyVaultError, isImageMime, remainingText, useVaultPermissions, vaultSignedUrl,
  type VaultAction, type VaultDoc, type VaultTxn,
} from "@/lib/vault";
import { useVaultData, useVaultRefresh } from "@/components/vault/vault-data";
import { ActionDialog, AddVaultDialog, DocumentDialog, ManageDialog, NSelect, RenewDialog, TransactionDialog } from "@/components/vault/vault-forms";
import { DocumentDetailSheet, PreviewOverlay, StatusBadge, downloadVersion, shareVersion } from "@/components/vault/vault-detail";
import { VaultShareHost, requestVaultShare } from "@/components/vault/vault-share";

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

type Tab = "all" | "expiring" | "expired" | "attention" | "shops" | "transactions" | "favorites" | "noexp" | "archived";
const sb = supabase as any;

function CompanyVaultPage() {
  const perm = useVaultPermissions();
  const can = perm.can;
  const data = useVaultData(!perm.loading && can("view"));
  const refresh = useVaultRefresh();
  const confirm = useConfirm();
  const { user } = useAuth();

  const [tab, setTab] = useState<Tab>("all");
  const [q, setQ] = useState("");
  const [showFilters, setShowFilters] = useState(false);
  const [fStatus, setFStatus] = useState(""); const [fCat, setFCat] = useState(""); const [fFolder, setFFolder] = useState(""); const [card, setCard] = useState<string>("");
  const [fWho, setFWho] = useState(""); const [fExpFrom, setFExpFrom] = useState(""); const [fExpTo, setFExpTo] = useState("");
  const [fAddedFrom, setFAddedFrom] = useState(""); const [sort, setSort] = useState("urgent");

  const [docDlg, setDocDlg] = useState<{ open: boolean; doc?: VaultDoc | null }>({ open: false });
  const [txnDlg, setTxnDlg] = useState<{ open: boolean; txn?: VaultTxn | null; docId?: string | null }>({ open: false });
  const [renew, setRenew] = useState<{ doc: VaultDoc | null; mode: "renew" | "replace" }>({ doc: null, mode: "renew" });
  const [actDlg, setActDlg] = useState<{ doc: VaultDoc | null; action?: VaultAction | null }>({ doc: null });
  const [detailId, setDetailId] = useState<string | null>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [txnView, setTxnView] = useState<VaultTxn | null>(null);
  const [manage, setManage] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [openTxn, setOpenTxn] = useState<string | null>(null);
  const [selMode, setSelMode] = useState(false);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const toggleSel = (id: string) => setSel((p) => { const n = new Set(p); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const docsById = useMemo(() => new Map(data.docs.map((d) => [d.id, d])), [data.docs]);
  const detail = detailId ? docsById.get(detailId) ?? null : null;
  const preview = previewId ? docsById.get(previewId) ?? null : null;
  const userName = (id: string | null) => (id ? data.users.find((u) => u.id === id)?.name ?? "Unknown" : "—");
  const catName = (id: string | null) => data.categories.find((c) => c.id === id)?.name ?? "Uncategorised";
  const selectedDocs = data.docs.filter((d) => sel.has(d.id));
  async function downloadSelected() {
    for (const d of selectedDocs) { await downloadVersion(d, currentVersion(d.id)); await new Promise((r) => setTimeout(r, 400)); }
  }
  const currentVersion = (docId: string) => data.versions.find((v) => v.document_id === docId && v.is_current) ?? data.versions.find((v) => v.document_id === docId);

  const attention = useMemo(() => attentionItems(data.docs, data.actions, data.versions), [data.docs, data.actions, data.versions]);
  const active = data.docs.filter((d) => !d.is_archived);
  const stats = {
    total: active.length,
    expired: active.filter((d) => docStatus(d) === "expired").length,
    in30: active.filter((d) => { const n = daysUntil(d.expiry_date); return n !== null && n >= 0 && n <= 30; }).length,
    in90: active.filter((d) => { const n = daysUntil(d.expiry_date); return n !== null && n >= 0 && n <= 90; }).length,
    noExp: active.filter((d) => !d.expiry_date).length,
    txns: data.txns.length,
    attention: new Set(attention.map((a) => a.doc.id)).size,
  };

  const filteredDocs = useMemo(() => {
    const qq = q.trim().toLowerCase();
    let list = data.docs.filter((d) => {
      if (tab === "archived") { if (!d.is_archived) return false; }
      else if (d.is_archived && !(qq && tab === "all")) return false;
      if (tab === "favorites" && !data.favorites.has(d.id)) return false;
      if (tab === "expiring") { const n = daysUntil(d.expiry_date); if (n === null || n < 0 || n > 90) return false; }
      if (tab === "expired" && docStatus(d) !== "expired") return false;
      if (tab === "noexp" && d.expiry_date) return false;
      if (fStatus && docStatus(d) !== fStatus) return false;
      if (fCat && d.category_id !== fCat && data.categories.find((c) => c.id === d.category_id)?.parent_id !== fCat) return false;
      if (fFolder && d.shop_id !== fFolder) return false;
      if (fWho && d.responsible_user_id !== fWho) return false;
      if (fExpFrom && (!d.expiry_date || d.expiry_date < fExpFrom)) return false;
      if (fExpTo && (!d.expiry_date || d.expiry_date > fExpTo)) return false;
      if (fAddedFrom && d.created_at.slice(0, 10) < fAddedFrom) return false;
      if (!qq) return true;
      const hay = [
        d.name, d.doc_number, catName(d.category_id), data.shops.find((f) => f.id === d.shop_id)?.name, d.issued_by,
        userName(d.responsible_user_id), (d.tags ?? []).join(" "), d.notes, d.issue_date?.slice(0, 4), d.expiry_date?.slice(0, 4),
      ].filter(Boolean).join(" ").toLowerCase();
      return hay.includes(qq);
    });
    const urg = (d: VaultDoc) => { const n = daysUntil(d.expiry_date); return n === null ? 99999 : n; };
    list = [...list].sort((a, b) => {
      switch (sort) {
        case "expiry": return (a.expiry_date ?? "9999").localeCompare(b.expiry_date ?? "9999");
        case "added": return b.created_at.localeCompare(a.created_at);
        case "updated": return b.updated_at.localeCompare(a.updated_at);
        case "name": return a.name.localeCompare(b.name);
        default: return urg(a) - urg(b);
      }
    });
    // pinned first
    return [...list.filter((d) => data.favorites.has(d.id)), ...list.filter((d) => !data.favorites.has(d.id))];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.docs, data.favorites, tab, q, fStatus, fCat, fFolder, fWho, fExpFrom, fExpTo, fAddedFrom, sort, data.categories, data.shops, data.users]);

  const filteredTxns = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return data.txns.filter((t) => (!fFolder || tab !== "shops" || t.shop_id === fFolder) && (!qq || [t.title, t.party, t.reference, t.notes, t.payment_method, String(t.amount), catName(t.category_id), data.shops.find((x) => x.id === t.shop_id)?.name, docsById.get(t.document_id ?? "")?.name, t.txn_date.slice(0, 4)]
      .filter(Boolean).join(" ").toLowerCase().includes(qq)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data.txns, q, docsById, data.categories, data.shops, fFolder, tab]);

  // ---------- actions ----------
  async function toggleFav(doc: VaultDoc) {
    const isFav = data.favorites.has(doc.id);
    const { error } = isFav
      ? await sb.from("vault_favorites").delete().eq("document_id", doc.id).eq("user_id", user!.id)
      : await sb.from("vault_favorites").insert({ document_id: doc.id });
    if (error) toast.error(friendlyVaultError(error)); else refresh();
  }
  async function toggleArchive(doc: VaultDoc) {
    if (!doc.is_archived && !(await confirm({ title: "Archive this document?", description: "It will move to the Archived tab and stay searchable.", confirmText: "Archive", tone: "warning" }))) return;
    const { error } = await sb.from("vault_documents").update({ is_archived: !doc.is_archived }).eq("id", doc.id);
    if (error) toast.error(friendlyVaultError(error)); else { toast.success(doc.is_archived ? "Document restored" : "Document archived"); refresh(); }
  }
  async function deleteDoc(doc: VaultDoc) {
    if (!(await confirm({ title: "Move document to Recycle Bin?", description: "An admin can restore it from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" }))) return;
    const { error } = await sb.from("vault_documents").update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: user?.id }).eq("id", doc.id);
    if (error) toast.error(friendlyVaultError(error)); else { toast.success("Moved to Recycle Bin"); setDetailId(null); refresh(); }
  }
  async function deleteTxn(t: VaultTxn) {
    if (!(await confirm({ title: "Move transaction to Recycle Bin?", description: "An admin can restore it from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" }))) return;
    const { error } = await sb.from("vault_transactions").update({ is_deleted: true, deleted_at: new Date().toISOString(), deleted_by: user?.id }).eq("id", t.id);
    if (error) toast.error(friendlyVaultError(error)); else { toast.success("Moved to Recycle Bin"); setTxnView(null); refresh(); }
  }
  async function toggleAction(a: VaultAction) {
    const { error } = await sb.from("vault_actions").update(a.is_done ? { is_done: false, done_at: null, done_by: null } : { is_done: true, done_at: new Date().toISOString(), done_by: user?.id }).eq("id", a.id);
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

  const tabs: { k: Tab; label: string; count?: number }[] = [
    { k: "all", label: "All Papers", count: stats.total },
    { k: "expiring", label: "Expiring Soon", count: stats.in90 },
    { k: "expired", label: "Expired", count: stats.expired },
    { k: "attention", label: "Needs Attention", count: stats.attention },
    { k: "shops", label: "Shops" },
    ...(can("view_transactions") ? [{ k: "transactions" as Tab, label: "Transactions", count: stats.txns }] : []),
    { k: "favorites", label: "Favorites", count: data.favorites.size },
    { k: "noexp", label: "No Expiry", count: stats.noExp },
    { k: "archived", label: "Archived", count: data.docs.filter((d) => d.is_archived).length },
  ];
  const shopName = (id: string | null) => (id ? data.shops.find((x) => x.id === id)?.name ?? null : null);
  async function openReceipt(t: VaultTxn) {
    if (!t.receipt_path) return;
    try { window.open(await vaultSignedUrl(t.receipt_path), "_blank", "noreferrer"); } catch (e) { toast.error(friendlyVaultError(e)); }
  }
  const txnCard = (t: VaultTxn, badge = false) => {
    const open = openTxn === t.id;
    return (
      <div key={t.id} className={cn("rounded-[20px] border bg-card shadow-sm transition-all duration-200", open ? "border-primary/40 shadow-md" : "border-border/60")}>
        <button onClick={() => setOpenTxn(open ? null : t.id)} className="flex w-full items-center gap-3 p-3.5 text-left">
          <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[14px]", t.txn_type === "receipt" ? "bg-success/10 text-success" : "bg-destructive/10 text-destructive")}><Receipt className="h-4 w-4" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="min-w-0 truncate text-sm font-semibold">{t.title}</p>
              {badge && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Transaction</span>}
            </div>
            <p className="truncate text-[11px] text-muted-foreground">{fmtDate(t.txn_date)}{shopName(t.shop_id) ? ` · ${shopName(t.shop_id)}` : ""}{t.document_id ? ` · ${docsById.get(t.document_id)?.name ?? ""}` : ""}</p>
          </div>
          <span className={cn("shrink-0 text-sm font-bold", t.txn_type === "receipt" ? "text-success" : "text-destructive")}>{SAR(t.amount)}</span>
          <ChevronDown className={cn("h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", open && "rotate-180")} />
        </button>
        {open && (
          <div className="space-y-2.5 border-t border-border/60 px-3.5 pb-3.5 pt-3 text-xs animate-in fade-in-0 slide-in-from-top-1 duration-200">
            <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
              <Info label={t.txn_type === "receipt" ? "Received from" : "Paid to"}>{t.party ?? "—"}</Info>
              <Info label="Payment method">{t.payment_method}</Info>
              <Info label="Reference">{t.reference ?? "—"}</Info>
              <Info label="Entered by">{userName(t.created_by)}</Info>
            </div>
            {t.notes && <p className="whitespace-pre-wrap break-words text-muted-foreground">{t.notes}</p>}
            <div className="flex flex-wrap gap-1.5">
              {t.receipt_path && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => openReceipt(t)}><Eye className="mr-1 h-3.5 w-3.5" />View Receipt</Button>}
              {can("edit_transactions") && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setTxnDlg({ open: true, txn: t })}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>}
              <Button size="sm" className="h-8 rounded-full" onClick={() => setTxnView(t)}>View Full Details</Button>
            </div>
          </div>
        )}
      </div>
    );
  };

  const docMenu = (d: VaultDoc) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button onClick={(e) => e.stopPropagation()} className="grid h-9 w-9 place-items-center rounded-full hover:bg-muted" aria-label="Actions"><MoreVertical className="h-4 w-4" /></button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
        <DropdownMenuItem onClick={() => setPreviewId(d.id)}><Eye className="mr-2 h-4 w-4" />Preview</DropdownMenuItem>
        {can("download") && <DropdownMenuItem onClick={() => downloadVersion(d, currentVersion(d.id))}><Download className="mr-2 h-4 w-4" />Download</DropdownMenuItem>}
        {can("share") && <DropdownMenuItem onClick={() => shareVersion(d, currentVersion(d.id))}><Share2 className="mr-2 h-4 w-4" />Share</DropdownMenuItem>}
        {can("edit_documents") && <DropdownMenuItem onClick={() => setDocDlg({ open: true, doc: d })}><Pencil className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>}
        {can("edit_documents") && <DropdownMenuItem onClick={() => setRenew({ doc: d, mode: "renew" })}><RefreshCcw className="mr-2 h-4 w-4" />Renew</DropdownMenuItem>}
        {can("delete_documents") && <>
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => toggleArchive(d)}>{d.is_archived ? <><ArchiveRestore className="mr-2 h-4 w-4" />Unarchive</> : <><Archive className="mr-2 h-4 w-4" />Archive</>}</DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onClick={() => deleteDoc(d)}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
        </>}
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-32 sm:px-5 animate-in fade-in-0 duration-300">
      <div className="mb-2 flex items-start justify-between gap-3 px-1">
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight sm:text-3xl">Company Vault</h1>
          <p className="mt-0.5 hidden text-sm text-muted-foreground sm:block">Important papers, expiry tracking and occasional payments.</p>
        </div>
        <div className="flex shrink-0 gap-2">
          {can("manage_categories") && (
            <Button variant="outline" size="icon" className="rounded-full" onClick={() => setManage(true)} aria-label="Categories"><FolderCog className="h-4 w-4" /></Button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div className="sticky top-0 z-10 -mx-3 mt-1 bg-background/90 px-3 py-2 backdrop-blur sm:-mx-5 sm:px-5">
        <div className="flex gap-1.5 overflow-x-auto pb-1">
          {tabs.map((t) => (
            <button key={t.k} onClick={() => { setTab(t.k); setCard(""); }}
              className={cn("inline-flex shrink-0 items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors duration-200", tab === t.k ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:text-foreground")}>
              {t.label}{t.count ? <span className={cn("ml-1.5 rounded-full px-1.5 text-[10px] leading-4", tab === t.k ? "bg-primary-foreground/20" : t.k === "expired" || t.k === "attention" ? "bg-destructive/10 text-destructive" : "bg-muted")}>{t.count}</span> : null}
            </button>
          ))}
        </div>
        {tab === "shops" && (
          <div className="mt-2 flex items-center gap-2">
            <Store className="h-4 w-4 shrink-0 text-primary" />
            <NSelect value={fFolder} onChange={setFFolder} className={cn("h-10 flex-1 rounded-full font-semibold", fFolder && "border-primary text-primary")}>
              <option value="">All Shops</option>{data.shops.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </NSelect>
          </div>
        )}
        <div className="mt-2 flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tab === "transactions" ? "Search transactions…" : "Search papers and transactions…"} className="h-10 rounded-full pl-9" />
          </div>
          {tab !== "transactions" && tab !== "attention" && (
            <>
              <NSelect value={sort} onChange={setSort} className="hidden h-10 w-44 rounded-full sm:block">
                <option value="urgent">Most urgent</option><option value="expiry">Expiry date</option><option value="added">Recently added</option>
                <option value="updated">Recently updated</option><option value="name">Name</option>
              </NSelect>
              <Button variant="outline" size="icon" className={cn("h-10 w-10 rounded-full", showFilters && "bg-muted")} onClick={() => setShowFilters((s) => !s)} aria-label="Filters"><SlidersHorizontal className="h-4 w-4" /></Button>
            </>
          )}
        </div>
        {showFilters && tab !== "transactions" && tab !== "attention" && (
          <div className="mt-2 grid grid-cols-2 gap-2 rounded-[20px] border border-border/60 bg-card p-3 sm:grid-cols-4">
            <NSelect value={sort} onChange={setSort} className="sm:hidden">
              <option value="urgent">Sort: Most urgent</option><option value="expiry">Sort: Expiry</option><option value="added">Sort: Added</option>
              <option value="updated">Sort: Updated</option><option value="name">Sort: Name</option>
            </NSelect>
            <NSelect value={fStatus} onChange={setFStatus}>
              <option value="">All statuses</option><option value="valid">Valid</option><option value="expiring">Expiring soon</option>
              <option value="expired">Expired</option><option value="no_expiry">No expiry</option><option value="archived">Archived</option>
            </NSelect>
            <NSelect value={fCat} onChange={setFCat}>
              <option value="">All categories</option>
              {data.categories.filter((c) => c.kind === "document").map((c) => <option key={c.id} value={c.id}>{c.parent_id ? "— " : ""}{c.name}</option>)}
            </NSelect>
            <NSelect value={fFolder} onChange={setFFolder}>
              <option value="">All Shops</option>{data.shops.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
            </NSelect>
            <NSelect value={fWho} onChange={setFWho}>
              <option value="">Anyone responsible</option>{data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </NSelect>
            <label className="text-[11px] text-muted-foreground">Expiry from<Input type="date" value={fExpFrom} onChange={(e) => setFExpFrom(e.target.value)} /></label>
            <label className="text-[11px] text-muted-foreground">Expiry to<Input type="date" value={fExpTo} onChange={(e) => setFExpTo(e.target.value)} /></label>
            <label className="text-[11px] text-muted-foreground">Added since<Input type="date" value={fAddedFrom} onChange={(e) => setFAddedFrom(e.target.value)} /></label>
            <Button variant="ghost" className="self-end" onClick={() => { setFStatus(""); setFCat(""); setFFolder(""); setFWho(""); setFExpFrom(""); setFExpTo(""); setFAddedFrom(""); }}>Clear filters</Button>
          </div>
        )}
      </div>

      {/* Content */}
      <div className="mt-2">
        {data.loading ? (
          <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-[20px] bg-muted" />)}</div>
        ) : tab === "attention" ? (
          attention.length === 0 ? <Empty text="Nothing needs attention right now." /> : (
            <div className="space-y-2">
              {attention.filter((a) => !q || a.doc.name.toLowerCase().includes(q.toLowerCase())).map((a) => {
                const danger = a.days !== null && a.days < 0;
                return (
                  <div key={a.key} onClick={() => setDetailId(a.doc.id)} className={cn("flex cursor-pointer items-center gap-3 rounded-[20px] border bg-card p-3.5 shadow-sm", danger ? "border-destructive/40" : "border-border/60")}>
                    <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-[14px]", danger ? "bg-destructive/10 text-destructive" : "bg-warning/15 text-warning-foreground dark:text-warning")}><AlertTriangle className="h-4 w-4" /></div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{a.doc.name}</p>
                      <p className={cn("text-xs", danger ? "text-destructive" : "text-muted-foreground")}>{a.problem}</p>
                      <p className="text-[11px] text-muted-foreground">Responsible: {userName(a.responsible)}</p>
                    </div>
                    <Button size="sm" variant={danger ? "destructive" : "outline"} className="shrink-0 rounded-full" onClick={(e) => {
                      e.stopPropagation();
                      if (a.action === "renew") { if (can("edit_documents")) setRenew({ doc: a.doc, mode: "renew" }); else setDetailId(a.doc.id); }
                      else if (a.action === "update") { if (can("edit_documents")) setRenew({ doc: a.doc, mode: "renew" }); else setDetailId(a.doc.id); }
                      else if (a.action === "pay") { if (can("add_transactions")) setTxnDlg({ open: true, txn: null, docId: a.doc.id }); else setDetailId(a.doc.id); }
                      else if (a.action === "edit") { if (can("edit_documents")) setDocDlg({ open: true, doc: a.doc }); else setDetailId(a.doc.id); }
                      else setDetailId(a.doc.id);
                    }}>
                      {a.action === "renew" ? "Renew" : a.action === "update" ? "Update Document" : a.action === "pay" ? "Pay Fee" : a.action === "edit" ? "Complete" : "Open"}
                    </Button>
                  </div>
                );
              })}
            </div>
          )
        ) : tab === "transactions" ? (
          filteredTxns.length === 0 ? <Empty text="No transactions yet." /> : (
            <div className="space-y-2">
              {filteredTxns.map((t) => txnCard(t))}
              <p className="px-2 pt-1 text-right text-xs text-muted-foreground">
                Paid {SAR(filteredTxns.filter((t) => t.txn_type === "payment").reduce((s, t) => s + Number(t.amount), 0))} · Received {SAR(filteredTxns.filter((t) => t.txn_type === "receipt").reduce((s, t) => s + Number(t.amount), 0))}
              </p>
            </div>
          )
        ) : filteredDocs.length === 0 ? (
          <Empty text={data.docs.length ? "No documents match." : "No documents yet. Tap Add to store your first paper."} />
        ) : (
          <>
          {can("share") || can("download") ? (
            <div className="mb-2 flex items-center justify-between px-1">
              <p className="text-xs text-muted-foreground">{filteredDocs.length} document{filteredDocs.length === 1 ? "" : "s"}{fFolder ? ` · ${data.shops.find((x) => x.id === fFolder)?.name ?? ""}` : ""}</p>
              {selMode ? (
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setSel(new Set(filteredDocs.map((d) => d.id)))}>Select all</Button>
                  <Button size="sm" variant="ghost" className="h-8 rounded-full" onClick={() => { setSelMode(false); setSel(new Set()); }}>Done</Button>
                </div>
              ) : (
                <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setSelMode(true)}><CheckSquare className="mr-1 h-3.5 w-3.5" />Select</Button>
              )}
            </div>
          ) : null}
          <div className="grid gap-2.5 md:grid-cols-2">
            {filteredDocs.map((d) => {
              const s = docStatus(d);
              const v = currentVersion(d.id);
              return (
                <div key={d.id} className={cn("self-start rounded-[20px] border bg-card shadow-sm transition-all duration-200 hover:shadow-md", expanded === d.id && !selMode && "shadow-md ring-1 ring-primary/25",
                    selMode && sel.has(d.id) && "!border-primary ring-2 ring-primary/30 bg-primary/[0.04]",
                    s === "expired" ? "border-destructive/50 bg-destructive/[0.03]" : s === "expiring" ? "border-warning/50" : "border-border/60")}>
                  <div onClick={() => selMode ? toggleSel(d.id) : setExpanded(expanded === d.id ? null : d.id)} className="flex cursor-pointer gap-3 p-3.5">
                  {selMode && (
                    <div className={cn("mt-3 grid h-5 w-5 shrink-0 place-items-center rounded-md border-2 transition", sel.has(d.id) ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>
                      {sel.has(d.id) && <Check className="h-3.5 w-3.5" />}
                    </div>
                  )}
                  <div className={cn("grid h-11 w-11 shrink-0 place-items-center rounded-[14px]", s === "expired" ? "bg-destructive/10 text-destructive" : s === "expiring" ? "bg-warning/15 text-warning-foreground dark:text-warning" : "bg-muted text-muted-foreground")}>
                    {v?.file_path ? (isImageMime(v.mime, v.file_path) ? <ImageIcon className="h-5 w-5" /> : <FileText className="h-5 w-5" />) : <FileIcon className="h-5 w-5 opacity-50" />}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start gap-1.5">
                      <p className="min-w-0 flex-1 truncate text-sm font-semibold">{d.name}</p>
                      {q.trim() && <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">Document</span>}
                      {d.is_sensitive && <Lock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                      <button onClick={(e) => { e.stopPropagation(); toggleFav(d); }} aria-label="Favorite" className="-mt-0.5"><Star className={cn("h-4 w-4", data.favorites.has(d.id) ? "fill-warning text-warning" : "text-muted-foreground/50")} /></button>
                    </div>
                    <p className="truncate text-[11px] text-muted-foreground">{catName(d.category_id)}{d.doc_number ? <> · <Hash className="inline h-3 w-3" />{d.doc_number}</> : null}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                      <span className="inline-flex items-center gap-1"><CalendarDays className="h-3 w-3" />{fmtDate(d.expiry_date)}</span>
                      <span className={cn("font-semibold", s === "expired" ? "text-destructive" : s === "expiring" ? "text-warning-foreground dark:text-warning" : "")}>{remainingText(d.expiry_date)}</span>
                      {d.shop_id && <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" />{data.shops.find((x) => x.id === d.shop_id)?.name ?? "Shop"}</span>}
                    </div>
                    <div className="mt-1.5"><StatusBadge doc={d} /></div>
                  </div>
                  {!selMode && <div className="flex shrink-0 flex-col items-center">{docMenu(d)}<ChevronDown className={cn("mt-1 h-4 w-4 text-muted-foreground transition-transform duration-200", expanded === d.id && "rotate-180")} /></div>}
                  </div>
                  {expanded === d.id && !selMode && (() => {
                    const rel = data.txns.filter((t) => t.document_id === d.id);
                    const act = data.actions.find((a) => a.document_id === d.id && !a.is_done);
                    const nr = nextReminder(d);
                    return (
                      <div className="space-y-3 border-t border-border/60 px-3.5 pb-3.5 pt-3 text-xs animate-in fade-in-0 slide-in-from-top-1 duration-200">
                        <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
                          <Info label="Issue date">{fmtDate(d.issue_date)}</Info>
                          <Info label="Expiry date">{fmtDate(d.expiry_date)}</Info>
                          <Info label="Shop">{shopName(d.shop_id) ?? "—"}</Info>
                          <Info label="Responsible">{userName(d.responsible_user_id)}</Info>
                          <Info label="Next action">{act ? `${act.action_type}${act.due_date ? ` · ${fmtDate(act.due_date)}` : ""}` : "—"}</Info>
                          <Info label="Next reminder">{nr ? fmtDate(nr) : "—"}</Info>
                          <Info label="Uploaded by">{userName(d.created_by)}</Info>
                          <Info label="Last updated">{fmtDate(d.updated_at)}</Info>
                        </div>
                        {d.tags?.length > 0 && <div className="flex flex-wrap gap-1">{d.tags.map((t) => <span key={t} className="rounded-full bg-muted px-2 py-0.5 text-[10px]">{t}</span>)}</div>}
                        {d.notes && <p className="whitespace-pre-wrap break-words text-muted-foreground">{d.notes}</p>}
                        {can("view_transactions") && rel.length > 0 && (
                          <p className="text-muted-foreground">{rel.length} transaction{rel.length === 1 ? "" : "s"} · {SAR(rel.reduce((x, t) => x + Number(t.amount), 0))}</p>
                        )}
                        <div className="flex flex-wrap gap-1.5">
                          <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setPreviewId(d.id)}><Eye className="mr-1 h-3.5 w-3.5" />Preview</Button>
                          {can("download") && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => downloadVersion(d, v)}><Download className="mr-1 h-3.5 w-3.5" />Download</Button>}
                          {can("share") && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => shareVersion(d, v)}><Share2 className="mr-1 h-3.5 w-3.5" />Share</Button>}
                          {can("edit_documents") && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setDocDlg({ open: true, doc: d })}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>}
                          {can("edit_documents") && <Button size="sm" variant="outline" className="h-8 rounded-full" onClick={() => setRenew({ doc: d, mode: "renew" })}><RefreshCcw className="mr-1 h-3.5 w-3.5" />Renew</Button>}
                        </div>
                        <Button className="h-10 w-full rounded-full" onClick={() => setDetailId(d.id)}>View Full Details</Button>
                      </div>
                    );
                  })()}
                </div>
              );
            })}
          </div>
          </>
        )}
        {q.trim() && can("view_transactions") && tab !== "transactions" && tab !== "attention" && filteredTxns.length > 0 && (
          <div className="mt-4 space-y-2">
            <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Matching transactions</p>
            {filteredTxns.map((t) => txnCard(t, true))}
          </div>
        )}
      </div>

      {selMode && (
        <div className="fixed inset-x-3 z-40 mx-auto flex max-w-md items-center gap-2 rounded-[22px] border border-border/60 bg-card/95 p-2 pl-4 shadow-xl backdrop-blur"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 5.5rem)" }}>
          <p className="flex-1 text-sm font-semibold">{sel.size} Selected</p>
          {can("download") && <Button size="sm" variant="outline" className="h-10 rounded-full" disabled={!sel.size} onClick={downloadSelected}><Download className="mr-1 h-4 w-4" />Download</Button>}
          {can("share") && <Button size="sm" className="h-10 rounded-full" disabled={!sel.size} onClick={() => requestVaultShare(selectedDocs.map((d) => ({ doc: d, version: currentVersion(d.id) })))}><Share2 className="mr-1 h-4 w-4" />Share</Button>}
          <Button size="icon" variant="ghost" className="h-10 w-10 rounded-full" onClick={() => setSel(new Set())} aria-label="Clear"><X className="h-4 w-4" /></Button>
        </div>
      )}
      <VaultShareHost />
      {!selMode && (can("add_documents") || can("add_transactions")) && (
        <button onClick={() => setAddOpen(true)}
          className="fixed right-4 z-30 inline-flex h-14 items-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-lg shadow-primary/30 transition hover:scale-[1.03] active:scale-95 sm:right-8"
          style={{ bottom: "calc(env(safe-area-inset-bottom, 0px) + 5.5rem)" }}>
          <Plus className="h-5 w-5" />Add
        </button>
      )}
      <AddVaultDialog open={addOpen} onOpenChange={setAddOpen} data={data} canDoc={can("add_documents")} canTxn={can("add_transactions")}
        onSavedDoc={(id) => { refresh(); setDetailId(id); }} onSavedTxn={refresh} />

      {/* Dialogs */}
      <DocumentDialog open={docDlg.open} onOpenChange={(o) => setDocDlg((s) => ({ ...s, open: o }))} doc={docDlg.doc} data={data} onSaved={(id) => { refresh(); if (!docDlg.doc) setDetailId(id); }} />
      <TransactionDialog open={txnDlg.open} onOpenChange={(o) => setTxnDlg((s) => ({ ...s, open: o }))} txn={txnDlg.txn} defaultDocId={txnDlg.docId} data={data} onSaved={refresh} />
      <RenewDialog open={!!renew.doc} onOpenChange={(o) => !o && setRenew((s) => ({ ...s, doc: null }))} doc={renew.doc} mode={renew.mode} canAddTxn={can("add_transactions")} onSaved={refresh} />
      <ActionDialog open={!!actDlg.doc} onOpenChange={(o) => !o && setActDlg({ doc: null })} doc={actDlg.doc} action={actDlg.action} data={data} onSaved={refresh} />
      <ManageDialog open={manage} onOpenChange={setManage} data={data} canCats={can("manage_categories")} canFolders={can("manage_folders")} onSaved={refresh} />

      <DocumentDetailSheet doc={detail} data={data} can={can} isAdmin={perm.isAdmin} onClose={() => setDetailId(null)} on={{
        preview: () => detail && setPreviewId(detail.id),
        edit: () => detail && setDocDlg({ open: true, doc: detail }),
        renew: () => detail && setRenew({ doc: detail, mode: "renew" }),
        replace: () => detail && setRenew({ doc: detail, mode: "replace" }),
        addTxn: () => detail && setTxnDlg({ open: true, txn: null, docId: detail.id }),
        addAction: (a) => detail && setActDlg({ doc: detail, action: a ?? null }),
        toggleAction,
        fav: () => detail && toggleFav(detail),
        archive: () => detail && toggleArchive(detail),
        del: () => detail && deleteDoc(detail),
        openTxn: (t) => setTxnView(t),
      }} />

      {preview && (
        <PreviewOverlay doc={preview} version={currentVersion(preview.id)} versions={data.versions.filter((v) => v.document_id === preview.id)}
          onClose={() => setPreviewId(null)} can={can} fav={data.favorites.has(preview.id)} onFav={() => toggleFav(preview)}
          onDetails={() => { setDetailId(preview.id); setPreviewId(null); }} onReplace={() => { setRenew({ doc: preview, mode: "replace" }); setPreviewId(null); }} />
      )}

      <TxnDetail txn={txnView} onClose={() => setTxnView(null)} docName={txnView?.document_id ? docsById.get(txnView.document_id)?.name : undefined}
        catName={txnView ? catName(txnView.category_id) : ""} userName={userName}
        canEdit={can("edit_transactions")}
        onOpenDoc={() => { if (txnView?.document_id) { setDetailId(txnView.document_id); setTxnView(null); } }}
        onEdit={() => { setTxnDlg({ open: true, txn: txnView }); setTxnView(null); }}
        onDelete={() => txnView && deleteTxn(txnView)} />
    </div>
  );
}

function Stat({ id, active, icon: Icon, label, value, tone, onClick }: { id: string; active: string; icon: React.ElementType; label: string; value: number; tone?: "danger" | "warning"; onClick: () => void }) {
  const sel = id === active;
  return (
    <button onClick={onClick} aria-pressed={sel} className={cn("rounded-[20px] border bg-card p-3 text-left shadow-sm transition-all duration-200 hover:shadow-md",
      sel ? "border-primary bg-primary/[0.07] ring-2 ring-primary/30 shadow-md"
        : tone === "danger" && value > 0 ? "border-destructive/40" : tone === "warning" && value > 0 ? "border-warning/50" : "border-border/60")}>
      <div className={cn("mb-2 grid h-8 w-8 place-items-center rounded-[12px] transition-colors",
        sel ? "bg-primary text-primary-foreground"
          : tone === "danger" && value > 0 ? "bg-destructive/10 text-destructive" : tone === "warning" && value > 0 ? "bg-warning/15 text-warning-foreground dark:text-warning" : "bg-muted text-muted-foreground")}>
        <Icon className="h-4 w-4" />
      </div>
      <p className="font-display text-2xl font-bold leading-none">{value}</p>
      <p className={cn("mt-1 text-[11px]", sel ? "font-semibold text-primary" : "text-muted-foreground")}>{label}</p>
    </button>
  );
}
function Empty({ text }: { text: string }) {
  return <div className="rounded-[20px] border border-dashed border-border p-10 text-center text-sm text-muted-foreground">{text}</div>;
}

function TxnDetail({ txn, onClose, docName, catName, userName, canEdit, onOpenDoc, onEdit, onDelete }: {
  txn: VaultTxn | null; onClose: () => void; docName?: string; catName: string; userName: (id: string | null) => string;
  canEdit: boolean; onOpenDoc: () => void; onEdit: () => void; onDelete: () => void;
}) {
  const openReceipt = async () => {
    if (!txn?.receipt_path) return;
    try { window.open(await vaultSignedUrl(txn.receipt_path), "_blank", "noreferrer"); } catch (e) { toast.error(friendlyVaultError(e)); }
  };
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
              <DetailRow icon={FolderCog} label="Category">{catName}</DetailRow>
              {txn.reference && <DetailRow icon={Hash} label="Reference">{txn.reference}</DetailRow>}
              {docName && <DetailRow icon={FileText} label="Document" tone="info"><button className="text-primary underline-offset-2 hover:underline" onClick={onOpenDoc}>{docName}</button></DetailRow>}
              <DetailRow icon={User2} label="Entered by">{userName(txn.created_by)}</DetailRow>
              {txn.notes && <DetailRow icon={FileText} label="Notes" multiline>{txn.notes}</DetailRow>}
            </DetailSection>
            {txn.receipt_path && <Button variant="outline" className="h-12 w-full rounded-[18px]" onClick={openReceipt}><Eye className="mr-2 h-4 w-4" />View receipt</Button>}
          </ModalBody>
          <ModalActions>
            {canEdit ? <>
              <Button variant="outline" onClick={onEdit}><Pencil className="mr-1.5 h-4 w-4" />Edit</Button>
              <Button variant="destructive" onClick={onDelete}><Trash2 className="mr-1.5 h-4 w-4" />Delete</Button>
            </> : <Button variant="outline" onClick={onClose}>Close</Button>}
          </ModalActions>
        </>}
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="min-w-0"><p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p><p className="truncate font-medium">{children}</p></div>;
}
