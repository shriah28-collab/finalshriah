import { createFileRoute } from "@tanstack/react-router";
import { PickSelect } from "@/components/purchaser/pick-select";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownCircle, ArrowUpCircle, Building2, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock, History, Lock,
  PackagePlus, Settings2, ShieldCheck, ShoppingBasket, Store, Users, Wallet,
} from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { businessDate, useAssignments, useCompanies, usePmAccess, usePmSettings, usePmShops, usePmUsers, userLabel } from "@/lib/purchaser/api";
import { CompaniesPanel } from "@/components/purchaser/companies-panel";
import { AssignmentsPanel } from "@/components/purchaser/assignments-panel";
import { ModuleSettingsPanel, ShopAccessPanel } from "@/components/purchaser/shop-settings-panels";
import { ShopVerifiersPanel } from "@/components/purchaser/shop-verifiers-panel";
import { BalanceCards, DailyEntriesTab, PendingInbox } from "@/components/purchaser/daily-entries";
import { VerificationTab } from "@/components/purchaser/verification";
import { HistoryRecords } from "@/components/purchaser/history-records";
import { AdminOwnFundDialog, AdminOwnReturnDialog, AdminRecordReturnDialog, GiveCashDialog, PurchaseDialog, RequestCashDialog, ReturnCashDialog } from "@/components/purchaser/ledger-dialogs";
import { useBalance, useLedgerEntries, useMe } from "@/lib/purchaser/ledger-api";
import { formatSAR } from "@/lib/purchaser/money";
import { riyadhToday } from "@/lib/purchaser/money";
import { useHeaderShop } from "@/lib/purchaser/header-shop";
import { usePmShops as usePmShopList } from "@/lib/purchaser/api";

