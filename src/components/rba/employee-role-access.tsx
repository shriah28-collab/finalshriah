// Employee page ↔ Rules By Ahsan: shows and manages the linked login's role assignments (same rba_* data, no copies).
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Eye, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useUserAccess } from "@/hooks/use-user-access";
import { RBA_PAGES, pageViewKey } from "@/lib/rba/registry";
import { EffectiveDialog, ManageAccessDialog, effectiveKeys, loadRbaAdmin, type Data, type U } from "@/components/rba/rba-access";

export function useRbaAdminData() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rba-admin"], queryFn: loadRbaAdmin, enabled: access.isAdmin });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["rba-admin"] }); qc.invalidateQueries({ queryKey: ["rba-self"] }); };
  return { isAdmin: access.isAdmin, data: q.data, loading: q.isLoading, refresh };
}

export function rolesOf(user: U | undefined, data: Data) {
  return (user?.assigns ?? []).map((a) => {
    const r = data.roles.find((x) => x.id === a.roleId);
    return { id: a.id, roleId: a.roleId, name: r?.name ?? "Role", off: a.status !== "active" || r?.status !== "active" };
  });
}

export function shopScopeText(user: U, data: Data) {
  const act = user.assigns.filter((a) => a.status === "active");
  if (!act.length) return "No shop scope";
  if (act.some((a) => a.scope === "all_view")) return "All Shops";
  const ids = [...new Set(act.filter((a) => a.scope === "specific").flatMap((a) => a.shopIds))];
  if (ids.length) return `Selected Shops: ${ids.map((id) => data.shops.find((s) => s.id === id)?.name ?? "Shop").join(", ")}`;
  return "No Shop Scope / Global Permission";
}

function summary(user: U, data: Data) {
  const k = effectiveKeys(user, data);
  const count = (re: RegExp) => [...k].filter((x) => re.test(x)).length;
  const act = user.assigns.filter((a) => a.status === "active");
  return [
    ["Roles", user.assigns.length],
    ["Pages Accessible", RBA_PAGES.filter((p) => k.has(pageViewKey(p))).length],
    ["Selected Shops", act.some((a) => a.scope === "all_view") ? "All" : new Set(act.filter((a) => a.scope === "specific").flatMap((a) => a.shopIds)).size],
    ["Create", count(/\.(create|upload)$/)],
    ["Edit", count(/\.edit(_own|_assigned|_all)?$/)],
    ["Delete", count(/\.delete(_own|_assigned|_all)?$/)],
    ["Share", count(/\.share$/)],
  ] as [string, number | string][];
}

/** Role & Access block for one employee (by linked login). Admin only. */
export function EmployeeRoleAccess({ userId, compact }: { userId: string | null | undefined; compact?: boolean }) {
  const { isAdmin, data, loading, refresh } = useRbaAdminData();
  const [manage, setManage] = useState(false);
  const [eff, setEff] = useState(false);
  if (!isAdmin) return null;
  const wrap = (c: React.ReactNode) => (
    <div className="space-y-4">
      <div className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-primary" /><p className="text-sm font-semibold">Role &amp; Access</p></div>
      {c}
    </div>
  );
  if (!userId) return wrap(<p className="text-[12px] text-muted-foreground">Link a login user to this employee to give them roles. Roles belong to the login account.</p>);
  if (loading || !data) return wrap(<p className="text-[12px] text-muted-foreground">Loading…</p>);
  const user = data.users.find((u) => u.id === userId);
  if (!user) return wrap(<p className="text-[12px] text-muted-foreground">Linked login not found.</p>);
  if (user.isAdmin) return wrap(<Badge variant="secondary">Admin · full access</Badge>);
  const roles = rolesOf(user, data);
  return wrap(
    <>
      <div className="flex flex-wrap gap-1">
        {roles.length ? roles.map((r) => <Badge key={r.id} variant={r.off ? "outline" : "secondary"}>{r.name}{r.off ? " — Disabled" : ""}</Badge>)
          : <Badge variant="outline">No Role Assigned</Badge>}
      </div>
      {!roles.length && (
        <p className="flex items-start gap-1.5 rounded-lg bg-warning/10 px-2.5 py-2 text-[12px] text-warning-foreground dark:text-warning">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />This employee currently has no access role assigned.
        </p>
      )}
      <div className="divide-y divide-border/60">{user.assigns.map(a => { const r = roles.find(r => r.id === a.id); return <div key={a.id} className="py-3"><div className="flex items-center justify-between gap-3"><p className="min-w-0 break-words text-sm font-medium">{r?.name}</p><Badge variant="outline" className="shrink-0 rounded-full text-[10px]">{r?.off ? "Disabled" : "Active"}</Badge></div><p className="mt-1 text-xs text-muted-foreground">{a.scope === "all_view" ? "All Shops" : a.scope === "hide" ? "All Shop Hide" : a.shopIds.length ? `${data.shops.find(s => s.id === a.shopIds[0])?.name ?? "Shop"}${a.shopIds.length > 1 ? ` +${a.shopIds.length - 1}` : ""}` : "Shop scope not assigned"} · {a.scope === "hide" ? "No shop visibility" : a.cashierIds.length ? `${a.cashierIds.length} selected cashiers` : a.scope === "specific" && !a.shopIds.length ? "Cashier scope not assigned" : "All Cashiers"}</p></div>; })}</div>
      <p className="text-[12px] text-muted-foreground">Shop scope: <span className="font-medium text-foreground">{shopScopeText(user, data)}</span></p>
      {false && !compact && roles.length > 0 && (
        <div className="grid grid-cols-4 gap-1.5">
          {summary(user, data).map(([l, v]) => (
            <div key={l} className="rounded-lg bg-muted/50 px-2 py-1.5 text-center"><p className="text-sm font-semibold">{v}</p><p className="text-[10px] text-muted-foreground">{l}</p></div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" onClick={() => setManage(true)}><ShieldCheck className="mr-1 h-3.5 w-3.5" />Manage Roles</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setEff(true)}><Eye className="mr-1 h-3.5 w-3.5" />View Full Access</Button>
      </div>
      {manage && <ManageAccessDialog user={user} data={data} onClose={() => setManage(false)} refresh={refresh} onEffective={() => { setManage(false); setEff(true); }} />}
      {eff && <EffectiveDialog user={user} data={data} onClose={() => setEff(false)} />}
    </>
  );
}

/** Standalone Manage Roles popup for a linked login (used from the employee list). */
export function EmployeeManageRoles({ userId, onClose }: { userId: string; onClose: () => void }) {
  const { data, refresh } = useRbaAdminData();
  const [eff, setEff] = useState(false);
  const user = data?.users.find((u) => u.id === userId);
  if (!data || !user) return null;
  return eff ? <EffectiveDialog user={user} data={data} onClose={onClose} />
    : <ManageAccessDialog user={user} data={data} onClose={onClose} refresh={refresh} onEffective={() => setEff(true)} />;
}
