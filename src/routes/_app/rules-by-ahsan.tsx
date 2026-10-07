import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Check, Copy, Eye, MoreVertical, Pencil, Plus, Search, ShieldCheck, Trash2, UserCog, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { uploadProductImage } from "@/lib/image-upload";
import { ACTION_LABEL, ALL_KEYS, RBA_PAGES, featureKey, featureKeys, isPaperKey, isShopKey, pageKeys, pageViewKey, registryRows, type RbaPage } from "@/lib/rba/registry";
import { createRbaUser, updateRbaUser } from "@/lib/rba/rba.functions";

export const Route = createFileRoute("/_app/rules-by-ahsan")({
  head: () => ({
    meta: [
      { title: "Rules By Ahsan — Roles & Permissions" },
      { name: "description", content: "Create dynamic roles, choose exact permissions and assign them with shop and cashier scope." },
      { property: "og:title", content: "Rules By Ahsan — Roles & Permissions" },
      { property: "og:description", content: "Dynamic roles, permissions and shop/cashier scope." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesByAhsanPage,
});

const db = supabase as any;
type Shop = { id: string; name: string };
type Cashier = { id: string; name: string; shop_id: string };
type Role = { id: string; name: string; description: string | null; icon: string; status: string; keys: Set<string>; users: number };
type Assign = { id: string; userId: string; roleId: string; status: string; allShops: boolean; scope: Scope; shopIds: string[]; cashierIds: string[] };
type Scope = "specific" | "all_view" | "hide";
type U = { id: string; name: string; contact: string | null; mobile: string | null; disabled: boolean; isAdmin: boolean; assigns: Assign[] };
type Data = { users: U[]; shops: Shop[]; cashiers: Cashier[]; roles: Role[] };
const chk = (r: any) => { if (r?.error) throw r.error; return r; };

async function load(): Promise<Data> {
  const [profiles, legacy, roles, rp, ur, ss, cs, shops, cashiers] = await Promise.all([
    db.from("profiles").select("id,full_name,username,email,mobile,is_disabled"),
    db.from("user_roles").select("user_id,role"),
    db.from("rba_roles").select("id,name,description,icon,status").order("name"),
    db.from("rba_role_permissions").select("role_id,permission_key"),
    db.from("rba_user_roles").select("id,user_id,role_id,status,all_shops,shop_scope"),
    db.from("rba_role_shop_scope").select("user_role_id,shop_id"),
    db.from("rba_role_cashier_scope").select("user_role_id,cashier_id"),
    db.from("shops").select("id,name").eq("is_deleted", false).order("name"),
    db.from("cashiers").select("id,name,shop_id").eq("is_deleted", false).order("name"),
  ]);
  for (const r of [profiles, roles, rp, ur, ss, cs, shops, cashiers]) chk(r);
  const admins = new Set((legacy.data ?? []).filter((r: any) => r.role === "admin" || r.role === "super_admin").map((r: any) => r.user_id));
  const keysBy: Record<string, Set<string>> = {};
  for (const r of rp.data) (keysBy[r.role_id] ??= new Set()).add(r.permission_key);
  const assigns: Assign[] = ur.data.map((a: any) => ({
    id: a.id, userId: a.user_id, roleId: a.role_id, status: a.status, allShops: a.all_shops, scope: (a.shop_scope ?? (a.all_shops ? "all_view" : "specific")) as Scope,
    shopIds: ss.data.filter((x: any) => x.user_role_id === a.id).map((x: any) => x.shop_id),
    cashierIds: cs.data.filter((x: any) => x.user_role_id === a.id).map((x: any) => x.cashier_id),
  }));
  const rolesOut: Role[] = roles.data.map((r: any) => ({ ...r, keys: keysBy[r.id] ?? new Set(), users: assigns.filter((a) => a.roleId === r.id).length }));
  const users = profiles.data.map((p: any) => ({
    id: p.id,
    name: p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : "User"),
    contact: p.mobile || (p.email && !String(p.email).endsWith("@users.local") ? p.email : null) || p.username || null,
    mobile: p.mobile ?? null, disabled: !!p.is_disabled, isAdmin: admins.has(p.id),
    assigns: assigns.filter((a) => a.userId === p.id),
  })).sort((a: U, b: U) => a.name.localeCompare(b.name));
  return { users, shops: shops.data, cashiers: cashiers.data, roles: rolesOut };
}

function RulesByAhsanPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rba-admin"], queryFn: load, enabled: access.isAdmin });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["rba-admin"] }); qc.invalidateQueries({ queryKey: ["rba-self"] }); };

  // Keep the database permission registry in sync with the app registry.
  useEffect(() => {
    if (!access.isAdmin) return;
    db.from("rba_permissions").upsert(registryRows(), { onConflict: "permission_key" }).then(() => {});
  }, [access.isAdmin]);

  if (access.loading) return <p className="p-6 text-center text-sm text-muted-foreground">Loading…</p>;
  if (!access.isAdmin) return <p className="p-6 text-center text-sm text-muted-foreground">You don't have permission to access this page.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3 pb-24">
      <div className="flex items-center gap-2">
        <Link to="/settings" className="rounded-full p-2 hover:bg-muted" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="flex-1">
          <h1 className="font-display text-lg font-semibold leading-tight">Rules By Ahsan</h1>
          <p className="text-[12px] text-muted-foreground">Users · roles · scope</p>
        </div>
      </div>
      {q.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        : q.error || !q.data ? <p className="py-8 text-center text-sm text-destructive">Could not load. Please retry.</p>
        : (
          <Tabs defaultValue="users">
            <TabsList className="grid w-full grid-cols-2"><TabsTrigger value="users">Users</TabsTrigger><TabsTrigger value="roles">Roles</TabsTrigger></TabsList>
            <TabsContent value="users"><UsersTab data={q.data} refresh={refresh} /></TabsContent>
            <TabsContent value="roles"><RolesTab data={q.data} refresh={refresh} /></TabsContent>
          </Tabs>
        )}
    </div>
  );
}

/* ============================== USERS ============================== */

function UsersTab({ data, refresh }: { data: Data; refresh: () => void }) {
  const [s, setS] = useState("");
  const [creating, setCreating] = useState(false);
  const [edit, setEdit] = useState<U | null>(null);
  const [manage, setManage] = useState<string | null>(null);
  const [eff, setEff] = useState<string | null>(null);
  const save = useServerFn(updateRbaUser);
  const list = useMemo(() => data.users.filter((u) => `${u.name} ${u.contact ?? ""}`.toLowerCase().includes(s.toLowerCase())), [data, s]);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? "Role";
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const toggleDisabled = async (u: U) => {
    try { await save({ data: { user_id: u.id, full_name: u.name, mobile: u.mobile ?? "", active: u.disabled, new_password: "" } }); toast.success(u.disabled ? "User enabled" : "User disabled"); refresh(); }
    catch (e) { showActionError(e, "Could not update user"); }
  };
  const manageUser = data.users.find((u) => u.id === manage);
  const effUser = data.users.find((u) => u.id === eff);

  return (
    <div className="space-y-2 pt-2">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={s} onChange={(e) => setS(e.target.value)} placeholder="Search users" className="pl-9" />
        </div>
        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Create User</Button>
      </div>
      {list.map((u) => {
        const shopIds = [...new Set(u.assigns.flatMap((a) => a.shopIds))];
        const allShops = u.assigns.some((a) => a.scope === "all_view");
        const hidden = u.assigns.length > 0 && u.assigns.every((a) => a.scope === "hide");
        return (
          <div key={u.id} className="rounded-2xl border border-border/60 bg-card p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{u.name}</p>
                {u.contact && <p className="truncate text-[12px] text-muted-foreground">{u.contact}</p>}
              </div>
              {u.disabled ? <Badge variant="destructive">Disabled</Badge> : <Badge variant="outline">Active</Badge>}
              {!u.isAdmin && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="More"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setEdit(u)}><Pencil className="mr-2 h-4 w-4" />Edit User</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setManage(u.id)}><UserCog className="mr-2 h-4 w-4" />Manage Access</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => setEff(u.id)}><Eye className="mr-2 h-4 w-4" />View Effective Access</DropdownMenuItem>
                    <DropdownMenuItem onClick={() => toggleDisabled(u)}>{u.disabled ? "Enable User" : "Disable User"}</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {u.isAdmin ? <Badge variant="secondary">Admin · full access</Badge>
                : u.assigns.length ? u.assigns.map((a) => <Badge key={a.id} variant={a.status === "active" ? "default" : "outline"}>{roleName(a.roleId)}</Badge>)
                : <Badge variant="outline">No role · old system</Badge>}
              {!u.isAdmin && (allShops ? <Badge variant="secondary">ALL SHOP VIEW</Badge> : hidden ? <Badge variant="outline">ALL SHOP HIDE</Badge> : shopIds.map((id) => <Badge key={id} variant="secondary">{shopName(id)}</Badge>))}
            </div>
            {!u.isAdmin && (
              <Button size="sm" className="mt-2 w-full" variant="outline" onClick={() => setManage(u.id)}><ShieldCheck className="mr-1 h-3.5 w-3.5" />Manage Access</Button>
            )}
          </div>
        );
      })}
      {!list.length && <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>}

      {creating && <CreateUserDialog onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); refresh(); setManage(id); }} />}
      {edit && <EditUserDialog user={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      {manage && (manageUser
        ? <ManageAccessDialog user={manageUser} data={data} onClose={() => setManage(null)} refresh={refresh} onEffective={() => { setManage(null); setEff(manageUser.id); }} />
        : <Dialog open onOpenChange={() => setManage(null)}><DialogContent><p className="text-sm">Loading user…</p></DialogContent></Dialog>)}
      {effUser && <EffectiveDialog user={effUser} data={data} onClose={() => setEff(null)} />}
    </div>
  );
}

