// Pick Rules By Ahsan roles (+ shop scope) before the login user exists. Uses the same roles/registry/effective logic.
import { useMemo, useState } from "react";
import { AlertTriangle, Eye, Search, X, Plus } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { RBA_PAGES, pageViewKey, isShopKey, isPaperKey } from "@/lib/rba/registry";
import { EffectiveDialog, effectiveKeys, type Role, type Scope, type U } from "@/components/rba/rba-access";
import { useRbaAdminData, shopScopeText } from "@/components/rba/employee-role-access";

export type PendingRole = { role_id: string; scope: Scope; shop_ids: string[] };

const countAct = (keys: Iterable<string>, a: string) => [...keys].filter((k) => k.endsWith(`.${a}`) || k.includes(`.${a}_`)).length;
const isScoped = (r: Role) => [...r.keys].some((k) => isShopKey(k) || isPaperKey(k));
const pagesOf = (keys: Set<string>) => RBA_PAGES.filter((p) => keys.has(pageViewKey(p))).map((p) => p.label);

export function PendingRolePicker({ value, onChange, name }: { value: PendingRole[]; onChange: (v: PendingRole[]) => void; name: string }) {
  const { isAdmin, data, loading } = useRbaAdminData();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [eff, setEff] = useState(false);

  const fakeUser: U | null = useMemo(() => data ? {
    id: "pending", name: name || "New employee", contact: null, mobile: null, disabled: false, isAdmin: false, isSuper: false,
    assigns: value.map((v, i) => ({ id: `p${i}`, userId: "pending", roleId: v.role_id, status: "active", allShops: v.scope === "all_view", scope: v.scope, shopIds: v.shop_ids, cashierIds: [] })),
  } : null, [data, value, name]);

  if (!isAdmin) return null;
  if (loading || !data || !fakeUser) return <p className="text-xs text-muted-foreground">Loading roles…</p>;

  const roles = data.roles.filter((r) => r.status === "active");
  const role = (id: string) => data.roles.find((r) => r.id === id);
  const available = roles.filter((r) => !value.some((v) => v.role_id === r.id) && r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const keys = effectiveKeys(fakeUser, data);
  const upd = (i: number, patch: Partial<PendingRole>) => onChange(value.map((v, j) => (j === i ? { ...v, ...patch } : v)));

  return (
    <div className="space-y-2.5 rounded-xl border border-border/60 p-3">
      <p className="text-sm font-medium">Role & Access</p>

      <div className="flex flex-wrap gap-1">
        {value.map((v, i) => (
          <Badge key={v.role_id} variant="secondary" className="gap-1">
            {role(v.role_id)?.name ?? "Role"}
            <button type="button" aria-label="Remove role" onClick={() => onChange(value.filter((_, j) => j !== i))}><X className="h-3 w-3" /></button>
          </Badge>
        ))}
        <Button type="button" size="sm" variant="outline" className="h-6 px-2 text-[11px]" onClick={() => setOpen((o) => !o)}>
          <Plus className="h-3 w-3" /> Select Role
        </Button>
      </div>

      {open && (
        <div className="space-y-1.5 rounded-lg border border-border/60 p-2">
          <div className="relative">
            <Search className="absolute start-2 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search Roles..." className="h-8 ps-7 text-xs" />
          </div>
          <div className="max-h-56 space-y-1 overflow-y-auto">
            {available.map((r) => {
              const pages = pagesOf(r.keys);
              return (
                <button key={r.id} type="button"
                  onClick={() => { onChange([...value, { role_id: r.id, scope: isScoped(r) ? "specific" : "hide", shop_ids: [] }]); setQ(""); }}
                  className="w-full rounded-md border border-border/50 px-2.5 py-1.5 text-left hover:border-primary/50">
                  <p className="text-xs font-medium">{r.name}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {pages.length ? pages.join(", ") : "No pages"} · Create {countAct(r.keys, "create")} · Edit {countAct(r.keys, "edit")} · Delete {countAct(r.keys, "delete")} · Share {countAct(r.keys, "share")} · {isScoped(r) ? "Shop-scoped" : "Global Access"}
                  </p>
                </button>
              );
            })}
            {!available.length && <p className="py-2 text-center text-[11px] text-muted-foreground">No more roles</p>}
          </div>
        </div>
      )}

      {value.map((v, i) => {
        const r = role(v.role_id);
        if (!r || !isScoped(r)) return null;
        return (
          <div key={v.role_id} className="space-y-1.5 rounded-lg border border-border/50 p-2">
            <p className="text-[11px] font-medium">{r.name} · Shop Scope</p>
            <div className="flex gap-1">
              {([["all_view", "All Shops"], ["specific", "Selected Shops"], ["hide", "No Shops"]] as [Scope, string][]).map(([s, l]) => (
                <button key={s} type="button" onClick={() => upd(i, { scope: s })}
                  className={`flex-1 rounded-md border px-1.5 py-1 text-[11px] ${v.scope === s ? "border-primary bg-primary/5 font-medium" : "border-border/60 text-muted-foreground"}`}>{l}</button>
              ))}
            </div>
            {v.scope === "specific" && (
              <div className="grid grid-cols-2 gap-1">
                {data.shops.map((s) => (
                  <label key={s.id} className="flex items-center gap-1.5 text-[11px]">
                    <Checkbox checked={v.shop_ids.includes(s.id)}
                      onCheckedChange={(c) => upd(i, { shop_ids: c ? [...v.shop_ids, s.id] : v.shop_ids.filter((x) => x !== s.id) })} />
                    <span className="truncate">{s.name}</span>
                  </label>
                ))}
              </div>
            )}
          </div>
        );
      })}

      {value.length ? (
        <div className="rounded-lg bg-muted/40 p-2 text-[11px]">
          <p className="mb-1"><span className="text-muted-foreground">Effective Shop Scope:</span> {shopScopeText(fakeUser, data)}</p>
          <div className="grid grid-cols-3 gap-x-2 gap-y-0.5">
            <span>Roles: {value.length}</span>
            <span>Pages: {pagesOf(keys).length}</span>
            <span>Create: {countAct(keys, "create")}</span>
            <span>Edit: {countAct(keys, "edit")}</span>
            <span>Delete: {countAct(keys, "delete")}</span>
            <span>Share: {countAct(keys, "share")}</span>
          </div>
          <Button type="button" size="sm" variant="ghost" className="mt-1 h-7 px-2 text-[11px]" onClick={() => setEff(true)}>
            <Eye className="h-3.5 w-3.5" /> View Full Access
          </Button>
        </div>
      ) : (
        <p className="flex items-start gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 p-2 text-[11px] text-destructive">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          No Role Assigned — this user will not have access to protected application modules.
        </p>
      )}

      {eff && <EffectiveDialog user={fakeUser} data={data} onClose={() => setEff(false)} />}
    </div>
  );
}
