// Rules By Ahsan → Role editor → Purchaser Management section.
// Order: View All, five tab groups (with tab-View dependency notes), Shop-wise Entry Access, Shop-wise Verification Access.
// Shops come live from the main Shop list (shops table); nothing is duplicated.
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ClipboardCheck, Eye, History, LayoutDashboard, ListChecks, Settings2, Store, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { PM_GROUPS, PM_LABEL, RBA_PAGES, featureKey, pmParent } from "@/lib/rba/registry";
import { SharedLedgerPanel } from "@/components/rba/shared-ledger-panel";

const PAGE = RBA_PAGES.find((p) => p.key === "purchaser_mgmt")!;
const VIEW_PAGE = "purchaser_mgmt.view";
const VIEW_ALL = "purchaser_mgmt.view_all";
const ICON: Record<string, any> = { overview: LayoutDashboard, daily: ListChecks, verification: ClipboardCheck, history: History, management: Settings2 };
const SUB: Record<string, string> = { daily: "Page & Sharing", daily_export: "Export & Sharing", purchases: "Purchases", cash: "Money Received", returns: "Cash Return", verification: "Verification", closing: "Closing", history: "History & Export", audit: "Audit", management: "Tab", companies: "Companies", assignments: "Assignments", shop_scope: "Shop Assignments", settings: "Settings", profile: "Own Profile", purchasers: "Purchasers", ledger: "Ledgers", overview: "Overview" };

export type PmShopSel = { entry: Set<string>; verify: Set<string> };

/** Load a role's saved Shop-wise Entry / Verification Access. */
export async function loadPmShops(roleId: string): Promise<PmShopSel> {
  const { data, error } = await (supabase as any).from("rba_role_pm_shops").select("shop_id,kind").eq("role_id", roleId);
  if (error) throw error;
  return { entry: new Set((data ?? []).filter((r: any) => r.kind === "entry").map((r: any) => r.shop_id)), verify: new Set((data ?? []).filter((r: any) => r.kind === "verify").map((r: any) => r.shop_id)) };
}

/** Save only the differences, so unrelated rows are never touched. */
export async function savePmShops(roleId: string, before: PmShopSel, after: PmShopSel) {
  const db = supabase as any;
  for (const kind of ["entry", "verify"] as const) {
    const rem = [...before[kind]].filter((s) => !after[kind].has(s));
    const add = [...after[kind]].filter((s) => !before[kind].has(s));
    if (rem.length) { const { error } = await db.from("rba_role_pm_shops").delete().eq("role_id", roleId).eq("kind", kind).in("shop_id", rem); if (error) throw error; }
    if (add.length) { const { error } = await db.from("rba_role_pm_shops").insert(add.map((shop_id) => ({ role_id: roleId, shop_id, kind }))); if (error) throw error; }
  }
}

