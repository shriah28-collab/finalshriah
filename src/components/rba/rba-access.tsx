// Rules By Ahsan — shared access data and dialogs, used by Settings → Rules By Ahsan and the Employee pages.
import { useState } from "react";
import { toast } from "sonner";
import { Pencil, Plus, Trash2, Check, Eye, Store, ShieldCheck, Users as UsersIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { BASE_ROLE_NAME, ACTION_LABEL, ALL_KEYS, RBA_PAGES, featureKey, featureKeys, isPaperKey, isShopKey, pageKeys, pageViewKey } from "@/lib/rba/registry";

export const db = supabase as any;
export type Shop = { id: string; name: string };
export type Cashier = { id: string; name: string; shop_id: string };
export type Role = { id: string; name: string; description: string | null; icon: string; status: string; keys: Set<string>; users: number; base?: boolean };
export type Assign = { id: string; userId: string; roleId: string; status: string; allShops: boolean; scope: Scope; shopIds: string[]; cashierIds: string[] };
export type Scope = "specific" | "all_view" | "hide";
export type U = { id: string; name: string; contact: string | null; mobile: string | null; disabled: boolean; isAdmin: boolean; isSuper: boolean; assigns: Assign[] };
export type Emp = { id: string; name: string; userId: string | null; shopName: string | null; status: string };
export type Data = { users: U[]; shops: Shop[]; cashiers: Cashier[]; roles: Role[]; employees: Emp[] };
export const chk = (r: any) => { if (r?.error) throw r.error; return r; };

export async function loadRbaAdmin(): Promise<Data> {
  const [profiles, legacy, roles, rp, ur, ss, cs, shops, cashiers, emps] = await Promise.all([
    db.from("profiles").select("id,full_name,username,email,mobile,is_disabled"),
    db.from("user_roles").select("user_id,role"),
    db.from("rba_roles").select("id,name,description,icon,status").order("name"),
    db.from("rba_role_permissions").select("role_id,permission_key"),
    db.from("rba_user_roles").select("id,user_id,role_id,status,all_shops,shop_scope"),
    db.from("rba_role_shop_scope").select("user_role_id,shop_id"),
    db.from("rba_role_cashier_scope").select("user_role_id,cashier_id"),
    db.from("shops").select("id,name").eq("is_deleted", false).neq("status", "archived").order("name"),
    db.from("cashiers").select("id,name,shop_id").eq("is_deleted", false).order("name"),
    db.from("employees").select("id,name,user_id,shop_name,status").eq("is_deleted", false).order("name"),
  ]);
  for (const r of [profiles, roles, rp, ur, ss, cs, shops, cashiers]) chk(r);
  const admins = new Set((legacy.data ?? []).filter((r: any) => r.role === "admin" || r.role === "super_admin").map((r: any) => r.user_id));
  const supers = new Set((legacy.data ?? []).filter((r: any) => r.role === "super_admin").map((r: any) => r.user_id));
  const keysBy: Record<string, Set<string>> = {};
  for (const r of rp.data) if (ALL_KEYS.includes(r.permission_key)) (keysBy[r.role_id] ??= new Set()).add(r.permission_key);
  const baseIds = new Set(roles.data.filter((r: any) => r.name === BASE_ROLE_NAME).map((r: any) => r.id));
  const assigns: Assign[] = ur.data.filter((a: any) => !baseIds.has(a.role_id)).map((a: any) => ({
    id: a.id, userId: a.user_id, roleId: a.role_id, status: a.status, allShops: a.all_shops, scope: (a.shop_scope ?? (a.all_shops ? "all_view" : "specific")) as Scope,
    shopIds: ss.data.filter((x: any) => x.user_role_id === a.id).map((x: any) => x.shop_id),
    cashierIds: cs.data.filter((x: any) => x.user_role_id === a.id).map((x: any) => x.cashier_id),
  }));
  const rolesOut: Role[] = roles.data.map((r: any) => ({ ...r, base: baseIds.has(r.id), keys: keysBy[r.id] ?? new Set(), users: baseIds.has(r.id) ? ur.data.filter((a: any) => a.role_id === r.id).length : assigns.filter((a) => a.roleId === r.id).length }));
  const users = profiles.data.map((p: any) => ({
    id: p.id,
    name: p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : "User"),
    contact: p.mobile || (p.email && !String(p.email).endsWith("@users.local") ? p.email : null) || p.username || null,
    mobile: p.mobile ?? null, disabled: !!p.is_disabled, isAdmin: admins.has(p.id), isSuper: supers.has(p.id),
    assigns: assigns.filter((a) => a.userId === p.id),
  })).sort((a: U, b: U) => a.name.localeCompare(b.name));
  return { users, shops: shops.data, cashiers: cashiers.data, roles: rolesOut,
    employees: (emps.data ?? []).map((e: any) => ({ id: e.id, name: e.name, userId: e.user_id ?? null, shopName: e.shop_name ?? null, status: e.status ?? "active" })) };
}

