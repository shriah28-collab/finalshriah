// Step 2 — live balance cards, pending inbox, Daily Entries timeline and company-wise summary.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ExportDialog } from "@/components/purchaser/reports";
import { buildPmPdf, safeName, statementImages, type PdfInput } from "@/lib/purchaser/reports";
import { toast } from "sonner";
import { pmExportAccess, pmShareName } from "@/lib/purchaser/export-access";
import { showPermissionWarning } from "@/lib/permission-warning";
import {
  AlertTriangle, CalendarDays, ArrowDownCircle, ArrowUpCircle, Building2, CheckCircle2, ChevronDown, FileImage, HandCoins, Hourglass, ChevronRight, Download, Lock, PackagePlus, Pencil, Plus, Search, Share2, Trash2, SlidersHorizontal, Wallet, XCircle,
} from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/lib/purchaser/api";
import {
  STATUS_LABEL, VERIFY_LABEL, friendlyLedgerError, invoiceUrl, PM_PAY_LABEL, useAudit, useBalance, useLedgerEntries, useLedgerRpc, useMyInbox,
  type Balance, type CashRequest, type CashReturn, type Purchase, type Transfer,
} from "@/lib/purchaser/ledger-api";
import { formatPmTime, formatSAR, riyadhToday } from "@/lib/purchaser/money";
import { NewPurchaseForm } from "@/components/purchaser/new-purchase-form";
import { MoneyReceivedForm, useCashOwnShops } from "@/components/purchaser/money-received-form";
import { AdminOwnReturnDialog, GiveCashDialog, PurchaseDialog, ReasonDialog, RequestCashDialog, ReturnCashDialog, ReviewReturnDialog, usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { shopModeOn, useShopLedgerModes } from "@/components/rba/shared-ledger-panel";

export function BalanceCards({ b }: { b?: Balance }) {
  const cards: [string, number | undefined, any, string][] = [
    ["Opening Balance", b?.opening, Wallet, "pm.bal.opening"],
    ["Total Cash Received", b?.received, ArrowDownCircle, "pm.bal.received"],
    ["Total Purchases", b?.purchases, PackagePlus, "pm.bal.purchases"],
    ["Expected Cash Return", b ? Math.max(b.official, 0) : undefined, ArrowUpCircle, "pm.bal.expected"],
    ["Cash Returned", b?.returned, CheckCircle2, "pm.bal.returned"],
    ["Remaining Balance", b?.official, Wallet, "pm.bal.remaining"],
  ];
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {cards.map(([l, v, I, h]) => (
          <div key={l} className={cn("rounded-2xl border border-border/60 bg-card p-3", l === "Remaining Balance" && "border-primary/40 bg-primary/5")}>
            <p className="flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground"><I className="h-3.5 w-3.5" />{l}<FeatureHint id={h} /></p>
            <p className="mt-1 text-base font-bold tabular-nums">{b ? formatSAR(v) : "…"}</p>
          </div>
        ))}
      </div>
      {b && (
        <div className="grid grid-cols-3 gap-2 text-[11px]">
          <Mini label="Official balance" v={b.official} hint="pm.bal.official" />
          <Mini label="Pending return" v={b.pending_return} hint="pm.bal.pending_return" warn={b.pending_return > 0} />
          <Mini label="Available to spend" v={b.available} hint="pm.bal.available" strong />
        </div>
      )}
      {b && b.pending_received > 0 && <p className="text-[11px] text-muted-foreground"><Hourglass className="mr-1 inline h-3 w-3" />{formatSAR(b.pending_received)} given by Manager is waiting for confirmation and is not counted yet.</p>}
      {b?.has_dispute && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"><AlertTriangle className="mr-1 inline h-3.5 w-3.5" />A cash return is disputed (amount mismatch). It stays reserved until resolved.</p>}
    </div>
  );
}

function Mini({ label, v, hint, warn, strong }: { label: string; v: number; hint: string; warn?: boolean; strong?: boolean }) {
  return (
    <div className={cn("rounded-xl bg-muted/50 px-2.5 py-2", warn && "bg-amber-500/10", strong && "bg-emerald-500/10")}>
      <p className="flex items-center gap-1 text-muted-foreground">{label}<FeatureHint id={hint} /></p>
      <p className="font-semibold tabular-nums">{formatSAR(v)}</p>
    </div>
  );
}

export function OverdueBanner({ date }: { date?: string | null }) {
  if (!date) return null;
  return (
    <div className="flex items-start gap-2 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <span><b>Overdue Closing Required</b> — the ledger for {date} still has money or unconfirmed items. New cash and purchases for this Purchaser and shop are blocked until it is resolved (Admins can proceed; that exception is logged).</span>
    </div>
  );
}

/** Items waiting for MY action from any day. */
export function PendingInbox() {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const { data } = useMyInbox(ctx.me);
  const [review, setReview] = useState<CashReturn | null>(null);
  const [reason, setReason] = useState<any>(null);
  if (!data || (!data.transfers.length && !data.returns.length && !data.requests.length)) return null;
  const act = async (fn: string, args: any, ok: string) => { try { await rpc(fn, args); toast.success(ok); } catch (e) { toast.error(friendlyLedgerError(e)); } };
  return (
    <section className="space-y-2 rounded-2xl border border-amber-500/40 bg-amber-500/5 p-3">
      <p className="flex items-center gap-1 text-sm font-semibold"><Hourglass className="h-4 w-4 text-amber-600" />Waiting for you<FeatureHint id="pm.inbox" /></p>
      {data.transfers.map((t) => (
        <div key={t.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <ArrowDownCircle className="h-4 w-4 text-emerald-600" />
          <span className="flex-1"><b>{formatSAR(t.amount_halalas)}</b> from {ctx.name(t.manager_user_id)} · {ctx.shopName(t.shop_id)}<span className="block text-[11px] text-muted-foreground">{formatPmTime(t.created_at)}{t.reference ? ` · Ref ${t.reference}` : ""}</span></span>
          <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: t.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm Received<FeatureHint id="pm.transfer.confirm" /></Button>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setReason({ title: "Dispute Transfer", desc: `${formatSAR(t.amount_halalas)} from ${ctx.name(t.manager_user_id)}`, label: "What is wrong?", required: true, action: "Dispute", ok: "Transfer disputed", fn: (r: string) => rpc("pm_respond_transfer", { _id: t.id, _action: "dispute", _reason: r }) })}>Dispute<FeatureHint id="pm.transfer.dispute" /></Button>
        </div>
      ))}
      {data.returns.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <ArrowUpCircle className="h-4 w-4 text-sky-600" />
          <span className="flex-1"><b>{formatSAR(r.amount_halalas)}</b> returned by {ctx.name(r.purchaser_user_id)} · {ctx.shopName(r.shop_id)}<span className="block text-[11px] text-muted-foreground">{r.business_date} · {formatPmTime(r.created_at)}</span></span>
          <Button size="sm" className="rounded-lg" onClick={() => setReview(r)}>Count & Confirm<FeatureHint id="pm.return.review" /></Button>
        </div>
      ))}
      {data.requests.map((q) => (
        <div key={q.id} className="flex flex-wrap items-center gap-2 rounded-xl bg-card p-2.5 text-sm">
          <HandCoins className="h-4 w-4 text-violet-600" />
          <span className="flex-1">{ctx.name(q.purchaser_user_id)} requests <b>{formatSAR(q.amount_halalas)}</b> · {ctx.shopName(q.shop_id)}{q.note && <span className="block text-[11px] text-muted-foreground">{q.note}</span>}</span>
          <Button size="sm" variant="outline" className="rounded-lg" onClick={() => act("pm_close_request", { _id: q.id, _status: "fulfilled" }, "Marked as fulfilled")}>Mark fulfilled<FeatureHint id="pm.request.fulfill" /></Button>
          <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => act("pm_close_request", { _id: q.id, _status: "declined" }, "Request declined")}>Decline<FeatureHint id="pm.request.decline" /></Button>
        </div>
      ))}
      <ReviewReturnDialog ret={review} onClose={() => setReview(null)} />
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </section>
  );
}

type Kind = "transfer" | "purchase" | "return" | "request";
export type Entry = { kind: Kind; id: string; amount: number; status: string; who: string; at: string; by: string; purchaser: string; shop: string; note: string | null; raw: any };
const SUBS = [["all", "All Entries"], ["transfer", "Money Received"], ["purchase", "Purchases"], ["return", "Cash Returned"]] as const;
const KIND_META: Record<Kind, { label: string; icon: any; tone: string }> = {
  transfer: { label: "Cash Received", icon: ArrowDownCircle, tone: "text-emerald-600 bg-emerald-500/10" },
  purchase: { label: "Purchase", icon: PackagePlus, tone: "text-orange-600 bg-orange-500/10" },
  return: { label: "Cash Return", icon: ArrowUpCircle, tone: "text-sky-600 bg-sky-500/10" },
  request: { label: "Cash Request", icon: HandCoins, tone: "text-violet-600 bg-violet-500/10" },
};

