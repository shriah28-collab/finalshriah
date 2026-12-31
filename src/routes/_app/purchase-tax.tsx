import { companyMatches } from "@/lib/company-directory";
import { createFileRoute } from "@tanstack/react-router";
import { handleEntryRuleError, useEntryRules } from "@/lib/entry-rules";
import { FullscreenViewer } from "@/components/fullscreen-viewer";
import { useConfirm } from "@/hooks/use-confirm";
import { prepareUpload } from "@/lib/compress-upload";
import { useEffect, useMemo, useRef, useState, type ReactNode, lazy, Suspense } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowDownCircle, BookOpen, Building2, Camera, Check, CheckCircle2, ChevronDown, ClipboardCheck, ClipboardList, Download, FileImage, FileSpreadsheet, ImageIcon, Loader2, Lock, LockOpen, MoreVertical, PackagePlus, Pencil, Percent, Plus, Receipt, Save, Search, CalendarDays, Share2, ShieldAlert, ShieldCheck, SlidersHorizontal, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { FeatureHint } from "@/components/feature-hint";
import { TutorialButton } from "@/components/tutorial-button";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { useUserAccess } from "@/hooks/use-user-access";
import { useAuth } from "@/hooks/use-auth";
import { useCompanies } from "@/lib/purchase-tax/suppliers";
import { CompaniesPanel } from "@/components/purchase-tax/suppliers-panel";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { SupplierFormDialog, type SupplierPrefill } from "@/components/purchase-tax/supplier-form";
const SupplierImportDialog = lazy(() => import("@/components/purchase-tax/supplier-import").then((m) => ({ default: m.SupplierImportDialog })));
import { PickSelect } from "@/components/purchase-tax/pick-select";
import { QuickDates, fmtShort } from "@/components/purchase-tax/quick-dates";
import { ReasonDialog } from "@/components/purchase-tax/reason-dialog";
import { buildTaxPdf as buildPmPdf, safeName, statementImages, type PdfInput } from "@/lib/purchase-tax/statement-export";
import { formatSAR, parseSAR, riyadhToday, formatPmTime } from "@/lib/purchase-tax/money";
import { computeVat, type TaxEntry } from "@/lib/purchase-tax/summary";
import { parsePayment, paymentBreakdown, paymentsForEntry, paymentSummary } from "@/lib/purchase-tax/payments";
import { AttachmentPicker, SavedAttachments, uploadAttachments, validateImage, type PendingImage } from "@/components/purchase-tax/invoice-attachments";
import { memoSummary, scanWarnings, type MemoScanResult } from "@/components/memo-scan-button";
import { AiScanButton } from "@/components/ai-camera-scan";
import { hasPtHandoff, takePtHandoff } from "@/lib/pt-handoff";
import { vatKind } from "@/lib/invoice-checks";
import { QrReaderButton } from "@/components/qr-live-reader";
import { TaxLedgerTab } from "@/components/purchase-tax/tax-ledger";

