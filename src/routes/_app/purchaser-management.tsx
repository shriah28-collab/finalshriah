import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowDownCircle, ArrowUpCircle, Building2, CalendarDays, CheckCircle2, ClipboardCheck, ClipboardList, Clock, History, Lock,
  PackagePlus, Settings2, ShieldCheck, ShoppingBasket, Store, Users, Wallet,
} from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { cn } from "@/lib/utils";
import { businessDate, useAssignments, useCompanies, usePmAccess, usePmSettings, usePmShops, usePmUsers, userLabel } from "@/lib/purchaser/api";
import { CompaniesPanel } from "@/components/purchaser/companies-panel";
import { AssignmentsPanel } from "@/components/purchaser/assignments-panel";
import { ModuleSettingsPanel, ShopAccessPanel } from "@/components/purchaser/shop-settings-panels";
import { BalanceCards, DailyEntriesTab, OverdueBanner, PendingInbox } from "@/components/purchaser/daily-entries";
import { GiveCashDialog, PurchaseDialog, RequestCashDialog, ReturnCashDialog } from "@/components/purchaser/ledger-dialogs";
import { useBalance, useMe } from "@/lib/purchaser/ledger-api";
import { riyadhToday } from "@/lib/purchaser/money";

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

type Tab = "overview" | "daily" | "verification" | "history" | "management";
const TABS: { key: Tab; label: string; perm: string; icon: any }[] = [
  { key: "overview", label: "Overview", perm: "overview.view", icon: Wallet },
  { key: "daily", label: "Daily Entries", perm: "daily.view", icon: ClipboardList },
  { key: "verification", label: "Verification", perm: "verification.view", icon: ClipboardCheck },
  { key: "history", label: "History", perm: "history.view", icon: History },
  { key: "management", label: "Management", perm: "management.view", icon: Settings2 },
];