function CreateUserDialog({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const create = useServerFn(createRbaUser);
  const [f, setF] = useState({ full_name: "", mobile: "", email: "", username: "", password: "", active: true });
  const [photo, setPhoto] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!f.full_name.trim()) return toast.error("Full name is required");
    if (!f.mobile && !f.email && !f.username) return toast.error("Enter a mobile number, email or username");
    if (f.password.length < 6) return toast.error("Password must be at least 6 characters");
    setBusy(true);
    try {
      const avatar_url = photo ? await uploadProductImage(photo) : "";
      const r = await create({ data: { ...f, avatar_url } });
      toast.success("User created — now assign roles");
      onCreated(r.id);
    } catch (e) { showActionError(e, "Could not create user"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Create User</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Full name *" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <Input placeholder="Phone number" inputMode="tel" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
          <Input placeholder="Email (optional)" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input placeholder="Username (optional)" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          <Input placeholder="Password / temporary password *" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <label className="block text-[12px] text-muted-foreground">Profile photo (optional)
            <Input type="file" accept="image/*" className="mt-1" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">Account active
            <Switch checked={f.active} onCheckedChange={(c) => setF({ ...f, active: c })} />
          </label>
        </div>
        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={submit} disabled={busy}>{busy ? "Creating…" : "Create & assign roles"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EditUserDialog({ user, onClose, onSaved }: { user: U; onClose: () => void; onSaved: () => void }) {
  const save = useServerFn(updateRbaUser);
  const [f, setF] = useState({ full_name: user.name, mobile: user.mobile ?? "", active: !user.disabled, new_password: "" });
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!f.full_name.trim()) return toast.error("Full name is required");
    if (f.new_password && f.new_password.length < 6) return toast.error("Password must be at least 6 characters");
    setBusy(true);
    try { await save({ data: { user_id: user.id, ...f } }); toast.success("User saved"); onSaved(); }
    catch (e) { showActionError(e, "Could not save user"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader><DialogTitle>Edit User</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Full name" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <Input placeholder="Phone number" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
          <Input placeholder="New password (leave empty to keep)" type="password" value={f.new_password} onChange={(e) => setF({ ...f, new_password: e.target.value })} />
          <label className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">Account active
            <Switch checked={f.active} onCheckedChange={(c) => setF({ ...f, active: c })} />
          </label>
        </div>
        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={submit} disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ManageAccessDialog({ user, data, onClose, refresh, onEffective }: { user: U; data: Data; onClose: () => void; refresh: () => void; onEffective: () => void }) {
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Assign | "new" | null>(null);
  const role = (id: string) => data.roles.find((r) => r.id === id);
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const cashierName = (id: string) => data.cashiers.find((x) => x.id === id)?.name ?? "Cashier";
  const remove = async (a: Assign) => {
    if (!(await confirm({ title: `Remove ${role(a.roleId)?.name ?? "role"}?`, description: `${user.name} will lose this role's permissions.`, confirmText: "Remove", tone: "warning" } as any))) return;
    try { chk(await db.from("rba_user_roles").delete().eq("id", a.id)); toast.success("Role removed"); refresh(); }
    catch (e) { showActionError(e, "Could not remove role"); }
  };
  const toggle = async (a: Assign) => {
    try { chk(await db.from("rba_user_roles").update({ status: a.status === "active" ? "disabled" : "active" }).eq("id", a.id)); refresh(); }
    catch (e) { showActionError(e, "Could not update role"); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{user.name} · Access</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          {!user.assigns.length && <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">No roles yet. This user follows the old system until a role is assigned.</p>}
          {user.assigns.map((a) => {
            const r = role(a.roleId);
            const shopRole = !!r && [...r.keys].some((k) => isShopKey(k) || isPaperKey(k));
            return (
              <div key={a.id} className="rounded-xl border border-border/60 p-3">
                <div className="flex items-center gap-2">
                  <p className="flex-1 text-sm font-semibold">{r?.name ?? "Role"}</p>
                  {r?.status === "disabled" && <Badge variant="outline">Role disabled</Badge>}
                  <Switch checked={a.status === "active"} onCheckedChange={() => toggle(a)} aria-label="Assignment active" />
                </div>
                {shopRole && (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {a.scope === "all_view" ? <Badge variant="secondary">ALL SHOP VIEW</Badge> : a.scope === "hide" ? <Badge variant="outline">ALL SHOP HIDE</Badge> : a.shopIds.length ? a.shopIds.map((id) => <Badge key={id} variant="secondary">{shopName(id)}</Badge>) : <Badge variant="outline">No shop selected</Badge>}
                    {a.cashierIds.length ? a.cashierIds.map((id) => <Badge key={id} variant="outline">{cashierName(id)}</Badge>) : <Badge variant="outline">All cashiers</Badge>}
                  </div>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button size="sm" variant="outline" onClick={() => setEditing(a)}><Pencil className="mr-1 h-3.5 w-3.5" />{shopRole ? "Scope" : "Edit"}</Button>
                  <Button size="sm" variant="outline" onClick={() => remove(a)}><Trash2 className="mr-1 h-3.5 w-3.5" />Remove</Button>
                </div>
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 border-t border-border/50 px-4 py-3">
          <Button variant="outline" onClick={onEffective}><Eye className="mr-1 h-4 w-4" />Effective Access</Button>
          <Button onClick={() => setEditing("new")} disabled={!data.roles.length}><Plus className="mr-1 h-4 w-4" />Assign Role</Button>
        </div>
        {editing && <AssignDialog user={user} data={data} assign={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh(); }} />}
      </DialogContent>
    </Dialog>
  );
}

function AssignDialog({ user, data, assign, onClose, onSaved }: { user: U; data: Data; assign: Assign | null; onClose: () => void; onSaved: () => void }) {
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
  const shopRole = cashierRole || paperRole;
  const cashierOpts = scope === "hide" ? [] : data.cashiers.filter((c) => allShops || shopIds.includes(c.shop_id));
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
      const cIds = cashierRole ? cashierIds.filter((c) => cashierOpts.some((o) => o.id === c)) : [];
      if (sIds.length) chk(await db.from("rba_role_shop_scope").insert(sIds.map((shop_id) => ({ user_role_id: id, shop_id }))));
      if (cIds.length) chk(await db.from("rba_role_cashier_scope").insert(cIds.map((cashier_id) => ({ user_role_id: id, cashier_id }))));
      toast.success("Assignment saved");
      onSaved();
    } catch (e) { showActionError(e, "Could not save assignment"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{assign ? "Edit assignment" : "Assign role"}</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <section>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Step 1 · Role</p>
            <div className="space-y-1">
              {data.roles.filter((r) => r.id === roleId || !taken.has(r.id)).map((r) => (
                <button key={r.id} type="button" disabled={!!assign} onClick={() => setRoleId(r.id)}
                  className={`flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${roleId === r.id ? "border-primary bg-primary/5" : "border-border/60"}`}>
                  <span className="flex-1"><span className="font-medium">{r.name}</span>{r.status === "disabled" && <span className="ml-2 text-[11px] text-muted-foreground">(disabled)</span>}</span>
                  {roleId === r.id && <Check className="h-4 w-4 text-primary" />}
                </button>
              ))}
            </div>
          </section>
          {shopRole && (
            <>
              <section>
                <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Step 2 · Shop scope</p>
                <p className="mb-1.5 text-[12px] text-muted-foreground">Optional. All Shop View only widens where the ticked permissions apply — it never adds Create, Edit or Delete.</p>
                {paperRole && <p className="mb-1.5 text-[12px] text-muted-foreground">{cashierRole ? "Also decides which shops' Important Papers documents this role can see." : "Decides which shops' Important Papers documents this role can see. Documents without a shop stay visible."}</p>}
                {(cashierRole ? [["specific", "Specific Shops"], ["all_view", "All Shop View"], ["hide", "All Shop Hide"]] : [["all_view", "All Shops"], ["specific", "Selected Shops"], ["hide", "No Shop Documents"]]) .map(([v, l]) => [v as Scope, l] as [Scope, string]).map(([v, l]) => (
                  <button key={v} type="button" onClick={() => setScope(v)}
                    className={`mb-1 flex w-full items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm ${scope === v ? "border-primary bg-primary/5" : "border-border/60"}`}>
                    <span className={`h-3.5 w-3.5 rounded-full border ${scope === v ? "border-[5px] border-primary" : "border-muted-foreground"}`} />{l}
                  </button>
                ))}
                {scope === "all_view" && <Badge variant="secondary" className="mt-1">{cashierRole ? "ALL SHOP VIEW" : "ALL SHOPS"}</Badge>}
                {scope === "hide" && <Badge variant="outline" className="mt-1">{cashierRole ? "ALL SHOP HIDE · no shop visibility" : "NO SHOP DOCUMENTS"}</Badge>}
                {scope === "specific" && !cashierRole && <Badge variant="outline" className="mb-1 mt-1">Selected Shops Only</Badge>}
                {scope === "specific" && data.shops.map((s) => (
                  <label key={s.id} className="mb-1 flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <Checkbox checked={shopIds.includes(s.id)} onCheckedChange={(c) => setShopIds(toggleIn(shopIds, s.id, !!c))} />{s.name}
                  </label>
                ))}
              </section>
              {cashierRole && scope !== "hide" && <section>
                <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Allowed cashiers</p>
                <p className="mb-1.5 text-[12px] text-muted-foreground">None ticked = any cashier of the chosen shops.</p>
                {cashierOpts.map((c) => (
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
          <Button className="flex-1" onClick={save} disabled={busy || !roleId}>{busy ? "Saving…" : "Save Assignment"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function EffectiveDialog({ user, data, onClose }: { user: U; data: Data; onClose: () => void }) {
  const active = user.assigns.filter((a) => a.status === "active").map((a) => ({ a, r: data.roles.find((r) => r.id === a.roleId)! })).filter((x) => x.r && x.r.status === "active");
  const keys = new Set(active.flatMap((x) => [...x.r.keys]));
  const shopAssign = active.filter((x) => [...x.r.keys].some(isShopKey));
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const cashierName = (id: string) => data.cashiers.find((x) => x.id === id)?.name ?? "Cashier";
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{user.name} · Effective Access</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3 text-sm">
          {user.isAdmin ? <p>Admin — full access to everything.</p> : !user.assigns.length ? <p className="text-muted-foreground">No roles — this user follows the old Roles &amp; Permission system.</p> : (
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

/* ============================== ROLES ============================== */

function RolesTab({ data, refresh }: { data: Data; refresh: () => void }) {
  const confirm = useConfirm();
  const [edit, setEdit] = useState<Role | "new" | null>(null);
  const duplicate = async (r: Role) => {
    try {
      const { data: me } = await supabase.auth.getUser();
      let name = `${r.name} (copy)`; let n = 2;
      while (data.roles.some((x) => x.name === name)) name = `${r.name} (copy ${n++})`;
      const id = chk(await db.from("rba_roles").insert({ name, description: r.description, icon: r.icon, status: "active", created_by: me.user?.id }).select("id").single()).data.id;
      if (r.keys.size) chk(await db.from("rba_role_permissions").insert([...r.keys].map((permission_key) => ({ role_id: id, permission_key }))));
      toast.success("Role duplicated"); refresh();
    } catch (e) { showActionError(e, "Could not duplicate role"); }
  };
  const toggle = async (r: Role) => {
    try { chk(await db.from("rba_roles").update({ status: r.status === "active" ? "disabled" : "active", updated_at: new Date().toISOString() }).eq("id", r.id)); refresh(); }
    catch (e) { showActionError(e, "Could not update role"); }
  };
  const remove = async (r: Role) => {
    if (!(await confirm({ title: `Delete role "${r.name}"?`, description: `${r.users} assigned user${r.users === 1 ? "" : "s"} will lose this role. Users and business data are not deleted.`, confirmText: "Delete Role", tone: "danger" } as any))) return;
    try { chk(await db.from("rba_roles").delete().eq("id", r.id)); toast.success("Role deleted"); refresh(); }
    catch (e) { showActionError(e, "Could not delete role"); }
  };
  return (
    <div className="space-y-2 pt-2">
      <Button className="w-full" onClick={() => setEdit("new")}><Plus className="mr-1 h-4 w-4" />Create Role</Button>
      {!data.roles.length && <p className="py-6 text-center text-sm text-muted-foreground">No roles yet. Create your first role.</p>}
      {data.roles.map((r) => (
        <div key={r.id} className="rounded-2xl border border-border/60 bg-card p-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{r.name}</p>
              {r.description && <p className="line-clamp-2 text-[12px] text-muted-foreground">{r.description}</p>}
              <p className="mt-1 text-[12px] text-muted-foreground">{r.keys.size} permissions · {r.users} user{r.users === 1 ? "" : "s"}</p>
            </div>
            {r.status === "active" ? <Badge variant="outline">Active</Badge> : <Badge variant="secondary">Disabled</Badge>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="More"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEdit(r)}><Pencil className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                <DropdownMenuItem onClick={() => duplicate(r)}><Copy className="mr-2 h-4 w-4" />Duplicate</DropdownMenuItem>
                <DropdownMenuItem onClick={() => toggle(r)}>{r.status === "active" ? "Disable" : "Enable"}</DropdownMenuItem>
                <DropdownMenuItem className="text-destructive" onClick={() => remove(r)}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ))}
      {edit && <RoleEditor role={edit === "new" ? null : edit} roles={data.roles} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </div>
  );
}

function RoleEditor({ role, roles, onClose, onSaved }: { role: Role | null; roles: Role[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [active, setActive] = useState((role?.status ?? "active") === "active");
  const [keys, setKeys] = useState<Set<string>>(new Set(role?.keys ?? []));
  const [busy, setBusy] = useState(false);
  const set = (list: string[], on: boolean) => setKeys((prev) => { const n = new Set(prev); list.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });
  const only = (all: string[], keep: string[]) => setKeys((prev) => { const n = new Set(prev); all.forEach((k) => n.delete(k)); keep.forEach((k) => n.add(k)); return n; });

  const save = async () => {
    const nm = name.trim();
    if (!nm) return toast.error("Role name is required");
    if (roles.some((r) => r.id !== role?.id && r.name.toLowerCase() === nm.toLowerCase())) return toast.error("A role with this name already exists");
    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      const row = { name: nm, description: description.trim() || null, status: active ? "active" : "disabled", updated_at: new Date().toISOString() };
      let id = role?.id;
      if (id) chk(await db.from("rba_roles").update(row).eq("id", id));
      else id = chk(await db.from("rba_roles").insert({ ...row, created_by: me.user?.id }).select("id").single()).data.id;
      const want = [...keys].filter((k) => ALL_KEYS.includes(k));
      const had = [...(role?.keys ?? [])];
      const rem = had.filter((k) => !keys.has(k));
      const add = want.filter((k) => !had.includes(k));
      if (rem.length) chk(await db.from("rba_role_permissions").delete().eq("role_id", id).in("permission_key", rem));
      if (add.length) chk(await db.from("rba_role_permissions").insert(add.map((permission_key) => ({ role_id: id, permission_key }))));
      toast.success("Role saved");
      onSaved();
    } catch (e) { showActionError(e, "Could not save role"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[94vh] max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{role ? "Edit Role" : "Create Role"}</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <Input placeholder="Role name *" value={name} onChange={(e) => setName(e.target.value)} />
          <Textarea placeholder="Description (optional)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          <label className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">Role active
            <Switch checked={active} onCheckedChange={setActive} />
          </label>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" onClick={() => setKeys(new Set(ALL_KEYS))}>Select All</Button>
            <Button size="sm" variant="outline" onClick={() => setKeys(new Set())}>Clear All</Button>
            <select className="h-8 rounded-md border border-input bg-background px-2 text-sm" value="" onChange={(e) => { const r = roles.find((x) => x.id === e.target.value); if (r) { setKeys(new Set(r.keys)); toast.success(`Copied from ${r.name}`); } }}>
              <option value="">Copy from role…</option>
              {roles.filter((r) => r.id !== role?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
          </div>
          <Accordion type="multiple" className="space-y-2">
            {RBA_PAGES.map((p) => <PageSection key={p.key} page={p} keys={keys} set={set} only={only} />)}
          </Accordion>
        </div>
        <div className="sticky bottom-0 flex gap-2 border-t border-border/50 bg-background px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "Saving…" : `Save Role · ${keys.size}`}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PageSection({ page: p, keys, set, only }: { page: RbaPage; keys: Set<string>; set: (l: string[], on: boolean) => void; only: (all: string[], keep: string[]) => void }) {
  const all = pageKeys(p);
  const count = all.filter((k) => keys.has(k)).length;
  const vk = pageViewKey(p);
  return (
    <AccordionItem value={p.key} className="rounded-xl border border-border/60 px-3">
      <AccordionTrigger className="py-3 text-sm font-semibold hover:no-underline">
        <span className="flex flex-1 items-center gap-2">{p.label}{count > 0 && <Badge variant="secondary">{count}</Badge>}</span>
      </AccordionTrigger>
      <AccordionContent className="space-y-2 pb-3">
        <label className="flex items-center gap-2 text-sm font-medium">
          <Checkbox checked={keys.has(vk)} onCheckedChange={(c) => set([vk], !!c)} />View page
        </label>
        {p.features.map((f, i) => {
          const fk = featureKeys(p, f);
          const viewOnly = (f.viewOnly ?? f.actions.filter((a) => a === "view" || a.startsWith("view_") && a !== "view_cost" && a !== "view_profit" && a !== "view_sensitive")).map((a) => featureKey(p, f, a));
          return (
            <div key={i} className="rounded-lg border border-border/50 p-2.5">
              <div className="mb-2 flex items-center gap-1">
                <p className="flex-1 text-sm font-semibold">{f.label}</p>
                <button type="button" className="rounded-md px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10" onClick={() => only(fk, [vk, ...viewOnly])}>View Only</button>
                <button type="button" className="rounded-md px-1.5 py-0.5 text-[11px] text-primary hover:bg-primary/10" onClick={() => set([vk, ...fk], true)}>Full</button>
                <button type="button" className="rounded-md px-1.5 py-0.5 text-[11px] text-muted-foreground hover:bg-muted" onClick={() => set(fk, false)} aria-label="Clear"><X className="h-3.5 w-3.5" /></button>
              </div>
              <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
                {f.actions.map((a) => {
                  const k = featureKey(p, f, a);
                  return (
                    <label key={a} className="flex items-center gap-1.5 text-[13px]">
                      <Checkbox checked={keys.has(k)} onCheckedChange={(c) => set(!c || p.key === "shop" ? [k] : [k, vk, ...(f.actions.includes("view") ? [featureKey(p, f, "view")] : []), ...(p.key === "important_papers" && f.key !== "documents" && !a.startsWith("transactions") && a !== "categories_manage" && a !== "folders_manage" ? ["important_papers.documents.view"] : [])], !!c)} />{ACTION_LABEL[a] ?? a}
                    </label>
                  );
                })}
              </div>
            </div>
          );
        })}
      </AccordionContent>
    </AccordionItem>
  );
}