export function ManageAccessDialog({ user, data, onClose, refresh, onEffective }: { user: U; data: Data; onClose: () => void; refresh: () => void; onEffective: () => void }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Assign | "new" | null>(null);
  const role = (id: string) => data.roles.find((r) => r.id === id);
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const cashierName = (id: string) => data.cashiers.find((x) => x.id === id)?.name ?? "Cashier";
  const emp = data.employees.find((e) => e.userId === user.id);
  const remove = async (a: Assign) => {
    if (!(await confirm({ title: `Remove ${role(a.roleId)?.name ?? "role"}?`, description: `${user.name} will lose this role's permissions.`, confirmText: "Remove", tone: "warning" } as any))) return;
    try { chk(await db.from("rba_user_roles").delete().eq("id", a.id)); toast.success("Role removed"); refresh(); }
    catch (e) { showActionError(e, "Could not remove role"); }
  };
  const toggle = async (a: Assign) => {
    try { chk(await db.from("rba_user_roles").update({ status: a.status === "active" ? "disabled" : "active" }).eq("id", a.id)); refresh(); }
    catch (e) { showActionError(e, "Could not update role"); }
  };
  const initials = user.name.split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase() || "U";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none">
        <DialogHeader className="border-b border-border/50 bg-muted/30 px-4 pb-4 pt-6 text-left">
          <div className="flex items-center gap-3 pr-8">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary">{initials}</div>
            <div className="min-w-0">
              <DialogTitle className="truncate text-base">{user.name}</DialogTitle>
              <p className="truncate text-[12px] text-muted-foreground">{user.contact ?? "Access & roles"}</p>
            </div>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            {emp && <Badge variant={emp.status === "inactive" ? "outline" : "secondary"}>{emp.status === "inactive" ? "Inactive employee" : "Active employee"}</Badge>}
            <Badge variant="outline" className="gap-1"><ShieldCheck className="h-3 w-3" />{user.assigns.length} role{user.assigns.length === 1 ? "" : "s"}</Badge>
            <Badge variant="outline">+ Price Compare &amp; My Wallet</Badge>
          </div>
        </DialogHeader>
        <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3">
          {emp?.status === "inactive" && <p className="rounded-lg bg-muted/60 px-2.5 py-1.5 text-[12px] text-muted-foreground">Login blocked while Employee is inactive.</p>}
          {!user.assigns.length && (
            <div className="rounded-xl border border-dashed border-border p-5 text-center">
              <UsersIcon className="mx-auto mb-2 h-6 w-6 text-muted-foreground/60" />
              <p className="text-sm font-medium">No role yet</p>
              <p className="mt-0.5 text-[12px] text-muted-foreground">This user only has Price Compare and My Wallet. Tap “Add role” to give more.</p>
            </div>
          )}
          {user.assigns.map((a) => {
            const r = role(a.roleId);
            const shopRole = !!r && [...r.keys].some((k) => isShopKey(k) || isPaperKey(k));
            const cashierRole = !!r && [...r.keys].some(isShopKey);
            return (
              <div key={a.id} className={`rounded-2xl border p-3 shadow-sm transition ${a.status === "active" ? "border-border/60 bg-card" : "border-border/40 bg-muted/30 opacity-75"}`}>
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-[18px] w-[18px]" /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-sm font-semibold">{r?.name ?? "Role"}</p>
                      {r?.status === "disabled" && <Badge variant="outline" className="text-[10px]">Role disabled</Badge>}
                    </div>
                    {r?.description && <p className="line-clamp-2 text-[12px] text-muted-foreground">{r.description}</p>}
                  </div>
                  <Switch checked={a.status === "active"} onCheckedChange={() => toggle(a)} aria-label="Assignment active" />
                </div>
                {shopRole && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5 rounded-xl bg-muted/40 px-2.5 py-2">
                    <Store className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                    {a.scope === "all_view" ? <Badge variant="secondary">All shops</Badge>
                      : a.scope === "hide" ? <Badge variant="outline">No shops</Badge>
                      : a.shopIds.length ? a.shopIds.map((id) => <Badge key={id} variant="secondary">{shopName(id)}</Badge>)
                      : <span className="text-[12px] font-medium text-amber-700 dark:text-amber-400">No shop chosen yet — tap “Edit shops”</span>}
                    {cashierRole && a.scope !== "hide" && (a.cashierIds.length ? a.cashierIds.map((id) => <Badge key={id} variant="outline">{cashierName(id)}</Badge>) : <Badge variant="outline">All cashiers</Badge>)}
                  </div>
                )}
                <div className="mt-2 flex items-center justify-end gap-1">
                  {shopRole && <Button size="sm" variant="ghost" className="h-8" onClick={() => setEditing(a)}><Pencil className="mr-1 h-3.5 w-3.5" />Edit shops</Button>}
                  <Button size="sm" variant="ghost" className="h-8 text-destructive hover:text-destructive" onClick={() => remove(a)}><Trash2 className="mr-1 h-3.5 w-3.5" />Remove</Button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="flex gap-2 border-t border-border/50 bg-background px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <Button variant="outline" className="flex-1" onClick={onEffective}><Eye className="mr-1.5 h-4 w-4" />Preview access</Button>
          <Button className="flex-1" onClick={() => setEditing("new")} disabled={!data.roles.some((r) => !r.base)}><Plus className="mr-1.5 h-4 w-4" />Add role</Button>
        </div>
        {editing && <AssignDialog user={user} data={data} assign={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      </DialogContent>
    </Dialog>
  );
}

export function AssignDialog({ user, data, assign, onClose, onSaved }: { user: U; data: Data; assign: Assign | null; onClose: () => void; onSaved: () => void }) {
  const taken = new Set(user.assigns.map((a) => a.roleId));
  const [roleId, setRoleId] = useState(assign?.roleId ?? "");
  const [scope, setScope] = useState<Scope>(assign?.scope ?? "specific");
  const allShops = scope === "all_view";
  const [shopIds, setShopIds] = useState<string[]>(assign?.shopIds ?? []);
  const [cashierIds, setCashierIds] = useState<string[]>(assign?.cashierIds ?? []);
  const [busy, setBusy] = useState(false);
  const role = data.roles.find((r) => r.id === roleId);
  const cashierRole = !!role && [...role.keys].some(isShopKey);
  const paperRole = !!role && [...role.keys].some(isPaperKey);
  const shopRole = true; // scope is always editable; it only affects shop/paper permissions
  const [shopQ, setShopQ] = useState("");
  const [cashQ, setCashQ] = useState("");
  const cashierOpts = scope === "hide" || !cashierRole ? [] : data.cashiers.filter((c) => allShops || shopIds.includes(c.shop_id));
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "";
  const toggleIn = (list: string[], id: string, on: boolean) => (on ? [...list, id] : list.filter((x) => x !== id));

  const save = async () => {
    if (!roleId) return toast.error("Choose a role");
    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      let id = assign?.id;
      const sc: Scope = shopRole ? scope : "hide";
      const all = sc === "all_view";
      if (id) chk(await db.from("rba_user_roles").update({ all_shops: all, shop_scope: sc }).eq("id", id));
      else id = chk(await db.from("rba_user_roles").insert({ user_id: user.id, role_id: roleId, status: "active", all_shops: all, shop_scope: sc, assigned_by: me.user?.id }).select("id").single()).data.id;
      chk(await db.from("rba_role_shop_scope").delete().eq("user_role_id", id));
      chk(await db.from("rba_role_cashier_scope").delete().eq("user_role_id", id));
      const sIds = shopRole && scope === "specific" ? shopIds : [];
      const cIds = scope !== "hide" ? cashierIds.filter((c) => cashierOpts.some((o) => o.id === c)) : [];
      if (sIds.length) chk(await db.from("rba_role_shop_scope").insert(sIds.map((shop_id) => ({ user_role_id: id, shop_id }))));
      if (cIds.length) chk(await db.from("rba_role_cashier_scope").insert(cIds.map((cashier_id) => ({ user_role_id: id, cashier_id }))));
      toast.success("Assignment saved");
      onSaved();
    } catch (e) { showActionError(e, "Could not save assignment"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none">
        <DialogHeader className="border-b border-border/50 px-4 pb-4 pt-8"><DialogTitle>{assign ? "Edit assignment" : "Assign role"}</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <section>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">1 · Choose role</p>
            <div className="space-y-1">
              {data.roles.filter((r) => !r.base && (r.id === roleId || !taken.has(r.id))).map((r) => (
                <button key={r.id} type="button" disabled={!!assign} onClick={() => setRoleId(r.id)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${roleId === r.id ? "border-primary bg-primary/5" : "border-border/60"}`}>
                  <span className="flex-1"><span className="font-medium">{r.name}</span>{r.status === "disabled" && <span className="ml-2 text-[11px] text-muted-foreground">(disabled)</span>}{r.description && <span className="mt-0.5 line-clamp-2 block text-[11px] text-muted-foreground">{r.description}</span>}</span>
                  {roleId === r.id && <Check className="h-4 w-4 text-primary" />}
                </button>
              ))}
            </div>
          </section>
          {shopRole && (
            <>
              <section>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">2 · Which shops?</p>
                <p className="mb-1.5 text-[12px] text-muted-foreground">This user can use the role only in the shops you choose.</p>
                {(cashierRole ? [["specific", "Selected shops"], ["all_view", "All shops"], ["hide", "No shops"]] : [["specific", "Selected shops"], ["all_view", "All shops"], ["hide", "No shops"]]).map(([v, l]) => [v as Scope, l] as [Scope, string]).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setScope(v)}
                    className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${scope === v ? "border-primary bg-primary/5" : "border-border/60"}`}>
                    <span className={`h-3.5 w-3.5 rounded-full border ${scope === v ? "border-[5px] border-primary" : "border-muted-foreground"}`} />{l}
                  </button>
                ))}
                                                                {scope === "specific" && <input value={shopQ} onChange={(e) => setShopQ(e.target.value)} placeholder="Search Shops..." className="mb-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-sm" />}
                {scope === "specific" && data.shops.filter((s) => s.name.toLowerCase().includes(shopQ.trim().toLowerCase())).map((s) => (
                  <label key={s.id} className="mb-1 flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <Checkbox checked={shopIds.includes(s.id)} onCheckedChange={(c) => setShopIds(toggleIn(shopIds, s.id, !!c))} />{s.name}
                  </label>
                ))}
              </section>
              {scope !== "hide" && cashierRole && <section>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Allowed cashiers</p>
                <p className="mb-1.5 text-[12px] text-muted-foreground">None ticked = any cashier of the chosen shops.</p>
                <input value={cashQ} onChange={(e) => setCashQ(e.target.value)} placeholder="Search Cashiers..." className="mb-1 h-8 w-full rounded-md border border-border/60 bg-background px-2 text-sm" />
                {cashierOpts.filter((c) => c.name.toLowerCase().includes(cashQ.trim().toLowerCase())).map((c) => (
                  <label key={c.id} className="mb-1 flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <Checkbox checked={cashierIds.includes(c.id)} onCheckedChange={(v) => setCashierIds(toggleIn(cashierIds, c.id, !!v))} />
                    <span className="flex-1">{c.name}</span><span className="text-[11px] text-muted-foreground">{shopName(c.shop_id)}</span>
                  </label>
                ))}
                {!cashierOpts.length && <p className="text-[12px] text-muted-foreground">Choose a shop to see its cashiers.</p>}
              </section>}
            </>
          )}
          {role && !shopRole && <p className="text-[12px] text-muted-foreground">This role has no Shop or Important Papers document permissions, so no shop scope is needed.</p>}
        </div>
        <div className="flex gap-2 border-t border-border/50 px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={save} disabled={busy || !roleId}>{busy ? "Saving…" : assign ? "Save Scope" : "Save Assignment"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EffectiveDialog({ user, data, onClose }: { user: U; data: Data; onClose: () => void }) {
  const active = user.assigns.filter((a) => a.status === "active").map((a) => ({ a, r: data.roles.find((r) => r.id === a.roleId)! })).filter((x) => x.r && x.r.status === "active");
  const keys = new Set(active.flatMap((x) => [...x.r.keys]));
  const shopAssign = active.filter((x) => [...x.r.keys].some(isShopKey));
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const cashierName = (id: string) => data.cashiers.find((x) => x.id === id)?.name ?? "Cashier";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0 max-sm:top-auto max-sm:bottom-0 max-sm:w-full max-sm:translate-y-0 max-sm:rounded-b-none">
        <DialogHeader className="border-b border-border/50 px-4 pb-4 pt-8"><DialogTitle>{user.name} · Effective Access</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
          {user.isAdmin ? <p>Admin — full access to everything.</p> : !user.assigns.length ? <p className="text-muted-foreground">No extra role — only Price Compare and My Wallet.</p> : (
            <>
              <div><p className="text-[11px] font-semibold uppercase text-muted-foreground">Roles</p>
                <div className="mt-1 flex flex-wrap gap-1">{active.length ? active.map((x) => <Badge key={x.a.id}>{x.r.name}</Badge>) : <Badge variant="outline">No active role — no access</Badge>}</div></div>
              {shopAssign.map((x) => (
                <div key={x.a.id} className="rounded-lg border border-border/60 p-2">
                  <p className="text-[12px] font-medium">{x.r.name} works in</p>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {x.a.scope === "all_view" ? <Badge variant="secondary">ALL SHOP VIEW</Badge> : x.a.scope === "hide" ? <Badge variant="outline">ALL SHOP HIDE</Badge> : x.a.shopIds.map((id) => <Badge key={id} variant="secondary">{shopName(id)}</Badge>)}
                    {x.a.cashierIds.length ? x.a.cashierIds.map((id) => <Badge key={id} variant="outline">{cashierName(id)}</Badge>) : <Badge variant="outline">All cashiers</Badge>}
                  </div>
                </div>
              ))}
              {RBA_PAGES.map((p) => {
                const any = pageKeys(p).some((k) => keys.has(k));
                return (
                  <div key={p.key} className="rounded-lg border border-border/60 p-2">
                    <div className="flex items-center"><p className="flex-1 font-medium">{p.label}</p>{keys.has(pageViewKey(p)) ? <Badge>Page ✅</Badge> : <Badge variant="outline">{any ? "Page ❌" : "No Access"}</Badge>}</div>
                    {any && p.features.map((f, i) => (
                      <div key={i} className="mt-1.5">
                        <p className="text-[12px] text-muted-foreground">{f.label}</p>
                        <p className="text-[12px]">{!featureKeys(p, f).some((k) => keys.has(k)) ? "No Access" : f.actions.map((a) => `${ACTION_LABEL[a] ?? a} ${keys.has(featureKey(p, f, a)) ? "✅" : "❌"}`).join(" · ")}</p>
                      </div>
                    ))}
                  </div>
                );
              })}
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}


/** Final keys from active assignments of active roles (union). */
export function effectiveKeys(user: U, data: Data) {
  const keys = new Set<string>();
  for (const a of user.assigns) {
    const r = data.roles.find((x) => x.id === a.roleId);
    if (a.status !== "active" || !r || r.status !== "active") continue;
    r.keys.forEach((k) => { if (!(a.scope === "hide" && k.startsWith("shop."))) keys.add(k); });
  }
  return keys;
}

/** Multi-select role picker: adds checked roles and removes unchecked ones; untouched assignments keep their scope. */
export function MultiRoleDialog({ user, data, onClose, onSaved }: { user: U; data: Data; onClose: () => void; onSaved: () => void }) {
  const current = new Set(user.assigns.map((a) => a.roleId));
  const [sel, setSel] = useState<Set<string>>(new Set(current));
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const roles = data.roles.filter((r) => !r.base && r.name.toLowerCase().includes(q.trim().toLowerCase()));
  const flip = (id: string) => { const n = new Set(sel); n.has(id) ? n.delete(id) : n.add(id); setSel(n); };
  const save = async () => {
    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      const add = [...sel].filter((id) => !current.has(id));
      const del = user.assigns.filter((a) => !sel.has(a.roleId)).map((a) => a.id);
      if (add.length) chk(await db.from("rba_user_roles").insert(add.map((role_id) => ({ user_id: user.id, role_id, status: "active", all_shops: false, shop_scope: "specific", assigned_by: me.user?.id }))));
      if (del.length) chk(await db.from("rba_user_roles").delete().in("id", del));
      toast.success(add.length && data.roles.some((r) => add.includes(r.id) && [...r.keys].some((k) => isShopKey(k) || isPaperKey(k))) ? "Roles saved — set Scope for new shop roles" : "Roles saved");
      onSaved();
    } catch (e) { showActionError(e, "Could not save roles"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[85dvh] max-w-sm flex-col gap-0 p-0">
        <DialogHeader className="border-b border-border/50 px-4 pb-3 pt-6"><DialogTitle>Assign Roles · {user.name}</DialogTitle></DialogHeader>
        <div className="space-y-2 px-4 pt-3">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search roles" className="h-9 w-full rounded-lg border border-border bg-background px-3 text-sm" />
          <div className="flex flex-wrap gap-1">{[...sel].map((id) => <Badge key={id} variant="secondary">{data.roles.find((r) => r.id === id)?.name ?? "Role"}</Badge>)}</div>
        </div>
        <div className="flex-1 space-y-1 overflow-y-auto px-4 py-2">
          {roles.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-2 hover:bg-muted/50">
              <Checkbox checked={sel.has(r.id)} onCheckedChange={() => flip(r.id)} />
              <span className="flex-1 text-sm">{r.name}</span>
              {r.status !== "active" && <Badge variant="outline" className="text-[10px]">Disabled</Badge>}
            </label>
          ))}
        </div>
        <div className="flex items-center gap-2 border-t border-border/50 px-4 py-3">
          <span className="flex-1 text-xs text-muted-foreground">Selected Roles: <b className="text-foreground">{sel.size}</b></span>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button onClick={save} disabled={busy}>Save Changes</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
