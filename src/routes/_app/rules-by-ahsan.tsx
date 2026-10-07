import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Copy, Eye, History, MoreVertical, Pencil, Plus, Power, Search, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useUserAccess } from "@/hooks/use-user-access";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { RBA_TREE, labelForKey, ALL_PERMISSION_KEYS, ACTION_LABEL } from "@/lib/rba/registry";
import {
  assignUsersToRole, deleteRole, effective, loadLogs, loadRbaData, setRoleStatus, setUserFlags, setUserRoles, syncRegistry,
  type RbaData, type RbaRole, type RbaUser,
} from "@/lib/rba/api";
import { PermissionTree, moduleLevel } from "@/components/rba/permission-tree";
import { RoleBuilder } from "@/components/rba/role-builder";
import { CreateUserDialog, UserDetailDialog } from "@/components/rba/user-dialogs";
import { RoleBadge, RoleIcon, ROLE_COLORS } from "@/components/rba/role-visuals";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/rules-by-ahsan")({
  head: () => ({
    meta: [
      { title: "Rules By Ahsan — Roles & Permissions" },
      { name: "description", content: "Create custom roles, assign them to users and control access by page, section and action." },
      { property: "og:title", content: "Rules By Ahsan — Roles & Permissions" },
      { property: "og:description", content: "Dynamic roles and permissions management." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesByAhsanPage,
});

const fmt = (d: string) => new Date(d).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function useRba() {
  return useQuery({ queryKey: ["rba-admin"], queryFn: async () => { syncRegistry().catch(() => {}); return loadRbaData(); } });
}

function RulesByAhsanPage() {
  const { isAdmin, loading } = useUserAccess();
  const { data, isLoading } = useRba();
  if (loading) return <div className="p-6 text-sm text-muted-foreground">Loading…</div>;
  if (!isAdmin) {
    return (
      <div className="mx-auto max-w-md p-8 text-center">
        <ShieldCheck className="mx-auto mb-3 h-10 w-10 text-muted-foreground/60" />
        <p className="font-display text-lg font-semibold">You don't have permission to access this page.</p>
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-4xl overflow-x-hidden px-3 pb-24 sm:px-5">
      <div className="mb-4 flex items-center gap-2 px-1 pt-1">
        <Link to="/settings" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-muted" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="min-w-0">
          <h1 className="font-display text-xl font-semibold leading-tight">Rules By Ahsan</h1>
          <p className="text-[12px] text-muted-foreground">Custom roles &amp; permissions — separate from the old system</p>
        </div>
      </div>
      {isLoading || !data ? (
        <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />)}</div>
      ) : (
        <Tabs defaultValue="users">
          <TabsList className="mb-3 flex h-auto w-full justify-start gap-1 overflow-x-auto bg-transparent p-0">
            {[["users", "Users"], ["roles", "Roles"], ["permissions", "Permissions"], ["overview", "Access Overview"], ["log", "Activity Log"]].map(([v, l]) => (
              <TabsTrigger key={v} value={v} className="shrink-0 rounded-full border border-border px-3.5 py-1.5 text-[13px] data-[state=active]:border-primary data-[state=active]:bg-primary data-[state=active]:text-primary-foreground">{l}</TabsTrigger>
            ))}
          </TabsList>
          <TabsContent value="users"><UsersTab data={data} /></TabsContent>
          <TabsContent value="roles"><RolesTab data={data} /></TabsContent>
          <TabsContent value="permissions"><PermissionsTab /></TabsContent>
          <TabsContent value="overview"><OverviewTab data={data} /></TabsContent>
          <TabsContent value="log"><LogTab data={data} /></TabsContent>
        </Tabs>
      )}
    </div>
  );
}

function useRefresh() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["rba-admin"] }); qc.invalidateQueries({ queryKey: ["rba-logs"] }); qc.invalidateQueries({ queryKey: ["rba-self"] }); };
}