export function PurchaserPermissionsSection({ keys, set, shops, setShops }: {
  keys: Set<string>; set: (l: string[], on: boolean) => void; shops: PmShopSel; setShops: (s: PmShopSel) => void;
}) {
  const allKeys = useMemo(() => [VIEW_PAGE, ...PAGE.features.flatMap((f) => f.actions.map((a) => featureKey(PAGE, f, a)))], []);
  const count = allKeys.filter((k) => keys.has(k)).length;
  const toggle = (k: string, on: boolean) => set(on ? [k, VIEW_PAGE] : [k], on);
  return (
    <AccordionItem value="purchaser_mgmt" className="rounded-xl border border-border/60 px-3">
      <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
        <span className="flex flex-1 items-center gap-2">{PAGE.label}{count > 0 && <Badge variant="secondary">{count}</Badge>}</span>
      </AccordionTrigger>
      <AccordionContent className="space-y-2 pb-3">
        <label className="flex items-center gap-2 text-sm font-medium"><Checkbox checked={keys.has(VIEW_PAGE)} onCheckedChange={(c) => set([VIEW_PAGE], !!c)} />Open Purchaser Management page</label>

        <div className="rounded-xl border border-primary/30 bg-primary/5 p-3">
          <label className="flex items-start gap-2.5">
            <Eye className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
            <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">View All</span>
              <span className="block text-[11px] leading-snug text-muted-foreground">Allow this role to view Purchaser Management entries of all Purchasers across all Shops. Viewing only — it never allows create, edit, delete, verify, close or export.</span></span>
            <Switch checked={keys.has(VIEW_ALL)} onCheckedChange={(c) => toggle(VIEW_ALL, c)} />
          </label>
        </div>

        <SharedLedgerPanel isAdmin />

        <Accordion type="multiple" className="space-y-2">
          {PM_GROUPS.map((g) => {
            const I = ICON[g.id] ?? ShieldCheck;
            const feats = PAGE.features.filter((f) => g.features.includes(f.key));
            const gKeys = feats.flatMap((f) => f.actions.map((a) => featureKey(PAGE, f, a)));
            const on = gKeys.filter((k) => keys.has(k)).length;
            const parentOn = keys.has(g.parent);
            return (
              <AccordionItem key={g.id} value={g.id} className="rounded-lg border border-border/50 px-2.5">
                <AccordionTrigger className="py-2.5 text-[13px] font-semibold hover:no-underline">
                  <span className="flex flex-1 items-center gap-2"><I className="h-4 w-4 text-muted-foreground" />{g.label}<Badge variant="outline" className="ml-auto mr-1 text-[10px]">{on}/{gKeys.length}</Badge></span>
                </AccordionTrigger>
                <AccordionContent className="space-y-2 pb-2.5">
                  <div className="flex gap-2 text-[11px]">
                    <button type="button" className="rounded-md px-1.5 py-0.5 text-primary hover:bg-primary/10" onClick={() => set([VIEW_PAGE, ...gKeys.filter((k) => !PM_LABEL[k]?.includes("Admin-only"))], true)}>Select all</button>
                    <button type="button" className="rounded-md px-1.5 py-0.5 text-muted-foreground hover:bg-muted" onClick={() => set(gKeys, false)}>Clear</button>
                  </div>
                  {!parentOn && gKeys.some((k) => keys.has(k) && pmParent(k) === g.parent) && <p className="flex items-start gap-1.5 rounded-lg bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />"{PM_LABEL[g.parent]}" is off. Actions marked below need it; shared export actions remain available on permitted pages.</p>}
                  {feats.map((f) => (
                    <div key={f.key} className="space-y-1">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">{SUB[f.key] ?? f.label}</p>
                      {f.actions.map((a) => {
                        const k = featureKey(PAGE, f, a);
                        const dep = pmParent(k);
                        const blocked = !!dep && !keys.has(dep);
                        return (
                          <label key={k} className="flex items-center gap-2 py-0.5 text-[13px]">
                            <Checkbox checked={keys.has(k)} onCheckedChange={(c) => toggle(k, !!c)} />
                            <span className={blocked && keys.has(k) ? "text-muted-foreground line-through" : ""}>{PM_LABEL[k] ?? a}</span>
                          </label>
                        );
                      })}
                    </div>
                  ))}
                </AccordionContent>
              </AccordionItem>
            );
          })}
        </Accordion>

        <ShopPicker title="Shop-wise Entry Access" desc="Shops this role may create Cash / Bank / Due purchases in. No shop selected = no new entries through this role." sel={shops.entry} onChange={(entry) => setShops({ ...shops, entry })} />
        <ShopPicker title="Shop-wise Verification Access" desc="Shops where this role may verify entries (needs Verify Purchase Entries). Own entries can never be verified." sel={shops.verify} onChange={(verify) => setShops({ ...shops, verify })} />
      </AccordionContent>
    </AccordionItem>
  );
}

function ShopPicker({ title, desc, sel, onChange }: { title: string; desc: string; sel: Set<string>; onChange: (s: Set<string>) => void }) {
  const [q, setQ] = useState("");
  const { data: shops = [] } = useQuery({
    queryKey: ["shops"],
    queryFn: async () => {
      const { data } = await supabase.from("shops").select("*").eq("is_deleted", false);
      const { sortShops } = await import("@/lib/shop-order");
      return sortShops((data ?? []) as any[]);
    },
  });
  const list = (shops as any[]).filter((s) => s.name.toLowerCase().includes(q.toLowerCase()));
  const live = (shops as any[]).filter((s) => sel.has(s.id)).length;
  const flip = (id: string, on: boolean) => { const n = new Set(sel); on ? n.add(id) : n.delete(id); onChange(n); };
  return (
    <div className="space-y-2 rounded-xl border border-border/60 p-2.5">
      <div className="flex items-center gap-2"><Store className="h-4 w-4 text-muted-foreground" /><p className="flex-1 text-[13px] font-semibold">{title}</p><Badge variant="secondary">Selected: {live}</Badge></div>
      <p className="text-[11px] leading-snug text-muted-foreground">{desc}</p>
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search shops" className="h-8 text-sm" />
        <button type="button" className="shrink-0 rounded-md px-2 text-[11px] text-primary hover:bg-primary/10" onClick={() => onChange(new Set([...sel, ...list.map((s) => s.id)]))}>Select all</button>
        <button type="button" className="shrink-0 rounded-md px-2 text-[11px] text-muted-foreground hover:bg-muted" onClick={() => onChange(new Set())}>Clear</button>
      </div>
      <div className="max-h-44 space-y-0.5 overflow-y-auto">
        {list.length === 0 && <p className="py-2 text-center text-[11px] text-muted-foreground">No shops found.</p>}
        {list.map((s) => (
          <label key={s.id} className="flex items-center gap-2 rounded-md px-1 py-1 text-[13px] hover:bg-muted/50">
            <Checkbox checked={sel.has(s.id)} onCheckedChange={(c) => flip(s.id, !!c)} /><span className="truncate">{s.name}</span>
          </label>
        ))}
      </div>
    </div>
  );
}
