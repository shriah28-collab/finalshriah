import { FeatureHint } from "@/components/feature-hint";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Copy, Eye, MoreVertical, Pencil, Plus, Search, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { LoginSecuritySettings } from "@/components/settings/login-security-settings";
import { EntryRulesSettings } from "@/components/settings/entry-rules-settings";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useAuth } from "@/hooks/use-auth";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { uploadProductImage } from "@/lib/image-upload";
import { ALL_KEYS, isPaperKey, isShopKey, registryRows } from "@/lib/rba/registry";
import { createRbaUser, deleteRbaUser, setAccountLevel, updateRbaUser } from "@/lib/rba/rba.functions";
import { MatrixView, RoleLevelEditor, StandardRolesCard } from "@/components/rba/role-levels";
import { AuditLogTab } from "@/components/rba/audit-log";
import { TrackingTab } from "@/components/rba/tracking-access";

export const Route = createFileRoute("/_app/rules-by-ahsan")({
  head: () => ({
    meta: [
      { title: "Rules & Permission" },
      { name: "description", content: "Create dynamic roles, choose exact permissions and assign them with shop and cashier scope." },
      { property: "og:title", content: "Rules & Permission" },
      { property: "og:description", content: "Dynamic roles, permissions and shop/cashier scope." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesByAhsanPage,
});

import { db, chk, loadRbaAdmin as load, ManageAccessDialog, EffectiveDialog, type Data, type Role, type U, type Assign, type Scope } from "@/components/rba/rba-access";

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
    <div className="mx-auto max-w-3xl space-y-3 p-3 pb-24">
      <header className="px-1 pt-1">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Rules &amp; Permission</h1>
        <p className="text-sm text-muted-foreground">Who can do what, and in which shop</p>
      </header>
      {q.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        : q.error || !q.data ? <p className="py-8 text-center text-sm text-destructive">Could not load. Please retry.</p>
        : (
          <Tabs defaultValue="users">
            <TabsList className="mb-3 flex h-auto w-full justify-start gap-2 overflow-x-auto rounded-none bg-transparent p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"><TabsTrigger value="users" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Users</TabsTrigger><TabsTrigger value="roles" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Roles</TabsTrigger><TabsTrigger value="matrix" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Overview</TabsTrigger><TabsTrigger value="tracking" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Tracking</TabsTrigger><TabsTrigger value="log" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Activity</TabsTrigger><TabsTrigger value="limits" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Entry Rules</TabsTrigger><TabsTrigger value="login" className="shrink-0 rounded-full border border-border bg-card px-4 py-2 text-sm font-medium text-muted-foreground shadow-none transition-all data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground data-[state=active]:shadow-md">Login &amp; Security</TabsTrigger></TabsList>
            <TabsContent value="users"><UsersTab data={q.data} refresh={refresh} /></TabsContent>
            <TabsContent value="roles"><RolesTab data={q.data} refresh={refresh} /></TabsContent>
            <TabsContent value="matrix"><MatrixTab data={q.data} /></TabsContent>
            <TabsContent value="tracking"><TrackingTab /></TabsContent>
            <TabsContent value="log"><AuditLogTab /></TabsContent>
            <TabsContent value="limits"><EntryRulesSettings /></TabsContent>
            <TabsContent value="login"><LoginSecuritySettings /></TabsContent>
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
  const setLevel = useServerFn(setAccountLevel);
  const removeUser = useServerFn(deleteRbaUser);
  const confirm = useConfirm();
  const me = useUserAccess();
  const { user: authUser } = useAuth();
  const changeLevel = async (u: U, level: "staff" | "manager" | "super_admin") => {
    const label = level === "super_admin" ? "Super Admin" : level === "manager" ? "Manager" : "Staff";
    if (!(await confirm({ title: `Make ${u.name} ${label}?`, description: level === "staff" ? "They lose Manager/Super Admin power and keep only the roles you assign." : level === "manager" ? "A Manager can do everything except change a Super Admin. Only a Super Admin can remove a Manager." : "A Super Admin has full control, including over Managers.", confirmText: `Make ${label}`, tone: level === "staff" ? "warning" : "danger" } as any))) return;
    try { await setLevel({ data: { user_id: u.id, level } }); toast.success(`${u.name} is now ${label}`); refresh(); }
    catch (e) { showActionError(e, "Could not change level"); }
  };
  const list = useMemo(() => data.users.filter((u) => `${u.name} ${u.contact ?? ""}`.toLowerCase().includes(s.toLowerCase())), [data, s]);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? "Role";
  const shopName = (id: string) => data.shops.find((x) => x.id === id)?.name ?? "Shop";
  const toggleDisabled = async (u: U) => {
    try { await save({ data: { user_id: u.id, full_name: u.name, mobile: u.mobile ?? "", active: u.disabled, new_password: "" } }); toast.success(u.disabled ? "User enabled" : "User disabled"); refresh(); }
    catch (e) { showActionError(e, "Could not update user"); }
  };
  const deleteUser = async (u: U) => {
    if (!(await confirm({ title: `Delete ${u.name}?`, description: "This permanently deletes the login account and its role assignments. Business records they created stay. This cannot be undone. To stop someone from logging in without deleting, use Disable User.", confirmText: "Delete User", tone: "danger" } as any))) return;
    try { await removeUser({ data: { user_id: u.id } }); toast.success("User deleted"); refresh(); }
    catch (e) { showActionError(e, "Could not delete user"); }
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
        <Button onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Create User</Button> <FeatureHint id="g:/rules-by-ahsan|Create User" />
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
              {(!u.isAdmin || me.isSuperAdmin) && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="More"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    {!u.isAdmin && <DropdownMenuItem onClick={() => setEdit(u)}><Pencil className="mr-2 h-4 w-4" />Edit User</DropdownMenuItem>}
                    {!u.isAdmin && <DropdownMenuItem onClick={() => setManage(u.id)}><UserCog className="mr-2 h-4 w-4" />Manage Access</DropdownMenuItem>}
                    {!u.isAdmin && <DropdownMenuItem onClick={() => setEff(u.id)}><Eye className="mr-2 h-4 w-4" />See what this user sees</DropdownMenuItem>}
                    {!u.isAdmin && <DropdownMenuItem onClick={() => toggleDisabled(u)}>{u.disabled ? "Enable User" : "Disable User"}</DropdownMenuItem>}
                    {me.isSuperAdmin && !(u.isSuper) && !u.isAdmin && <DropdownMenuItem onClick={() => changeLevel(u, "manager")}>Make Manager</DropdownMenuItem>}
                    {me.isSuperAdmin && !u.isSuper && u.isAdmin && <DropdownMenuItem onClick={() => changeLevel(u, "staff")}>Remove Manager</DropdownMenuItem>}
                    {me.isSuperAdmin && !u.isSuper && <DropdownMenuItem onClick={() => changeLevel(u, "super_admin")}>Make Super Admin</DropdownMenuItem>}
                    {me.isSuperAdmin && u.isSuper && u.id !== authUser?.id && <DropdownMenuItem onClick={() => changeLevel(u, "manager")}>Make Manager</DropdownMenuItem>}
                    {u.id !== authUser?.id && (!u.isAdmin || me.isSuperAdmin) && <DropdownMenuItem className="text-destructive" onClick={() => deleteUser(u)}><Trash2 className="mr-2 h-4 w-4" />Delete User</DropdownMenuItem>}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {u.isAdmin ? <Badge variant="secondary">{u.isSuper ? "Super Admin · everything" : "Manager · everything except Super Admin"}</Badge>
                : u.assigns.length ? <>{u.assigns.slice(0, 3).map((a) => <Badge key={a.id} variant={a.status === "active" ? "default" : "outline"}>{roleName(a.roleId)}</Badge>)}{u.assigns.length > 3 && <Badge variant="outline" title={u.assigns.slice(3).map((a) => roleName(a.roleId)).join(", ")}>+{u.assigns.length - 3} more</Badge>}</>
                : <Badge variant="outline">Basic only</Badge>}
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
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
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

/* ============================== OVERVIEW ============================== */

function MatrixTab({ data }: { data: Data }) {
  const [eff, setEff] = useState<string | null>(null);
  const effUser = data.users.find((u) => u.id === eff);
  return (
    <>
      <MatrixView data={data} onUser={(id) => { const u = data.users.find((x) => x.id === id); if (u && !u.isAdmin) setEff(id); }} />
      {effUser && <EffectiveDialog user={effUser} data={data} onClose={() => setEff(null)} />}
    </>
  );
}

/* ============================== ROLES ============================== */

function RolesTab({ data, refresh }: { data: Data; refresh: () => void }) {
  const confirm = useConfirm();
  const [edit, setEdit] = useState<Role | "new" | null>(null);
  const [empRole, setEmpRole] = useState<Role | null>(null);
  const duplicate = async (r: Role) => {
    try {
      const { data: me } = await supabase.auth.getUser();
      let name = `${r.name} (copy)`; let n = 2;
      while (data.roles.some((x) => x.name === name)) name = `${r.name} (copy ${n++})`;
      const id = chk(await db.from("rba_roles").insert({ name, description: r.description, icon: r.icon, status: "active", created_by: me.user?.id }).select("id").single()).data.id;
      if (r.keys.size) chk(await db.from("rba_role_permissions").insert([...r.keys].filter((key) => ALL_KEYS.includes(key)).map((permission_key) => ({ role_id: id, permission_key }))));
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
      <StandardRolesCard roles={data.roles} refresh={refresh} />
      <Button className="w-full" variant="outline" onClick={() => setEdit("new")}><Plus className="mr-1 h-4 w-4" />Create custom role</Button>
      {[...data.roles].sort((a, b) => Number(!!b.base) - Number(!!a.base) || a.name.localeCompare(b.name)).map((r) => (
        <div key={r.id} className="rounded-2xl border border-border/60 bg-card p-3">
          <div className="flex items-start gap-2">
            <ShieldCheck className="mt-0.5 h-5 w-5 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{r.name}</p>
              {r.description && <p className="line-clamp-2 text-[12px] text-muted-foreground">{r.description}</p>}
              <p className="mt-1 text-[12px] text-muted-foreground">{r.base ? "Given to every user automatically" : <>{r.users} user{r.users === 1 ? "" : "s"} · <button className="text-primary underline-offset-2 hover:underline" onClick={() => setEmpRole(r)}>{data.employees.filter((e) => e.userId && data.users.find((u) => u.id === e.userId)?.assigns.some((a) => a.roleId === r.id)).length} employees</button></>}</p>
            </div>
            {r.base ? <Badge variant="secondary">Automatic</Badge> : r.status === "active" ? <Badge variant="outline">Active</Badge> : <Badge variant="secondary">Disabled</Badge>}
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-8 w-8" aria-label="More"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setEdit(r)}><Pencil className="mr-2 h-4 w-4" />Edit</DropdownMenuItem>
                {!r.base && <DropdownMenuItem onClick={() => setEmpRole(r)}><UserCog className="mr-2 h-4 w-4" />Assigned Employees</DropdownMenuItem>}
                {!r.base && <DropdownMenuItem onClick={() => duplicate(r)}><Copy className="mr-2 h-4 w-4" />Duplicate</DropdownMenuItem>}
                {!r.base && <DropdownMenuItem onClick={() => toggle(r)}>{r.status === "active" ? "Disable" : "Enable"}</DropdownMenuItem>}
                {!r.base && <DropdownMenuItem className="text-destructive" onClick={() => remove(r)}><Trash2 className="mr-2 h-4 w-4" />Delete</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      ))}
      {empRole && <RoleEmployeesDialog role={empRole} data={data} refresh={refresh} onClose={() => setEmpRole(null)} />}
      {edit && <RoleLevelEditor role={edit === "new" ? null : edit} roles={data.roles} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
    </div>
  );
}

/** Rules By Ahsan → Role → Assigned Employees. Writes the same rba_user_roles rows as Employee → Manage Roles. */
function RoleEmployeesDialog({ role, data, refresh, onClose }: { role: Role; data: Data; refresh: () => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const scoped = [...role.keys].some((k) => isShopKey(k) || isPaperKey(k));
  const rows = data.employees.map((e) => {
    const u = e.userId ? data.users.find((x) => x.id === e.userId) : undefined;
    return { e, u, a: u?.assigns.find((x) => x.roleId === role.id) };
  }).filter((r) => r.e.name.toLowerCase().includes(q.toLowerCase()));
  const count = rows.filter((r) => r.a).length;
  const toggle = async (userId: string, a?: { id: string }) => {
    setBusy(userId);
    try {
      if (a) chk(await db.from("rba_user_roles").delete().eq("id", a.id));
      else {
        const { data: me } = await supabase.auth.getUser();
        chk(await db.from("rba_user_roles").insert({ user_id: userId, role_id: role.id, status: "active", all_shops: false, shop_scope: "specific", assigned_by: me.user?.id }));
      }
      refresh();
    } catch (e) { showActionError(e, "Could not update assignment"); } finally { setBusy(null); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92dvh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{role.name} · Assigned Employees: {count}</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-3">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employees" />
          {scoped && <p className="text-[12px] text-muted-foreground">New assignments start with no shops selected. Set the shops from the employee's Manage Roles.</p>}
          {rows.map(({ e, u, a }) => (
            <div key={e.id} className="flex items-center gap-2 rounded-xl border border-border/60 px-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{e.name}</p>
                <p className="truncate text-[11px] text-muted-foreground">ID {e.id.slice(0, 8)}{e.shopName ? ` · ${e.shopName}` : ""} · {!u ? "No login" : u.disabled ? "Inactive" : "Active"}{a && a.status !== "active" ? " · assignment off" : ""}</p>
              </div>
              {!u ? <Badge variant="outline">Link login</Badge> : u.isAdmin ? <Badge variant="secondary">Admin</Badge>
                : <Checkbox checked={!!a} disabled={busy === u.id} onCheckedChange={() => toggle(u.id, a)} aria-label={`Assign ${e.name}`} />}
            </div>
          ))}
          {!rows.length && <p className="py-6 text-center text-sm text-muted-foreground">No employees found</p>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