export const Route = createFileRoute("/_app/purchaser-management")({
  head: () => ({
    meta: [
      { title: "Purchaser Management" },
      { name: "description", content: "Companies, purchaser, manager and verifier assignments and shop scope for daily purchasing." },
      { property: "og:title", content: "Purchaser Management" },
      { property: "og:description", content: "Set up companies, purchasers, managers, verifiers and shop access." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PurchaserPage,
});

type Tab = "overview" | "daily" | "verification" | "history";
const TABS: { key: Tab; label: string; perm: string; icon: any }[] = [
  { key: "overview", label: "Overview", perm: "overview.view", icon: Wallet },
  { key: "daily", label: "Daily Entries", perm: "daily.view", icon: ClipboardList },
  { key: "verification", label: "Verification", perm: "verification.view", icon: ClipboardCheck },
  { key: "history", label: "Purchase Reports", perm: "history.view", icon: History },
];

function PurchaserPage() {
  const { data: acc, isLoading, error } = usePmAccess();
  const keys = useMemo(() => new Set(acc?.keys ?? []), [acc]);
  const tabs = TABS.filter((t) => keys.has(t.perm));
  // Management tab removed from navigation; its non-company sections stay reachable via a compact settings icon for authorized users.
  const canSetup = keys.has("management.view") && (keys.has("assignments.view") || keys.has("shop_scope.view") || keys.has("verification.manage_verifiers") || keys.has("settings.view") || keys.has("companies.edit") || keys.has("companies.status"));
  const [setupOpen, setSetupOpen] = useState(false);
  const [tab, setTab] = useState<Tab | null>(null);
  const cur = tab && tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;
  const { data: settings } = usePmSettings(keys.has("view"));
  const tz = settings?.business_timezone ?? "Asia/Riyadh";
  const { data: shopList = [] } = usePmShopList(keys.has("view"));
  const [hShop, setHShop] = useHeaderShop(shopList.map((s) => s.id));

  if (isLoading) return <div className="mx-auto max-w-5xl p-6"><div className="h-40 animate-pulse rounded-2xl bg-muted" /></div>;
  if (error || !keys.has("view") || !cur) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <h2 className="font-display text-xl font-semibold">Access Restricted</h2>
        <p className="mt-1 text-sm text-muted-foreground">You don't have access to Purchaser Management.</p>
      </div>
    );
  }

  const nav = <TabBar tabs={tabs} cur={cur} onPick={setTab} />;
  return (
    <div className={cn("mx-auto w-full max-w-5xl sm:px-2", cur === "daily" ? "space-y-2" : "space-y-2.5 pb-8")}>
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShoppingBasket className="h-[18px] w-[18px]" /></div>
          <h1 className="truncate font-display text-lg font-semibold tracking-tight sm:text-xl">Purchaser Management</h1>
        </div>
        <div className="flex items-center gap-1.5">
        {canSetup && <button type="button" aria-label="Purchaser setup" title="Purchaser setup" onClick={() => setSetupOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:bg-muted"><Settings2 className="h-4 w-4" /></button>}
        {shopList.length > 0 ? (
          <PickSelect aria-label="Shop" value={hShop} onChange={(e) => setHShop(e.target.value)} className="h-8 max-w-[9.5rem] truncate rounded-full border border-border bg-card px-2.5 text-xs font-semibold">
            {shopList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </PickSelect>
        ) : <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">No Shop Access</span>}
        </div>
      </div>
      {canSetup && (
        <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader><DialogTitle>Purchaser Setup</DialogTitle></DialogHeader>
            <Management keys={keys} />
          </DialogContent>
        </Dialog>
      )}

      {cur !== "daily" && cur !== "verification" && nav}
      {cur === "overview" && <Overview keys={keys} onDaily={() => setTab("daily")} headerShop={hShop} />}
      {cur === "daily" && <DailyEntriesTab nav={nav} headerShop={hShop} onHeaderShop={setHShop} />}
      {cur === "verification" && <VerificationTab headerShop={hShop} nav={nav} />}
      {cur === "history" && <HistoryRecords />}
    </div>
  );
}

function TabBar({ tabs, cur, onPick }: { tabs: typeof TABS; cur?: Tab; onPick: (t: Tab) => void }) {
  return (
      <div className="flex min-w-0 gap-1.5 overflow-x-auto">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => onPick(t.key)}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition", cur === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}>
            <t.icon className="h-3.5 w-3.5" />{t.label}
          </button>
        ))}
      </div>
  );
}

function Overview({ keys, onDaily, headerShop }: { keys: Set<string>; onDaily: () => void; headerShop?: string }) {
  const { data: acc } = usePmAccess();
  const canSeeSetup = keys.has("assignments.view") || keys.has("purchasers.view_assigned_purchasers") || keys.has("profile.view_own");
  const { data } = useAssignments(canSeeSetup);
  const { data: users = [] } = usePmUsers(canSeeSetup);
  const { data: shops = [] } = usePmShops();
  const { data: companies = [] } = useCompanies(keys.has("companies.view"));
  const [shop, setShop] = useState(headerShop ?? "");
  useEffect(() => { if (headerShop) setShop(headerShop); }, [headerShop]);
  const [pid, setPid] = useState("");
  const { data: me0 } = useMe();
  const uMap = new Map(users.map((u) => [u.id, u]));
  const sMap = new Map(shops.map((s) => [s.id, s.name]));
  const purchasers = (data?.assignments ?? []).filter((a) => a.is_active && a.responsibility === "purchaser" && (!shop || a.shop_ids.includes(shop)));
  const isAdmin0 = !!acc?.is_admin;
  const [view, setView] = useState<"mine" | "purchaser" | "all">("mine");
  const own = isAdmin0 && view === "mine";
  const sel = purchasers.filter((p) => !isAdmin0 || p.user_id !== me0).find((p) => p.user_id === pid) ?? purchasers.filter((p) => !isAdmin0 || p.user_id !== me0)[0];
  const names = (kind: "managers" | "verifiers") => sel ? (data?.[kind] ?? []).filter((m) => m.is_active && m.purchaser_user_id === sel.user_id).map((m) => userLabel(uMap.get(m.other_user_id))) : [];
  const mgr = names("managers"), ver = names("verifiers");
  const activeCompanies = companies.filter((c) => c.is_active).length;
  const steps = [!!sel, mgr.length > 0, ver.length > 0, !!sel?.shop_ids.length, activeCompanies > 0];
  const done = steps.filter(Boolean).length;

  const me = me0;
  const balShop = own ? (shop || shops[0]?.id) : sel ? (shop && sel.shop_ids.includes(shop) ? shop : sel.shop_ids[0]) : undefined;
  const balOwner = own ? me ?? undefined : sel?.user_id;
  const { data: bal } = useBalance(view === "all" ? undefined : balOwner, balShop, riyadhToday());
  const [dlg, setDlg] = useState<"" | "give" | "purchase" | "return" | "request" | "admin_return" | "own_fund" | "own_return">("");
  const isAdmin = !!acc?.is_admin; const isPur = !!acc?.responsibilities.includes("purchaser");
  const isSelf = sel?.user_id === me;
  const ACTIONS = (own ? ([
    ["own_fund", "My Cash Received", ArrowDownCircle, true],
    ["purchase", "Add Purchase (My Own)", PackagePlus, true],
    ["own_return", "Return My Cash", ArrowUpCircle, true],
  ] as const) : view === "all" ? ([] as const) : ([
    ["give", "Give Cash", ArrowDownCircle, keys.has("cash.give") && !isSelf],
    ["purchase", "Add Purchase", PackagePlus, (keys.has("purchases.create") && isPur) || isAdmin || ["cash", "bank", "due"].some((k) => keys.has(`purchases.create_${k}`))],
    ["return", "Return Cash", ArrowUpCircle, keys.has("returns.create") && isPur],
    ["admin_return", "Receive Cash Return (Admin)", ArrowUpCircle, isAdmin],
    ["request", "Request Cash", ArrowDownCircle, keys.has("cash.request") && isPur],
  ] as const)).filter((x) => x[3]);

  return (
    <div className="space-y-4">
      {isAdmin0 && (
        <div className="flex gap-1 rounded-2xl bg-muted/60 p-1">
          {([["mine", "My Own Ledger"], ["purchaser", "Select Purchaser"], ["all", "All Purchasers / Summary"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => setView(k)} className={cn("flex-1 rounded-xl px-2 py-1.5 text-[11px] font-semibold", view === k ? "bg-background shadow-sm" : "text-muted-foreground")}>{l}</button>
          ))}
        </div>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <PickSelect value={shop} onChange={(e) => { setShop(e.target.value); setPid(""); }} className="h-10 rounded-xl border border-border bg-background px-3 text-sm">
          <option value="">All my shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </PickSelect>
        {!own && view !== "all" && <PickSelect value={sel?.user_id ?? ""} onChange={(e) => setPid(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm" disabled={!purchasers.length}>
          {!purchasers.length && <option value="">No purchaser available</option>}
          {purchasers.filter((p) => !isAdmin0 || p.user_id !== me).map((p) => <option key={p.id} value={p.user_id}>{userLabel(uMap.get(p.user_id))}</option>)}
        </PickSelect>}
      </div>

      <PendingInbox />
      <section>
        {view === "all" ? <AllSummary shop={shop} name={(id) => userLabel(uMap.get(id))} me={me} /> : <>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{own ? `My balance today${balShop ? ` · ${sMap.get(balShop) ?? "Shop"}` : ""}` : "Today's balance"}{!own && sel && balShop ? ` · ${userLabel(uMap.get(sel.user_id))} · ${sMap.get(balShop) ?? "Shop"}` : ""} <FeatureHint id="pm.fin" /></p>
        {(own ? !!me && !!balShop : sel && balShop) ? <BalanceCards b={bal} />
          : <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Choose a Purchaser with an assigned shop to see the live balance.</p>}
        {bal && <p className="mt-2 text-[11px] text-muted-foreground">Valid purchase entries today: {bal.purchase_count}{bal.ledger_id ? "" : " · no ledger opened yet today"}. Verification and closing status are in the Verification tab.</p>}
        </>}
      </section>

      <section>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Quick actions</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {ACTIONS.map(([k, l, I]) => (
            <button key={k} onClick={() => setDlg(k)} className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card p-3 text-left text-xs font-semibold transition active:scale-[0.98] hover:bg-muted">
              <I className="h-4 w-4 text-primary" /><span className="flex-1">{l}</span>
            </button>
          ))}
          <button onClick={onDaily} className="flex items-center gap-2 rounded-2xl border border-border/60 bg-card p-3 text-left text-xs font-semibold hover:bg-muted"><ClipboardList className="h-4 w-4 text-primary" /><span className="flex-1">View Today's Entries</span></button>
        </div>
      </section>
      <GiveCashDialog open={dlg === "give"} onClose={() => setDlg("")} purchaser={sel?.user_id} shop={balShop} />
      <PurchaseDialog open={dlg === "purchase"} onClose={() => setDlg("")} purchaser={isAdmin ? (own ? me ?? undefined : sel?.user_id) : undefined} shop={balShop} />
      <AdminOwnFundDialog open={dlg === "own_fund"} onClose={() => setDlg("")} shop={balShop} />
      <AdminOwnReturnDialog open={dlg === "own_return"} onClose={() => setDlg("")} shop={balShop} />
      <AdminRecordReturnDialog open={dlg === "admin_return"} onClose={() => setDlg("")} purchaser={sel?.user_id} shop={balShop} />
      <ReturnCashDialog open={dlg === "return"} onClose={() => setDlg("")} />
      <RequestCashDialog open={dlg === "request"} onClose={() => setDlg("")} />

      <section className="rounded-2xl border border-border/60 bg-card p-4">
        <div className="mb-3 flex items-center justify-between">
          <p className="flex items-center gap-1 text-sm font-semibold">Operational setup <FeatureHint id="pm.setup" /></p>
          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", done === steps.length ? "bg-emerald-500/10 text-emerald-600" : "bg-amber-500/10 text-amber-600")}>
            {done === steps.length ? "Setup complete" : `Setup ${done}/${steps.length}`}
          </span>
        </div>
        <div className="grid gap-2 text-sm sm:grid-cols-2">
          <Row icon={Users} label="Purchaser" value={sel ? userLabel(uMap.get(sel.user_id)) : null} />
          <Row icon={Users} label="Manager" value={mgr.join(", ") || null} />
          <Row icon={ShieldCheck} label="Verifier" value={ver.join(", ") || null} />
          <Row icon={Store} label="Shops" value={sel?.shop_ids.map((s) => sMap.get(s) ?? "Hidden shop").join(", ") || null} />
          <Row icon={Building2} label="Active companies" value={keys.has("companies.view") ? String(activeCompanies) : "—"} />
          <Row icon={ShieldCheck} label="My responsibilities" value={acc?.is_admin ? "Admin" : (acc?.responsibilities ?? []).join(", ") || null} />
        </div>
        {done < steps.length && <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">Setup required: assign a Purchaser with shops, a Manager and a Verifier, and add at least one active company (Purchase Reports → Add Company).</p>}
      </section>
    </div>
  );
}

function AllSummary({ shop, name, me }: { shop: string; name: (id: string) => string; me?: string | null }) {
  const { data, isLoading } = useLedgerEntries({ date: riyadhToday(), shop: shop || undefined });
  if (isLoading) return <div className="h-24 animate-pulse rounded-2xl bg-muted" />;
  const rows = new Map<string, { owner: string; admin: boolean; received: number; purchases: number; returned: number; pending: number }>();
  const get = (id: string, admin: boolean) => { const k = id + (admin ? ":a" : ""); if (!rows.has(k)) rows.set(k, { owner: id, admin, received: 0, purchases: 0, returned: 0, pending: 0 }); return rows.get(k)!; };
  for (const t of data?.transfers ?? []) if (t.status === "confirmed") get(t.purchaser_user_id, t.owner_type === "admin").received += t.amount_halalas;
  for (const p of data?.purchases ?? []) if (p.status === "valid") { const r = get(p.purchaser_user_id, p.owner_type === "admin"); r.purchases += p.amount_halalas; if (p.verification_status !== "verified") r.pending++; }
  for (const x of data?.returns ?? []) if (x.status === "confirmed") get(x.purchaser_user_id, x.owner_type === "admin").returned += x.amount_halalas;
  const list = [...rows.values()];
  const tot = list.reduce((a, r) => ({ received: a.received + r.received, purchases: a.purchases + r.purchases, returned: a.returned + r.returned }), { received: 0, purchases: 0, returned: 0 });
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Today — combined summary (each ledger kept separate)</p>
      <div className="grid grid-cols-3 gap-2 text-center text-xs">
        <div className="rounded-xl bg-muted/50 p-2">Received<br /><b>{formatSAR(tot.received)}</b></div>
        <div className="rounded-xl bg-muted/50 p-2">Purchases<br /><b>{formatSAR(tot.purchases)}</b></div>
        <div className="rounded-xl bg-muted/50 p-2">Returned<br /><b>{formatSAR(tot.returned)}</b></div>
      </div>
      {!list.length && <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No ledger activity today.</p>}
      {list.map((r) => (
        <div key={r.owner + r.admin} className="flex items-center gap-2 rounded-xl border border-border/60 bg-card px-3 py-2 text-xs">
          <span className="min-w-0 flex-1 truncate font-semibold">{name(r.owner)}{r.admin && <span className="ml-1 rounded-full bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-bold uppercase text-amber-700 dark:text-amber-400">{r.owner === me ? "My Own Ledger" : "Admin Ledger"}</span>}</span>
          <span className="text-muted-foreground">Bal <b className="text-foreground">{formatSAR(r.received - r.purchases - r.returned)}</b>{r.pending ? ` · ${r.pending} unverified` : ""}</span>
        </div>
      ))}
    </div>
  );
}

function Row({ icon: I, label, value }: { icon: any; label: string; value: string | null }) {
  return (
    <div className="flex items-center gap-2 rounded-xl bg-muted/40 px-3 py-2">
      <I className="h-4 w-4 text-muted-foreground" />
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className={cn("ml-auto truncate text-xs font-semibold", !value && "text-amber-600")}>{value ?? "Not assigned"}</span>
    </div>
  );
}

function Management({ keys }: { keys: Set<string> }) {
  const subs: { key: string; label: string; show: boolean; hint: string; node: ReactNode }[] = [
    { key: "companies", label: "Companies", show: keys.has("companies.view"), hint: "pm.companies", node: <CompaniesPanel keys={keys} /> },
    { key: "people", label: "People & Assignments", show: keys.has("assignments.view"), hint: "pm.people", node: <AssignmentsPanel keys={keys} /> },
    { key: "shops", label: "Shop Access", show: keys.has("assignments.view") || keys.has("shop_scope.view"), hint: "pm.shop", node: <ShopAccessPanel /> },
    { key: "verifiers", label: "Manage Verifiers", show: keys.has("verification.manage_verifiers"), hint: "pm.shop", node: <ShopVerifiersPanel /> },
    { key: "settings", label: "Module Settings", show: keys.has("settings.view"), hint: "pm.settings", node: <ModuleSettingsPanel /> },
  ];
  const visible = subs.filter((s) => s.show);
  const [sub, setSub] = useState(visible[0]?.key);
  const cur = visible.find((s) => s.key === sub) ?? visible[0];
  if (!cur) return <p className="text-sm text-muted-foreground">No management sections are available to you.</p>;
  return (
    <div className="space-y-3">
      <div className="flex gap-1 overflow-x-auto rounded-2xl bg-muted/60 p-1">
        {visible.map((s) => (
          <button key={s.key} onClick={() => setSub(s.key)} className={cn("flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-semibold", cur.key === s.key ? "bg-background shadow-sm" : "text-muted-foreground")}>
            {s.label}<FeatureHint id={s.hint} />
          </button>
        ))}
      </div>
      {cur.node}
    </div>
  );
}
