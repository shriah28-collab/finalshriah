import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Pencil, Plus, Search, ShieldCheck } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { showActionError } from "@/lib/permission-warning";
import { uploadProductImage } from "@/lib/image-upload";
import { ACTION_LABEL, ALL_SHOP_KEYS, SHOP_ACTIONS, SHOP_GROUPS, SHOP_VIEW_KEY } from "@/lib/rba/registry";
import { createRbaUser, updateRbaUser } from "@/lib/rba/rba.functions";

export const Route = createFileRoute("/_app/rules-by-ahsan")({
  head: () => ({
    meta: [
      { title: "Rules By Ahsan — User Permissions" },
      { name: "description", content: "Create users, assign shops and set direct Shop page permissions." },
      { property: "og:title", content: "Rules By Ahsan — User Permissions" },
      { property: "og:description", content: "Direct user permissions for the Shop page." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RulesByAhsanPage,
});

const db = supabase as any;
type Shop = { id: string; name: string };
type U = {
  id: string; name: string; contact: string | null; mobile: string | null; disabled: boolean; isAdmin: boolean;
  controlled: boolean; shopIds: string[]; perms: Set<string>;
};
type Data = { users: U[]; shops: Shop[] };

async function load(): Promise<Data> {
  const [profiles, legacy, st, us, up, shops] = await Promise.all([
    db.from("profiles").select("id,full_name,username,email,mobile,is_disabled"),
    db.from("user_roles").select("user_id,role"),
    db.from("rba_user_settings").select("user_id,enabled"),
    db.from("rba_user_shops").select("user_id,shop_id"),
    db.from("rba_user_permissions").select("user_id,permission_key").eq("allowed", true),
    db.from("shops").select("id,name").eq("is_deleted", false).order("name"),
  ]);
  for (const r of [profiles, st, us, up, shops]) if (r.error) throw r.error;
  const admins = new Set((legacy.data ?? []).filter((r: any) => r.role === "admin" || r.role === "super_admin").map((r: any) => r.user_id));
  const on = new Set(st.data.filter((r: any) => r.enabled).map((r: any) => r.user_id));
  const shopsBy: Record<string, string[]> = {};
  for (const r of us.data) (shopsBy[r.user_id] ??= []).push(r.shop_id);
  const permsBy: Record<string, Set<string>> = {};
  for (const r of up.data) (permsBy[r.user_id] ??= new Set()).add(r.permission_key);
  const users = profiles.data.map((p: any) => ({
    id: p.id,
    name: p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : "User"),
    contact: p.mobile || (p.email && !String(p.email).endsWith("@users.local") ? p.email : null) || p.username || null,
    mobile: p.mobile ?? null,
    disabled: !!p.is_disabled, isAdmin: admins.has(p.id), controlled: on.has(p.id),
    shopIds: shopsBy[p.id] ?? [], perms: permsBy[p.id] ?? new Set<string>(),
  })).sort((a: U, b: U) => a.name.localeCompare(b.name));
  return { users, shops: shops.data };
}

function RulesByAhsanPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["rba-admin"], queryFn: load, enabled: access.isAdmin });
  const [s, setS] = useState("");
  const [perm, setPerm] = useState<string | null>(null);
  const [edit, setEdit] = useState<U | null>(null);
  const [creating, setCreating] = useState(false);
  const refresh = () => { qc.invalidateQueries({ queryKey: ["rba-admin"] }); qc.invalidateQueries({ queryKey: ["rba-self"] }); };
  const list = useMemo(() => (q.data?.users ?? []).filter((u) => `${u.name} ${u.contact ?? ""}`.toLowerCase().includes(s.toLowerCase())), [q.data, s]);
  const shopName = (id: string) => q.data?.shops.find((x) => x.id === id)?.name ?? "Shop";

  if (!access.isAdmin) return <p className="p-6 text-center text-sm text-muted-foreground">You don't have permission to access this page.</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-3 p-3 pb-24">
      <div className="flex items-center gap-2">
        <Link to="/settings" className="rounded-full p-2 hover:bg-muted" aria-label="Back"><ArrowLeft className="h-5 w-5" /></Link>
        <div className="flex-1">
          <h1 className="font-display text-lg font-semibold leading-tight">Rules By Ahsan</h1>
          <p className="text-[12px] text-muted-foreground">Users · shops · permissions</p>
        </div>
        <Button size="sm" onClick={() => setCreating(true)}><Plus className="mr-1 h-4 w-4" />Create User</Button>
      </div>
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={s} onChange={(e) => setS(e.target.value)} placeholder="Search users" className="pl-9" />
      </div>
      {q.isLoading ? <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>
        : q.error ? <p className="py-8 text-center text-sm text-destructive">Could not load. Please retry.</p>
        : list.map((u) => (
          <div key={u.id} className="rounded-2xl border border-border/60 bg-card p-3">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold">{u.name}</p>
                {u.contact && <p className="truncate text-[12px] text-muted-foreground">{u.contact}</p>}
              </div>
              {u.disabled ? <Badge variant="destructive">Disabled</Badge> : <Badge variant="outline">Active</Badge>}
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {u.isAdmin ? <Badge variant="secondary">Admin · full access</Badge>
                : u.controlled ? <Badge>Rules By Ahsan · {u.perms.size} permissions</Badge>
                : <Badge variant="outline">Old system</Badge>}
              {!u.isAdmin && u.controlled && (u.shopIds.length ? u.shopIds.map((id) => <Badge key={id} variant="secondary">{shopName(id)}</Badge>) : <Badge variant="outline">No shop</Badge>)}
            </div>
            {!u.isAdmin && (
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={() => setEdit(u)}><Pencil className="mr-1 h-3.5 w-3.5" />Edit User</Button>
                <Button size="sm" onClick={() => setPerm(u.id)}><ShieldCheck className="mr-1 h-3.5 w-3.5" />Permissions</Button>
              </div>
            )}
          </div>
        ))}
      {q.data && !list.length && <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>}

      {creating && q.data && <CreateUserDialog shops={q.data.shops} onClose={() => setCreating(false)} onCreated={(id) => { setCreating(false); refresh(); setPerm(id); }} />}
      {edit && <EditUserDialog user={edit} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh(); }} />}
      {perm && q.data && (q.data.users.find((u) => u.id === perm)
        ? <PermissionsDialog user={q.data.users.find((u) => u.id === perm)!} shops={q.data.shops} onClose={() => setPerm(null)} onSaved={refresh} />
        : <Dialog open onOpenChange={() => setPerm(null)}><DialogContent><p className="text-sm">Loading user…</p></DialogContent></Dialog>)}
    </div>
  );
}

