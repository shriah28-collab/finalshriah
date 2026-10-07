import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ArrowLeft, Check, Search, ShieldCheck, X } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { ACTION_LABEL, RBA_MODULES } from "@/lib/rba/registry";

export const Route = createFileRoute("/_app/rules-by-ahsan")({
  head: () => ({
    meta: [
      { title: "Rules By Ahsan — Users & Roles" },
      { name: "description", content: "Assign Rules By Ahsan roles to users and review what each role allows." },
      { property: "og:title", content: "Rules By Ahsan — Users & Roles" },
      { property: "og:description", content: "Simple role assignment and permissions." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesByAhsanPage,
});

const db = supabase as any;
type Role = { id: string; name: string; description: string | null; status: string };
type U = { id: string; name: string; contact: string | null; disabled: boolean; isAdmin: boolean; roleIds: string[] };

async function load() {
  const [roles, rp, ur, profiles, legacy] = await Promise.all([
    db.from("rba_roles").select("id,name,description,status").order("name"),
    db.from("rba_role_permissions").select("role_id,permission_key"),
    db.from("rba_user_roles").select("user_id,role_id"),
    db.from("profiles").select("id,full_name,username,email,mobile,is_disabled"),
    db.from("user_roles").select("user_id,role"),
  ]);
  for (const r of [roles, rp, ur, profiles]) if (r.error) throw r.error;
  const perms: Record<string, Set<string>> = {};
  for (const r of rp.data) (perms[r.role_id] ??= new Set()).add(r.permission_key);
  const byUser: Record<string, string[]> = {};
  for (const r of ur.data) (byUser[r.user_id] ??= []).push(r.role_id);
  const admins = new Set((legacy.data ?? []).filter((r: any) => r.role === "admin" || r.role === "super_admin").map((r: any) => r.user_id));
  const users: U[] = profiles.data.map((p: any) => ({
    id: p.id,
    name: p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : "User"),
    contact: (p.email && !String(p.email).endsWith("@users.local") ? p.email : null) ?? p.mobile ?? p.username ?? null,
    disabled: !!p.is_disabled, isAdmin: admins.has(p.id), roleIds: byUser[p.id] ?? [],
  })).sort((a: U, b: U) => a.name.localeCompare(b.name));
  return { roles: roles.data as Role[], perms, users };
}

function RulesByAhsanPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rba-admin"], queryFn: load, enabled: access.isAdmin });
  const refresh = () => { qc.invalidateQueries({ queryKey: ["rba-admin"] }); qc.invalidateQueries({ queryKey: ["rba-self"] }); };

  if (!access.isAdmin) return <p className="p-6 text-center text-sm text-muted-foreground">You don't have permission to access this page.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-3 pb-24">
      <div className="flex items-center gap-2">
        <Link to="/settings" className="rounded-full p-2 hover:bg-muted" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
        <div>
          <h1 className="font-display text-lg font-semibold leading-tight">Rules By Ahsan</h1>
          <p className="text-[12px] text-muted-foreground">Users get access only from their assigned role</p>
        </div>
      </div>
      <Tabs defaultValue="users">
        <TabsList className="grid w-full grid-cols-2">
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
        </TabsList>
        {q.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
          : q.error ? <p className="py-8 text-center text-sm text-destructive">Could not load. Please retry.</p>
          : q.data && <>
            <TabsContent value="users"><UsersTab data={q.data} onChanged={refresh} /></TabsContent>
            <TabsContent value="roles"><RolesTab data={q.data} /></TabsContent>
          </>}
      </Tabs>
    </div>
  );
}

function UsersTab({ data, onChanged }: { data: Awaited<ReturnType<typeof load>>; onChanged: () => void }) {
  const [s, setS] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const confirm = useConfirm();
  const list = useMemo(() => data.users.filter((u) => `${u.name} ${u.contact ?? ""}`.toLowerCase().includes(s.toLowerCase())), [data, s]);
  const roleName = (id: string) => data.roles.find((r) => r.id === id)?.name ?? "Role";

  const assign = async (u: U, role: Role) => {
    setBusy(u.id);
    try {
      const { data: me } = await supabase.auth.getUser();
      const { error } = await db.from("rba_user_roles").upsert({ user_id: u.id, role_id: role.id, assigned_by: me.user?.id }, { onConflict: "user_id,role_id" });
      if (error) throw error;
      await db.from("rba_audit_logs").insert({ action_type: "user_assigned", target_user_id: u.id, role_id: role.id, role_name: role.name });
      toast.success(`${role.name} assigned to ${u.name}`); onChanged();
    } catch (e) { showActionError(e, "Could not assign role"); } finally { setBusy(null); }
  };
  const remove = async (u: U, roleId: string) => {
    const ok = await confirm({ tone: "warning", title: "Remove role?", description: `${u.name} will go back to the old access system.`, confirmText: "Remove" });
    if (!ok) return;
    setBusy(u.id);
    try {
      const { error } = await db.from("rba_user_roles").delete().eq("user_id", u.id).eq("role_id", roleId);
      if (error) throw error;
      await db.from("rba_audit_logs").insert({ action_type: "user_removed", target_user_id: u.id, role_id: roleId, role_name: roleName(roleId) });
      toast.success("Role removed"); onChanged();
    } catch (e) { showActionError(e, "Could not remove role"); } finally { setBusy(null); }
  };

  return (
    <div className="space-y-2 pt-2">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={s} onChange={(e) => setS(e.target.value)} placeholder="Search users" className="pl-9" />
      </div>
      {list.map((u) => (
        <div key={u.id} className="flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{u.name}</p>
            {u.contact && <p className="truncate text-[12px] text-muted-foreground">{u.contact}</p>}
            <div className="mt-1 flex flex-wrap gap-1">
              {u.isAdmin ? <Badge variant="secondary">Admin · full access</Badge>
                : u.roleIds.length ? u.roleIds.map((r) => <Badge key={r}>{roleName(r)}</Badge>)
                : <Badge variant="outline">No role · old system</Badge>}
              {u.disabled && <Badge variant="destructive">Disabled</Badge>}
            </div>
          </div>
          {!u.isAdmin && data.roles.map((role) => u.roleIds.includes(role.id)
            ? <Button key={role.id} size="sm" variant="outline" disabled={busy === u.id} onClick={() => remove(u, role.id)}>Remove {role.name}</Button>
            : <Button key={role.id} size="sm" disabled={busy === u.id} onClick={() => assign(u, role)}>Assign {role.name}</Button>)}
        </div>
      ))}
      {!list.length && <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>}
    </div>
  );
}

function RolesTab({ data }: { data: Awaited<ReturnType<typeof load>> }) {
  const [open, setOpen] = useState<Role | null>(null);
  return (
    <div className="space-y-2 pt-2">
      {data.roles.map((r) => (
        <button key={r.id} onClick={() => setOpen(r)} className="flex w-full items-center gap-3 rounded-2xl border border-border/60 bg-card p-3 text-left active:scale-[0.99]">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-primary/10 text-primary"><ShieldCheck className="h-5 w-5" /></span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{r.name}</p>
            <p className="truncate text-[12px] text-muted-foreground">{data.users.filter((u) => u.roleIds.includes(r.id)).length} users</p>
          </div>
        </button>
      ))}
      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle>{open?.name}</DialogTitle></DialogHeader>
          {open?.description && <p className="text-sm text-muted-foreground">{open.description}</p>}
          <div className="space-y-3">
            {RBA_MODULES.map((m) => (
              <div key={m.key} className="rounded-xl border border-border/60 p-3">
                <p className="mb-2 text-sm font-semibold">{m.label}</p>
                <div className="grid grid-cols-2 gap-1.5">
                  {m.actions.map((a) => {
                    const ok = !!open && data.perms[open.id]?.has(`${m.key}.${a}`);
                    return (
                      <div key={a} className="flex items-center gap-1.5 text-sm">
                        {ok ? <Check className="h-4 w-4 text-primary" /> : <X className="h-4 w-4 text-destructive" />}
                        {ACTION_LABEL[a] ?? a}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <p className="text-[12px] text-muted-foreground">Everything else is blocked for users with this role.</p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
