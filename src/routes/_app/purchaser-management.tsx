import { createFileRoute } from "@tanstack/react-router";
import { PickSelect } from "@/components/purchaser/pick-select";
import { useMemo, useState, type ReactNode } from "react";
import { ClipboardCheck, ClipboardList, History, Settings2, ShieldCheck, ShoppingBasket } from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { usePmAccess } from "@/lib/purchaser/api";
import { CompaniesPanel } from "@/components/purchaser/companies-panel";
import { AssignmentsPanel } from "@/components/purchaser/assignments-panel";
import { ModuleSettingsPanel, ShopAccessPanel } from "@/components/purchaser/shop-settings-panels";
import { ShopVerifiersPanel } from "@/components/purchaser/shop-verifiers-panel";
import { DailyEntriesTab } from "@/components/purchaser/daily-entries";
import { VerificationTab } from "@/components/purchaser/verification";
import { HistoryRecords } from "@/components/purchaser/history-records";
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

type Tab = "daily" | "verification" | "history";
const TABS: { key: Tab; label: string; perm: string; icon: any }[] = [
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
          <h1 className="truncate font-display text-lg font-semibold tracking-tight sm:text-xl">Purchaser Management</h1><FeatureHint id="pm.header" />
        </div>
        <div className="flex items-center gap-1.5">
        {canSetup && <button type="button" aria-label="Purchaser setup" title="Purchaser setup" onClick={() => setSetupOpen(true)} className="flex h-8 w-8 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:bg-muted"><Settings2 className="h-4 w-4" /><FeatureHint id="pm.header.setup" /></button>}
        <FeatureHint id="pm.header.shop" />{shopList.length > 0 ? (
          <PickSelect aria-label="Shop" value={hShop} onChange={(e) => setHShop(e.target.value)} className="h-8 max-w-[9.5rem] truncate rounded-full border border-border bg-card px-2.5 text-xs font-semibold">
            {shopList.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </PickSelect>
        ) : <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-semibold text-muted-foreground">No Shop Access</span>}
        </div>
      </div>
      {nav}
      {canSetup && (
        <Dialog open={setupOpen} onOpenChange={setSetupOpen}>
          <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
            <DialogHeader><DialogTitle>Purchaser Setup</DialogTitle></DialogHeader>
            <Management keys={keys} />
          </DialogContent>
        </Dialog>
      )}

      {cur === "daily" && <DailyEntriesTab headerShop={hShop} onHeaderShop={setHShop} />}
      {cur === "verification" && <VerificationTab headerShop={hShop} />}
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
            <t.icon className="h-3.5 w-3.5" />{t.label}<FeatureHint id={`pm.tab.${t.key}`} />
          </button>
        ))}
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