function ShopPicker({ shops, value, onChange }: { shops: Shop[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1">
      {shops.map((s) => (
        <label key={s.id} className="flex items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
          <Checkbox checked={value.includes(s.id)} onCheckedChange={(c) => onChange(c ? [...value, s.id] : value.filter((x) => x !== s.id))} />
          {s.name}
        </label>
      ))}
      {!shops.length && <p className="text-[12px] text-muted-foreground">No shops yet</p>}
    </div>
  );
}

function CreateUserDialog({ shops, onClose, onCreated }: { shops: Shop[]; onClose: () => void; onCreated: (id: string) => void }) {
  const create = useServerFn(createRbaUser);
  const [f, setF] = useState({ full_name: "", mobile: "", email: "", username: "", password: "", active: true, shop_ids: [] as string[] });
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
      toast.success("User created — now set permissions");
      onCreated(r.id);
    } catch (e) { showActionError(e, "Could not create user"); } finally { setBusy(false); }
  };
  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>Create User</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input placeholder="Full name *" value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} />
          <Input placeholder="Mobile number" inputMode="tel" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
          <Input placeholder="Email (optional)" type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          <Input placeholder="Username (optional)" value={f.username} onChange={(e) => setF({ ...f, username: e.target.value })} />
          <Input placeholder="Password *" type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} />
          <label className="block text-[12px] text-muted-foreground">Profile photo (optional)
            <Input type="file" accept="image/*" className="mt-1" onChange={(e) => setPhoto(e.target.files?.[0] ?? null)} />
          </label>
          <label className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">Account active
            <Switch checked={f.active} onCheckedChange={(c) => setF({ ...f, active: c })} />
          </label>
          <p className="pt-1 text-sm font-semibold">Assigned shops</p>
          <ShopPicker shops={shops} value={f.shop_ids} onChange={(v) => setF({ ...f, shop_ids: v })} />
        </div>
        <div className="flex gap-2 pt-2">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={submit} disabled={busy}>{busy ? "Creating…" : "Create & set permissions"}</Button>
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
          <Input placeholder="Mobile number" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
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