type Filters = { date: string; shop: string; pur: string; sub: (typeof SUBS)[number][0]; status: string; sort: string; pay: string };
const SORTS = [["new", "Newest first"], ["old", "Oldest first"], ["high", "Highest amount"], ["low", "Lowest amount"]] as const;

export function DailyEntriesTab({ nav, headerShop, onHeaderShop }: { nav?: ReactNode; headerShop?: string; onHeaderShop?: (id: string) => void }) {
  const ctx = usePmCtx();
  const { data: companies = [] } = useCompanies();
  const cMap = useMemo(() => new Map(companies.map((c) => [c.id, c.name])), [companies]);
  // Same-shop visibility: start on the user's own ledger so other Purchasers' money is never mixed into "my" totals.
  const sameShop = !ctx.acc?.is_admin && !ctx.keys.has("ledger.view_all") && !ctx.keys.has("view_all") && ctx.keys.has("daily.view_same_shop_entries");
  const defaults: Filters = { date: riyadhToday(), shop: "", pur: sameShop ? ctx.me ?? "" : "", sub: "all", status: "", sort: "new", pay: "" };
  const [f, setF] = useState<Filters>(defaults);
  // Header Shop selector drives the Shop filter so totals, entries and Share always use one Shop.
  useEffect(() => { if (headerShop !== undefined) setF((p) => (p.shop === headerShop ? p : { ...p, shop: headerShop })); }, [headerShop]);
  const applyF = (n: Filters) => { setF(n); if (onHeaderShop && n.shop && n.shop !== headerShop) onHeaderShop(n.shop); };
  const { date, shop, pur, sub, status, sort, pay } = f;
  const [q, setQ] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [newOpen, setNewOpen] = useState(false);
  useEffect(() => { if (sameShop && ctx.me && !f.pur) setF((p) => ({ ...p, pur: ctx.me ?? "" })); }, [sameShop, ctx.me]); // eslint-disable-line react-hooks/exhaustive-deps
  const canPickPurchaser = sameShop || ctx.acc?.is_admin || ctx.keys.has("ledger.view_all") || ctx.myPurchasers.length > 0 || ctx.keys.has("purchasers.view_assigned_purchasers");
  const { data: modes = [] } = useShopLedgerModes();
  // Shared Ledger shop: one ledger for all its purchasers, so never narrow entries to one purchaser.
  const modeNow = shop ? shopModeOn(modes, shop, date) : undefined;
  const sharedShop = !!modeNow?.shared;
  const pendingShared = modeNow?.next?.mode === "shared" ? modeNow.next.effective_from : "";
  const { data, isLoading, error, refetch } = useLedgerEntries({ date, shop: shop || undefined, purchaser: sharedShop ? undefined : pur || undefined });

  const entries: Entry[] = useMemo(() => {
    if (!data) return [];
    const out: Entry[] = [
      ...data.transfers.map((t: Transfer) => ({ kind: "transfer" as const, id: t.id, amount: t.amount_halalas, status: t.status, who: t.entry_method === "self_recorded" ? `Self Recorded · ${t.received_source === "manager" ? ctx.name(t.received_from_user) : t.received_source === "shop_cash" ? "Shop Cash" : t.received_source === "admin" ? "Admin" : "Other"}` : t.owner_type === "admin" ? "Cash Received" : `From ${ctx.name(t.manager_user_id)}`, at: t.created_at, by: t.created_by, purchaser: t.purchaser_user_id, shop: t.shop_id, note: t.note, raw: t })),
      ...data.purchases.map((p: Purchase) => ({ kind: "purchase" as const, id: p.id, amount: p.amount_halalas, status: p.status, who: cMap.get(p.company_id) ?? "Company", at: p.created_at, by: p.created_by, purchaser: p.purchaser_user_id, shop: p.shop_id, note: p.notes, raw: p })),
      ...data.returns.map((r: CashReturn) => ({ kind: "return" as const, id: r.id, amount: r.amount_halalas, status: r.status, who: `To ${ctx.name(r.manager_user_id)}`, at: r.created_at, by: r.created_by, purchaser: r.purchaser_user_id, shop: r.shop_id, note: r.note, raw: r })),
      ...(sub === "all" ? data.requests.map((q: CashRequest) => ({ kind: "request" as const, id: q.id, amount: q.amount_halalas, status: q.status, who: `Asked ${ctx.name(q.manager_user_id)}`, at: q.created_at, by: q.purchaser_user_id, purchaser: q.purchaser_user_id, shop: q.shop_id, note: q.note, raw: q })) : []),
    ];
    const term = q.trim().toLowerCase();
    const hay = (e: Entry) => [e.who, e.note, e.raw.reference, e.raw.invoice_number, e.kind === "purchase" ? cMap.get(e.raw.company_id) : null, ctx.name(e.purchaser), e.raw.manager_user_id ? ctx.name(e.raw.manager_user_id) : null, ctx.name(e.by)].filter(Boolean).join(" ").toLowerCase();
    return out
      .filter((e) => sub === "all" || e.kind === sub)
      .filter((e) => !status || e.status === status)
      .filter((e) => !pay || (e.kind === "purchase" && (e.raw.payment_type ?? "cash") === pay))
      .filter((e) => !term || hay(e).includes(term))
      .sort((a, b) => sort === "new" ? b.at.localeCompare(a.at) : sort === "old" ? a.at.localeCompare(b.at) : sort === "high" ? b.amount - a.amount : a.amount - b.amount);
  }, [data, sub, status, sort, ctx, cMap, q, pay]);

  const { data: cashOwnShops = [] } = useCashOwnShops();
  const shopOpts = [...new Set([...ctx.myShops, ...cashOwnShops, ...(ctx.acc?.entry_shops?.cash ?? []), ...(ctx.acc?.entry_shops?.bank ?? []), ...(ctx.acc?.entry_shops?.due ?? []), ...ctx.myPurchasers.flatMap((a) => a.shop_ids), ...(ctx.acc?.is_admin ? [...ctx.sMap.keys()] : [])])];
  const sameShopPeers = useSameShopPeers(sameShop, shop, date);
  const purOpts = ctx.acc?.is_admin || ctx.keys.has("ledger.view_all") ? ctx.purchaserAsg : sameShop ? [...new Set([ctx.me ?? "", ...sameShopPeers])].filter(Boolean).map((u) => ({ id: u, user_id: u })) : ctx.myPurchasers;

  // Totals come from the same scoped records shown below (confirmed cash, valid purchases).
  const given = (data?.transfers ?? []).filter((t) => t.status === "confirmed").reduce((s, t) => s + t.amount_halalas, 0);
  const sumPay = (t: string) => (data?.purchases ?? []).filter((p) => p.status === "valid" && (p.payment_type ?? "cash") === t).reduce((s, p) => s + p.amount_halalas, 0);
  const [exp, setExp] = useState<PdfInput | null>(null);
  const [exportScope, setExportScope] = useState<"statement" | "entry" | "daily">("daily");
  const [chooseExport, setChooseExport] = useState(false);
  const exportRights = pmExportAccess(ctx.keys, !!ctx.acc?.is_admin, "daily");
  const entryExportRights = pmExportAccess(ctx.keys, !!ctx.acc?.is_admin, "entry");
  const ownerLabel = pur ? ctx.name(pur) : canPickPurchaser ? (ctx.acc?.is_admin ? "All authorized ledgers" : "My purchasers") : ctx.name(ctx.me);
  const openExport = (entry?: Entry) => {
    if (entry ? !entryExportRights.any : !exportRights.any) { showPermissionWarning({ message: entry ? "Export is restricted. Your role needs Export Individual Entry, Export PDF or Export Images." : "Sharing is restricted. Ask an admin to enable Export PDF or Export Images in Rules By Ahsan → Purchaser Management → Daily Entries → Export & Sharing." }); return; }
    const rows = entries.filter((x) => x.kind !== "request" && (!entry || x.id === entry.id && x.kind === entry.kind));
    if (!rows.length) { toast.message("No transactions found for the selected filters."); return; }
    const cnt = (k: string, st: string[]) => rows.filter((x) => x.kind === k && st.includes(x.status));
    const pv = cnt("purchase", ["valid"]); const ps = (t: string) => pv.filter((x) => (x.raw.payment_type ?? "cash") === t).reduce((a, x) => a + x.amount, 0);
    const filters = [shop ? `Shop: ${ctx.shopName(shop)}` : "", pur ? `Purchaser: ${ctx.name(pur)}` : "", sub !== "all" ? `Type: ${SUBS.find((x) => x[0] === sub)?.[1]}` : "", status ? `Status: ${STATUS_LABEL[status]}` : "", pay ? `Payment: ${pay}` : "", q ? `Search: "${q}"` : "", `Sort: ${SORTS.find((x) => x[0] === sort)?.[1]}`].filter(Boolean);
    const inp = dailyStatementInput(rows, { date, ownerLabel, shopLabel: shop ? ctx.shopName(shop) : "All authorized shops", filters, name: ctx.name });
    if (entry) { setExportScope("entry"); setExp(inp); return; }
    statementShare.start(rows, inp, shop ? ctx.shopName(shop) : undefined);
  };
  const statementShare = useStatementShare(exportRights, ownerLabel, date);
  const sharing = statementShare.sharing;
  // Remaining uses the authoritative ledger balance — only when exactly one ledger (owner + shop) is in view.
  const owner = pur || (!canPickPurchaser || ctx.acc?.is_admin ? ctx.me ?? "" : "");
  const isAdminOwn = !pur && !!ctx.acc?.is_admin;
  // Own ledger shops: old assignment shops plus Rules By Ahsan Shop-wise Entry Access (purchases + Money Received).
  const roleShops = owner && owner === ctx.me ? [...(ctx.acc?.entry_shops?.cash ?? []), ...(ctx.acc?.entry_shops?.bank ?? []), ...(ctx.acc?.entry_shops?.due ?? []), ...cashOwnShops] : [];
  const ownerShops = isAdminOwn ? ctx.allShops : [...new Set([...(ctx.purchaserAsg.find((a) => a.user_id === owner)?.shop_ids ?? []), ...roleShops])];
  const balShop = shop || (ownerShops.length === 1 ? ownerShops[0] : "");
  const single = !!owner && !!balShop && (!isAdminOwn || !!shop || ownerShops.length === 1);
  const { data: bal } = useBalance(single ? owner : undefined, single ? balShop : undefined, date);

  const activeCount = [date !== riyadhToday(), !!shop, !!pur, sub !== "all", !!status, sort !== "new", !!pay].filter(Boolean).length;

  return (
    <div className="space-y-2 pb-24">
      <SummaryCard given={data ? given : undefined} cash={sumPay("cash")} bank={sumPay("bank")} due={sumPay("due")} remaining={single ? bal?.official : undefined} single={single} returned={single ? bal?.returned : undefined} today={date === riyadhToday()} loaded={!!data} />
      {sharedShop && <p className="rounded-full bg-primary/10 px-3 py-1 text-center text-[11px] font-semibold text-primary">Shared Ledger · one balance for all Purchasers of this shop<FeatureHint id="pm.shared" /></p>}
      {!sharedShop && pendingShared && <p className="rounded-xl bg-accent px-3 py-1.5 text-center text-[11px] font-medium text-accent-foreground">Shared Ledger Pending Activation — starts {pendingShared}. Today's entries stay in separate ledgers.<FeatureHint id="pm.shared.pending" /></p>}

      {nav}

      <QuickDates date={date} onPick={(d) => setF({ ...f, date: d })} />

      <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-1.5">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search entries" className="h-9 rounded-xl pl-8 text-sm pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pm.d.search" /></span>
        </div>
        <Button variant="outline" size="icon" onClick={() => setFilterOpen(true)} aria-label="Filters" className="relative h-9 w-9 shrink-0 rounded-lg">
          <SlidersHorizontal className="h-4 w-4" /><FeatureHint id="pm.d.filters" className="absolute -right-1 -top-1 bg-background after:inset-0" />
          {activeCount > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-bold text-primary-foreground">{activeCount}</span>}
        </Button>
        <Button onClick={() => openExport()} disabled={isLoading || sharing} aria-label="Share" title={exportRights.any ? "Share filtered entries" : "Share restricted"} className="h-9 shrink-0 rounded-lg px-2.5 text-xs font-semibold"><Share2 className="h-4 w-4" /><span>{sharing ? "…" : "Share"}</span><FeatureHint id="pm.d.export" /></Button>
      </div>

      <PendingInbox />

      <div className="flex items-center justify-between gap-2 pt-0.5">
        <p className="flex items-center gap-1 text-[13px] font-semibold">Recent Entries<FeatureHint id="pm.daily" /></p>
        <span className="truncate text-[11px] text-muted-foreground">{date === riyadhToday() ? "Today" : fmtShort(date)}{entries.length ? ` · ${entries.length}` : ""}</span>
      </div>


      {isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-muted" />)}</div>
        : error ? <div className="rounded-2xl border border-destructive/40 p-4 text-center text-sm text-destructive">Could not load entries. <button className="underline" onClick={() => refetch()}>Retry</button></div>
        : !entries.length ? <div className="rounded-2xl border border-dashed border-border p-8 text-center text-sm text-muted-foreground">No entries {q ? "match your search" : `for ${date}`}.</div>
        : <div className="space-y-1.5">{entries.map((e) => <EntryCard key={e.kind + e.id} e={e} companyName={(id) => cMap.get(id) ?? "Company"} />)}</div>}

      <Dialog open={chooseExport} onOpenChange={setChooseExport}>
        <DialogContent className="max-h-[85vh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>Export Individual Entry</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Your role permits individual exports. Export PDF or Export Images is required for a combined filtered statement.</p>
          {entries.filter((e) => e.kind !== "request").map((e) => <Button key={e.kind + e.id} variant="outline" className="h-auto justify-between gap-2 py-2 text-left" onClick={() => openExport(e)}><span className="min-w-0 truncate">{e.who}</span><span className="shrink-0 tabular-nums">{formatSAR(e.amount)}<FeatureHint id="pm.entry.amount" /></span></Button>)}
        </DialogContent>
      </Dialog>
      {statementShare.dialogs}
      <ExportDialog input={exp} scope={exportScope} onClose={() => setExp(null)} owner={ownerLabel} range={date} summary={exp?.summary ?? []} status="Filtered daily statement" />
      <FilterSheet open={filterOpen} onClose={() => setFilterOpen(false)} value={f} defaults={defaults} onApply={applyF} shopOpts={shopOpts} purOpts={canPickPurchaser ? purOpts : []} />
      <NewEntrySheet open={newOpen} onClose={() => setNewOpen(false)} shop={balShop || undefined} purchaser={pur || undefined} />

      <Button onClick={() => setNewOpen(true)} aria-label="New entry" size="icon" className="fixed bottom-[calc(5.5rem+env(safe-area-inset-bottom))] right-4 z-30 h-12 w-12 rounded-full shadow-lg md:bottom-6 md:right-6"><Plus className="h-6 w-6" /><span className="absolute right-0 top-0"><FeatureHint id="pm.new" /></span></Button>
    </div>
  );
}

function SumCard({ label, value, icon: I, tone, hint, strong, sub }: { label: string; value: string; icon: any; tone: string; hint: string; strong?: boolean; sub?: string }) {
  return (
    <div className={cn("min-w-0 rounded-2xl border border-border/60 bg-card p-2.5", strong && "border-primary/40 bg-primary/5")}>
      <div className="flex items-center gap-1.5">
        <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-lg", tone)}><I className="h-3.5 w-3.5" /></span>
        <span className="min-w-0 truncate text-[10px] font-medium text-muted-foreground">{label}</span>
        <span className="ml-auto shrink-0"><FeatureHint id={hint} /></span>
      </div>
      <p className="mt-1.5 break-words text-[13px] font-bold leading-tight tabular-nums sm:text-base">{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground">{sub}</p>}
    </div>
  );
}

function L({ label, children }: { label: string; children: ReactNode }) { return <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">{label}<FeatureHint id={({"Business date (Asia/Riyadh)":"pm.date",Shop:"pm.f.shop",Purchaser:"pm.f.purchaser","Transaction type":"pm.f.type","Payment type (purchases)":"pm.f.pay",Status:"pm.f.status",Sort:"pm.f.sort"} as Record<string,string>)[label] ?? "pm.d.filters"} /></span>{children}</label>; }

function FilterSheet({ open, onClose, value, defaults, onApply, shopOpts, purOpts }: { open: boolean; onClose: () => void; value: Filters; defaults: Filters; onApply: (f: Filters) => void; shopOpts: string[]; purOpts: { id: string; user_id: string }[] }) {
  const ctx = usePmCtx();
  const [d, setD] = useState(value);
  useEffect(() => { if (open) setD(value); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const sel = "h-11 w-full rounded-xl border border-border bg-background px-3 text-sm";
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Filters</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <L label="Business date (Asia/Riyadh)"><Input type="date" value={d.date} max={riyadhToday()} onChange={(e) => setD({ ...d, date: e.target.value || riyadhToday() })} className="h-11 rounded-xl" /></L>
          <L label="Shop"><PickSelect value={d.shop} onChange={(e) => setD({ ...d, shop: e.target.value })} className={sel}><option value="">All shops</option>{shopOpts.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</PickSelect></L>
          {!!purOpts.length && <L label="Purchaser"><PickSelect value={d.pur} onChange={(e) => setD({ ...d, pur: e.target.value })} className={sel}><option value="">All purchasers</option>{purOpts.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</PickSelect></L>}
          <L label="Transaction type"><div className="grid grid-cols-2 gap-1.5">{SUBS.map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, sub: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.sub === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>
          <L label="Payment type (purchases)"><div className="grid grid-cols-4 gap-1.5">{([["", "All"], ["cash", "Cash"], ["bank", "Bank"], ["due", "Due"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, pay: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.pay === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>
          <L label="Status"><PickSelect value={d.status} onChange={(e) => setD({ ...d, status: e.target.value })} className={sel}><option value="">Any status</option>{["pending", "confirmed", "disputed", "cancelled", "valid", "voided"].map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</PickSelect></L>
          <L label="Sort"><div className="grid grid-cols-2 gap-1.5">{SORTS.map(([k, l]) => <button key={k} type="button" onClick={() => setD({ ...d, sort: k })} className={cn("rounded-xl border px-2 py-2 text-xs font-semibold", d.sort === k ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>{l}</button>)}</div></L>
          <div className="grid grid-cols-3 gap-2 pt-1">
            <Button variant="ghost" className="h-11 rounded-xl" onClick={onClose}>Close<FeatureHint id="pm.close.dialog" /></Button>
            <Button variant="outline" className="h-11 rounded-xl" onClick={() => { onApply(defaults); onClose(); }}>Reset<FeatureHint id="pm.f.reset" /></Button>
            <Button className="h-11 rounded-xl" onClick={() => { onApply(d); onClose(); }}>Apply<FeatureHint id="pm.f.apply" /></Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** New Entry — Purchase (default) and Money Received, reusing the existing forms and backend actions. */
function NewEntrySheet({ open, onClose, shop, purchaser }: { open: boolean; onClose: () => void; shop?: string; purchaser?: string }) {
  const ctx = usePmCtx();
  const isAdmin = !!ctx.acc?.is_admin;
  const isPur = !!ctx.acc?.responsibilities.includes("purchaser");
  const [tab, setTab] = useState<"purchase" | "money">("purchase");
  const [ret, setRet] = useState(false);
  useEffect(() => { if (open) { setTab("purchase"); setMoneyMode("record"); } }, [open]);
  const canGive = ctx.keys.has("cash.give") && ctx.myPurchasers.length > 0;
  const canOwn = ctx.keys.has("cash.create_own");
  const [moneyMode, setMoneyMode] = useState<"record" | "give">("record");
  const canRequest = ctx.keys.has("cash.request") && isPur;
  const canReturn = isAdmin || (ctx.keys.has("returns.create") && isPur);
  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
          <DialogHeader><DialogTitle>New Entry<FeatureHint id="pm.new" /></DialogTitle></DialogHeader>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
            {([["purchase", "Purchase", PackagePlus], ["money", "Money Received", ArrowDownCircle]] as const).map(([k, l, I]) => (
              <button key={k} type="button" onClick={() => setTab(k)} className={cn("flex items-center justify-center gap-1.5 rounded-lg px-2 py-2 text-xs font-semibold", tab === k ? "bg-background shadow-sm" : "text-muted-foreground")}><I className="h-3.5 w-3.5" />{l}<FeatureHint id={k === "purchase" ? "pm.new.purchase" : "pm.new.money"} /></button>
            ))}
          </div>
          {tab === "purchase" && open && <NewPurchaseForm onDone={onClose} onCancel={onClose} shop={shop} purchaser={isAdmin ? purchaser : undefined} />}
          {tab === "money" && (
            <div className="space-y-3">
              {isAdmin ? <>
                <div className="grid grid-cols-2 gap-1 rounded-xl border border-border p-1">
                  {([["record", "Record Received"], ["give", "Give Cash"]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => setMoneyMode(k)} className={cn("rounded-lg py-1.5 text-[11px] font-semibold", moneyMode === k ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{l}<FeatureHint id={k === "record" ? "pm.new.money" : "pm.give"} /></button>)}
                </div>
                {moneyMode === "record" ? <MoneyReceivedForm onDone={onClose} shop={shop} purchaser={purchaser} /> : <GiveCashDialog embedded open onClose={onClose} purchaser={purchaser} shop={shop} />}
              </> : <>
                <PendingInbox />
                {canOwn && <MoneyReceivedForm onDone={onClose} shop={shop} />}
                {canGive && <GiveCashDialog embedded open onClose={onClose} purchaser={purchaser} shop={shop} />}
                {!canGive && !canOwn && canRequest && <RequestCashDialog embedded open onClose={onClose} />}
                {!canGive && !canRequest && !canOwn && <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">Cash you receive is added by your Manager. Confirm or dispute incoming transfers above or in Recent Entries.</p>}
              </>}
            </div>
          )}
          {canReturn && <button type="button" onClick={() => { onClose(); setRet(true); }} className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-border py-2 text-xs font-semibold text-muted-foreground hover:bg-muted"><ArrowUpCircle className="h-3.5 w-3.5" />Return Cash instead<FeatureHint id="pm.return" /></button>}
        </DialogContent>
      </Dialog>
      {isAdmin && !isPur ? <AdminOwnReturnDialog open={ret} onClose={() => setRet(false)} shop={shop} /> : <ReturnCashDialog open={ret} onClose={() => setRet(false)} shop={shop} />}
    </>
  );
}

/** lead / extra are optional slots (used by Verification); Daily Entries renders without them. */
export function EntryCard({ e, companyName, lead, extra }: { e: Entry; companyName: (id: string) => string; lead?: ReactNode; extra?: ReactNode }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const [open, setOpen] = useState(false);
  const [editP, setEditP] = useState<Purchase | null>(null);
  const [fixR, setFixR] = useState<CashReturn | null>(null);
  const [reason, setReason] = useState<any>(null);
  const [review, setReview] = useState<CashReturn | null>(null);
  const { data: audit } = useAudit(open ? e.id : undefined);
  const [shareOpen, setShareOpen] = useState(false);
  const { data: lstatus } = useQuery({ queryKey: ["pm", "ledger", "status-one", e.raw.ledger_id], enabled: open && !!e.raw.ledger_id, queryFn: async () => {
    const { data } = await (supabase as any).from("purchaser_daily_ledgers").select("status").eq("id", e.raw.ledger_id).maybeSingle(); return (data?.status as string) ?? null; } });
  const locked = lstatus === "locked";
  const M = KIND_META[e.kind];
  const statusTone = e.status === "confirmed" || e.status === "fulfilled" ? "bg-emerald-500/10 text-emerald-700" : e.status === "disputed" ? "bg-destructive/10 text-destructive"
    : e.status === "cancelled" || e.status === "voided" || e.status === "declined" ? "bg-muted text-muted-foreground line-through" : "bg-amber-500/10 text-amber-700";
  const r = e.raw;
  const isMine = ctx.me === e.purchaser;
  const act = async (fn: string, args: any, ok: string) => { try { await rpc(fn, args); toast.success(ok); } catch (x) { toast.error(friendlyLedgerError(x)); } };
  const isAdm = !!ctx.acc?.is_admin;
  const canEdit = !locked && e.kind === "purchase" && r.status === "valid" && ((isMine && ctx.keys.has("purchases.edit") && r.verification_status !== "verified") || (!isMine && ctx.keys.has("purchases.edit_others") && r.verification_status !== "verified") || isAdm);
  const editWhy = locked ? "Day is locked" : e.kind !== "purchase" ? "Only purchases can be edited; cash entries are corrected by cancel and re-entry." : r.status !== "valid" ? "This entry is voided." : !canEdit ? "You can't edit this entry (verified or no permission)." : "";
  const delAction: any = locked ? null
    : e.kind === "purchase" && r.status === "valid" && ((isMine && ctx.keys.has("purchases.void") && r.verification_status !== "verified") || isAdm)
      ? { title: "Delete (void) this purchase?", desc: `Are you sure you want to delete this entry? ${formatSAR(e.amount)} — this updates the ledger${(r.payment_type ?? "cash") === "cash" ? " (cash goes back once)" : ""} and keeps a permanent audit record.`, label: "Reason", required: true, action: "Delete entry", ok: "Purchase voided", fn: (x: string) => rpc("pm_void_purchase", { _id: e.id, _reason: x }) }
    : e.kind === "transfer" && (r.manager_user_id === ctx.me || isAdm) && ["pending", "disputed"].includes(r.status)
      ? { title: "Cancel this transfer?", desc: `${formatSAR(e.amount)} — the transfer is cancelled and kept in history.`, label: "Reason (optional)", required: false, action: "Cancel transfer", ok: "Transfer cancelled", fn: (x: string) => rpc("pm_cancel_transfer", { _id: e.id, _reason: x }) }
    : e.kind === "return" && isMine && ["pending", "disputed"].includes(r.status)
      ? { title: "Cancel this return?", desc: `${formatSAR(e.amount)} — the return is cancelled and kept in history.`, label: "Reason (optional)", required: false, action: "Cancel return", ok: "Return cancelled", fn: (x: string) => rpc("pm_cancel_return", { _id: e.id, _reason: x }) }
    : null;
  const delWhy = delAction ? "" : locked ? "Day is locked" : e.status === "voided" || e.status === "cancelled" ? "Already removed." : "Confirmed or verified entries can't be deleted by you.";
  const openInvoice = async () => { try { window.open(await invoiceUrl(r.invoice_path), "_blank", "noopener"); } catch (x) { toast.error(friendlyLedgerError(x)); } };

  return (
    <div className="rounded-xl border border-border/60 bg-card">
      <div className={lead ? "flex items-center pl-2.5" : undefined}>
      {lead}
      <Button variant="ghost" className="grid h-auto w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-2 rounded-lg px-2.5 py-2 text-left active:bg-muted/50" onClick={() => setOpen(true)}>
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold leading-tight sm:text-base">{e.who.replace(/^Self Recorded · /, "")}<FeatureHint id={`pm.entry.${e.kind}`} /></span>
          <span className="mt-0.5 block min-w-0 truncate text-xs font-normal text-muted-foreground">{ctx.name(e.kind === "transfer" ? e.purchaser : (r.created_by ?? e.purchaser))}<FeatureHint id="pm.entry.identity" /></span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cn("block whitespace-nowrap text-base font-bold leading-tight tabular-nums sm:text-lg", e.kind === "transfer" ? "text-success" : "text-foreground", ["voided", "cancelled", "declined"].includes(e.status) && "line-through opacity-60")}>{e.kind === "transfer" ? "+ " : e.kind === "request" ? "" : "− "}{formatSAR(e.amount)}<FeatureHint id="pm.entry.amount" /></span>
          <span className={cn("mt-0.5 inline-block rounded-full px-1.5 py-px text-[9px] font-bold uppercase", M.tone)}>{e.kind === "purchase" ? "Purchase" : e.kind === "transfer" ? "Received" : e.kind === "return" ? "Returned" : M.label}</span>
        </span>
      </Button>
      </div>
      {extra}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-0 overflow-hidden p-0">
          <DialogHeader className="border-b border-border/60 p-4 text-left">
            <DialogTitle className="flex items-center gap-2 text-base"><span className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", M.tone)}><M.icon className="h-4 w-4" /></span><span className="min-w-0 truncate">{M.label}</span><FeatureHint id="pm.d.detail" /></DialogTitle>
            <p className="pt-1 text-2xl font-bold tabular-nums">{formatSAR(e.amount)}</p>
            <div className="flex flex-wrap gap-1 pt-1">
              {e.kind === "purchase" && <PayBadge t={r.payment_type} />}
              <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", statusTone)}>{STATUS_LABEL[e.status]}<FeatureHint id="pm.entry.status" /></span>
              {e.kind === "purchase" && r.status === "valid" && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold">{r.admin_override ? "Admin Override Verified" : VERIFY_LABEL[r.verification_status]}</span>}
              {r.entry_method === "self_recorded" && <span className="rounded-full bg-sky-500/15 px-2 py-0.5 text-[10px] font-bold text-sky-700 dark:text-sky-400">Self Recorded · {VERIFY_LABEL[r.verification_status] ?? "Pending Verification"}</span>}
              {r.owner_type === "admin" && <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-400">Admin Own Entry</span>}
              {r.owner_type !== "admin" && (e.kind === "purchase" || e.kind === "return") && r.created_by !== r.purchaser_user_id && <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">Added by Admin</span>}
              {locked && <span className="flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold"><Lock className="h-3 w-3" />Day locked<FeatureHint id="pm.entry.lock" /></span>}
            </div>
          </DialogHeader>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 text-xs">
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1">
            <dt className="text-muted-foreground">Created by<FeatureHint id="pm.entry.identity" /></dt><dd>{ctx.name(e.by)}{e.by !== e.purchaser && e.kind !== "transfer" && e.kind !== "request" ? " (Admin)" : ""}</dd>
            <dt className="text-muted-foreground">Ledger owner<FeatureHint id="pm.entry.identity" /></dt><dd>{ctx.name(e.purchaser)}</dd>
            <dt className="text-muted-foreground">Shop<FeatureHint id="pm.f.shop" /></dt><dd>{ctx.shopName(e.shop)}</dd>
            <dt className="text-muted-foreground">Status<FeatureHint id="pm.entry.status" /></dt><dd>{STATUS_LABEL[e.status]}</dd>
            <dt className="text-muted-foreground">Business date<FeatureHint id="pm.date" /></dt><dd>{r.business_date}</dd>
            <dt className="text-muted-foreground">Created at<FeatureHint id="pm.entry.time" /></dt><dd>{formatPmTime(e.at)}</dd>
            {e.kind === "transfer" && r.entry_method === "self_recorded" ? <><dt className="text-muted-foreground">Entry method<FeatureHint id="pm.entry.transfer" /></dt><dd>Self Recorded (not Manager-confirmed)</dd><dt className="text-muted-foreground">Received from<FeatureHint id="pm.money.source" /></dt><dd>{r.received_source === "manager" ? `Manager · ${ctx.name(r.received_from_user)}` : (r.received_source === "shop_cash" ? "Shop Cash" : r.received_source === "admin" ? "Admin" : "Other")}</dd><dt className="text-muted-foreground">Verification<FeatureHint id="pm.entry.status" /></dt><dd>{VERIFY_LABEL[r.verification_status] ?? "Pending Verification"}{r.verified_by ? ` · ${ctx.name(r.verified_by)}` : ""}{r.verification_note ? ` · ${r.verification_note}` : ""}</dd></>
            : e.kind === "transfer" && <><dt className="text-muted-foreground">Cash provider<FeatureHint id="pm.entry.transfer" /></dt><dd>{r.manager_user_id === r.purchaser_user_id ? "Admin direct funding" : ctx.name(r.manager_user_id)}</dd>{r.responded_at && <><dt className="text-muted-foreground">Responded at<FeatureHint id="pm.entry.time" /></dt><dd>{formatPmTime(r.responded_at)}</dd></>}</>}
            {e.kind === "return" && <><dt className="text-muted-foreground">Returned to<FeatureHint id="pm.entry.return" /></dt><dd>{r.manager_user_id === r.purchaser_user_id ? "Admin own return" : ctx.name(r.manager_user_id)}</dd></>}
            {e.kind === "purchase" && r.verified_at && <><dt className="text-muted-foreground">Verified at<FeatureHint id="pm.v.verified" /></dt><dd>{formatPmTime(r.verified_at)}</dd></>}
            <dt className="text-muted-foreground">Transaction ref<FeatureHint id="pm.entry.reference" /></dt><dd className="font-mono">{e.id.slice(0, 8).toUpperCase()}</dd>
            <dt className="text-muted-foreground">Ledger<FeatureHint id="pm.closing.status" /></dt><dd>{locked ? "Locked" : "Open"}</dd>
            {r.reference && <><dt className="text-muted-foreground">Reference<FeatureHint id="pm.field.reference" /></dt><dd>{r.reference}</dd></>}
            {e.kind === "purchase" && <><dt className="text-muted-foreground">Company<FeatureHint id="pm.new.company" /></dt><dd>{companyName(r.company_id)}</dd><dt className="text-muted-foreground">Payment<FeatureHint id="pm.new.pay" /></dt><dd>{PM_PAY_LABEL[r.payment_type ?? "cash"]}{r.bank_reference ? ` · Ref ${r.bank_reference}` : ""}</dd><dt className="text-muted-foreground">Invoice no.<FeatureHint id="pm.new.invoiceno" /></dt><dd>{r.invoice_number ?? "—"}</dd><dt className="text-muted-foreground">Verification<FeatureHint id="pm.entry.status" /></dt><dd>{r.admin_override ? "Admin Override Verified" : VERIFY_LABEL[r.verification_status]}{r.verified_by ? ` · ${ctx.name(r.verified_by)}` : ""}{r.verification_note ? ` · ${r.verification_note}` : ""}</dd></>}
            {e.kind === "return" && r.counted_halalas != null && <><dt className="text-muted-foreground">Manager counted<FeatureHint id="pm.field.counted" /></dt><dd>{formatSAR(r.counted_halalas)}</dd><dt className="text-muted-foreground">Difference<FeatureHint id="pm.field.counted" /></dt><dd className={r.counted_halalas !== r.amount_halalas ? "font-bold text-destructive" : ""}>{formatSAR(r.amount_halalas - r.counted_halalas)}</dd></>}
            {e.note && <><dt className="text-muted-foreground">Note<FeatureHint id="pm.field.note" /></dt><dd>{e.note}</dd></>}
            {(r.dispute_reason || r.dispute_note) && <><dt className="text-muted-foreground">Dispute<FeatureHint id="pm.transfer.dispute" /></dt><dd className="text-destructive">{r.dispute_reason || r.dispute_note}</dd></>}
            {(r.cancel_reason || r.void_reason) && <><dt className="text-muted-foreground">Reason<FeatureHint id="pm.field.reason" /></dt><dd>{r.cancel_reason || r.void_reason}</dd></>}
          </dl>
          {r.invoice_path && <Button size="sm" variant="outline" className="rounded-lg" onClick={openInvoice}><FileImage className="mr-1 h-3.5 w-3.5" />View invoice attachment<FeatureHint id="pm.d.attachment" /></Button>}
          <div className="flex flex-wrap gap-2">
            {e.kind === "transfer" && r.entry_method === "self_recorded" && r.status === "confirmed" && r.verification_status !== "verified" && !locked
              && (ctx.acc?.is_admin || ((ctx.keys.has("verification.verify_cash") || ctx.keys.has("verification.verify")) && ctx.me !== r.created_by && ctx.me !== r.purchaser_user_id)) && <>
              <Button size="sm" className="rounded-lg" onClick={() => (ctx.me === r.created_by || ctx.me === r.purchaser_user_id)
                ? setReason({ title: "Admin Override Verify", desc: formatSAR(e.amount), label: "Override reason", required: true, action: "Verify", ok: "Money Received verified (override)", fn: (x: string) => rpc("pm_verify_cash", { _id: e.id, _approve: true, _note: x }) })
                : act("pm_verify_cash", { _id: e.id, _approve: true, _note: null }, "Money Received verified")}>Verify<FeatureHint id="pm.v.detail.cash" /></Button>
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setReason({ title: "Reject Money Received", desc: formatSAR(e.amount), label: "Reason", required: true, action: "Reject", ok: "Money Received rejected", fn: (x: string) => rpc("pm_verify_cash", { _id: e.id, _approve: false, _note: x }) })}>Reject<FeatureHint id="pm.v.reject.cash" /></Button>
            </>}
            {e.kind === "transfer" && isMine && r.status === "pending" && <>
              <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: e.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm Received<FeatureHint id="pm.transfer.confirm" /></Button>
              <Button size="sm" variant="outline" className="rounded-lg" onClick={() => setReason({ title: "Dispute Transfer", desc: formatSAR(e.amount), label: "What is wrong?", required: true, action: "Dispute", ok: "Transfer disputed", fn: (x: string) => rpc("pm_respond_transfer", { _id: e.id, _action: "dispute", _reason: x }) })}>Dispute<FeatureHint id="pm.transfer.dispute" /></Button>
            </>}
            {e.kind === "transfer" && isMine && r.status === "disputed" && <Button size="sm" className="rounded-lg" onClick={() => act("pm_respond_transfer", { _id: e.id, _action: "confirm", _reason: null }, "Cash receipt confirmed")}>Confirm after all<FeatureHint id="pm.transfer.confirm" /></Button>}
            {e.kind === "return" && isMine && r.status === "disputed" && <Button size="sm" className="rounded-lg" onClick={() => setFixR(r)}>Submit corrected return<FeatureHint id="pm.return.correct" /></Button>}
            {ctx.acc?.is_admin && e.kind === "transfer" && ["pending", "disputed"].includes(r.status) && !isMine &&
              <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReason({ title: "Admin Override: Confirm Receipt", desc: `${formatSAR(e.amount)} to ${ctx.name(e.purchaser)}. Confirms on the Purchaser's behalf; recorded as an Admin override.`, label: "Override reason", required: true, action: "Confirm (Admin Override)", ok: "Transfer confirmed by Admin override", fn: (x: string) => rpc("pm_admin_confirm_transfer", { _id: e.id, _reason: x }) })}>Admin confirm<FeatureHint id="pm.admin.confirm" /></Button>}
            {ctx.acc?.is_admin && e.kind === "return" && r.status === "pending" && r.manager_user_id !== ctx.me && !isMine &&
              <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReview(r)}>Admin count & confirm<FeatureHint id="pm.return.review" /></Button>}
            {ctx.acc?.is_admin && e.kind === "return" && r.status === "disputed" && <>
              {!!r.counted_halalas && <Button size="sm" variant="outline" className="rounded-lg border-primary/40 text-primary" onClick={() => setReason({ title: "Resolve: Accept Counted Amount", desc: `Declared ${formatSAR(r.amount_halalas)}, counted ${formatSAR(r.counted_halalas)}. The original stays as cancelled and a confirmed return of ${formatSAR(r.counted_halalas)} is created. The ${formatSAR(r.amount_halalas - r.counted_halalas)} difference stays in the Purchaser's balance.`, label: "Reason", required: true, action: "Accept counted amount", ok: "Dispute resolved", fn: (x: string) => rpc("pm_admin_resolve_return", { _id: e.id, _action: "accept_counted", _reason: x }) })}>Accept counted<FeatureHint id="pm.admin.return.resolve" /></Button>}
              <Button size="sm" variant="ghost" className="rounded-lg text-destructive" onClick={() => setReason({ title: "Resolve: Cancel Return", desc: "The disputed return is cancelled; its amount goes back to the Purchaser's balance.", label: "Reason", required: true, action: "Cancel return", ok: "Dispute resolved", fn: (x: string) => rpc("pm_admin_resolve_return", { _id: e.id, _action: "cancel", _reason: x }) })}>Admin cancel<FeatureHint id="pm.admin.return.resolve" /></Button>
            </>}
            {e.kind === "request" && isMine && r.status === "open" && <Button size="sm" variant="ghost" className="rounded-lg" onClick={() => act("pm_close_request", { _id: e.id, _status: "cancelled" }, "Request cancelled")}>Cancel request<FeatureHint id="pm.request.decline" /></Button>}
          </div>
          {(isAdm || ctx.keys.has("daily.view_edit_history")) && <EditHistory audit={audit ?? []} companyName={companyName} />}
        </div>
        <div className="grid grid-cols-3 gap-2 border-t border-border/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <Button variant="outline" className="h-11 rounded-xl" disabled={!canEdit} title={editWhy} onClick={() => setEditP(r)}><Pencil className="mr-1 h-4 w-4" />Edit<FeatureHint id="pm.d.edit" /></Button>
          <Button variant="destructive" className="h-11 rounded-xl" disabled={!delAction} title={delWhy} onClick={() => delAction && setReason(delAction)}><Trash2 className="mr-1 h-4 w-4" />Delete<FeatureHint id="pm.d.delete" /></Button>
          <Button className="h-11 rounded-xl" disabled={!isAdm && !ctx.keys.has("daily.share_entry") && !ctx.keys.has("daily.export_entry")} title="Needs Share Individual Entry permission" onClick={() => setShareOpen(true)}><Share2 className="mr-1 h-4 w-4" />Share<FeatureHint id="pm.d.share" /></Button>
        </div>
        {(!canEdit || !delAction) && (editWhy || delWhy) && <p className="px-4 pb-3 text-center text-[10px] text-muted-foreground">{locked ? "This day is locked — an Admin must reopen it to change entries." : editWhy || delWhy}</p>}
        </DialogContent>
      </Dialog>
      <ShareEntryDialog open={shareOpen} onClose={() => setShareOpen(false)} e={e} companyName={companyName} />
      <PurchaseDialog open={!!editP} edit={editP} onClose={() => setEditP(null)} />
      <ReturnCashDialog open={!!fixR} replaces={fixR} onClose={() => setFixR(null)} />
      <ReviewReturnDialog ret={review} onClose={() => setReview(null)} />
      <ReasonDialog state={reason} onClose={() => setReason(null)} />
    </div>
  );
}

function CompanySummary({ purchases, companyName, date }: { purchases: Purchase[]; companyName: (id: string) => string; date: string }) {
  const ctx = usePmCtx();
  const [q, setQ] = useState(""); const [open, setOpen] = useState<string | null>(null);
  const valid = purchases.filter((p) => p.status === "valid");
  const groups = useMemo(() => {
    const m = new Map<string, Purchase[]>();
    for (const p of valid) m.set(p.company_id, [...(m.get(p.company_id) ?? []), p]);
    return [...m.entries()].map(([id, list]) => ({ id, name: companyName(id), list, total: list.reduce((s, p) => s + p.amount_halalas, 0) }))
      .filter((g) => !q || g.name.toLowerCase().includes(q.toLowerCase())).sort((a, b) => b.total - a.total);
  }, [valid, q, companyName]);
  const total = valid.reduce((s, p) => s + p.amount_halalas, 0);
  return (
    <section className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-sm font-semibold"><Building2 className="h-4 w-4" />Company-wise purchases · {date}<FeatureHint id="pm.company_summary" /></p>
        <p className="text-right text-xs text-muted-foreground">{valid.length} entries<span className="block font-bold text-foreground">{formatSAR(total)}</span></p>
      </div>
      <div className="relative"><Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search company" className="h-9 rounded-xl pl-9" /></div>
      {!groups.length ? <p className="py-4 text-center text-xs text-muted-foreground">No valid purchases for these filters.</p> : groups.map((g) => (
        <div key={g.id} className="rounded-xl bg-muted/40">
          <button className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm" onClick={() => setOpen(open === g.id ? null : g.id)}>
            <span className="flex-1 font-semibold">{g.name}<span className="block text-[11px] font-normal text-muted-foreground">Purchases: {g.list.length}</span></span>
            <span className="font-bold tabular-nums">{formatSAR(g.total)}</span><ChevronDown className={cn("h-4 w-4", open === g.id && "rotate-180")} />
          </button>
          {open === g.id && <div className="space-y-1 px-3 pb-2">{g.list.map((p) => <p key={p.id} className="flex justify-between text-[11px] text-muted-foreground"><span>{formatPmTime(p.created_at)} · {ctx.name(p.purchaser_user_id)} · {ctx.shopName(p.shop_id)}{p.invoice_number ? ` · #${p.invoice_number}` : ""}</span><span className="font-semibold text-foreground">{formatSAR(p.amount_halalas)}</span></p>)}</div>}
        </div>
      ))}
    </section>
  );
}

const PAY_TONE: Record<string, string> = { cash: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400", bank: "bg-sky-500/10 text-sky-700 dark:text-sky-400", due: "bg-amber-500/15 text-amber-700 dark:text-amber-400" };
function PayBadge({ t }: { t?: string | null }) {
  const k = t ?? "cash";
  return <span className={cn("rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase", PAY_TONE[k])}>{PM_PAY_LABEL[k]}<FeatureHint id={`pm.s.${k}`} /></span>;
}

export function SummaryCard({ given, cash, bank, due, remaining, single, returned, today, loaded }: { given?: number; cash: number; bank: number; due: number; remaining?: number; single: boolean; returned?: number; today: boolean; loaded: boolean }) {
  const v = (n?: number) => (loaded && n !== undefined ? formatSAR(n) : "…");
  const rows: [string, string, string, boolean?][] = [
    ["Total Cash Received", v(given), "pm.s.received"], ["Cash Purchase", v(cash), "pm.s.cash"], ["Bank Purchase", v(bank), "pm.s.bank"], ["Due Purchase", v(due), "pm.s.due"], ["Total Purchase", v(cash + bank + due), "pm.s.total", true],
  ];
  const neg = (remaining ?? 0) < 0;
  return (
    <section className="overflow-hidden rounded-2xl border border-border/60 bg-card">
      <p className="px-3 pt-1.5 text-[11px] font-semibold uppercase text-muted-foreground">{today ? "Today's" : "Day's"} Financial Summary<FeatureHint id="pm.summary" /></p>
      <div className="divide-y divide-border/40 px-3">
        {rows.map(([l, val, h, strong]) => (
          <div key={l} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 py-0.5 text-xs">
            <span className="flex min-w-0 items-center gap-1 text-muted-foreground">{l}<FeatureHint id={h} /></span>
            <span className={cn("shrink-0 tabular-nums", strong ? "font-bold text-foreground" : "font-semibold")}>{val}</span>
          </div>
        ))}
      </div>
      <div className={cn("grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 px-3 py-1.5", neg ? "bg-destructive/10" : "bg-primary/10")}>
        <span className="flex items-center gap-1 text-xs font-semibold">Cash Remaining<FeatureHint id="pm.bal.remaining" /></span>
        <span className="text-right">
          <span className={cn("block text-lg font-bold leading-tight tabular-nums", neg ? "text-destructive" : "text-primary")}>{single ? v(remaining) : "—"}</span>
          {!single ? <span className="block max-w-32 text-[10px] text-muted-foreground">Pick one purchaser & shop</span> : returned ? <span className="text-[10px] text-muted-foreground">after {formatSAR(returned)} returned</span> : null}
        </span>
      </div>
    </section>
  );
}

const FIELD_LABEL: Record<string, string> = { amount_halalas: "Amount", payment_type: "Payment type", company_id: "Company", invoice_number: "Invoice no.", invoice_path: "Invoice attachment", notes: "Notes", bank_reference: "Bank reference", verification_status: "Verification" };
function EditHistory({ audit, companyName }: { audit: any[]; companyName: (id: string) => string }) {
  const ctx = usePmCtx();
  const [open, setOpen] = useState(true);
  const fmt = (k: string, v: any) => v == null || v === "" ? "—" : k === "amount_halalas" ? formatSAR(v) : k === "company_id" ? companyName(v) : k === "payment_type" ? PM_PAY_LABEL[v] ?? v : k === "invoice_path" ? "file attached" : k === "verification_status" ? VERIFY_LABEL[v] ?? v : String(v);
  const edits = audit.filter((a) => /edit|correct/.test(a.action) && a.old_data && a.new_data);
  return (
    <section className="rounded-xl border border-border/60">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between px-3 py-2 text-xs font-semibold"><span className="flex items-center gap-1">Edit History<FeatureHint id="pm.d.history" /></span><ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} /></button>
      {open && <div className="space-y-2 border-t border-border/60 p-3">
        {!edits.length && <p className="text-[11px] text-muted-foreground">No edits have been made to this entry.</p>}
        {edits.map((a) => {
          const keys = Object.keys(FIELD_LABEL).filter((k) => k !== "verification_status" && JSON.stringify(a.old_data?.[k] ?? null) !== JSON.stringify(a.new_data?.[k] ?? null) && k in a.new_data);
          return (
            <div key={a.id} className="rounded-lg bg-muted/40 p-2">
              <p className="text-[11px] font-semibold">Edited by {ctx.name(a.actor)} <span className="font-normal text-muted-foreground">· {formatPmTime(a.created_at)}</span></p>
              {keys.map((k) => <p key={k} className="text-[11px]"><span className="text-muted-foreground">{FIELD_LABEL[k]}:</span> {fmt(k, a.old_data[k])} → <b>{fmt(k, a.new_data[k])}</b></p>)}
              {a.reason && <p className="text-[11px] text-muted-foreground">Reason: {a.reason}</p>}
            </div>
          );
        })}
        {!!audit.length && <div className="pt-1"><p className="mb-1 text-[11px] font-semibold">Activity</p>
          {audit.map((a) => <p key={a.id} className="text-[11px] text-muted-foreground">{formatPmTime(a.created_at)} · {ctx.name(a.actor)} · <b className="text-foreground">{a.action.replaceAll("_", " ")}</b>{a.reason && !/edit/.test(a.action) ? ` · ${a.reason}` : ""}</p>)}
        </div>}
      </div>}
    </section>
  );
}

function ShareEntryDialog({ open, onClose, e, companyName }: { open: boolean; onClose: () => void; e: Entry; companyName: (id: string) => string }) {
  const ctx = usePmCtx(); const r = e.raw;
  const [busy, setBusy] = useState(false);
  const rows: [string, string][] = [
    ["Transaction", KIND_META[e.kind].label], [e.kind === "purchase" ? "Company" : "Source / To", e.kind === "purchase" ? companyName(r.company_id) : e.who], ["Amount", formatSAR(e.amount)],
    ...(e.kind === "purchase" ? [["Payment type", PM_PAY_LABEL[r.payment_type ?? "cash"]] as [string, string]] : []),
    ["Business date", r.business_date], ["Ledger owner", ctx.name(e.purchaser)], ["Shop", ctx.shopName(e.shop)],
    ["Status", e.kind === "purchase" && r.status === "valid" ? (r.admin_override ? "Admin Override Verified" : VERIFY_LABEL[r.verification_status]) : STATUS_LABEL[e.status]], ["Reference", e.id.slice(0, 8).toUpperCase()],
  ];
  const input: PdfInput = { title: `${KIND_META[e.kind].label} Statement`, subtitle: `${ctx.name(e.purchaser)} · ${ctx.shopName(e.shop)} · ${r.business_date}`, filters: [], summary: rows, head: ["Field", "Value"], body: [], fileName: `PM_${KIND_META[e.kind].label.replace(/\s/g, "_")}_${e.id.slice(0, 8)}.pdf` };
  const text = [`*${input.title}*`, ...rows.map(([k, v]) => `${k}: ${v}`)].join("\n");
  const share = async (files: File[] | null) => {
    if (busy) return; setBusy(true);
    try {
      const nav = navigator as any;
      if (files) {
        if (nav.share && nav.canShare?.({ files })) { await nav.share({ files, text: input.title }); }
        else { for (const f of files) { const u = URL.createObjectURL(f); const a = document.createElement("a"); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 4000); } toast.message("File sharing isn't supported here — the file was downloaded so you can share it manually."); }
      } else if (nav.share) { await nav.share({ text }); }
      else { window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener"); }
    } catch (x: any) { if (x?.name !== "AbortError") toast.error(friendlyLedgerError(x)); } finally { setBusy(false); }
  };
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader><DialogTitle className="flex items-center gap-1">Share Entry<FeatureHint id="pm.d.share" /></DialogTitle></DialogHeader>
        <div className="grid gap-2">
          <Button variant="outline" className="h-11 justify-start rounded-xl" disabled={busy} onClick={() => share([new File([buildPmPdf(input)], input.fileName, { type: "application/pdf" })])}><FileImage className="mr-2 h-4 w-4" />Share as PDF<FeatureHint id="pm.d.pdf" /></Button>
          <Button variant="outline" className="h-11 justify-start rounded-xl" disabled={busy} onClick={async () => share(await statementImages(input, ctx.name(e.purchaser), r.business_date, input.fileName.replace(/\.pdf$/, "")))}><FileImage className="mr-2 h-4 w-4" />Share as Image<FeatureHint id="pm.d.images" /></Button>
          <Button variant="outline" className="h-11 justify-start rounded-xl" disabled={busy} onClick={() => share(null)}><Share2 className="mr-2 h-4 w-4" />Share Text Summary<FeatureHint id="pm.d.share.text" /></Button>
        </div>
        <p className="text-[11px] text-muted-foreground">Opens your device's share screen so you can pick WhatsApp or another app and the recipient.</p>
      </DialogContent>
    </Dialog>
  );
}

function addDays(d: string, n: number) { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
export function fmtShort(d: string) { const x = new Date(d + "T12:00:00Z"); return x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }); }

export function QuickDates({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const today = riyadhToday(); const yest = addDays(today, -1);
  const custom = date !== today && date !== yest;
  const [open, setOpen] = useState(false);
  const pill = (on: boolean) => cn("h-9 min-w-0 rounded-full px-2 text-xs font-semibold transition", on ? "border-primary bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:bg-muted");
  return (
    <div className="grid w-full grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-1.5">
      <Button variant="outline" className={pill(date === yest)} onClick={() => onPick(yest)}>Yesterday<FeatureHint id="pm.date.yesterday" /></Button>
      <Button variant="outline" className={pill(date === today)} onClick={() => onPick(today)}>Today<FeatureHint id="pm.date.today" /></Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" aria-label="Pick a date" title={custom ? `Selected ${fmtShort(date)}` : "Calendar"} className={cn(pill(custom), "relative justify-center px-0")}>
            <CalendarDays className="h-4 w-4 shrink-0" /><FeatureHint id="pm.date.calendar" />{custom && <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="z-[60] w-auto rounded-2xl p-1.5">
          <Calendar mode="single" selected={new Date(date + "T12:00:00")} defaultMonth={new Date(date + "T12:00:00")}
            disabled={{ after: new Date(today + "T12:00:00") }}
            onSelect={(d) => { if (!d) return; const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; onPick(s); setOpen(false); }}
            className="pointer-events-auto" />
        </PopoverContent>
      </Popover>
    </div>
  );
}

/** Purchasers whose entries this user may see in the selected shop/date (RLS decides). */
function useSameShopPeers(on: boolean, shop: string, date: string) {
  const { data = [] } = useQuery({
    queryKey: ["pm", "same-shop-peers", shop, date], enabled: on && !!shop, staleTime: 30_000,
    queryFn: async () => {
      const sb = supabase as any;
      const r = await Promise.all(["purchaser_purchase_entries", "purchaser_cash_transfers"].map((t) => sb.from(t).select("purchaser_user_id").eq("shop_id", shop).eq("business_date", date).limit(1000)));
      return [...new Set(r.flatMap((x: any) => (x.data ?? []).map((y: any) => y.purchaser_user_id as string)))];
    },
  });
  return data as string[];
}

/** Filtered Daily Entries statement (PDF/images input) — shared by Daily Entries and Verification Share. */
export function dailyStatementInput(rows: Entry[], o: { date: string; ownerLabel: string; shopLabel: string; filters: string[]; name: (id?: string | null) => string }): PdfInput {
  const cnt = (k: string, st: string[]) => rows.filter((x) => x.kind === k && st.includes(x.status));
  const pv = cnt("purchase", ["valid"]); const ps = (t: string) => pv.filter((x) => (x.raw.payment_type ?? "cash") === t).reduce((a, x) => a + x.amount, 0);
  return {
    title: "Daily Entries Statement", subtitle: `Business date ${o.date} · Ledger: ${o.ownerLabel} · Shop: ${o.shopLabel}`, filters: o.filters,
    summary: [["Entries", String(rows.length)], ["Cash Received (confirmed)", formatSAR(cnt("transfer", ["confirmed"]).reduce((a, x) => a + x.amount, 0))], ["Cash Purchase", formatSAR(ps("cash"))], ["Bank Purchase", formatSAR(ps("bank"))], ["Due Purchase", formatSAR(ps("due"))], ["Total Purchase", formatSAR(ps("cash") + ps("bank") + ps("due"))], ["Cash Returned (confirmed)", formatSAR(cnt("return", ["confirmed"]).reduce((a, x) => a + x.amount, 0))]],
    head: ["Time", "Type", "Company / Source", "Payment", "Amount", "Status", "Created by"], rightCols: [4],
    body: rows.map((x) => [formatPmTime(x.at), KIND_META[x.kind].label, x.who, x.kind === "purchase" ? (x.raw.payment_type ?? "cash").toUpperCase() : "—", formatSAR(x.amount), x.kind === "purchase" && x.status === "valid" ? (x.raw.admin_override ? "Override Verified" : VERIFY_LABEL[x.raw.verification_status]) : STATUS_LABEL[x.status], o.name(x.by)]),
    fileName: `PM_Daily_${safeName(o.ownerLabel)}_${o.date}.pdf`,
  };
}

/** Daily Entries main Share flow (format pick, native share, fallback) — permission comes from pmExportAccess(..., "daily"). */
export function useStatementShare(exportRights: { pdf: boolean; images: boolean; any: boolean }, ownerLabel: string, date: string) {
  const ctx = usePmCtx();
  const [pickFmt, setPickFmt] = useState<{ inp: PdfInput; base: string } | null>(null);
  const [sharing, setSharing] = useState(false);
  const [ready, setReady] = useState<{ files: File[]; base: string; unsupported: boolean; summary: string } | null>(null);
  const shareFiles = async (files: File[], base: string) => {
    try { await (navigator as any).share({ files, title: base }); setReady(null); }
    catch (e: any) { if (e?.name === "AbortError") { setReady(null); return; } throw e; }
  };
  const runShare = async (job: { inp: PdfInput; base: string }, fmt: "pdf" | "images") => {
    setPickFmt(null); setSharing(true);
    try {
      const files = fmt === "pdf"
        ? [new File([buildPmPdf(job.inp)], `${job.base}.pdf`, { type: "application/pdf" })]
        : (await statementImages(job.inp, ownerLabel, date, job.base)).map((f, i, a) => new File([f], a.length > 1 ? `${job.base} - ${i + 1}.png` : `${job.base}.png`, { type: "image/png" }));
      const nav: any = navigator;
      const summary = [job.base, ...job.inp.summary.map(([k, v]) => `${k}: ${v}`)].join("\n");
      if (!nav.canShare?.({ files })) { setReady({ files, base: job.base, unsupported: true, summary }); return; }
      // Images are drawn asynchronously; if the browser drops the tap permission, offer a one-tap "Share now".
      try { await shareFiles(files, job.base); }
      catch (e: any) { if (e?.name === "NotAllowedError") setReady({ files, base: job.base, unsupported: false, summary }); else throw e; }
    } catch (e: any) { toast.error(`Could not create the file: ${e?.message ?? e}`); }
    finally { setSharing(false); }
  };
  const start = (rows: Entry[], inp: PdfInput, shopName?: string) => {
    const shopIds = [...new Set(rows.map((x) => x.raw.shop_id).filter(Boolean))];
    const base = pmShareName(shopName ?? (shopIds.length === 1 ? ctx.shopName(shopIds[0]) : "All Shops"), date);
    const job = { inp: { ...inp, fileName: `${base}.pdf` }, base };
    if (exportRights.pdf && exportRights.images) { setPickFmt(job); return; }
    void runShare(job, exportRights.pdf ? "pdf" : "images");
  };
  const dialogs = <>
    <Dialog open={!!pickFmt} onOpenChange={(o) => !o && setPickFmt(null)}>
      <DialogContent className="max-w-xs">
        <DialogHeader><DialogTitle>Share {pickFmt?.base}</DialogTitle></DialogHeader>
        <div className="grid gap-2">
          <Button onClick={() => pickFmt && runShare(pickFmt, "pdf")}><Share2 className="h-4 w-4" />Share as PDF<FeatureHint id="pm.d.pdf" /></Button>
          <Button variant="outline" onClick={() => pickFmt && runShare(pickFmt, "images")}><FileImage className="h-4 w-4" />Share as Images<FeatureHint id="pm.d.images" /></Button>
        </div>
      </DialogContent>
    </Dialog>
    <Dialog open={!!ready} onOpenChange={(o) => !o && setReady(null)}>
      <DialogContent className="max-w-xs">
        <DialogHeader><DialogTitle>{ready?.base}</DialogTitle></DialogHeader>
        {ready?.unsupported ? <>
          <p className="text-sm text-muted-foreground">Direct file sharing is not supported by this browser.</p>
          <div className="grid gap-2">
            <Button onClick={() => { for (const f of ready.files) { const u = URL.createObjectURL(f); const a = document.createElement("a"); a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000); } setReady(null); }}><Download className="h-4 w-4" />Download {ready.files.length > 1 ? `${ready.files.length} files` : ready.files[0]?.name.endsWith(".pdf") ? "PDF" : "Image"}<FeatureHint id="pm.d.download" /></Button>
            <Button variant="outline" onClick={async () => { try { await navigator.clipboard.writeText(ready.summary); toast.success("Summary copied"); } catch { toast.error("Could not copy"); } }}>Copy Summary<FeatureHint id="pm.d.copy" /></Button>
          </div>
        </> : ready && <Button onClick={() => shareFiles(ready.files, ready.base).catch((e) => toast.error(`Could not share: ${e?.message ?? e}`))}><Share2 className="h-4 w-4" />Share now<FeatureHint id="pm.d.share.now" /></Button>}
      </DialogContent>
    </Dialog>
  </>;
  return { start, sharing, dialogs };
}