function PurchaserPage() {
  const { data: acc, isLoading, error } = usePmAccess();
  const keys = useMemo(() => new Set(acc?.keys ?? []), [acc]);
  const tabs = TABS.filter((t) => keys.has(t.perm));
  const [tab, setTab] = useState<Tab | null>(null);
  const cur = tab && tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;
  const { data: settings } = usePmSettings(keys.has("view"));
  const tz = settings?.business_timezone ?? "Asia/Riyadh";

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

  return (
    <div className="mx-auto w-full max-w-5xl space-y-4 px-3 pb-8 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-primary/10 text-primary"><ShoppingBasket className="h-5 w-5" /></div>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold tracking-tight">Purchaser Management</h1>
          <p className="flex items-center gap-1 text-xs text-muted-foreground"><CalendarDays className="h-3.5 w-3.5" />Business date: {businessDate(tz)} · {tz}</p>
        </div>
      </div>

      <div className="-mx-3 flex gap-1.5 overflow-x-auto px-3 pb-1 sm:mx-0 sm:px-0">
        {tabs.map((t) => (
          <button key={t.key} onClick={() => setTab(t.key)}
            className={cn("flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-2 text-xs font-semibold transition", cur === t.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card text-muted-foreground hover:bg-muted")}>
            <t.icon className="h-3.5 w-3.5" />{t.label}
          </button>
        ))}
      </div>

      {cur === "overview" && <Overview keys={keys} onDaily={() => setTab("daily")} />}
      {cur === "daily" && <DailyEntriesTab />}
      {cur === "verification" && <Upcoming icon={ClipboardCheck} title="Verification Queue" sections={["Pending Verification", "Verified Entries", "Rejected Entries", "Daily Reconciliation", "Closing Status"]}
        text="Recorded entries are visible in Daily Entries with status Pending Verification. Verify, bulk verify, reconciliation and Close & Lock arrive in Step 3." />}
      {cur === "history" && <Upcoming icon={History} title="History" sections={["Closed Days", "Verified Purchases", "Cash Movements"]}
        text="Closed and locked days will appear here once daily closing (Step 3) is enabled." />}
      {cur === "management" && <Management keys={keys} />}
    </div>
  );
}

function Overview({ keys, onDaily }: { keys: Set<string>; onDaily: () => void }) {
  const { data: acc } = usePmAccess();
  const canSeeSetup = keys.has("assignments.view") || keys.has("purchasers.view_assigned_purchasers") || keys.has("profile.view_own");
  const { data } = useAssignments(canSeeSetup);
  const { data: users = [] } = usePmUsers(canSeeSetup);
  const { data: shops = [] } = usePmShops();
  const { data: companies = [] } = useCompanies(keys.has("companies.view"));
  const [shop, setShop] = useState("");
  const [pid, setPid] = useState("");
  const uMap = new Map(users.map((u) => [u.id, u]));
  const sMap = new Map(shops.map((s) => [s.id, s.name]));
  const purchasers = (data?.assignments ?? []).filter((a) => a.is_active && a.responsibility === "purchaser" && (!shop || a.shop_ids.includes(shop)));
  const sel = purchasers.find((p) => p.user_id === pid) ?? purchasers[0];
  const names = (kind: "managers" | "verifiers") => sel ? (data?.[kind] ?? []).filter((m) => m.is_active && m.purchaser_user_id === sel.user_id).map((m) => userLabel(uMap.get(m.other_user_id))) : [];
  const mgr = names("managers"), ver = names("verifiers");
  const activeCompanies = companies.filter((c) => c.is_active).length;
  const steps = [!!sel, mgr.length > 0, ver.length > 0, !!sel?.shop_ids.length, activeCompanies > 0];
  const done = steps.filter(Boolean).length;

  const { data: me } = useMe();
  const balShop = sel ? (shop && sel.shop_ids.includes(shop) ? shop : sel.shop_ids[0]) : undefined;
  const { data: bal } = useBalance(sel?.user_id, balShop, riyadhToday());
  const [dlg, setDlg] = useState<"" | "give" | "purchase" | "return" | "request">("");
  const isSelf = sel?.user_id === me;
  const ACTIONS = ([
    ["give", "Give Cash", ArrowDownCircle, keys.has("cash.give") && !isSelf],
    ["purchase", "Add Purchase", PackagePlus, keys.has("purchases.create") && acc?.responsibilities.includes("purchaser")],
    ["return", "Return Cash", ArrowUpCircle, keys.has("returns.create") && acc?.responsibilities.includes("purchaser")],
    ["request", "Request Cash", ArrowDownCircle, keys.has("cash.request") && acc?.responsibilities.includes("purchaser")],
  ] as const).filter((x) => x[3]);

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <select value={shop} onChange={(e) => { setShop(e.target.value); setPid(""); }} className="h-10 rounded-xl border border-border bg-background px-3 text-sm">
          <option value="">All my shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
        <select value={sel?.user_id ?? ""} onChange={(e) => setPid(e.target.value)} className="h-10 rounded-xl border border-border bg-background px-3 text-sm" disabled={!purchasers.length}>
          {!purchasers.length && <option value="">No purchaser available</option>}
          {purchasers.map((p) => <option key={p.id} value={p.user_id}>{userLabel(uMap.get(p.user_id))}</option>)}
        </select>
      </div>

      <PendingInbox />
      <section>
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">Today's balance{sel && balShop ? ` · ${userLabel(uMap.get(sel.user_id))} · ${sMap.get(balShop) ?? "Shop"}` : ""} <FeatureHint id="pm.fin" /></p>
        {sel && balShop ? <><OverdueBanner date={bal?.overdue_date} /><div className="mt-2"><BalanceCards b={bal} /></div></>
          : <p className="rounded-2xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">Choose a Purchaser with an assigned shop to see the live balance.</p>}
        {bal && <p className="mt-2 text-[11px] text-muted-foreground">Valid purchase entries today: {bal.purchase_count} · all awaiting verification (Step 3).</p>}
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
      <PurchaseDialog open={dlg === "purchase"} onClose={() => setDlg("")} />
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
        {done < steps.length && <p className="mt-3 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">Setup required: assign a Purchaser with shops, a Manager and a Verifier, and add at least one active company in Management.</p>}
      </section>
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

function Upcoming({ icon: I, title, sections, filters, text }: { icon: any; title: string; sections: string[]; filters?: string[]; text: string }) {
  return (
    <div className="space-y-3">
      <p className="font-semibold">{title}</p>
      {filters && <div className="flex gap-1.5 overflow-x-auto">{filters.map((f) => <span key={f} className="shrink-0 rounded-full border border-border px-3 py-1 text-xs text-muted-foreground/70">{f}</span>)}</div>}
      <div className="rounded-2xl border border-dashed border-border p-8 text-center">
        <I className="mx-auto mb-2 h-9 w-9 text-muted-foreground/50" />
        <p className="mx-auto max-w-sm text-sm text-muted-foreground">{text}</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {sections.map((s) => <div key={s} className="rounded-xl border border-dashed border-border px-3 py-3 text-xs text-muted-foreground">{s}<span className="block text-[10px]">Coming with the ledger</span></div>)}
      </div>
    </div>
  );
}

function Management({ keys }: { keys: Set<string> }) {
  const subs: { key: string; label: string; show: boolean; hint: string; node: ReactNode }[] = [
    { key: "companies", label: "Companies", show: keys.has("companies.view"), hint: "pm.companies", node: <CompaniesPanel keys={keys} /> },
    { key: "people", label: "People & Assignments", show: keys.has("assignments.view"), hint: "pm.people", node: <AssignmentsPanel keys={keys} /> },
    { key: "shops", label: "Shop Access", show: keys.has("assignments.view"), hint: "pm.shop", node: <ShopAccessPanel /> },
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