function PermissionsDialog({ user, shops, onClose, onSaved }: { user: U; shops: Shop[]; onClose: () => void; onSaved: () => void }) {
  const [controlled, setControlled] = useState(user.controlled);
  const [shopIds, setShopIds] = useState<string[]>(user.shopIds);
  const [perms, setPerms] = useState<Set<string>>(new Set(user.perms));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setControlled(user.controlled); setShopIds(user.shopIds); setPerms(new Set(user.perms)); }, [user]);
  const toggle = (k: string, on: boolean) => { const n = new Set(perms); on ? n.add(k) : n.delete(k); setPerms(n); };

  const save = async () => {
    setBusy(true);
    try {
      const { data: me } = await supabase.auth.getUser();
      const by = me.user?.id;
      const chk = (r: any) => { if (r.error) throw r.error; };
      chk(await db.from("rba_user_settings").upsert({ user_id: user.id, enabled: controlled, updated_by: by, updated_at: new Date().toISOString() }));
      const addShops = shopIds.filter((x) => !user.shopIds.includes(x));
      const remShops = user.shopIds.filter((x) => !shopIds.includes(x));
      if (remShops.length) chk(await db.from("rba_user_shops").delete().eq("user_id", user.id).in("shop_id", remShops));
      if (addShops.length) chk(await db.from("rba_user_shops").insert(addShops.map((shop_id) => ({ user_id: user.id, shop_id, assigned_by: by }))));
      const want = [...perms].filter((k) => ALL_SHOP_KEYS.includes(k));
      const rem = [...user.perms].filter((k) => !perms.has(k));
      if (rem.length) chk(await db.from("rba_user_permissions").delete().eq("user_id", user.id).in("permission_key", rem));
      if (want.length) chk(await db.from("rba_user_permissions").upsert(want.map((permission_key) => ({ user_id: user.id, permission_key, allowed: true, updated_by: by, updated_at: new Date().toISOString() })), { onConflict: "user_id,permission_key" }));
      toast.success("Permissions saved");
      onSaved(); onClose();
    } catch (e) { showActionError(e, "Could not save permissions"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[92vh] max-w-md flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{user.name} · Permissions</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-3">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-border/60 px-3 py-2.5">
            <span><span className="block text-sm font-semibold">Use Rules By Ahsan</span>
              <span className="block text-[12px] text-muted-foreground">On: Shop access comes only from the settings below. Off: old system.</span></span>
            <Switch checked={controlled} onCheckedChange={setControlled} />
          </label>
          <section>
            <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Shop access · Assigned shops</p>
            <ShopPicker shops={shops} value={shopIds} onChange={setShopIds} />
          </section>
          <section className="space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Shop page</p>
            <label className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
              <span><span className="block text-sm font-medium">Own Shop View</span>
                <span className="block text-[12px] text-muted-foreground">View all entries of assigned shops (view only)</span></span>
              <Switch checked={perms.has(SHOP_VIEW_KEY)} onCheckedChange={(c) => toggle(SHOP_VIEW_KEY, c)} />
            </label>
            {SHOP_GROUPS.map((g) => (
              <div key={g.key} className="rounded-xl border border-border/60 p-3">
                <p className="mb-2 text-sm font-semibold">{g.label}</p>
                <div className="grid grid-cols-3 gap-y-2">
                  {SHOP_ACTIONS.map((a) => {
                    const k = `shop.${g.key}.${a}`;
                    return (
                      <label key={a} className="flex items-center gap-1.5 text-sm">
                        <Checkbox checked={perms.has(k)} onCheckedChange={(c) => toggle(k, !!c)} />{ACTION_LABEL[a]}
                      </label>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        </div>
        <div className="flex gap-2 border-t border-border/50 px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save Permissions"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