/* ---------------- Users ---------------- */
function UsersTab({ data }: { data: RbaData }) {
  const [q, setQ] = useState("");
  const [roleF, setRoleF] = useState("");
  const [statusF, setStatusF] = useState("all");
  const [manage, setManage] = useState<RbaUser | null>(null);
  const [eff, setEff] = useState<RbaUser | null>(null);
  const [hist, setHist] = useState<RbaUser | null>(null);
  const [details, setDetails] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = useRefresh();
  const roleById = (id: string) => data.roles.find((r) => r.id === id);

  const list = data.users.filter((u) => {
    const s = q.toLowerCase();
    if (s && !`${u.name} ${u.email ?? ""} ${u.phone ?? ""}`.toLowerCase().includes(s)) return false;
    if (roleF && !u.roleIds.includes(roleF)) return false;
    if (statusF === "controlled" && !u.enabled) return false;
    if (statusF === "old" && u.enabled) return false;
    if (statusF === "disabled" && !u.disabled) return false;
    if (statusF === "none" && u.roleIds.length) return false;
    if (statusF === "multi" && u.roleIds.length < 2) return false;
    return true;
  });

  const flag = async (u: RbaUser, f: { enabled?: boolean; access_disabled?: boolean }) => {
    try { await setUserFlags(u, f); toast.success("Access updated"); refresh(); } catch (e) { showActionError(e); }
  };

  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-border/60 bg-muted/30 p-3 text-[12px] text-muted-foreground">
        Turn on <b>Use Rules By Ahsan</b> for a user to control them with these roles. Users with it off keep the old system. Admins always keep full access.
      </div>
      <Button className="w-full sm:w-auto" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Create User</Button>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users" className="pl-9" />
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={roleF} onChange={(e) => setRoleF(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[13px]">
          <option value="">All roles</option>
          {data.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </select>
        <select value={statusF} onChange={(e) => setStatusF(e.target.value)} className="h-9 min-w-0 flex-1 rounded-md border border-border bg-background px-2 text-[13px]">
          <option value="all">All users</option>
          <option value="controlled">Using Rules By Ahsan</option>
          <option value="old">Using old system</option>
          <option value="disabled">Access disabled</option>
          <option value="none">Without roles</option>
          <option value="multi">Multiple roles</option>
        </select>
      </div>
      {list.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">No users match.</p>}
      {list.map((u) => (
        <div key={u.id} className="rounded-xl border border-border/60 bg-card p-3">
          <div className="flex items-start gap-3">
            {u.avatar ? <img src={u.avatar} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
              : <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">{u.name.charAt(0).toUpperCase()}</div>}
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="truncate text-sm font-semibold">{u.name}</span>
                {u.isAdmin && <span className="rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">Admin · full access</span>}
                {u.disabled && <span className="rounded-full bg-destructive/15 px-2 py-0.5 text-[10px] font-semibold text-destructive">Access disabled</span>}
              </div>
              <p className="truncate text-[12px] text-muted-foreground">{u.phone || u.email || "—"}{u.designation ? ` · ${u.designation}` : ""}</p>
              <p className="truncate text-[11px] text-muted-foreground">
                {u.isAdmin ? "All shops" : u.allShops ? "All shops" : u.shopIds.length ? data.shops.filter((s) => u.shopIds.includes(s.id)).map((s) => s.name).join(", ") : "No shops"}
                {u.accountDisabled ? " · Account disabled" : ""}
              </p>
              <div className="mt-1.5 flex flex-wrap gap-1">
                {u.roleIds.length === 0 && <span className="text-[11px] text-muted-foreground">No roles</span>}
                {u.roleIds.map((id) => { const r = roleById(id); return r && <RoleBadge key={id} name={r.name} color={r.color} icon={r.icon} muted={r.status !== "active"} />; })}
                {u.roleIds.length > 1 && <span className="text-[11px] text-muted-foreground">{u.roleIds.length} roles</span>}
              </div>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" className="h-9 w-9 shrink-0"><MoreVertical className="h-4 w-4" /></Button></DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => setDetails(u.id)}><Eye className="mr-2 h-4 w-4" />User Details</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setManage(u)}><UserPlus className="mr-2 h-4 w-4" />Manage Roles</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setEff(u)}><Eye className="mr-2 h-4 w-4" />View Effective Permissions</DropdownMenuItem>
                <DropdownMenuItem onClick={() => setHist(u)}><History className="mr-2 h-4 w-4" />Permission History</DropdownMenuItem>
                <DropdownMenuSeparator />
                {!u.isAdmin && (u.disabled
                  ? <DropdownMenuItem onClick={() => flag(u, { access_disabled: false })}><Power className="mr-2 h-4 w-4" />Enable Access</DropdownMenuItem>
                  : <DropdownMenuItem onClick={() => flag(u, { access_disabled: true, enabled: true })}><Power className="mr-2 h-4 w-4" />Disable Access</DropdownMenuItem>)}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <label className="mt-2.5 flex items-center justify-between rounded-lg bg-muted/40 px-3 py-2">
            <span className="text-[12px] font-medium">Use Rules By Ahsan{u.isAdmin && <span className="text-muted-foreground"> (admins are never restricted)</span>}</span>
            <Switch checked={u.enabled} disabled={u.isAdmin} onCheckedChange={(c) => flag(u, { enabled: c })} />
          </label>
        </div>
      ))}
      {creating && <CreateUserDialog data={data} onClose={() => setCreating(false)} onDone={refresh} />}
      {details && data.users.find((x) => x.id === details) && (
        <UserDetailDialog key={JSON.stringify(data.users.find((x) => x.id === details))} user={data.users.find((x) => x.id === details)!} data={data}
          onClose={() => setDetails(null)} onChanged={refresh} LogList={LogList} />
      )}
      {manage && <ManageRolesDialog user={manage} data={data} onClose={() => setManage(null)} />}
      {eff && <EffectiveDialog user={eff} data={data} onClose={() => setEff(null)} />}
      {hist && <HistoryDialog title={`History — ${hist.name}`} filter={{ userId: hist.id }} data={data} onClose={() => setHist(null)} />}
    </div>
  );
}

function ManageRolesDialog({ user, data, onClose }: { user: RbaUser; data: RbaData; onClose: () => void }) {
  const [sel, setSel] = useState<string[]>(user.roleIds);
  const [saving, setSaving] = useState(false);
  const refresh = useRefresh();
  const save = async () => {
    setSaving(true);
    try { await setUserRoles(user.id, sel, user.roleIds, data.roles); toast.success("Roles saved"); refresh(); onClose(); }
    catch (e) { showActionError(e); } finally { setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Manage Roles — {user.name}</DialogTitle></DialogHeader>
        {data.roles.length === 0 && <p className="text-sm text-muted-foreground">No roles yet. Create one in the Roles tab.</p>}
        <div className="space-y-1.5">
          {data.roles.map((r) => (
            <label key={r.id} className="flex items-center gap-3 rounded-xl border border-border/60 px-3 py-2.5">
              <Checkbox className="h-5 w-5" checked={sel.includes(r.id)} onCheckedChange={(c) => setSel(c ? [...sel, r.id] : sel.filter((x) => x !== r.id))} />
              <RoleBadge name={r.name} color={r.color} icon={r.icon} muted={r.status !== "active"} />
              {r.status !== "active" && <span className="ml-auto text-[11px] text-muted-foreground">Disabled</span>}
            </label>
          ))}
        </div>
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
      </DialogContent>
    </Dialog>
  );
}

function EffectiveDialog({ user, data, onClose }: { user: RbaUser; data: RbaData; onClose: () => void }) {
  const map = effective(user, data);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>Effective Permissions — {user.name}</DialogTitle></DialogHeader>
        <div className="text-[12px] text-muted-foreground">
          {user.isAdmin ? "Admin: has full access regardless of roles." : !user.enabled ? "Rules By Ahsan is off for this user — the old system currently applies. Below is what they would get." : user.disabled ? "Access is disabled — this user has no permissions." : `${map.size} permissions from ${user.roleIds.length} role(s).`}
        </div>
        <PermissionTree value={new Set(map.keys())} readOnly grantedBy={map} />
      </DialogContent>
    </Dialog>
  );
}

function HistoryDialog({ title, filter, data, onClose }: { title: string; filter: { userId?: string; roleId?: string }; data: RbaData; onClose: () => void }) {
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-lg overflow-y-auto">
        <DialogHeader><DialogTitle>{title}</DialogTitle></DialogHeader>
        <LogList data={data} filter={filter} />
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Roles ---------------- */
function RolesTab({ data }: { data: RbaData }) {
  const [q, setQ] = useState("");
  const [st, setSt] = useState("all");
  const [sort, setSort] = useState("name");
  const [builder, setBuilder] = useState<{ role?: RbaRole; copyOf?: RbaRole } | null>(null);
  const [detail, setDetail] = useState<RbaRole | null>(null);
  const refresh = useRefresh();
  const users = (id: string) => data.users.filter((u) => u.roleIds.includes(id)).length;

  const list = data.roles
    .filter((r) => (st === "all" || r.status === st) && r.name.toLowerCase().includes(q.toLowerCase()))
    .sort((a, b) => sort === "users" ? users(b.id) - users(a.id) : sort === "updated" ? b.updated_at.localeCompare(a.updated_at) : a.name.localeCompare(b.name));

  return (
    <div className="space-y-3">
      <Button className="w-full sm:w-auto" onClick={() => setBuilder({})}><Plus className="mr-1 h-4 w-4" />Create Role</Button>
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search roles" className="pl-9" />
      </div>
      <div className="flex gap-2">
        <select value={st} onChange={(e) => setSt(e.target.value)} className="h-9 flex-1 rounded-md border border-border bg-background px-2 text-[13px]">
          <option value="all">All roles</option><option value="active">Active</option><option value="disabled">Disabled</option>
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 flex-1 rounded-md border border-border bg-background px-2 text-[13px]">
          <option value="name">Sort by name</option><option value="users">Sort by users</option><option value="updated">Last updated</option>
        </select>
      </div>
      {list.length === 0 && <p className="py-8 text-center text-sm text-muted-foreground">{data.roles.length ? "No roles match." : "No roles yet — create your first role."}</p>}
      {list.map((r) => (
        <button key={r.id} onClick={() => setDetail(r)} className="flex w-full items-center gap-3 rounded-xl border border-border/60 bg-card p-3 text-left active:scale-[0.99]">
          <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", ROLE_COLORS[r.color] ?? ROLE_COLORS.primary)}><RoleIcon icon={r.icon} className="h-5 w-5" /></div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold">{r.name}</span>
              {r.status !== "active" && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px]">Disabled</span>}
            </div>
            <p className="truncate text-[12px] text-muted-foreground">{users(r.id)} users · {data.rolePerms[r.id]?.size ?? 0} permissions</p>
          </div>
        </button>
      ))}
      {builder && <RoleBuilder open role={builder.role} copyOf={builder.copyOf} data={data} onClose={() => setBuilder(null)} onSaved={refresh} />}
      {detail && <RoleDetail role={data.roles.find((r) => r.id === detail.id) ?? detail} data={data} onClose={() => setDetail(null)}
        onEdit={(r) => setBuilder({ role: r })} onDuplicate={(r) => setBuilder({ copyOf: r })} />}
    </div>
  );
}

function RoleDetail({ role, data, onClose, onEdit, onDuplicate }: { role: RbaRole; data: RbaData; onClose: () => void; onEdit: (r: RbaRole) => void; onDuplicate: (r: RbaRole) => void }) {
  const confirm = useConfirm();
  const refresh = useRefresh();
  const [adding, setAdding] = useState(false);
  const members = data.users.filter((u) => u.roleIds.includes(role.id));
  const perms = data.rolePerms[role.id] ?? new Set<string>();

  const toggleStatus = async () => {
    try { await setRoleStatus(role, role.status === "active" ? "disabled" : "active"); toast.success("Role updated"); refresh(); } catch (e) { showActionError(e); }
  };
  const del = async () => {
    const ok = await confirm({
      tone: "danger", title: `Delete "${role.name}"?`,
      description: `${members.length} users currently have this role. Deleting this role will remove its permissions from those users. Users are not deleted.`,
      confirmText: "Delete Role", cancelText: "Cancel",
    });
    if (!ok) return;
    try { await deleteRole(role, members.length); toast.success("Role deleted"); refresh(); onClose(); } catch (e) { showActionError(e); }
  };
  const removeUser = async (u: RbaUser) => {
    try { await assignUsersToRole(role, [], [u.id]); toast.success("User removed"); refresh(); } catch (e) { showActionError(e); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><RoleIcon icon={role.icon} className="h-5 w-5" />{role.name}</DialogTitle>
        </DialogHeader>
        <div className="flex flex-wrap gap-1.5">
          <Button size="sm" variant="outline" onClick={() => { onClose(); onEdit(role); }}><Pencil className="mr-1 h-3.5 w-3.5" />Edit</Button>
          <Button size="sm" variant="outline" onClick={() => { onClose(); onDuplicate(role); }}><Copy className="mr-1 h-3.5 w-3.5" />Duplicate</Button>
          <Button size="sm" variant="outline" onClick={() => setAdding(true)}><UserPlus className="mr-1 h-3.5 w-3.5" />Add Users</Button>
          <Button size="sm" variant="outline" onClick={toggleStatus}><Power className="mr-1 h-3.5 w-3.5" />{role.status === "active" ? "Disable" : "Enable"}</Button>
          <Button size="sm" variant="outline" className="text-destructive" onClick={del}><Trash2 className="mr-1 h-3.5 w-3.5" />Delete</Button>
        </div>
        <Tabs defaultValue="overview">
          <TabsList className="w-full overflow-x-auto"><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="perms">Permissions</TabsTrigger><TabsTrigger value="users">Users</TabsTrigger><TabsTrigger value="activity">Activity</TabsTrigger></TabsList>
          <TabsContent value="overview" className="space-y-1.5 text-sm">
            {role.description && <p className="text-muted-foreground">{role.description}</p>}
            {[["Status", role.status === "active" ? "Active" : "Disabled (permissions ignored, assignments kept)"], ["Created", fmt(role.created_at)], ["Last updated", fmt(role.updated_at)], ["Users", members.length], ["Permissions", perms.size]].map(([k, v]) => (
              <div key={String(k)} className="flex justify-between gap-3 border-b border-border/40 py-1.5"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div>
            ))}
          </TabsContent>
          <TabsContent value="perms"><PermissionTree value={perms} readOnly /></TabsContent>
          <TabsContent value="users" className="space-y-1.5">
            {members.length === 0 && <p className="py-4 text-center text-sm text-muted-foreground">No users have this role.</p>}
            {members.map((u) => (
              <div key={u.id} className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2">
                <span className="truncate text-sm">{u.name}</span>
                <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeUser(u)}>Remove</Button>
              </div>
            ))}
          </TabsContent>
          <TabsContent value="activity"><LogList data={data} filter={{ roleId: role.id }} /></TabsContent>
        </Tabs>
        {adding && <AddUsersDialog role={role} data={data} onClose={() => setAdding(false)} />}
      </DialogContent>
    </Dialog>
  );
}

function AddUsersDialog({ role, data, onClose }: { role: RbaRole; data: RbaData; onClose: () => void }) {
  const current = data.users.filter((u) => u.roleIds.includes(role.id)).map((u) => u.id);
  const [sel, setSel] = useState<string[]>(current);
  const [q, setQ] = useState("");
  const [saving, setSaving] = useState(false);
  const refresh = useRefresh();
  const save = async () => {
    setSaving(true);
    try {
      await assignUsersToRole(role, sel.filter((id) => !current.includes(id)), current.filter((id) => !sel.includes(id)));
      toast.success("Users updated"); refresh(); onClose();
    } catch (e) { showActionError(e); } finally { setSaving(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] w-[calc(100vw-1rem)] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Assign "{role.name}"</DialogTitle></DialogHeader>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search users" />
        <div className="space-y-1.5">
          {data.users.filter((u) => u.name.toLowerCase().includes(q.toLowerCase())).map((u) => (
            <label key={u.id} className="flex items-center gap-3 rounded-xl border border-border/60 px-3 py-2.5">
              <Checkbox className="h-5 w-5" checked={sel.includes(u.id)} onCheckedChange={(c) => setSel(c ? [...sel, u.id] : sel.filter((x) => x !== u.id))} />
              <span className="truncate text-sm">{u.name}</span>
            </label>
          ))}
        </div>
        <Button onClick={save} disabled={saving}>{saving ? "Saving…" : `Save (${sel.length} selected)`}</Button>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- Permissions catalogue ---------------- */
function PermissionsTab() {
  return (
    <div className="space-y-3">
      <p className="text-[12px] text-muted-foreground">
        All {ALL_PERMISSION_KEYS.length} permissions available to roles, grouped by page, section and action. New app pages appear here automatically.
      </p>
      {RBA_TREE.map((m) => (
        <div key={m.key} className="rounded-xl border border-border/60 bg-card p-3">
          <p className="text-sm font-semibold">{m.label}</p>
          {m.sections.map((s) => (
            <div key={s.key} className="mt-1.5">
              <p className="text-[12px] font-medium">{s.label}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                {s.actions.map((a) => <code key={a} title={ACTION_LABEL[a]} className="rounded bg-muted px-1.5 py-0.5 text-[10px]">{`${m.key}.${s.key}.${a}`}</code>)}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/* ---------------- Overview ---------------- */
function OverviewTab({ data }: { data: RbaData }) {
  const cards = [
    ["Total Users", data.users.length], ["Total Roles", data.roles.length],
    ["Active Roles", data.roles.filter((r) => r.status === "active").length],
    ["Disabled Roles", data.roles.filter((r) => r.status !== "active").length],
    ["Users Without Roles", data.users.filter((u) => !u.roleIds.length).length],
    ["Multiple Roles", data.users.filter((u) => u.roleIds.length > 1).length],
    ["Using Rules By Ahsan", data.users.filter((u) => u.enabled).length],
  ];
  const mods = RBA_TREE.filter((m) => m.sections.length > 1);
  const tone = (l: string) => l === "Full" ? "bg-primary text-primary-foreground" : l === "None" ? "bg-muted text-muted-foreground" : "bg-primary/15 text-primary";
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {cards.map(([l, v]) => (
          <div key={String(l)} className="rounded-xl border border-border/60 bg-card p-3">
            <p className="text-[11px] text-muted-foreground">{l}</p><p className="font-display text-xl font-semibold">{v}</p>
          </div>
        ))}
      </div>
      <p className="text-sm font-semibold">Permission matrix</p>
      {data.roles.length === 0 && <p className="text-sm text-muted-foreground">No roles yet.</p>}
      {data.roles.map((r) => {
        const v = data.rolePerms[r.id] ?? new Set<string>();
        const pages = RBA_TREE.filter((m) => v.has(`${m.key}.page.view`)).length;
        return (
          <div key={r.id} className="rounded-xl border border-border/60 bg-card p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <RoleBadge name={r.name} color={r.color} icon={r.icon} muted={r.status !== "active"} />
              <span className="text-[11px] text-muted-foreground">{pages} pages open</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {mods.map((m) => { const l = moduleLevel(m, v); return <span key={m.key} className={cn("rounded-full px-2 py-0.5 text-[11px]", tone(l))}>{m.label}: {l}</span>; })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- Activity ---------------- */
const ACTION_TEXT: Record<string, string> = {
  role_created: "Role created", role_edited: "Role edited", role_deleted: "Role deleted", role_disabled: "Role disabled",
  role_enabled: "Role enabled", permission_added: "Permission added", permission_removed: "Permission removed",
  user_assigned: "User assigned to role", user_removed: "User removed from role", multiple_roles_assigned: "Multiple roles assigned",
  access_changed: "Access changed", user_created: "User created", user_edited: "User edited",
  user_disabled: "User disabled", user_enabled: "User enabled", password_reset: "Password reset",
  shop_assigned: "Shop assigned", shop_removed: "Shop removed", role_scope_changed: "Role shop scope changed",
  sale_created: "Sale created", purchase_created: "Purchase created", expense_created: "Expense created",
  withdraw_created: "Withdraw created", deposit_created: "Deposit created", action_rejected: "Unauthorized action rejected",
};

function LogTab({ data }: { data: RbaData }) { return <LogList data={data} />; }

function LogList({ data, filter }: { data: RbaData; filter?: { userId?: string; roleId?: string } }) {
  const { data: logs = [], isLoading } = useQuery({ queryKey: ["rba-logs", filter], queryFn: () => loadLogs(filter) });
  const name = (id?: string | null) => (id && data.users.find((u) => u.id === id)?.name) || (id ? id.slice(0, 6) : "—");
  const val = (v: any) => {
    if (v == null) return "—";
    if (typeof v === "string") return v;
    if (Array.isArray(v)) return v.join(", ");
    if (v.allowed) return v.allowed.map(labelForKey).join("; ");
    return Object.entries(v).map(([k, x]) => `${k}: ${x}`).join(", ");
  };
  if (isLoading) return <p className="py-4 text-sm text-muted-foreground">Loading…</p>;
  if (!logs.length) return <p className="py-6 text-center text-sm text-muted-foreground">No activity yet.</p>;
  return (
    <div className="space-y-1.5">
      {logs.map((l: any) => (
        <div key={l.id} className="rounded-xl border border-border/60 bg-card p-3 text-[12px]">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="text-[13px] font-semibold">{ACTION_TEXT[l.action_type] ?? l.action_type}</span>
            <span className="text-muted-foreground">{fmt(l.created_at)}</span>
          </div>
          <p className="text-muted-foreground">
            By <b className="text-foreground">{name(l.actor_user_id)}</b>
            {l.role_name && <> · Role <b className="text-foreground">{l.role_name}</b></>}
            {l.target_user_id && <> · User <b className="text-foreground">{name(l.target_user_id)}</b></>}
          </p>
          {(l.old_value != null || l.new_value != null) && (
            <p className="mt-1 break-words"><span className="text-muted-foreground">From:</span> {val(l.old_value)} <span className="text-muted-foreground">→ To:</span> {val(l.new_value)}</p>
          )}
        </div>
      ))}
    </div>
  );
}