export const Route = createFileRoute("/_app/purchase-tax")({
  head: () => ({
    meta: [
      { title: "Purchase Tax Management" },
      { name: "description", content: "Purchases with Saudi VAT details, input VAT verification and separate shop cash." },
      { property: "og:title", content: "Purchase Tax Management" },
      { property: "og:description", content: "Track purchase input VAT, verification and shop cash separately." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PurchaseTaxPage,
});

const sb = supabase as any;
type Tab = "daily" | "verification" | "companies" | "ledger";
const TABS: { key: Tab; label: string; icon: any }[] = [
  { key: "daily", label: "Daily Entries", icon: ClipboardList },
  { key: "verification", label: "Verification", icon: ClipboardCheck },
  { key: "companies", label: "Companies", icon: Building2 },
  { key: "ledger", label: "Tax Ledger", icon: BookOpen },
];
const err = (e: any) => { if (handleEntryRuleError(e)) return; toast.error(String(e?.message ?? e).replace(/^.*?:\s*(?=[A-Z])/, "")); };
const TREAT: Record<string, string> = { standard: "Standard", zero: "Zero-rated", exempt: "Exempt", out_of_scope: "Out of scope" };
const CLASS: Record<string, string> = { domestic: "Domestic", import: "Import", reverse_charge: "Reverse charge" };
const PAY_TONE: Record<string, string> = { cash: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", bank: "bg-sky-500/10 text-sky-700 dark:text-sky-400", due: "bg-amber-500/15 text-amber-700 dark:text-amber-400", partial: "bg-violet-500/10 text-violet-700 dark:text-violet-400" };
const KIND_META = {
  cash_in: { label: "Cash Received", icon: ArrowDownCircle, tone: "text-emerald-600 bg-emerald-500/10" },
  purchase: { label: "Purchase", icon: PackagePlus, tone: "text-orange-600 bg-orange-500/10" },
} as const;
const pct = (bp?: number) => `${((bp ?? 0) / 100).toFixed((bp ?? 0) % 100 ? 2 : 0)}%`;

function PurchaseTaxPage() {
  const access = useUserAccess();
  const [tab, setTab] = useState<Tab>("daily");
  // Admin-only module: its own shop list, independent of Purchaser Management permissions.
  const { data: shops = [] } = useQuery<{ id: string; name: string }[]>({
    queryKey: ["pt", "shops"], enabled: access.has("purchase_tax.view"), staleTime: 60_000,
    queryFn: async () => { const { data, error } = await sb.rpc("pt_list_shops"); if (error) throw error; return data ?? []; },
  });
  const [shop, setShop] = useState("");
  const [date, setDate] = useState(riyadhToday());
  const shopId = shop || shops[0]?.id || "";
  const { rules: erRules } = useEntryRules();
  const visibleTabs = TABS.filter((t) => t.key === "ledger" ? erRules.modules.purchase_tax.can_report : t.key === "daily" ? true : t.key === "verification" ? access.has("purchase_tax.verify.view") : (access.isAdmin || erRules.modules.purchase_tax.sup_view === true));
  const shopName = shops.find((s) => s.id === shopId)?.name ?? "";

  if (!access.loading && !access.has("purchase_tax.view")) return (
    <div className="mx-auto max-w-md p-8 text-center">
      <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
      <h2 className="font-display text-xl font-semibold">Access Restricted</h2>
      <p className="mt-1 text-sm text-muted-foreground">You do not have access to Purchase Tax Management.</p>
    </div>
  );

  return (
    <div className="mx-auto w-full max-w-5xl space-y-2.5 pb-8 sm:px-2">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><Receipt className="h-[18px] w-[18px]" /></div>
          <h1 className="truncate font-display text-lg font-semibold tracking-tight sm:text-xl">Purchase Tax Management</h1><FeatureHint id="pt.page" />
        </div>
        <div className="flex items-center gap-1.5">
          <TutorialButton id="purchase_tax" />
          <FeatureHint id="pt.shop" />
          {shops.length > 0 ? (
            <PickSelect aria-label="Shop" value={shopId} onChange={(e) => setShop(e.target.value)} className="h-8 max-w-[9.5rem] truncate rounded-full border border-border bg-card px-2.5 text-xs font-semibold">
              {shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </PickSelect>
          ) : <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">No Shop Access</span>}
        </div>
      </div>
      <div className="flex min-w-0 gap-1.5 overflow-x-auto">
        {visibleTabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition", tab === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}>
            <t.icon className="h-3.5 w-3.5" />{t.label}<FeatureHint id={`pt.tab.${t.key}`} />
          </button>
        ))}
      </div>
      {tab === "daily" && shopId && <DailyTab shopId={shopId} shopName={shopName} date={date} onDate={setDate} />}
      {tab === "verification" && shopId && access.has("purchase_tax.verify.view") && <VerificationTab shopId={shopId} shopName={shopName} date={date} onDate={setDate} />}
      {tab === "companies" && (access.isAdmin || erRules.modules.purchase_tax.sup_view === true) && <CompaniesTab />}
      {tab === "ledger" && <TaxLedgerTab shops={shops} />}
    </div>
  );
}

function useEntries(shopId: string, date: string) {
  return useQuery<TaxEntry[]>({
    queryKey: ["pt", "entries", shopId, date], staleTime: 0,
    queryFn: async () => {
      const { data, error } = await sb.from("pt_entries").select("*, purchaser_companies(name)").eq("shop_id", shopId).eq("entry_date", date).eq("is_deleted", false).order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

type PtBalance = { received: number; cash_purchases: number; bank_purchases: number; due_purchases: number; purchases: number; vat: number; pending: number; verified: number; rejected: number; cash_remaining: number; ledger_id: string | null; ledger_status: string | null; lock_count: number; closings: number };

function usePtBalance(shopId: string, date: string) {
  return useQuery<PtBalance>({
    queryKey: ["pt", "balance", shopId, date], enabled: !!shopId && !!date, refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("pt_balance", { _shop: shopId, _date: date });
      if (error) throw error;
      const n = (k: string) => Number(data?.[k] ?? 0);
      return {
        received: n("received"), cash_purchases: n("cash_purchases"), bank_purchases: n("bank_purchases"), due_purchases: n("due_purchases"),
        purchases: n("purchases"), vat: n("vat"), pending: n("pending"), verified: n("verified"), rejected: n("rejected"),
        cash_remaining: n("cash_remaining"), ledger_id: data?.ledger_id ?? null, ledger_status: data?.ledger_status ?? null,
        lock_count: n("lock_count"), closings: n("closings"),
      };
    },
  });
}

function usePtClosings(ledgerId?: string | null) {
  return useQuery<any[]>({
    queryKey: ["pt", "closings", ledgerId], enabled: !!ledgerId,
    queryFn: async () => {
      const { data, error } = await sb.from("pt_ledger_closings").select("*").eq("ledger_id", ledgerId).order("version", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
}

/** Same six-row Financial Summary layout as Purchaser Management, fed by the authoritative pt_balance. */
function TaxSummaryCard({ bal, date }: { bal?: PtBalance; date: string }) {
  const loaded = !!bal;
  const showCash = useEntryRules().rules.modules.purchase_tax.can_cash_in !== false;
  const v = (n: number) => (loaded ? formatSAR(n) : "…");
  const rows: [string, string, string, boolean?][] = [
    ...(showCash ? [["Total Cash Received", v(bal?.received ?? 0), "pt.s.received"] as [string, string, string]] : []),
    ["Cash Purchase", v(bal?.cash_purchases ?? 0), "pt.s.cashp"],
    ["Bank Purchase", v(bal?.bank_purchases ?? 0), "pt.s.bankp"],
    ["Due Purchase", v(bal?.due_purchases ?? 0), "pt.s.duep"],
    ["Total Purchase", v(bal?.purchases ?? 0), "pt.s.total", true],
  ];
  const neg = (bal?.cash_remaining ?? 0) < 0;
  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card">
      <p className="px-3 pt-1.5 text-[11px] font-semibold uppercase text-muted-foreground">{date === riyadhToday() ? "Today's" : "Day's"} Financial Summary<FeatureHint id="pt.page" /></p>
      <div className="divide-y divide-border/40 px-3">
        {rows.map(([l, val, h, strong]) => (
          <div key={l} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5 text-xs">
            <span className="flex min-w-0 items-center gap-1 text-muted-foreground">{l}<FeatureHint id={h} /></span>
            <span className={cn("shrink-0 tabular-nums", strong ? "font-bold text-foreground" : "font-semibold")}>{val}</span>
          </div>
        ))}
      </div>
      {showCash && <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5", neg ? "bg-destructive/10" : "bg-primary/10")}>
        <span className="flex items-center gap-1 text-xs font-semibold">Cash Remaining<FeatureHint id="pt.s.cash" /></span>
        <span className="text-right">
          <span className={cn("block text-lg font-bold leading-tight tabular-nums", neg ? "text-destructive" : "text-primary")}>{v(bal?.cash_remaining ?? 0)}</span>
          <span className="text-[10px] text-muted-foreground">of {formatSAR(bal?.received ?? 0)} received</span>
        </span>
      </div>}
    </section>
  );
}

type PtFilters = { sub: "all" | "purchase" | "cash_in"; pay: string; status: string; sort: string };
const SORTS = [["new", "Newest first"], ["old", "Oldest first"], ["high", "Highest amount"], ["low", "Lowest amount"]] as const;

function DailyTab({ shopId, shopName, date, onDate }: { shopId: string; shopName: string; date: string; onDate: (d: string) => void }) {
  const access = useUserAccess();
  const { data, isLoading, error, refetch } = useEntries(shopId, date);
  const { data: bal } = usePtBalance(shopId, date);
  const locked = bal?.ledger_status === "locked";
  const [q, setQ] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  const [edit, setEdit] = useState<TaxEntry | null>(null);
  // Came from Price Compare → Import from Invoice → "Add to Purchase Tax": open New Entry at once.
  useEffect(() => { if (hasPtHandoff() && !locked) setNewOpen(true); }, [locked]);
  const defaults: PtFilters = { sub: "all", pay: "", status: "", sort: "new" };
  const [f, setF] = useState<PtFilters>(defaults);
  const share = usePtShare();
  const cashOn = useEntryRules().rules.modules.purchase_tax.can_cash_in !== false;

  const entries = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (data ?? [])
      .filter((e) => f.sub === "all" || e.entry_type === f.sub)
      .filter((e) => !f.pay || (f.pay === "cash" ? paymentsForEntry(e).cash > 0 : f.pay === "bank" ? paymentsForEntry(e).bank > 0 : paymentsForEntry(e).outstanding > 0))
      .filter((e) => !f.status || e.status === f.status)
      .filter((e) => !term || [e.purchaser_companies?.name, e.invoice_no, e.supplier_vat_no, e.notes].filter(Boolean).join(" ").toLowerCase().includes(term))
      .sort((a, b) => f.sort === "old" ? a.created_at.localeCompare(b.created_at) : f.sort === "high" ? b.gross_halalas - a.gross_halalas : f.sort === "low" ? a.gross_halalas - b.gross_halalas : b.created_at.localeCompare(a.created_at));
  }, [data, q, f]);
  const activeCount = [f.sub !== "all", !!f.pay, !!f.status, f.sort !== "new"].filter(Boolean).length;

  const openShare = () => {
    if (!entries.length) { toast.message("No transactions found for the selected filters."); return; }
    const paySum = (t: "cash" | "bank" | "due") => entries.filter((e) => e.entry_type === "purchase" && e.status !== "rejected").reduce((a, e) => a + paymentsForEntry(e)[t], 0);
    const inSum = entries.filter((e) => e.entry_type === "cash_in" && e.status !== "rejected").reduce((a, e) => a + Number(e.gross_halalas), 0);
    const filters = [f.sub !== "all" ? `Type: ${f.sub === "purchase" ? "Purchases" : "Cash Received"}` : "", f.pay ? `Payment: ${f.pay.toUpperCase()}` : "", f.status ? `Status: ${f.status}` : "", q ? `Search: "${q}"` : "", `Sort: ${SORTS.find((x) => x[0] === f.sort)?.[1]}`].filter(Boolean) as string[];
    const base = `PT_Daily_${safeName(shopName || "Shop")}_${date}`;
    const inp: PdfInput = {
      title: "Purchase Tax Daily Statement", subtitle: `Business date ${date} · Shop: ${shopName}`, filters,
      summary: [["Entries", String(entries.length)], ...(cashOn ? [["Cash Received", formatSAR(inSum)] as [string, string]] : []), ["Cash Purchase", formatSAR(paySum("cash"))], ["Bank Purchase", formatSAR(paySum("bank"))], ["Due Purchase", formatSAR(paySum("due"))], ["Total Purchase", formatSAR(paySum("cash") + paySum("bank") + paySum("due"))]],
      head: ["Time", "Type", "Company / Source", "Payment", "VAT", "Amount", "Status"], rightCols: [4, 5],
      body: entries.map((e) => [formatPmTime(e.created_at), KIND_META[e.entry_type].label, e.entry_type === "purchase" ? e.purchaser_companies?.name ?? "—" : "Cash Received", e.entry_type === "purchase" ? paymentSummary(e) : "—", e.entry_type === "purchase" ? formatSAR(e.vat_halalas) : "—", formatSAR(e.gross_halalas), e.status]),
      fileName: `${base}.pdf`,
    };
    share.start({ inp, base });
  };

  const shareEntry = (e: TaxEntry) => {
    const base = `PT_Entry_${e.id.slice(0, 8).toUpperCase()}`;
    const inp: PdfInput = {
      title: `Purchase Tax Entry — ${KIND_META[e.entry_type].label}`, subtitle: `Business date ${e.entry_date ?? date} · Shop: ${shopName}`, filters: [],
      summary: [
        ["Type", KIND_META[e.entry_type].label],
        ...(e.entry_type === "purchase" ? [["Company", e.purchaser_companies?.name ?? "—"] as [string, string], ["Payment", paymentSummary(e)] as [string, string], ["VAT", formatSAR(e.vat_halalas)] as [string, string]] : []),
        ["Amount", formatSAR(e.gross_halalas)], ["Status", e.status],
      ],
      head: ["Field", "Value"], rightCols: [],
      body: [
        ["Time", formatPmTime(e.created_at)],
        ...(e.entry_type === "purchase" ? [["Company", e.purchaser_companies?.name ?? "—"], ["Invoice", e.invoice_no || "—"], ["Company VAT", e.supplier_vat_no || "—"], ["Before tax", formatSAR(e.net_halalas)], ["VAT", formatSAR(e.vat_halalas)], ["Cash Paid", formatSAR(paymentsForEntry(e).cash)], ["Bank Paid", formatSAR(paymentsForEntry(e).bank)], ["Original Due", formatSAR(paymentsForEntry(e).due)], ["Outstanding Due", formatSAR(paymentsForEntry(e).outstanding)]] : []),
        ["Amount", formatSAR(e.gross_halalas)], ["Status", e.status], ...(e.notes ? [["Note", e.notes]] : []),
      ],
      fileName: `${base}.pdf`,
    };
    share.start({ inp, base });
  };

  return (
    <div className="space-y-2 pb-24">
      <TaxSummaryCard bal={bal} date={date} />
      {locked && <p className="flex items-center justify-center gap-1 rounded-full bg-muted px-3 py-1 text-center text-[11px] font-semibold text-muted-foreground"><Lock className="h-3 w-3" />This day is closed and locked<FeatureHint id="pt.entry.lock" /></p>}
      <QuickDates date={date} onPick={onDate} />

      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search entries" className="h-9 rounded-xl pl-8 pr-7 text-sm" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pt.d.search" /></span>
        </div>
        <Button variant="outline" size="icon" onClick={() => setFilterOpen(true)} aria-label="Filters" className="relative h-9 w-9 shrink-0 rounded-lg">
          <SlidersHorizontal className="h-4 w-4" /><FeatureHint id="pt.d.filters" className="absolute -right-1 -top-1 bg-background after:inset-0" />
          {activeCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{activeCount}</span>}
        </Button>
        <Button onClick={openShare} disabled={isLoading || share.sharing} aria-label="Share" title="Share filtered entries" className="h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold"><Share2 className="h-4 w-4" /><span>{share.sharing ? "…" : "Share"}</span><FeatureHint id="pt.d.share" /></Button>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <p className="flex items-center gap-1 text-[13px] font-semibold">Recent Entries<FeatureHint id="pt.daily" /></p>
        <span className="truncate text-[11px] text-muted-foreground">{date === riyadhToday() ? "Today" : fmtShort(date)}{entries.length ? ` · ${entries.length}` : ""}</span>
      </div>

      {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />)}</div>
        : error ? <div className="rounded-2xl border border-destructive/40 p-4 text-center text-sm text-destructive">Could not load entries. <button className="underline" onClick={() => refetch()}>Retry</button></div>
        : !entries.length ? <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No entries {q ? "match your search" : `for ${date}`}.</div>
        : <div className="space-y-1.5">{entries.map((e) => <PtEntryCard key={e.id} e={e} locked={locked} onEdit={access.has("purchase_tax.entry.edit") ? (x) => { setEdit(x); setNewOpen(true); } : undefined} onShare={shareEntry} />)}</div>}

      <DailyClosingCard bal={bal} date={date} shopName={shopName} />

      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} value={f} defaults={defaults} onApply={setF} cashOn={cashOn} />
      <NewEntrySheet open={newOpen} onClose={() => { setNewOpen(false); setEdit(null); }} shopId={shopId} date={date} locked={locked} edit={edit} onSaved={onDate} />
      {share.dialogs}

      {access.has("purchase_tax.entry.create") && <Button onClick={() => locked ? toast.message("This day is closed and locked. Reopen it from Daily Closing to add entries.") : setNewOpen(true)} aria-label="New entry" size="icon" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-30 h-12 w-12 rounded-full shadow-lg md:bottom-6 md:right-6"><Plus className="h-6 w-6" /><span className="absolute right-0 top-0"><FeatureHint id="pt.new" /></span></Button>}
    </div>
  );
}

/** Daily Closing — same rules as Purchaser Management: close only when nothing is pending/rejected; remaining cash is recorded, never carried forward. */
function DailyClosingCard({ bal, date, shopName }: { bal?: PtBalance; date: string; shopName: string }) {
  const qc = useQueryClient();
  const [reason, setReason] = useState<any>(null);
  const access = useUserAccess();
  const { data: closings = [] } = usePtClosings(bal?.ledger_id);
  // Users whose entries need no verification close their own day (the database enforces the same rule).
  const noVerify = useEntryRules().rules.modules.purchase_tax.needs_verify === false;
  const canClose = access.has("purchase_tax.close.close") || (noVerify && !access.isAdmin && access.has("purchase_tax.entry.create"));
  const { data: pendingReopen } = useQuery<{ id: string; reason: string | null } | null>({
    queryKey: ["pt-reopen-req", bal?.ledger_id], enabled: !!bal?.ledger_id && bal?.ledger_status === "locked" && !access.isAdmin, refetchInterval: 20000,
    queryFn: async () => { const { data } = await sb.from("entry_approvals").select("id,reason").eq("entry_id", bal!.ledger_id).eq("action", "reopen").eq("status", "pending").maybeSingle(); return (data as any) ?? null; },
  });
  if (!bal?.ledger_id) return null;
  const locked = bal.ledger_status === "locked";
  const ready = bal.pending === 0 && bal.rejected === 0;
  const call = (fn: string, args: any) => sb.rpc(fn, args).then(({ error }: any) => { if (error) throw error; qc.invalidateQueries({ queryKey: ["pt"] }); });
  return (
    <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-sm font-semibold">Daily Closing<FeatureHint id="pt.close" /></p>
        <span className={cn("flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold", locked ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400" : ready ? "bg-primary/10 text-primary" : "bg-amber-500/10 text-amber-700 dark:text-amber-400")}>
          {locked && <Lock className="h-3 w-3" />}{locked ? "Verified & Locked" : ready ? "Ready to Close" : "Open"}<FeatureHint id="pt.close.status" />
        </span>
      </div>
      <p className="text-[11px] text-muted-foreground">{bal.verified} verified · {bal.pending} pending · {bal.rejected} rejected</p>
      {!locked && !ready && <p className="rounded-xl bg-amber-500/10 px-3 py-1.5 text-[11px] text-amber-700 dark:text-amber-400">Verify every purchase and resolve rejected entries before closing this day.</p>}
      {!locked && canClose && (
        <Button className="w-full rounded-xl" disabled={!ready}
          onClick={() => setReason({ title: "Close & Lock this day?", desc: `${shopName} · ${date} — after closing, entries of this day cannot be changed until an Admin reopens it.`, label: "Note (optional)", required: false, action: "Close & Lock", ok: "Day closed and locked", fn: (n: string) => call("pt_close_day", { _ledger: bal.ledger_id, _note: n }) })}>
          <Lock className="mr-1 h-4 w-4" />Close & Lock Day<FeatureHint id="pt.close.action" />
        </Button>
      )}
      {locked && access.isAdmin && (
        <Button variant="outline" className="w-full rounded-xl"
          onClick={() => setReason({ title: "Reopen this day?", desc: `${shopName} · ${date} — the day becomes editable again. All closings stay in history.`, label: "Reason (required)", required: true, action: "Reopen Day", ok: "Day reopened", fn: (r: string) => call("pt_reopen_day", { _ledger: bal.ledger_id, _reason: r }) })}>
          Reopen Day<FeatureHint id="pt.close.reopen" />
        </Button>
      )}
      {locked && !access.isAdmin && (pendingReopen ? (
        <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-[11px] text-amber-700 dark:text-amber-400">Reopen request sent — waiting for the Admin. <span className="font-semibold">Reason:</span> {pendingReopen.reason}</p>
      ) : (
        <Button variant="outline" className="w-full rounded-xl"
          onClick={() => setReason({ title: "Request to reopen this day", desc: `${shopName} · ${date} — the Admin will get your request with the reason. When approved, the day opens again.`, label: "Reason (required)", required: true, action: "Send Request", ok: "Request sent to the Admin", fn: async (r: string) => { await call("pt_request_reopen", { _ledger: bal.ledger_id, _reason: r }); qc.invalidateQueries({ queryKey: ["pt-reopen-req"] }); } })}>
          <LockOpen className="mr-1 h-4 w-4" />Request to Reopen
        </Button>
      ))}
      {closings.length > 0 && (
        <div className="space-y-1 border-t border-border/50 pt-2">
          <p className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">Closing History<FeatureHint id="pt.close.history" /></p>
          {closings.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2 rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px]">
              <span className="font-semibold">Version {c.version}{c.note ? ` · ${c.note}` : ""}</span>
              <span className="shrink-0 text-muted-foreground">{formatPmTime(c.closed_at)}</span>
            </div>
          ))}
        </div>
      )}
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </section>
  );
}

const AUDIT_FIELDS: Record<string, string> = {
  entry_date: "Business date", invoice_no: "Tax invoice", invoice_date: "Invoice date", supplier_vat_no: "Company VAT No.", amount_mode: "Calculation",
  vat_treatment: "Treatment", classification: "Classification", recoverable: "Recoverable", vat_rate_bp: "VAT rate", entered_halalas: "Entered amount",
  net_halalas: "Before tax", vat_halalas: "VAT amount", gross_halalas: "After tax", payment_type: "Payment type", cash_paid_halalas: "Cash paid",
  bank_paid_halalas: "Bank paid", outstanding_due_halalas: "Outstanding due", bank_payment_method: "Bank method", bank_account: "Bank account",
  bank_reference: "Bank reference", notes: "Note", status: "Status", company_id: "Company", is_deleted: "Deleted", void_reason: "Delete reason",
};
const AUDIT_MONEY = new Set(["entered_halalas", "net_halalas", "vat_halalas", "gross_halalas", "cash_paid_halalas", "bank_paid_halalas", "outstanding_due_halalas"]);
/** Old → new values of the fields that really changed in one audit row. */
function auditDiff(o: any, n: any): { k: string; label: string; from: string; to: string }[] {
  if (!o || !n) return [];
  const show = (k: string, v: any) => v === null || v === undefined || v === "" ? "—" : AUDIT_MONEY.has(k) ? formatSAR(Number(v)) : k === "vat_rate_bp" ? pct(Number(v)) : typeof v === "boolean" ? (v ? "Yes" : "No") : String(v);
  return Object.keys(AUDIT_FIELDS).filter((k) => JSON.stringify(o[k] ?? null) !== JSON.stringify(n[k] ?? null)).map((k) => ({ k, label: AUDIT_FIELDS[k], from: show(k, o[k]), to: show(k, n[k]) }));
}

/** Entry card + details dialog — same layout as Purchaser Management's EntryCard, with Edit / Delete / Share / Audit. Optional lead (bulk-select checkbox) and extra (verification action row). */
function PtEntryCard({ e, locked, onEdit, onShare, onVerify, onReject, lead, extra }: { e: TaxEntry; locked?: boolean; onEdit?: (e: TaxEntry) => void; onShare?: (e: TaxEntry) => void; onVerify?: (e: TaxEntry) => void; onReject?: (e: TaxEntry) => void; lead?: ReactNode; extra?: ReactNode }) {
  const qc = useQueryClient();
  const access = useUserAccess();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<any>(null);
  const profMap = useProfileMap();
  const { data: audit = [] } = useQuery<any[]>({
    queryKey: ["pt", "audit", e.id], enabled: open,
    queryFn: async () => {
      const { data, error } = await sb.from("pt_audit").select("*").eq("entry_id", e.id).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
  const M = KIND_META[e.entry_type];
  const statusTone = e.status === "verified" ? "bg-emerald-500/10 text-emerald-700" : e.status === "rejected" ? "bg-muted text-muted-foreground line-through" : "bg-amber-500/10 text-amber-700";
  const title = e.entry_type === "cash_in" ? "Cash Received" : e.purchaser_companies?.name ?? "Purchase";
  const { user: ptUser } = useAuth();
  const noVerify = useEntryRules().rules.modules.purchase_tax.needs_verify === false;
  // "Cash Received entry" OFF = no cash in hand here, so a purchase is not shown as money going out.
  const cashOn = useEntryRules().rules.modules.purchase_tax.can_cash_in !== false;
  // Users whose entries need no verification stay free to fix their own entries.
  const canChange = !locked && (e.status === "pending" || (e.status === "verified" && noVerify && !access.isAdmin && (e as any).created_by === ptUser?.id));
  const del = (r: string) => sb.from("pt_entries").update({ is_deleted: true, void_reason: r }).eq("id", e.id)
    .then(({ error }: any) => { if (error) throw error; setOpen(false); qc.invalidateQueries({ queryKey: ["pt"] }); });
  const AUDIT_LABEL: Record<string, string> = { create: "Created", update: "Updated", delete: "Deleted (voided)" };
  const dl: [string, ReactNode, string?][] = [
    ["Business date", e.entry_date ?? "—", "pt.date"],
    ["Created at", formatPmTime(e.created_at)],
    ...((e as any).created_by ? [["Created by", displayProfile(profMap[(e as any).created_by])] as [string, ReactNode]] : []),
    ["Status", <span className="capitalize">{e.status}</span>, "pt.entry.status"],
    ...(e.entry_type === "purchase" ? ([
      ["Company", e.purchaser_companies?.name ?? "—"],
      ["Payment Status", paymentsForEntry(e).status, "pt.f.pay"],
      ["Cash Paid", formatSAR(paymentsForEntry(e).cash), "pt.f.cashpaid"],
      ["Bank Paid", formatSAR(paymentsForEntry(e).bank), "pt.f.bankpaid"],
      ["Original Due", formatSAR(e.original_due_halalas ?? paymentsForEntry(e).due), "pt.f.remainingdue"],
      ["Outstanding Due", formatSAR(paymentsForEntry(e).outstanding), "pt.f.remainingdue"],
      ...(e.bank_payment_method ? [["Bank Payment Method", e.bank_payment_method]] : []),
      ...(e.bank_account ? [["Bank Account", e.bank_account]] : []),
      ...(e.bank_reference ? [["Transaction Reference", e.bank_reference]] : []),
      ["Company VAT No.", e.supplier_vat_no || "—", "pt.f.vatno"],
      ["Tax invoice", e.invoice_no || "—", "pt.f.invoice"],
      ["Invoice date", e.invoice_date || "—", "pt.f.invdate"],
      ["Treatment", TREAT[e.vat_treatment], "pt.f.treat"],
      ["Classification", CLASS[e.classification], "pt.f.class"],
      ["Calculation", e.amount_mode === "inclusive" ? "Inclusive" : "Exclusive", "pt.f.mode"],
      ["VAT rate", e.vat_treatment === "standard" ? pct(e.vat_rate_bp) : "0%", "pt.f.rate"],
      ["Before tax", formatSAR(e.net_halalas), "pt.f.before"],
      ["VAT amount", formatSAR(e.vat_halalas), "pt.f.vatamt"],
      ["After tax", formatSAR(e.gross_halalas), "pt.f.after"],
      ["Recoverable", e.recoverable ? "Yes" : "No", "pt.f.rec"],
      ["Attachments", <SavedAttachments entryId={e.id} />],
    ] as [string, ReactNode, string?][]) : []),
    ...(e.notes ? [["Note", e.notes] as [string, ReactNode, string?]] : []),
  ];
  return (
    <div className="rounded-xl border border-border/60 bg-card">
      <div className="flex items-center gap-1.5">
        {lead && <span className="pl-2.5">{lead}</span>}
        <Button variant="ghost" className="grid h-auto w-full min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2.5 py-2 text-left active:bg-muted/50" onClick={() => setOpen(true)}>
          <span className="min-w-0">
            <span className="block truncate text-sm font-semibold leading-tight sm:text-base">{title}<FeatureHint id={e.entry_type === "cash_in" ? "pt.entry.cash_in" : "pt.entry.purchase"} /></span>
            <span className="mt-0.5 block min-w-0 truncate text-xs font-normal text-muted-foreground">{formatPmTime(e.created_at)}{e.entry_type === "purchase" && <> · {e.payment_type?.toUpperCase()} · {TREAT[e.vat_treatment]}{e.invoice_no ? ` · Inv ${e.invoice_no}` : ""}{!e.recoverable && e.vat_halalas > 0 ? " · Non-recoverable" : ""}</>}</span>
          </span>
          <span className="shrink-0 text-right">
            <span className={cn("block whitespace-nowrap text-base font-bold leading-tight tabular-nums sm:text-lg", e.entry_type === "cash_in" ? "text-success" : "text-foreground", e.status === "rejected" && "line-through opacity-60")}>{e.entry_type === "cash_in" ? "+ " : cashOn ? "− " : ""}{formatSAR(e.gross_halalas)}</span>
            <span className={cn("mt-0.5 inline-block rounded-full px-1.5 py-px text-[9px] font-bold uppercase", M.tone)}>{e.entry_type === "cash_in" ? "Received" : "Purchase"}</span>
          </span>
        </Button>
      </div>
      {extra}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border/60 p-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-base"><span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", M.tone)}><M.icon className="h-4 w-4" /></span><span className="min-w-0 truncate">{M.label}</span></DialogTitle>
            <p className="pt-1 text-2xl font-bold tabular-nums">{formatSAR(e.gross_halalas)}</p>
            <div className="flex flex-wrap gap-1 pt-1">
              {e.entry_type === "purchase" && e.payment_type && <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", PAY_TONE[e.payment_type])}>{e.payment_type}</span>}
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold capitalize", statusTone)}>{e.status}<FeatureHint id="pt.entry.status" /></span>
              {e.entry_type === "purchase" && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">{TREAT[e.vat_treatment]}</span>}
              {locked && <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold"><Lock className="h-3 w-3" />Day locked<FeatureHint id="pt.entry.lock" /></span>}
            </div>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
              {dl.map(([k, val, h], i) => (
                <div key={i} className="contents"><dt className="flex items-center gap-1 text-muted-foreground">{k}{h && <FeatureHint id={h} />}</dt><dd className="text-right font-medium tabular-nums">{val}</dd></div>
              ))}
            </dl>
            {(onEdit || onShare || canChange) && (
              <div className="flex flex-wrap gap-2">
                {onEdit && <Button size="sm" variant="outline" className="rounded-lg" disabled={!canChange} title={canChange ? "Edit this entry" : locked ? "Day is locked" : "Verified entries cannot be edited"} onClick={() => { setOpen(false); onEdit(e); }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit<FeatureHint id="pt.entry.edit" /></Button>}
                {canChange && access.has("purchase_tax.entry.delete") && <Button size="sm" variant="outline" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Delete this entry?", desc: `${M.label} · ${formatSAR(e.gross_halalas)} — it is removed from all totals and kept in the audit history.`, label: "Reason (required)", required: true, action: "Delete entry", ok: "Entry deleted", fn: del })}><Trash2 className="mr-1 h-3.5 w-3.5" />Delete<FeatureHint id="pt.entry.delete" /></Button>}
                {onShare && <Button size="sm" variant="outline" className="rounded-lg" onClick={() => { setOpen(false); onShare(e); }}><Share2 className="mr-1 h-3.5 w-3.5" />Share<FeatureHint id="pt.entry.share" /></Button>}
              </div>
            )}
            {audit.length > 0 && (
              <div className="space-y-1 border-t border-border/50 pt-2">
                <p className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground">Audit History<FeatureHint id="pt.entry.audit" /></p>
                {audit.map((a) => {
                  const diffs = a.action === "update" ? auditDiff(a.old_data, a.new_data) : [];
                  return (
                    <div key={a.id} className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-[11px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{AUDIT_LABEL[a.action] ?? a.action}{a.actor ? <span className="font-normal text-muted-foreground"> · {displayProfile(profMap[a.actor])}</span> : null}</span>
                        <span className="shrink-0 text-muted-foreground">{formatPmTime(a.created_at)}</span>
                      </div>
                      {diffs.length > 0 && (
                        <ul className="mt-1 space-y-0.5">
                          {diffs.map((d) => (
                            <li key={d.k}>
                              <span className="font-medium">{d.label}: </span>
                              <span className="rounded bg-destructive/10 px-1 text-destructive line-through">{d.from}</span>
                              <span className="mx-1 text-muted-foreground">→</span>
                              <span className="rounded bg-emerald-500/10 px-1 text-emerald-700">{d.to}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          {onVerify && onReject && e.status === "pending" && e.entry_type === "purchase" && !locked && (
            <div className="grid grid-cols-2 gap-2 border-t border-border/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <Button variant="outline" className="h-11 rounded-xl" onClick={() => { setOpen(false); onReject(e); }}><X className="mr-1 h-4 w-4" />Reject</Button>
              <Button className="h-11 rounded-xl" onClick={() => { setOpen(false); onVerify(e); }}><Check className="mr-1 h-4 w-4" />Verify</Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

function L({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return <label className="block space-y-1"><span className="flex items-center gap-1 text-xs font-medium text-muted-foreground">{label}<FeatureHint id={hint} /></span>{children}</label>;
}

function FilterSheet({ open, onClose, value, defaults, onApply, cashOn = true }: { open: boolean; onClose: () => void; value: PtFilters; defaults: PtFilters; onApply: (f: PtFilters) => void; cashOn?: boolean }) {
  const [d, setD] = useState(value);
  useEffect(() => { if (open) setD(value); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Filters</DialogTitle></DialogHeader>
        <div className="space-y-3">
          {cashOn && <L label="Transaction type" hint="pt.f.type"><div className="grid grid-cols-3 gap-1.5">{([["all", "All"], ["purchase", "Purchases"], ["cash_in", "Cash Received"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, sub: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.sub === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>}
          <L label="Payment type (purchases)" hint="pt.f.pay"><div className="grid grid-cols-4 gap-1.5">{([["", "All"], ["cash", "Cash"], ["bank", "Bank"], ["due", "Due"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, pay: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.pay === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>
          <L label="Status" hint="pt.f.status"><PickSelect value={d.status} onChange={(e) => setD({ ...d, status: e.target.value })} className={sel}><option value="">Any status</option><option value="pending">Pending</option><option value="verified">Verified</option><option value="rejected">Rejected</option></PickSelect></L>
          <L label="Sort" hint="pt.f.sort"><div className="grid grid-cols-2 gap-1.5">{SORTS.map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, sort: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.sort === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <Button variant="ghost" className="h-11 rounded-xl" onClick={onClose}>Close</Button>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => { onApply(defaults); onClose(); }}>Reset<FeatureHint id="pt.f.reset" /></Button>
            <Button className="h-11 rounded-xl" onClick={() => { onApply(d); onClose(); }}>Apply<FeatureHint id="pt.f.apply" /></Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** New Entry — Purchase (default) and Cash Received, same sheet layout as Purchaser Management. Also hosts Edit. */
function NewEntrySheet({ open, onClose, shopId, date, locked, edit, onSaved }: { open: boolean; onClose: () => void; shopId: string; date: string; locked?: boolean; edit?: TaxEntry | null; onSaved?: (day: string) => void }) {
  const [tab, setTab] = useState<"purchase" | "cash_in">("purchase");
  const erRules = useEntryRules().rules;
  const canCashIn = erRules.modules.purchase_tax.can_cash_in !== false;
  useEffect(() => { if (open) setTab(edit?.entry_type === "cash_in" ? "cash_in" : "purchase"); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // ✕, Back, swipe or a tap outside must not throw away a scanned / typed invoice without asking. Saving never asks.
  const dirtyRef = useRef(false);
  // While it saves and uploads the form stays open, so a failed save or upload is seen and nothing typed is lost.
  const savingRef = useRef(false);
  const confirm = useConfirm();
  const askClose = async () => {
    if (savingRef.current) { toast.info("Still saving. Please wait."); return; }
    if (dirtyRef.current && !(await confirm({ title: "Close without saving?", description: "What you entered here will be lost.", confirmText: "Discard", cancelText: "Keep editing", tone: "warning" }))) return;
    onClose();
  };
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) void askClose(); }}>
      <DialogContent asksOnClose className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="shrink-0 px-6 pb-2 pt-6"><DialogTitle>{edit ? "Edit Entry" : "New Entry"}<FeatureHint id={edit ? "pt.entry.edit" : "pt.new"} /></DialogTitle></DialogHeader>
        {locked && !edit ? (
          <p className="m-6 mt-2 flex items-start gap-2 rounded-xl bg-muted/60 px-3 py-2 text-xs text-muted-foreground"><Lock className="mt-0.5 h-3.5 w-3.5 shrink-0" />This day is closed and locked. Reopen it from Daily Closing to add entries.</p>
        ) : (
          open && <EntryForm key={edit?.id ?? tab} kind={edit?.entry_type ?? tab} shopId={shopId} date={date} onClose={onClose} edit={edit} onSaved={onSaved} dirtyRef={dirtyRef} savingRef={savingRef} top={!edit && canCashIn && (
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
              {([["purchase", "Purchase", PackagePlus], ["cash_in", "Cash Received", ArrowDownCircle]] as const).map(([k, l, I]) => (
                <button key={k} type="button" onClick={() => setTab(k)} className={cn("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold", tab === k ? "bg-background shadow-sm" : "text-muted-foreground")}><I className="h-3.5 w-3.5" />{l}<FeatureHint id={k === "purchase" ? "pt.new.purchase" : "pt.new.cash"} /></button>
              ))}
            </div>
          )} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, hint, ai, children }: { label: string; hint?: string; ai?: "AI" | "QR"; children: ReactNode }) {
  return <label className={cn("block space-y-1", ai === "AI" && "[&>button]:!border-amber-400 [&>button]:!bg-amber-50 [&>input]:!border-amber-400 [&>input]:!bg-amber-50", ai === "QR" && "[&>button]:!border-teal-400 [&>button]:!bg-teal-50 [&>input]:!border-teal-400 [&>input]:!bg-teal-50")}><span className="flex min-w-0 items-center gap-1 text-xs font-semibold"><span className="truncate">{label}</span>{hint && <FeatureHint id={hint} />}{ai && <span className={cn("ml-auto shrink-0 rounded px-1 text-[9px] font-bold", ai === "QR" ? "bg-teal-100 text-teal-800" : "bg-amber-200 text-amber-800")}>{ai}</span>}</span>{children}</label>;
}
const sel = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

function coInitials(c: any) { return String(c.code || c.name || "?").replace(/[^\p{L}\p{N}]/gu, "").slice(0, 3).toUpperCase() || "?"; }
function CompanyPicker({ companies, value, onChange }: { companies: any[]; value: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const active = companies.filter((c) => c.is_active && (!c.review_status || c.review_status === "approved"));
  const cur = companies.find((c) => c.id === value);
  const short = (c: any) => c.code || c.name;
  const legal = (c: any) => c.legal_name || (c.code ? c.name : "");
  const nq = q.trim().toLowerCase();
  const list = nq ? active.filter((c) => companyMatches(c as any, nq)) : active;
  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (!o) setQ(""); }}>
      <PopoverTrigger asChild>
        <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-md border border-input bg-background px-2 py-1.5 text-left">
          {cur ? <>
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">{coInitials(cur)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{short(cur)}</span>{legal(cur) && <span className="block truncate text-[11px] text-muted-foreground">{legal(cur)}</span>}</span>
          </> : <span className="flex-1 text-sm text-muted-foreground">Choose company…</span>}
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" onOpenAutoFocus={(e) => e.preventDefault()} className="w-[var(--radix-popover-trigger-width)] rounded-xl p-0 shadow-lg">
        <div className="flex items-center gap-2 border-b px-2.5">
          <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, Arabic name, VAT…" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none"
            onKeyDown={(e) => { if (e.key === "Enter" && list[0]) { e.preventDefault(); onChange(list[0].id); setOpen(false); setQ(""); } }} />
        </div>
        <div className="max-h-64 overflow-y-auto overscroll-contain p-1" role="listbox">
          {list.length === 0 && <p className="px-3 py-4 text-center text-xs text-muted-foreground">No companies found</p>}
          {list.map((c) => (
            <button key={c.id} type="button" role="option" aria-selected={c.id === value} onClick={() => { onChange(c.id); setOpen(false); setQ(""); }}
              className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left hover:bg-muted focus:bg-muted focus:outline-none", c.id === value && "bg-primary/5")}>
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-primary/10 text-[10px] font-bold text-primary">{coInitials(c)}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{short(c)}</span>{legal(c) && <span className="block truncate text-[11px] text-muted-foreground">{legal(c)}</span>}</span>
              {c.id === value && <Check className="h-4 w-4 shrink-0 text-primary" />}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

const ymdToDate = (v: string) => { const [y, m, d] = (v || "").split("-").map(Number); return y && m && d ? new Date(y, m - 1, d) : undefined; };
const dateToYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Tax Invoice Date — modern calendar popover; value stays a plain YYYY-MM-DD string (no timezone shift). */
function InvoiceDatePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const d = ymdToDate(value);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="flex h-9 w-full min-w-0 items-center gap-1.5 rounded-md border border-input bg-background px-2 text-left text-sm tabular-nums">
          <CalendarDays className="h-4 w-4 shrink-0 text-muted-foreground" /><span className="truncate">{d ? `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}` : "Select date"}</span>
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" collisionPadding={12} className="w-auto rounded-2xl p-1 shadow-xl">
        <Calendar mode="single" selected={d} defaultMonth={d} captionLayout="dropdown" startMonth={new Date(2020, 0)} endMonth={new Date(new Date().getFullYear() + 1, 11)}
          className="[--cell-size:2.6rem]" onSelect={(x) => { if (x) { onChange(dateToYmd(x)); setOpen(false); } }} />
      </PopoverContent>
    </Popover>
  );
}
const VAT_MODES = [["inclusive", "Inclusive", "Purchase amount already includes VAT."], ["exclusive", "Exclusive", "VAT will be added to the purchase amount."]] as const;
/** VAT Calculation Type — compact selection cards; picking one applies immediately and closes. */
function VatModePicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="flex h-9 w-full min-w-0 items-center justify-between gap-1 rounded-md border border-input bg-background px-2 text-left text-sm">
          <span className="truncate">{value === "exclusive" ? "Exclusive" : "Inclusive"}</span><ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" collisionPadding={12} className="w-72 max-w-[calc(100vw-24px)] space-y-1.5 rounded-2xl p-2 shadow-xl" role="radiogroup" aria-label="VAT Calculation Type">
        {VAT_MODES.map(([k, l, sub]) => (
          <button key={k} type="button" role="radio" aria-checked={value === k} onClick={() => { onChange(k); setOpen(false); }}
            className={cn("flex w-full items-center gap-3 rounded-xl border px-3 py-3 text-left transition-colors", value === k ? "border-primary bg-primary/5" : "border-border hover:bg-muted")}>
            <span className={cn("grid h-5 w-5 shrink-0 place-items-center rounded-full border-2", value === k ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/40")}>{value === k && <Check className="h-3 w-3" />}</span>
            <span className="min-w-0"><span className="block text-sm font-semibold">{l}</span><span className="block text-[11px] text-muted-foreground">{sub}</span></span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

type PayMode = "cash" | "bank" | "due" | "split";
function EntryForm({ kind, shopId, date, onClose, edit, top, onSaved, dirtyRef, savingRef }: { kind: "purchase" | "cash_in"; shopId: string; date: string; onClose: () => void; edit?: TaxEntry | null; top?: ReactNode; onSaved?: (day: string) => void; dirtyRef: { current: boolean }; savingRef: { current: boolean } }) {
  const qc = useQueryClient();
  const scrollRef = useRef<HTMLDivElement>(null);
  const reveal = (id: string) => { const el = scrollRef.current?.querySelector<HTMLElement>(`#${id}`); el?.scrollIntoView({ block: "center", behavior: "smooth" }); el?.querySelector<HTMLElement>("input,button")?.focus({ preventScroll: true }); };
  const { data: companies = [] } = useCompanies();
  const [f, setF] = useState(() => edit ? {
    company_id: edit.company_id ?? "", amount: ((edit.entered_halalas ?? 0) / 100).toFixed(2), amount_mode: edit.amount_mode ?? "inclusive",
    vat_treatment: edit.vat_treatment, classification: edit.classification, recoverable: edit.recoverable,
    supplier_vat_no: edit.supplier_vat_no ?? "", invoice_no: edit.invoice_no ?? "", invoice_date: edit.invoice_date ?? date, notes: edit.notes ?? "",
    rate: String((edit.vat_rate_bp ?? 1500) / 100), save_vat: false, cash: (paymentsForEntry(edit).cash / 100).toFixed(2), bank: (paymentsForEntry(edit).bank / 100).toFixed(2), bank_payment_method: edit.bank_payment_method ?? "", bank_account: edit.bank_account ?? "", bank_reference: edit.bank_reference ?? "",
  } : { company_id: "", amount: "", amount_mode: "inclusive", vat_treatment: "standard", classification: "domestic", recoverable: true, supplier_vat_no: "", invoice_no: "", invoice_date: riyadhToday(), notes: "", rate: "15", save_vat: false, cash: "", bank: "", bank_payment_method: "", bank_account: "", bank_reference: "" });
  const [vatOpen, setVatOpen] = useState(false);
  const [atts, setAtts] = useState<PendingImage[]>([]);
  const [upProg, setUpProg] = useState<number | null>(null);
  const [invErr, setInvErr] = useState(false);
  // Same company + same invoice number already saved? Warn while typing (the database also blocks it).
  const [invQ, setInvQ] = useState("");
  useEffect(() => { const t = setTimeout(() => setInvQ(f.invoice_no.trim()), 400); return () => clearTimeout(t); }, [f.invoice_no]);
  const { data: dupInv } = useQuery<{ entry_date: string } | null>({
    queryKey: ["pt", "dup-invoice", f.company_id, invQ.toLowerCase(), edit?.id ?? ""], staleTime: 30_000,
    enabled: kind === "purchase" && !!f.company_id && invQ.length >= 2,
    queryFn: async () => {
      let q = sb.from("pt_entries").select("entry_date").eq("company_id", f.company_id).eq("entry_type", "purchase").eq("is_deleted", false)
        .ilike("invoice_no", invQ.replace(/[\\%_]/g, (c) => `\\${c}`));
      if (edit?.id) q = q.neq("id", edit.id);
      const { data } = await q.limit(1);
      return data?.[0] ?? null;
    },
  });
  const [payMode, setPayMode] = useState<PayMode>(() => {
    if (!edit) return "cash";
    const p = paymentsForEntry(edit);
    if (p.cash > 0 && p.bank === 0 && p.due === 0) return "cash";
    if (p.bank > 0 && p.cash === 0 && p.due === 0) return "bank";
    if (p.cash === 0 && p.bank === 0) return "due";
    return "split";
  });
  const [aiF, setAiF] = useState<Map<string, "AI" | "QR">>(() => new Map());
  const unAi = (k: string) => setAiF((s) => { if (!s.has(k)) return s; const n = new Map(s); n.delete(k); return n; });
  const pickCompany = (id: string) => { unAi("company_id"); const c: any = companies.find((x) => x.id === id); setF((p) => ({ ...p, company_id: id, supplier_vat_no: c?.vat_number || "", save_vat: false })); };
  const [scan, setScan] = useState<{ ok: string; line: string; warn: string | null; add: SupplierPrefill | null; qr: boolean } | null>(null);
  const [addCo, setAddCo] = useState<SupplierPrefill | null>(null);
  const [waitCo, setWaitCo] = useState<{ name: string; vat: string } | null>(null);
  // After "Add this company" is saved, pick it as soon as the company list has it.
  useEffect(() => {
    if (!waitCo) return;
    const n = waitCo.name.trim().toLowerCase();
    const hit: any = companies.find((x: any) => String(x.name ?? "").trim().toLowerCase() === n || (waitCo.vat && x.vat_number === waitCo.vat));
    if (!hit) return;
    setWaitCo(null);
    pickCompany(hit.id);
    setScan((sc) => sc && { ...sc, warn: null, add: null });
  }, [companies, waitCo]);
  const scanCompanies = useMemo(() => (companies as any[]).filter((c) => c.is_active && (!c.review_status || c.review_status === "approved"))
    .map((c) => ({ k: c.id, n: [c.code, c.name, c.legal_name].filter(Boolean).join(" / "), a: c.arabic_name || undefined, v: c.vat_number || undefined })), [companies]);
  /**
   * Puts scanned values into the form.
   * "full" (AI Scan) and "reader" (QR Reader) = a new invoice: nothing from an earlier scan stays.
   * The QR has no invoice number, so "reader" keeps whatever is typed there.
   */
  const applyScan = (r: Partial<MemoScanResult>, mode: "full" | "reader") => {
    const whole = true;
    const co: any = r.company_key ? companies.find((x) => x.id === r.company_key) : null;
    const filled: string[] = [], warns: string[] = [];
    const n: any = {};
    const marks = new Map<string, "AI" | "QR">();
    if (mode === "reader" && aiF.get("invoice_no")) marks.set("invoice_no", aiF.get("invoice_no")!); // QR has no invoice no.: keep its tag
    const mark = (k: string, _q: string) => marks.set(k, mode === "reader" ? "QR" : "AI");
    if (co) { Object.assign(n, { company_id: co.id, supplier_vat_no: co.vat_number || "", save_vat: false }); mark("company_id", "company"); filled.push("Company"); }
    else if (whole) Object.assign(n, { company_id: "", supplier_vat_no: "", save_vat: false }); // never keep the company from an earlier scan
    if (mode === "reader") { if (!f.invoice_no.trim()) warns.push("Type the Invoice No. (it is not in the QR)"); }
    else if (whole) {
      if (r.invoice_no) { n.invoice_no = r.invoice_no; mark("invoice_no", "invoice_no"); filled.push("Invoice No."); }
      else { n.invoice_no = ""; warns.push("Invoice No. not read — type it"); }
    }
    if (r.invoice_date) { n.invoice_date = r.invoice_date; mark("invoice_date", "invoice_date"); filled.push("Date"); }
    else if (whole) { n.invoice_date = riyadhToday(); warns.push("Invoice date not read — set to today, check it"); }
    if (r.total_after_tax) { Object.assign(n, { amount: r.total_after_tax.toFixed(2), amount_mode: "inclusive" }); mark("amount", "amount"); filled.push("Amount"); }
    else if (r.total_before_tax) { Object.assign(n, { amount: r.total_before_tax.toFixed(2), amount_mode: "exclusive" }); mark("amount", "amount"); filled.push("Amount"); }
    else if (whole) n.amount = "";
    // VAT type from the invoice's own VAT (never assume 15 %)
    const total = r.total_after_tax ?? (r.total_before_tax != null && r.vat_amount != null ? r.total_before_tax + r.vat_amount : null);
    const vk = vatKind(total ?? null, r.vat_amount ?? null);
    if (vk === "zero") { Object.assign(n, { vat_treatment: "zero" }); warns.push("Invoice VAT is 0 — set to Zero-rated (change to Exempt if needed)"); }
    else if (vk === "standard") Object.assign(n, { vat_treatment: "standard", rate: "15" });
    else if (vk === "mismatch") warns.push(`Invoice VAT ${r.vat_amount!.toFixed(2)} is not 15% of ${total!.toFixed(2)} — check VAT Settings`);
    else if (whole) Object.assign(n, { vat_treatment: "standard", rate: "15" });
    warns.push(...scanWarnings(r as MemoScanResult));
    setF((p) => ({ ...p, ...n }));
    setAiF(marks);
    if (n.invoice_no) setInvErr(false);
    return { co, filled, warns };
  };
  const addFrom = (r: Partial<MemoScanResult>): SupplierPrefill => {
    const sl = r.seller;
    return {
      code: sl?.short_name ?? "", legal_name: sl?.name_en ?? (/[a-z]/i.test(r.company_text ?? "") ? r.company_text! : ""),
      arabic_name: sl?.name_ar ?? (/[\u0600-\u06FF]/.test(r.company_text ?? "") ? r.company_text! : ""),
      vat_number: r.vat_number ?? "", cr_number: sl?.cr_number ?? "",
      city: sl?.city ?? "", district: sl?.district ?? "", street_name: sl?.street ?? "", building_number: sl?.building_number ?? "",
      postal_code: sl?.postal_code ?? "", mobile_number: sl?.phone ?? "",
    };
  };
  const notInList = (r: Partial<MemoScanResult>) => `Company not in the list${r.company_text ? `: “${r.company_text}”` : ""}`;
  const qrDone = !!scan?.qr;
  const onScan = (r: MemoScanResult, file: File) => {
    if (!validateImage(file) && !atts.some((a) => a.file === file)) setAtts((a) => [...a, { id: crypto.randomUUID(), file, url: URL.createObjectURL(file) }]);
    // QR already read → it is more exact than AI, so AI only gives the invoice number; nothing else changes.
    if (qrDone) {
      if (r.invoice_no) { setF((p) => ({ ...p, invoice_no: r.invoice_no! })); setAiF((m) => new Map(m).set("invoice_no", "AI")); setInvErr(false); }
      setScan((sc) => sc && { ...sc, ok: r.invoice_no ? `${sc.ok.split(" · Invoice No.")[0]} · Invoice No. by AI` : sc.ok, warn: r.invoice_no ? (sc.warn ?? "").split("\n").filter((w) => !w.startsWith("Type the Invoice No.")).join("\n") || null : sc.warn });
      return;
    }
    const { co, filled, warns } = applyScan(r, "full");
    setScan({ qr: false, add: co ? null : addFrom(r), ok: filled.length ? `✓ Filled by AI: ${filled.join(", ")} — check before saving` : "Invoice read — fill the rest yourself", line: memoSummary(r), warn: [co ? null : notInList(r), ...warns].filter(Boolean).join("\n") || null });
  };
  // Invoice already read in Price Compare import → fill this new purchase from it (no second scan).
  useEffect(() => {
    if (edit || kind !== "purchase" || !(companies as any[]).length || !hasPtHandoff()) return;
    const h = takePtHandoff();
    if (h) onScan(h.r, h.file);
  }, [(companies as any[]).length]); // eslint-disable-line react-hooks/exhaustive-deps
  // QR Reader: exact Company / Date / Amount from the QR; the invoice number stays as it is.
  const onQr = (r: Partial<MemoScanResult>, mode: "reader" = "reader") => {
    const { co, filled, warns } = applyScan(r, mode);
    setScan((sc) => ({ qr: true, line: sc?.line ?? memoSummary(r as MemoScanResult), ok: `✓ QR read: ${filled.join(", ") || "—"} — exact`, add: co ? null : addFrom(r), warn: [co ? null : notInList(r), ...warns].filter(Boolean).join("\n") || null }));
  };


  const rateBp = f.vat_treatment === "standard" ? Math.round((Number(f.rate) || 0) * 100) : 0;
  const amtC = parseSAR(f.amount) ?? 0;
  const calc = computeVat(amtC, f.amount_mode as any, rateBp);
  const curCo: any = companies.find((x) => x.id === f.company_id);
  const set = (k: keyof typeof f, v: any) => { unAi(k as string); if (k === "amount_mode") unAi("amount"); setF((p) => ({ ...p, [k]: v })); };
  const cashC = payMode === "cash" ? calc.gross : payMode === "split" ? parsePayment(f.cash) : 0;
  const bankC = payMode === "bank" ? calc.gross : payMode === "split" ? parsePayment(f.bank) : 0;
  const payment = paymentBreakdown(calc.gross, cashC ?? 0, bankC ?? 0);
  const paymentError = cashC == null ? "Cash Amount must be zero or a positive amount with up to 2 decimals." : bankC == null ? "Bank Amount must be zero or a positive amount with up to 2 decimals." : !payment.valid ? "Cash + Bank cannot exceed Purchase After Tax." : null;
  const pickMode = (m: PayMode) => { setPayMode(m); if (m === "split") setF((p) => ({ ...p, cash: "", bank: "" })); };
  const m = useMutation({
    mutationFn: async () => {
      if (kind === "purchase" && !f.company_id) { reveal("pt-f-company"); throw new Error("Choose a company"); }
      if (kind === "purchase" && !f.invoice_no.trim()) { setInvErr(true); reveal("pt-f-invoice"); throw new Error("Tax Invoice Number is required."); }
      const amt = parseSAR(f.amount);
      if (!amt) { reveal("pt-f-amount"); throw new Error("Enter a valid amount (up to 2 decimals)"); }
      // The entry belongs to the day of its Tax Invoice Date (cash received has no invoice, so it keeps the viewed day).
      const entryDay = kind === "purchase" && f.invoice_date ? f.invoice_date : date;
      if (entryDay > riyadhToday()) throw new Error("Tax Invoice Date cannot be in the future");
      const row: any = { shop_id: shopId, entry_date: entryDay, entry_type: kind, entered_halalas: amt, notes: f.notes || null };
      if (kind === "purchase") {
        if (f.vat_treatment === "standard" && (!(rateBp > 0) || rateBp > 10000)) { setVatOpen(true); throw new Error("VAT rate must be above 0 and at most 100%"); }
        row.vat_rate_bp = rateBp;
        if (paymentError) throw new Error(paymentError);
        row.cash_paid_halalas = cashC;
        row.bank_paid_halalas = bankC;
        row.bank_payment_method = (bankC ?? 0) > 0 ? f.bank_payment_method.trim() || null : null;
        row.bank_account = (bankC ?? 0) > 0 ? f.bank_account.trim() || null : null;
        row.bank_reference = (bankC ?? 0) > 0 ? f.bank_reference.trim() || null : null;
        Object.assign(row, { company_id: f.company_id, amount_mode: f.amount_mode, vat_treatment: f.vat_treatment, classification: f.classification, recoverable: f.recoverable, payment_type: payment.type, supplier_vat_no: f.supplier_vat_no.trim() || null, invoice_no: f.invoice_no.trim() || null, invoice_date: f.invoice_date || null });
      }
      const { data: saved, error } = edit ? await sb.from("pt_entries").update(row).eq("id", edit.id).select("id").single() : await sb.from("pt_entries").insert(row).select("id").single();
      if (error) throw error.code === "23505" ? new Error("This company already has a purchase with this Tax Invoice Number") : error;
      if (kind === "purchase" && atts.length) {
        setUpProg(0);
        try { await uploadAttachments(saved.id, atts, setUpProg); }
        catch (e) { qc.invalidateQueries({ queryKey: ["pt"] }); onClose(); throw e; }
        finally { setUpProg(null); }
      }
      return entryDay;
    },
    onSuccess: (day?: string) => {
      // The entry belongs to its invoice date's day: say which day and show that day, so it never looks lost.
      const moved = !!day && day !== date;
      toast.success(`${edit ? "Entry updated" : "Saved"}${moved ? ` to ${fmtShort(day!)}` : ""}`);
      qc.invalidateQueries({ queryKey: ["pt"] }); qc.invalidateQueries({ queryKey: ["pm", "companies"] });
      if (moved) onSaved?.(day!);
      onClose();
    },
    onError: (e: any) => { if (edit && handleEntryRuleError(e, () => m.mutateAsync())) return; err(e); },
  });
  // Tell the sheet whether something was entered since the form opened (it asks before closing).
  const formNow = JSON.stringify([f, payMode]);
  const formAtOpen = useRef(formNow);
  const saving = m.isPending && !m.isPaused; // paused = no internet: closing must stay possible
  useEffect(() => {
    savingRef.current = saving;
    dirtyRef.current = !saving && (formNow !== formAtOpen.current || atts.length > 0);
  }, [dirtyRef, savingRef, formNow, atts.length, saving]);
  useEffect(() => () => { dirtyRef.current = false; savingRef.current = false; }, [dirtyRef, savingRef]);
  return (
    <>
    <div ref={scrollRef} className="min-h-0 flex-1 space-y-2.5 overflow-y-auto overscroll-contain px-4 pb-6 pt-2 sm:px-6">
      {top}
      {kind === "purchase" && <>
        {!edit && <div className="space-y-1">
          <div className="grid grid-cols-2 gap-2">
            <QrReaderButton companies={scanCompanies} onFound={(r) => onQr(r, "reader")} />
            <AiScanButton companies={scanCompanies} onResult={onScan} invoiceNoOnly={qrDone} knownVat={f.supplier_vat_no} />
          </div>
          {!scan && <p className="text-center text-[11px] text-muted-foreground">QR: fast, no photo · AI: reads all, adds photo</p>}
          {qrDone && <p className="text-center text-[11px] text-muted-foreground">QR done · AI now reads only the Invoice No.</p>}
          {scan && <div className="space-y-1 rounded-lg bg-emerald-50 px-2.5 py-1.5 text-[11px] leading-snug text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300">
            <p>{scan.ok}</p>
            {scan.line && <p className="truncate opacity-75">{scan.line}</p>}
            {scan.warn && <p className="whitespace-pre-line font-medium text-amber-700 dark:text-amber-400">⚠ {scan.warn.replace(/\n/g, "\n⚠ ")}</p>}
            {scan.add && <Button type="button" size="sm" onClick={() => setAddCo(scan.add)} className="mt-1 h-10 w-full gap-1.5 rounded-xl text-sm font-semibold">
              <Plus className="h-4 w-4" />Add this company to the list
            </Button>}
          </div>}
          {addCo && <SupplierFormDialog value="new" prefill={addCo} onClose={() => setAddCo(null)}
            onSaved={(name) => setWaitCo({ name, vat: (addCo.vat_number ?? "").replace(/\s/g, "") })} />}
        </div>}
        <div id="pt-f-company"><Field label="Company" ai={aiF.get("company_id")}><CompanyPicker companies={companies} value={f.company_id} onChange={pickCompany} /></Field></div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Company VAT Number" hint="pt.f.vatno"><Input readOnly aria-readonly="true" tabIndex={-1} value={f.supplier_vat_no} placeholder={f.company_id ? "VAT Number not available" : "Select a company"} title="Read-only — update the VAT Number from the Company profile" className="min-w-0 cursor-text bg-muted/50 tabular-nums select-all focus-visible:ring-0" /></Field>
          <div id="pt-f-invoice" className="min-w-0"><Field label="Tax Invoice Number *" hint="pt.f.invoice" ai={aiF.get("invoice_no")}><Input value={f.invoice_no} aria-required="true" aria-invalid={invErr} className={cn(invErr && "border-destructive focus-visible:ring-destructive")} onChange={(e) => { set("invoice_no", e.target.value); if (e.target.value.trim()) setInvErr(false); }} /></Field>{invErr && <p role="alert" className="mt-1 text-[11px] text-destructive">Tax Invoice Number is required.</p>}{!invErr && dupInv && <p role="alert" className="mt-1 text-[11px] font-medium text-destructive">Already entered on {fmtShort(dupInv.entry_date)}</p>}</div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Tax Invoice Date" hint="pt.f.invdate" ai={aiF.get("invoice_date")}><InvoiceDatePicker value={f.invoice_date} onChange={(v) => set("invoice_date", v)} /></Field>
          <Field label="VAT Calculation Type" hint="pt.f.mode"><VatModePicker value={f.amount_mode} onChange={(v) => set("amount_mode", v)} /></Field>
        </div>
      </>}
      <div id="pt-f-amount"><Field label={kind === "purchase" ? (f.amount_mode === "inclusive" ? "Purchase After Tax (SAR)" : "Purchase Before Tax (SAR)") : "Amount (SAR)"} hint={kind === "purchase" ? "pt.f.amount" : undefined} ai={aiF.get("amount")}><Input inputMode="decimal" value={f.amount} onChange={(e) => set("amount", e.target.value)} placeholder="0.00" /></Field></div>
      {kind === "purchase" && <>
        <Collapsible open={vatOpen} onOpenChange={setVatOpen} className="rounded-xl border bg-muted/40">
          <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left">
            <Percent className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <span className="text-xs font-semibold">VAT Settings</span>
            {!vatOpen && <span className="min-w-0 flex-1 truncate text-right text-[11px] text-muted-foreground">{TREAT[f.vat_treatment]} · {CLASS[f.classification]} · {f.vat_treatment === "standard" ? `${f.rate || 0}%` : "0%"}</span>}
            <ChevronDown className={cn("ml-auto h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200", vatOpen && "rotate-180")} />
          </CollapsibleTrigger>
          <CollapsibleContent forceMount className="overflow-hidden data-[state=closed]:hidden">
            <div className="grid grid-cols-2 gap-2 px-3 pb-3">
              <Field label="VAT Treatment" hint="pt.f.treat"><select className={sel} value={f.vat_treatment} onChange={(e) => set("vat_treatment", e.target.value)}>{Object.entries(TREAT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="Classification" hint="pt.f.class"><select className={sel} value={f.classification} onChange={(e) => set("classification", e.target.value)}>{Object.entries(CLASS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <div className="col-span-2"><Field label="VAT Rate (%)" hint="pt.f.rate"><Input inputMode="decimal" disabled={f.vat_treatment !== "standard"} value={f.vat_treatment === "standard" ? f.rate : "0"} onChange={(e) => set("rate", e.target.value.replace(/[^\d.]/g, ""))} /></Field></div>
            </div>
          </CollapsibleContent>
        </Collapsible>
        <section className="space-y-2" aria-label="Payment">
          <h3 className="text-xs font-semibold">Payment Type<FeatureHint id="pt.f.pay" /></h3>
          <div role="radiogroup" aria-label="Payment Type" className="grid grid-cols-4 gap-1.5">
            {(["cash", "bank", "due", "split"] as const).map((k) => (
              <button key={k} type="button" role="radio" aria-checked={payMode === k} onClick={() => pickMode(k)}
                className={cn("h-9 rounded-full border text-xs font-semibold capitalize transition-colors", payMode === k ? "border-primary bg-primary text-primary-foreground" : "border-border text-muted-foreground hover:bg-muted")}>{k}</button>
            ))}
          </div>
          {payMode === "split" && <div className="grid grid-cols-2 gap-2">
            <Field label="Cash Amount (SAR)" hint="pt.f.cashpaid"><Input inputMode="decimal" aria-label="Cash Amount (SAR)" value={f.cash} onChange={(e) => set("cash", e.target.value)} placeholder="0.00" className="min-w-0 rounded-xl" aria-invalid={!!paymentError} /></Field>
            <Field label="Bank Amount (SAR)" hint="pt.f.bankpaid"><Input inputMode="decimal" aria-label="Bank Amount (SAR)" value={f.bank} onChange={(e) => set("bank", e.target.value)} placeholder="0.00" className="min-w-0 rounded-xl" aria-invalid={!!paymentError} /></Field>
          </div>}
          <div className={cn("grid grid-cols-3 divide-x divide-border/60 rounded-lg py-1 text-center leading-tight", paymentError ? "bg-destructive/10 text-destructive" : "bg-primary/10")}>
            <div className="min-w-0 px-1"><div className="truncate text-[10px] text-muted-foreground">Cash Paid</div><output aria-label="Cash Paid" className="block truncate text-[11px] font-semibold tabular-nums">{paymentError ? "—" : formatSAR(payment.cash)}</output></div>
            <div className="min-w-0 px-1"><div className="truncate text-[10px] text-muted-foreground">Bank Paid</div><output aria-label="Bank Paid" className="block truncate text-[11px] font-semibold tabular-nums">{paymentError ? "—" : formatSAR(payment.bank)}</output></div>
            <div className="min-w-0 px-1"><div className="flex items-center justify-center gap-0.5 text-[10px] text-muted-foreground"><span className="truncate">Remaining Due</span><FeatureHint id="pt.f.remainingdue" /></div><output aria-label="Remaining Due" className="block truncate text-[11px] font-semibold tabular-nums">{paymentError ? "—" : formatSAR(payment.due)}</output></div>
          </div>
          {paymentError && <p role="alert" className="text-xs text-destructive">{paymentError}</p>}
          {(bankC ?? 0) > 0 && <Collapsible>
            <CollapsibleTrigger asChild><Button type="button" variant="ghost" className="h-7 w-full justify-between px-0 text-xs text-muted-foreground">Bank details (optional)<ChevronDown className="h-3.5 w-3.5" /></Button></CollapsibleTrigger>
            <CollapsibleContent className="space-y-2 pt-1">
              <Field label="Bank Payment Method"><Input value={f.bank_payment_method} onChange={(e) => set("bank_payment_method", e.target.value)} /></Field>
              <Field label="Bank Account"><Input value={f.bank_account} onChange={(e) => set("bank_account", e.target.value)} /></Field>
              <Field label="Transaction Reference"><Input value={f.bank_reference} onChange={(e) => set("bank_reference", e.target.value)} /></Field>
            </CollapsibleContent>
          </Collapsible>}
        </section>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-muted/50 p-2 text-center text-[11px]">
          <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">Before Tax<FeatureHint id="pt.f.before" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.net)}</div></div>
          <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">VAT Amount<FeatureHint id="pt.f.vatamt" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.vat)}</div></div>
          <div><div className="flex items-center justify-center gap-0.5 text-muted-foreground">After Tax<FeatureHint id="pt.f.after" /></div><div className="font-semibold tabular-nums">{formatSAR(calc.gross)}</div></div>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.recoverable} onChange={(e) => set("recoverable", e.target.checked)} />Input VAT is recoverable<FeatureHint id="pt.f.rec" /></label>
        <AttachmentPicker items={atts} onChange={setAtts} disabled={m.isPending} />
      </>}
      <Field label="Notes"><Input value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
    </div>
    <div className="shrink-0 border-t border-border/60 bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6">
      <Button className="h-14 w-full rounded-xl text-base font-semibold active:scale-[0.99]" disabled={m.isPending || (kind === "purchase" && !!paymentError)} onClick={() => { if (!m.isPending) m.mutate(); }}>
        {m.isPending ? <Loader2 className="mr-2 h-5 w-5 animate-spin" /> : <Save className="mr-2 h-5 w-5" />}
        {m.isPending ? (upProg != null ? `Uploading ${upProg}/${atts.length}…` : "Saving…") : edit ? "Save Changes" : kind === "purchase" ? "Save Purchase" : "Save"}
      </Button>
    </div>
    </>
  );
}

/** Filtered Daily Entries statement share — same flow as Purchaser Management (format pick, native share, download fallback). */
function usePtShare() {
  const [pickFmt, setPickFmt] = useState<{ inp: PdfInput; base: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [ready, setReady] = useState<{ files: File[]; base: string; unsupported: boolean; summary: string } | null>(null);
  const shareFiles = async (files: File[], base: string) => {
    try { await (navigator as any).share({ files, title: base }); setReady(null); }
    catch (e: any) { if (e?.name === "AbortError") { setReady(null); return; } throw e; }
  };
  const shareOne = (f: File) => {
    // An old APK without the share plugin has no navigator.share at all.
    if (typeof navigator.share !== "function") { toast.error("Update the app to share files."); return; }
    navigator.share({ files: [f], title: f.name }).catch((e: any) => { if (e?.name !== "AbortError") toast.error(`Could not share: ${e?.message ?? e}`); });
  };
  const inApp = typeof window !== "undefined" && !!(window as any).Capacitor?.isNativePlatform?.();
  const runShare = async (job: { inp: PdfInput; base: string }, fmt: "pdf" | "images") => {
    setPickFmt(null); setSharing(true);
    try {
      const files = fmt === "pdf"
        ? [new File([buildPmPdf(job.inp)], `${job.base}.pdf`, { type: "application/pdf" })]
        : (await statementImages(job.inp, job.inp.subtitle ?? job.base, job.base.split("_").pop() ?? "", job.base)).map((f, i, a) => new File([f], a.length > 1 ? `${job.base} - ${i + 1}.png` : `${job.base}.png`, { type: "image/png" }));
      const nav: any = navigator;
      const summary = [job.base, ...job.inp.summary.map(([k, v]) => `${k}: ${v}`)].join("\n");
      if (!nav.canShare?.({ files })) { setReady({ files, base: job.base, unsupported: true, summary }); return; }
      try { await shareFiles(files, job.base); }
      catch (e: any) { if (e?.name === "NotAllowedError") setReady({ files, base: job.base, unsupported: false, summary }); else throw e; }
    } catch (e: any) { toast.error(`Could not create the file: ${e?.message ?? e}`); }
    finally { setSharing(false); }
  };
  const dialogs = <>
    <Dialog open={!!pickFmt} onOpenChange={(o) => !o && setPickFmt(null)}>
      <DialogContent className="max-w-xs">
        <DialogHeader><DialogTitle>Share {pickFmt?.base}</DialogTitle></DialogHeader>
        <div className="grid gap-2">
          <Button onClick={() => pickFmt && runShare(pickFmt, "pdf")}><Share2 className="h-4 w-4" />Share as PDF<FeatureHint id="pt.d.share" /></Button>
          <Button variant="outline" onClick={() => pickFmt && runShare(pickFmt, "images")}><FileImage className="h-4 w-4" />Share as Images<FeatureHint id="pt.d.share" /></Button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!ready} onOpenChange={(o) => !o && setReady(null)}>
      <DialogContent className="max-w-xs">
        <DialogHeader><DialogTitle>{ready?.base}</DialogTitle></DialogHeader>
        {ready?.unsupported ? <>
          <p className="text-sm text-muted-foreground">{inApp ? "Share the files one by one." : "Direct file sharing is not supported by this browser."}</p>
          <div className="grid gap-2">
            {/* The Android app cannot download: it sends the pictures one by one instead. */}
            {inApp ? ready.files.map((f, i) => <Button key={f.name} onClick={() => shareOne(f)}><Share2 className="h-4 w-4" /><span>Share</span> {i + 1}/{ready.files.length}</Button>) :
            <Button onClick={() => { for (const f of ready.files) { const u = URL.createObjectURL(f); const a = document.createElement("a"); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); } setReady(null); }}><Download className="h-4 w-4" />Download {ready.files.length > 1 ? `${ready.files.length} files` : ready.files[0]?.name.endsWith(".pdf") ? "PDF" : "Image"}</Button>}
            <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(ready.summary); toast.success("Summary copied"); } catch { toast.error("Could not copy"); } }}>Copy Summary</Button>
          </div>
        </> : ready && <Button onClick={() => shareFiles(ready.files, ready.base).catch((e) => toast.error(`Could not share: ${e?.message ?? e}`))}><Share2 className="h-4 w-4" />Share now</Button>}
      </DialogContent>
    </Dialog>
  </>;
  return { start: (job: { inp: PdfInput; base: string }) => setPickFmt(job), sharing, dialogs };
}

/** Shared shop+date Final Verification state (mirror of pm_day_verification). */
function usePtDayVerification(shop?: string, date?: string) {
  return useQuery<any>({
    queryKey: ["pt", "day-verify", shop, date], enabled: !!shop && !!date, refetchInterval: 60_000,
    queryFn: async () => { const { data, error } = await sb.rpc("pt_day_verification", { _shop: shop, _date: date }); if (error) throw error; return data; },
  });
}

const VT_TONE = { ok: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", warn: "bg-amber-500/10 text-amber-700 dark:text-amber-400", bad: "bg-destructive/10 text-destructive", muted: "bg-muted text-muted-foreground" };

/** Verification tab — 100% replica of Purchaser Management → Verification, backed by the pt_* tables and RPCs. */
function VerificationTab({ shopId, shopName, date, onDate }: { shopId: string; shopName: string; date: string; onDate: (d: string) => void }) {
  const qc = useQueryClient();
  const { data = [], isLoading, error, refetch } = useEntries(shopId, date);
  const { data: bal } = usePtBalance(shopId, date);
  const { data: day } = usePtDayVerification(shopId, date);
  const locked = bal?.ledger_status === "locked";
  const [search, setSearch] = useState(""); const [filterOpen, setFilterOpen] = useState(false);
  const [ftype, setFtype] = useState<"all" | "purchase" | "cash_in">("all");
  const [vs, setVs] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [reason, setReason] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const share = usePtShare();
  const cashOn = useEntryRules().rules.modules.purchase_tax.can_cash_in !== false;
  const profV = useProfileMap();

  const call = async (fn: string, args: any) => {
    const { error } = await sb.rpc(fn, args);
    if (error) throw error;
    qc.invalidateQueries({ queryKey: ["pt"] });
  };
  // One-click verify: no note, no confirmation — the server re-checks permission, lock and eligibility.
  const verify = async (e: TaxEntry) => {
    if (busy) return; setBusy(true);
    try { await call("pt_verify_one", { _id: e.id, _action: "verify", _reason: null }); toast.success("Entry verified successfully."); }
    catch (e2) { err(e2); }
    finally { setBusy(false); }
  };
  const bulk = async (rows: TaxEntry[]) => {
    if (busy) return; setBusy(true);
    const ids = rows.map((p) => p.id);
    try {
      const { data: res, error } = await sb.rpc("pt_bulk_verify", { _ids: ids });
      if (error) throw error;
      const sk: any[] = res?.skipped ?? [];
      toast.success(`${res?.verified ?? 0} of ${ids.length} verified${sk.length ? `, ${sk.length} not verified` : ""}`);
      if (sk.length) toast.message("Not verified", { duration: 12000, description: sk.map((s) => { const p = rows.find((x) => x.id === s.id); return `${p ? `${p.purchaser_companies?.name ?? "Entry"} ${formatSAR(p.gross_halalas)}` : "Entry"}: ${s.reason}`; }).join("\n") });
      setPicked(new Set()); qc.invalidateQueries({ queryKey: ["pt"] });
    } catch (e2) { err(e2); }
    finally { setBusy(false); }
  };

  const term = search.trim().toLowerCase();
  const list = useMemo(() => data
    .filter((e) => ftype === "all" || e.entry_type === ftype)
    .filter((e) => !vs || e.status === vs)
    .filter((e) => !term || [e.purchaser_companies?.name, e.invoice_no, e.supplier_vat_no, e.notes].filter(Boolean).join(" ").toLowerCase().includes(term))
    .sort((a, b) => b.created_at.localeCompare(a.created_at)), [data, ftype, vs, term]);
  // Cards always count every verification-eligible entry in the date/shop scope — the status filter narrows the list only.
  const scoped = data.filter((e) => ftype === "all" || e.entry_type === ftype);
  const statuses = scoped.map((e) => e.status);
  const nVer = statuses.filter((s) => s === "verified").length;
  const nPend = statuses.filter((s) => s === "pending").length;
  const nFix = statuses.filter((s) => s === "rejected").length;
  const pctDone = statuses.length ? Math.round((nVer / statuses.length) * 100) : 0;
  // Bulk verify covers purchases only; Cash Received is verified individually (same rule as Purchaser Management).
  const eligible = list.filter((e) => e.entry_type === "purchase" && e.status === "pending" && !locked);
  const pickedRows = list.filter((e) => picked.has(e.id));
  const allPicked = eligible.length > 0 && eligible.every((e) => picked.has(e.id));
  const pickedSum = pickedRows.reduce((a, e) => a + e.gross_halalas, 0);
  const selAllBtn = (cls: string) => <button type="button" className={cls} onClick={() => setPicked(allPicked ? new Set() : new Set(eligible.map((e) => e.id)))}>{allPicked ? "Deselect All" : `Select All (${eligible.length})`}<FeatureHint id="pt.v.selectall" /></button>;
  const activeCount = [ftype !== "all", !!vs].filter(Boolean).length;

  const shareNow = () => {
    if (!list.length) { toast.message("No transactions found for the selected filters."); return; }
    const paySum = (t: string) => list.filter((e) => e.entry_type === "purchase" && e.status !== "rejected" && e.payment_type === t).reduce((a, e) => a + Number(e.gross_halalas), 0);
    const inSum = list.filter((e) => e.entry_type === "cash_in" && e.status !== "rejected").reduce((a, e) => a + Number(e.gross_halalas), 0);
    const filters = [ftype !== "all" ? `Type: ${ftype === "purchase" ? "Purchases" : "Cash Received"}` : "", vs ? `Verification: ${vs}` : "", search ? `Search: "${search}"` : ""].filter(Boolean) as string[];
    const base = `PT_Verification_${safeName(shopName || "Shop")}_${date}`;
    const inp: PdfInput = {
      title: "Purchase Tax Verification Statement", subtitle: `Business date ${date} · Shop: ${shopName}`, filters,
      summary: [["Entries", String(list.length)], ["Verified", String(list.filter((e) => e.status === "verified").length)], ["Pending", String(list.filter((e) => e.status === "pending").length)], ...(cashOn ? [["Cash Received", formatSAR(inSum)] as [string, string]] : []), ["Total Purchase", formatSAR(paySum("cash") + paySum("bank") + paySum("due") + paySum("partial"))]],
      head: ["Time", "Type", "Company / Source", "Payment", "VAT", "Amount", "Status"], rightCols: [4, 5],
      body: list.map((e) => [formatPmTime(e.created_at), KIND_META[e.entry_type].label, e.entry_type === "purchase" ? e.purchaser_companies?.name ?? "—" : "Cash Received", e.entry_type === "purchase" ? paymentSummary(e) : "—", e.entry_type === "purchase" ? formatSAR(e.vat_halalas) : "—", formatSAR(e.gross_halalas), e.status]),
      fileName: `${base}.pdf`,
    };
    share.start({ inp, base });
  };

  const btn = "h-7 rounded-lg px-2.5 text-[11px]";
  const vBadge = (s: string) => (
    <span className={cn("rounded-full px-1.5 py-px text-[9px] font-bold uppercase", s === "verified" ? VT_TONE.ok : s === "pending" ? VT_TONE.muted : VT_TONE.bad)}>
      {s === "verified" && <CheckCircle2 className="-mt-px mr-0.5 inline h-2.5 w-2.5" />}{s}
    </span>
  );
  const entryExtra = (e: TaxEntry) => (
    <div className="flex flex-wrap items-center gap-1.5 border-t border-border/40 px-2.5 py-1.5">
      {vBadge(e.status)}
      {(e as any).created_by && <span className="truncate text-[10px] text-muted-foreground">by {displayProfile(profV[(e as any).created_by])}</span>}
      {locked && <span className={cn("rounded-full px-1.5 py-px text-[9px] font-bold uppercase", VT_TONE.ok)}>Locked</span>}
      <span className="ml-auto flex gap-1">
        {e.status === "pending" && !locked && <>
          <Button size="sm" variant="ghost" disabled={busy} className={cn(btn, "text-destructive")} onClick={() => setReason({ title: `Reject ${KIND_META[e.entry_type].label}`, desc: `${formatSAR(e.gross_halalas)} — rejected entries are excluded from all totals and block Final Verification and Daily Closing until corrected or deleted.`, label: "Rejection reason (required)", required: true, action: "Reject", ok: "Entry rejected", fn: (x: string) => call("pt_verify_one", { _id: e.id, _action: "reject", _reason: x }) })}>Reject<FeatureHint id="pt.v.reject" /></Button>
          <Button size="sm" disabled={busy} className={btn} onClick={() => verify(e)}><CheckCircle2 className="mr-1 h-3 w-3" />Verify<FeatureHint id="pt.v.one" /></Button>
        </>}
      </span>
    </div>
  );
  const empty = (msg: string) => <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">{msg}</div>;
  const sheetSel = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  const pillBtn = (on: boolean) => cn("rounded-xl border px-2 py-2 text-xs font-semibold", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground");

  return (
    <div className="space-y-2 pb-24">
      <TaxSummaryCard bal={bal} date={date} />
      {locked && <p className="flex items-center justify-center gap-1 rounded-full bg-muted px-3 py-1 text-center text-[11px] font-semibold text-muted-foreground"><Lock className="h-3 w-3" />This day is closed and locked<FeatureHint id="pt.entry.lock" /></p>}

      <QuickDates date={date} onPick={(d) => { onDate(d); setPicked(new Set()); }} />

      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search entries" className="h-9 rounded-xl pl-8 text-sm pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pt.v.search" /></span>
        </div>
        <Button onClick={shareNow} disabled={isLoading || share.sharing} aria-label="Share" title="Share filtered entries" className="h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold"><Share2 className="h-4 w-4" /><span>{share.sharing ? "…" : "Share"}</span><FeatureHint id="pt.v.share" /></Button>
        <Button variant="outline" size="icon" onClick={() => setFilterOpen(true)} aria-label="Filters" className="relative h-9 w-9 shrink-0 rounded-lg">
          <SlidersHorizontal className="h-4 w-4" /><FeatureHint id="pt.v.filters" className="absolute -right-1 -top-1 bg-background after:inset-0" />
          {activeCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{activeCount}</span>}
        </Button>
      </div>

      {error && <div className="rounded-2xl border border-destructive/40 p-4 text-center text-sm text-destructive">Unable to load verification entries. <button className="underline" onClick={() => refetch()}>Retry</button></div>}

      <div className="space-y-1 pt-0.5">
        <div className="flex items-center justify-between gap-2">
          <p className="flex items-center gap-1 text-[13px] font-semibold">Entries to Verify<FeatureHint id="pt.verify" /></p>
          <span className="truncate text-[11px] text-muted-foreground">{date === riyadhToday() ? "Today" : fmtShort(date)}{list.length ? ` · ${list.length}` : ""}</span>
        </div>
        {!isLoading && statuses.length > 0 && <>
          <p className="text-[11px] text-muted-foreground"><b className="text-foreground">{nVer}/{statuses.length}</b> verified<FeatureHint id="pt.v.progress" /> · {nPend} pending{nFix ? ` · ${nFix} rejected` : ""}{day ? ` · ${{ pending: "Pending", in_progress: "In Progress", final_verified: "Final Verified", review_required: "Review Required" }[day.status as string]}` : ""}</p>
          <div className="h-1 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary transition-all" style={{ width: `${pctDone}%` }} /></div>
        </>}
        {eligible.length > 0 && selAllBtn("text-[11px] font-semibold text-primary")}
      </div>

      {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />)}</div>
        : error ? null : !list.length ? empty(search ? "No entries match your search." : "No entries found for the selected date and filters.")
        : <div className="space-y-1.5">{list.map((e) => {
            const pickable = e.entry_type === "purchase" && e.status === "pending" && !locked;
            return <PtEntryCard key={e.id} e={e} locked={locked} onVerify={verify} onReject={(x) => setReason({ title: `Reject ${KIND_META[x.entry_type].label}`, desc: `${formatSAR(x.gross_halalas)} — rejected entries are excluded from all totals and block Final Verification and Daily Closing until corrected or deleted.`, label: "Rejection reason (required)", required: true, action: "Reject", ok: "Entry rejected", fn: (r: string) => call("pt_verify_one", { _id: x.id, _action: "reject", _reason: r }) })}
              lead={pickable ? <input type="checkbox" aria-label="Select entry" aria-description="Select this pending unlocked purchase for bulk verification; this does not verify yet." className="h-4 w-4 shrink-0 accent-[var(--primary)]" checked={picked.has(e.id)} onChange={(x) => { const n = new Set(picked); x.target.checked ? n.add(e.id) : n.delete(e.id); setPicked(n); }} /> : undefined}
              extra={entryExtra(e)} />;
          })}</div>}

      {bal?.ledger_id && (
        <Collapsible>
          <CollapsibleTrigger className="group flex w-full items-center gap-2 rounded-xl border border-border/60 bg-card px-3 py-2 text-left text-[13px] font-semibold">
            <Lock className="h-4 w-4 text-muted-foreground" /><span className="flex-1">Daily Closing</span><FeatureHint id="pt.v.recon" />
            <ChevronDown className="h-4 w-4 text-muted-foreground transition group-data-[state=open]:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="mt-1.5">
            <DailyClosingCard bal={bal} date={date} shopName={shopName} />
          </CollapsibleContent>
        </Collapsible>
      )}

      <PtDayFinalVerification shop={shopId} shopName={shopName} date={date} locked={locked} />

      {picked.size > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-md items-center gap-2 rounded-2xl border border-primary/30 bg-card p-2 pl-3 text-xs shadow-lg md:bottom-6">
          {selAllBtn("shrink-0 text-[11px] font-semibold text-primary")}
          <span className="min-w-0 flex-1 truncate font-semibold">{picked.size} selected · {formatSAR(pickedSum)}</span>
          <FeatureHint id="pt.v.bulk" />
          <Button size="sm" variant="ghost" className="h-8 rounded-lg px-2" onClick={() => setPicked(new Set())}>Clear<FeatureHint id="pt.v.clear" /></Button>
          <Button size="sm" className="h-8 rounded-lg" disabled={busy} onClick={() => bulk(pickedRows)}><CheckCircle2 className="mr-1 h-3.5 w-3.5" />Verify Selected<FeatureHint id="pt.v.bulk" /></Button>
        </div>
      )}

      {share.dialogs}
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>Filters</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">Business date (Asia/Riyadh)<FeatureHint id="pt.date" /></span><Input type="date" value={date} max={riyadhToday()} onChange={(e) => { onDate(e.target.value || riyadhToday()); setPicked(new Set()); }} className="h-11 rounded-xl" /></label>
            {cashOn && <div className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Transaction type<FeatureHint id="pt.v.f.type" /></span>
              <div className="grid grid-cols-3 gap-1.5">{([["all", "All Entries"], ["purchase", "Purchases"], ["cash_in", "Cash Received"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setFtype(k)} className={pillBtn(ftype === k)}>{l}</button>)}</div></div>}
            <div className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Verification status<FeatureHint id="pt.v.f.status" /></span>
              <div className="grid grid-cols-4 gap-1.5">{([["", "All"], ["pending", "Pending"], ["verified", "Verified"], ["rejected", "Rejected"]] as const).map(([k, l]) => <button key={k || "all"} type="button" onClick={() => { setVs(k); setPicked(new Set()); }} className={pillBtn(vs === k)}>{l}</button>)}</div></div>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <Button variant="outline" className="h-11 rounded-xl" onClick={() => { setFtype("all"); setVs(""); setPicked(new Set()); }}>Reset<FeatureHint id="pt.v.f.reset" /></Button>
              <Button className="h-11 rounded-xl" onClick={() => setFilterOpen(false)}>Apply<FeatureHint id="pt.v.f.apply" /></Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

const PT_BUCKET = "purchase-tax-verification";
const PT_IMG_MAX = 10 * 1024 * 1024;
const PT_IMG_OK = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];

/** Final Verification with one mandatory evidence photo — mirror of Purchaser Management's DayFinalVerification, on pt_* records. */
function PtDayFinalVerification({ shop, shopName, date, locked }: { shop: string; shopName: string; date: string; locked?: boolean }) {
  const qc = useQueryClient();
  const profiles = useProfileMap();
  const { data: d } = usePtDayVerification(shop, date);
  const cam = useRef<HTMLInputElement>(null); const gal = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null); const [preview, setPreview] = useState("");
  const [path, setPath] = useState(""); const [busy, setBusy] = useState<"" | "upload" | "final" | "reopen">("");
  const [confirm, setConfirm] = useState(false); const [img, setImg] = useState("");
  if (!d) return null;
  const name = (id: string) => displayProfile(profiles[id]);
  const refresh = () => qc.invalidateQueries({ queryKey: ["pt"] });

  const pick = async (f?: File | null) => {
    if (!f) return;
    if (!PT_IMG_OK.includes(f.type)) return toast.error("Choose a JPG, PNG, WEBP or HEIC image.");
    if (f.size > PT_IMG_MAX) return toast.error("Image must be 10 MB or smaller.");
    setFile(f); setPreview(URL.createObjectURL(f)); setPath(""); setBusy("upload");
    try {
      const { data: u } = await supabase.auth.getUser();
      const upF = await prepareUpload(f);
      const p = `${u.user?.id}/${shop}/${date}/${crypto.randomUUID()}.${upF.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg"}`;
      const { error } = await supabase.storage.from(PT_BUCKET).upload(p, upF, { contentType: upF.type, upsert: false });
      if (error) throw error;
      setPath(p); toast.success("Image uploaded");
    } catch (e: any) { toast.error(`Upload failed: ${e?.message ?? e}`); setFile(null); setPreview(""); }
    finally { setBusy(""); }
  };
  const clear = () => { setFile(null); setPreview(""); setPath(""); };
  const finalize = async () => {
    setBusy("final");
    const { error } = await sb.rpc("pt_final_verify_day", { _shop: shop, _date: date, _image: path });
    setBusy(""); setConfirm(false); refresh();
    if (error) return err(error);
    toast.success("Daily verification completed successfully."); clear();
  };
  const reopen = async () => {
    const r = window.prompt("Reason for reopening this Final Verification?");
    if (!r?.trim()) return;
    setBusy("reopen");
    const { error } = await sb.rpc("pt_reopen_day_verification", { _shop: shop, _date: date, _reason: r });
    setBusy(""); refresh();
    if (error) err(error); else toast.success("Final Verification reopened. History is kept.");
  };
  const viewImage = async () => {
    const { data, error } = await supabase.storage.from(PT_BUCKET).createSignedUrl(d.final.image_path, 600);
    if (error) return toast.error(error.message); setImg(data.signedUrl);
  };

  const f = d.final;
  const ready = d.total > 0 && d.pending === 0 && d.rejected === 0;
  const blocker = locked ? "This day is closed and locked." : !d.total ? "No entries for this shop and date." : d.pending ? `${d.pending} entries still pending.` : d.rejected ? `${d.rejected} entries are rejected.` : !path ? "Attach a verification image." : "";

  return (
    <section className="space-y-3 rounded-xl border border-border/60 bg-card p-3 shadow-sm">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold">Final Verification<FeatureHint id="pt.final" /></p>
          <p className="truncate text-[11px] text-muted-foreground">Attach daily verification evidence<FeatureHint id="pt.final.evidence" /></p>
        </div>
        <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">{d.verified}/{d.total} verified<FeatureHint id="pt.final.progress" /></span>
      </div>
      <p className="truncate text-[11px] text-muted-foreground">{shopName} · {date} · {d.pending} pending</p>

      {f ? (
        <div className={cn("rounded-xl border-l-2 bg-muted/40 p-3 text-xs", d.status === "review_required" ? "border-destructive" : "border-emerald-500")}>
          <p className={cn("flex items-center gap-1.5 font-semibold", d.status === "review_required" ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>
            {d.status === "review_required" ? <ShieldAlert className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
            {d.status === "review_required" ? "Review Required — entries changed after Final Verification" : "Final Verified"}<FeatureHint id="pt.final.status" />
          </p>
          <p className="mt-1 text-muted-foreground">By {name(f.final_by)} · {formatPmTime(f.final_at)} · {f.total_entries} entries · revision {f.revision}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {d.can_view_image && <Button size="sm" variant="outline" className="h-8 rounded-lg" onClick={viewImage}><ImageIcon className="mr-1 h-3.5 w-3.5" />View Image<FeatureHint id="pt.final.view" /></Button>}
            {d.can_reopen && <Button size="sm" variant="outline" className="h-8 rounded-lg" disabled={!!busy} onClick={reopen}><LockOpen className="mr-1 h-3.5 w-3.5" />Reopen<FeatureHint id="pt.final.reopen" /></Button>}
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
              <button aria-label="Remove image" onClick={clear} className="absolute right-2 top-2 rounded-full bg-background/90 p-1"><X className="h-4 w-4" /><FeatureHint id="pt.final.remove" /></button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" className="h-auto flex-col gap-1 rounded-xl py-3 text-xs" onClick={() => cam.current?.click()} disabled={!!locked}><Camera className="h-5 w-5 text-primary" />Take Photo<FeatureHint id="pt.final.camera" /></Button>
              <Button variant="outline" className="h-auto flex-col gap-1 rounded-xl py-3 text-xs" onClick={() => gal.current?.click()} disabled={!!locked}><ImageIcon className="h-5 w-5 text-primary" />Choose Image<FeatureHint id="pt.final.gallery" /></Button>
            </div>
          )}
          {preview && busy !== "upload" && <Button variant="ghost" size="sm" className="h-8" onClick={() => gal.current?.click()}>Replace image<FeatureHint id="pt.final.replace" /></Button>}
          <Button className="h-11 w-full rounded-xl" disabled={!ready || !path || !!busy || !!locked} onClick={() => setConfirm(true)}>Final Verify Day<FeatureHint id="pt.final" /></Button>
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
            <AlertDialogCancel>Cancel<FeatureHint id="pt.close.dialog" /></AlertDialogCancel>
            <AlertDialogAction disabled={busy === "final"} onClick={(e) => { e.preventDefault(); finalize(); }}>Confirm Final Verification<FeatureHint id="pt.final" /></AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {img && <FullscreenViewer url={img} onClose={() => setImg("")} />}
    </section>
  );
}

function CompaniesTab() {
  const { rules: erRulesC } = useEntryRules();
  // Purchase Tax Management is Admin-only: grant the full company key set so the shared
  // directory works without depending on Purchaser Management permissions.
  const access = useUserAccess();
  const pt = erRulesC.modules.purchase_tax;
  const keys = useMemo(() => {
    if (access.isAdmin) return new Set(["companies.create", "companies.edit", "companies.status"]);
    const k = new Set<string>();
    if (pt.sup_add) k.add("companies.create");
    if (pt.sup_edit) k.add("companies.edit");
    if (pt.sup_delete) k.add("companies.status");
    return k;
  }, [access.isAdmin, pt.sup_add, pt.sup_edit, pt.sup_delete]);
  const canAddSup = keys.has("companies.create");
  const { data: companies = [] } = useCompanies();
  const [importOpen, setImportOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  return (<>
    {access.isAdmin && <SupplierApprovals />}
    <CompaniesPanel
      keys={keys}
      hideAdd
      supplierMode
      headerActions={<>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="icon" className="h-10 w-10 shrink-0 rounded-full" aria-label="Company actions"><MoreVertical className="h-4 w-4" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" collisionPadding={8} className="w-48">
            {canAddSup && <DropdownMenuItem onSelect={() => setImportOpen(true)}><FileSpreadsheet className="mr-2 h-4 w-4" />Import / Export</DropdownMenuItem>}
            {erRulesC.modules.purchase_tax.can_export && <>
            <DropdownMenuItem onSelect={() => import("@/components/purchase-tax/supplier-import").then((m) => m.exportSuppliers(companies as any, "xlsx"))}><Download className="mr-2 h-4 w-4" />Export</DropdownMenuItem></>}
          </DropdownMenuContent>
        </DropdownMenu>
        {canAddSup && <Button onClick={() => setAddOpen(true)} aria-label="Add company" size="icon" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-30 h-12 w-12 rounded-full shadow-lg md:bottom-6 md:right-6"><Plus className="h-6 w-6" /><span className="absolute right-0 top-0"><FeatureHint id="pt.s.add" /></span></Button>}
        {importOpen && <Suspense fallback={null}><SupplierImportDialog open={importOpen} onClose={() => setImportOpen(false)} /></Suspense>}
        {addOpen && <SupplierFormDialog value="new" onClose={() => setAddOpen(false)} />}
      </>}
      renderDialog={(v, close, open) => (
        <SupplierFormDialog value={v as any} onClose={close} onOpenExisting={(row) => open(row as any)} />
      )}
    />
  </>);
}

/** Admin only: shows how many reviews are waiting and links to the Review page. */
function SupplierApprovals() {
  const { data: n = 0 } = useQuery<number>({
    queryKey: ["review", "count"], refetchInterval: 20000,
    queryFn: async () => {
      const [a, b] = await Promise.all([
        sb.from("review_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
        sb.from("entry_approvals").select("id", { count: "exact", head: true }).eq("status", "pending"),
      ]);
      return (a.count ?? 0) + (b.count ?? 0);
    },
  });
  if (!n) return null;
  return (
    <Link to="/approvals" className="flex items-center justify-between rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-sm font-semibold">
      <span>{n} waiting for your review</span><span className="text-primary">Open Review →</span>
    </Link>
  );
}
