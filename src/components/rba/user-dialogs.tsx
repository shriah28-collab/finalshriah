import { useMemo, useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ImagePlus, KeyRound, Power, Store, X } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { supabase } from "@/integrations/supabase/client";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { uploadProductImage } from "@/lib/image-upload";
import { RBA_TREE, ACTION_LABEL, permKey } from "@/lib/rba/registry";
import { effectiveForShop, setRoleScope, setUserRoles, setUserShops, userShops, type RbaData, type RbaUser } from "@/lib/rba/api";
import { rbaCreateUser, rbaResetPassword, rbaSetUserDisabled, rbaUpdateProfile } from "@/lib/rba/rba.functions";
import { RoleBadge } from "./role-visuals";
import { cn } from "@/lib/utils";

function PickList({ items, value, onChange }: { items: { id: string; label: React.ReactNode }[]; value: string[]; onChange: (v: string[]) => void }) {
  return (
    <div className="space-y-1.5">
      {items.map((it) => (
        <label key={it.id} className="flex min-h-11 items-center gap-3 rounded-xl border border-border/60 px-3 py-2">
          <Checkbox className="h-5 w-5" checked={value.includes(it.id)} onCheckedChange={(c) => onChange(c ? [...value, it.id] : value.filter((x) => x !== it.id))} />
          <span className="min-w-0 truncate text-sm">{it.label}</span>
        </label>
      ))}
    </div>
  );
}

function AvatarPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <label className="flex cursor-pointer items-center gap-3">
      {value ? <img src={value} alt="" className="h-14 w-14 rounded-full object-cover" />
        : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted"><ImagePlus className="h-5 w-5 text-muted-foreground" /></div>}
      <span className="text-sm font-medium text-primary">{busy ? "Uploading…" : value ? "Change photo" : "Add profile photo"}</span>
      <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0]; if (!f) return;
        setBusy(true);
        try { onChange(await uploadProductImage(f)); } catch (err) { showActionError(err, "Upload failed"); } finally { setBusy(false); }
      }} />
    </label>
  );
}

/* ---------------- Create user (4 steps) ---------------- */
export function CreateUserDialog({ data, onClose, onDone }: { data: RbaData; onClose: () => void; onDone: () => void }) {
  const create = useServerFn(rbaCreateUser);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ full_name: "", mobile: "", email: "", username: "", password: "", avatar_url: "", active: true, employee_id: "", designation: "", notes: "" });
  const [allShops, setAllShops] = useState(false);
  const [shopIds, setShopIds] = useState<string[]>(data.shops.length === 1 ? [data.shops[0].id] : []);
  const [roleIds, setRoleIds] = useState<string[]>([]);
  const steps = ["User Information", "Shop Assignment", "Role Assignment", "Review & Create"];

  const valid = [
    !!f.full_name.trim() && !!(f.mobile || f.email || f.username) && f.password.length >= 6,
    allShops || shopIds.length > 0,
    true, true,
  ];
  const submit = async () => {
    setBusy(true);
    try {
      await create({ data: { ...f, all_shops: allShops, shop_ids: allShops ? [] : shopIds, role_ids: roleIds, role_scopes: {} } });
      toast.success("User created");
      onDone(); onClose();
    } catch (e) { showActionError(e, "Could not create user"); } finally { setBusy(false); }
  };
  const set = (k: keyof typeof f) => (e: any) => setF({ ...f, [k]: e.target.value });

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-lg flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3">
          <DialogTitle>Create User</DialogTitle>
          <div className="mt-2 flex gap-1">{steps.map((s, i) => <div key={s} className={cn("h-1 flex-1 rounded-full", i <= step ? "bg-primary" : "bg-muted")} />)}</div>
          <p className="text-left text-[12px] text-muted-foreground">Step {step + 1} of 4 · {steps[step]}</p>
        </DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-4">
          {step === 0 && (
            <>
              <AvatarPicker value={f.avatar_url} onChange={(v) => setF({ ...f, avatar_url: v })} />
              <Input placeholder="Full name *" value={f.full_name} onChange={set("full_name")} maxLength={120} />
              <Input placeholder="Mobile number" inputMode="tel" value={f.mobile} onChange={set("mobile")} maxLength={32} />
              <Input placeholder="Email" type="email" value={f.email} onChange={set("email")} maxLength={255} />
              <Input placeholder="Username" value={f.username} onChange={set("username")} maxLength={60} />
              <Input placeholder="Password (min 6) *" type="password" value={f.password} onChange={set("password")} maxLength={128} />
              <p className="text-[11px] text-muted-foreground">They sign in with mobile, email or username and this password.</p>
              <div className="grid grid-cols-2 gap-2">
                <Input placeholder="Employee ID" value={f.employee_id} onChange={set("employee_id")} maxLength={60} />
                <Input placeholder="Designation" value={f.designation} onChange={set("designation")} maxLength={120} />
              </div>
              <Textarea placeholder="Notes" rows={2} value={f.notes} onChange={set("notes")} maxLength={1000} />
              <label className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
                <span className="text-sm font-medium">Account active</span>
                <Switch checked={f.active} onCheckedChange={(c) => setF({ ...f, active: c })} />
              </label>
            </>
          )}
          {step === 1 && (
            <>
              <label className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
                <span className="text-sm font-medium">All shops</span>
                <Switch checked={allShops} onCheckedChange={setAllShops} />
              </label>
              {!allShops && (data.shops.length ? <PickList items={data.shops.map((s) => ({ id: s.id, label: s.name }))} value={shopIds} onChange={setShopIds} />
                : <p className="text-sm text-muted-foreground">No shops exist yet.</p>)}
            </>
          )}
          {step === 2 && (
            data.roles.length ? <PickList items={data.roles.filter((r) => r.status === "active").map((r) => ({ id: r.id, label: <RoleBadge name={r.name} color={r.color} icon={r.icon} /> }))} value={roleIds} onChange={setRoleIds} />
              : <p className="text-sm text-muted-foreground">No roles yet. You can create the user now and assign roles later.</p>
          )}
          {step === 3 && (
            <div className="space-y-1.5 text-sm">
              {[["Name", f.full_name], ["Login", f.mobile || f.email || f.username], ["Status", f.active ? "Active" : "Disabled"],
                ["Shops", allShops ? "All shops" : data.shops.filter((s) => shopIds.includes(s.id)).map((s) => s.name).join(", ")],
                ["Roles", data.roles.filter((r) => roleIds.includes(r.id)).map((r) => r.name).join(", ") || "None"],
                ["Access system", "Rules By Ahsan (on)"]].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 border-b border-border/40 py-1.5"><span className="text-muted-foreground">{k}</span><span className="text-right font-medium">{v}</span></div>
              ))}
            </div>
          )}
        </div>
        <div className="flex gap-2 border-t border-border/50 px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={() => (step ? setStep(step - 1) : onClose())}>{step ? "Back" : "Cancel"}</Button>
          {step < 3
            ? <Button className="flex-1" disabled={!valid[step]} onClick={() => setStep(step + 1)}>Next</Button>
            : <Button className="flex-1" disabled={busy} onClick={submit}>{busy ? "Creating…" : "Create User"}</Button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------------- User details ---------------- */
export function UserDetailDialog({ user, data, onClose, onChanged, LogList }: {
  user: RbaUser; data: RbaData; onClose: () => void; onChanged: () => void;
  LogList: (p: { data: RbaData; filter: { userId: string } }) => React.ReactElement;
}) {
  const confirm = useConfirm();
  const reset = useServerFn(rbaResetPassword);
  const setDisabled = useServerFn(rbaSetUserDisabled);
  const update = useServerFn(rbaUpdateProfile);
  const [shopSel, setShopSel] = useState(user.shopIds);
  const [allShops, setAllShops] = useState(user.allShops);
  const [roleSel, setRoleSel] = useState(user.roleIds);
  const [prof, setProf] = useState({ full_name: user.name, mobile: user.phone ?? "", avatar_url: user.avatar ?? "", employee_id: user.employeeId ?? "", designation: user.designation ?? "", notes: user.notes ?? "" });
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (fn: () => Promise<any>, ok: string) => {
    setBusy(true);
    try { await fn(); toast.success(ok); onChanged(); } catch (e) { showActionError(e); } finally { setBusy(false); }
  };
  const { data: txCount } = useQuery({
    queryKey: ["rba-user-tx", user.id],
    queryFn: async () => {
      const { count } = await (supabase as any).from("shop_entries").select("id", { count: "exact", head: true }).eq("created_by", user.id).eq("is_deleted", false);
      return count ?? 0;
    },
  });
  const shopsOpen = userShops(user, data);
  const roleSaveDirty = JSON.stringify([...roleSel].sort()) !== JSON.stringify([...user.roleIds].sort());
  const shopDirty = allShops !== user.allShops || JSON.stringify([...shopSel].sort()) !== JSON.stringify([...user.shopIds].sort());

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-3 text-left">
            {user.avatar ? <img src={user.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />
              : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">{user.name.charAt(0).toUpperCase()}</div>}
            <span className="min-w-0">
              <span className="block truncate">{user.name}</span>
              <span className="block text-[12px] font-normal text-muted-foreground">
                {user.accountDisabled ? "Account disabled" : "Account active"} · {user.enabled ? "Rules By Ahsan" : "Old system"} · {txCount ?? "…"} transactions created
              </span>
            </span>
          </DialogTitle>
        </DialogHeader>
        {user.isAdmin && <p className="rounded-lg bg-primary/10 p-2 text-[12px] text-primary">Admin account — always has full access and is managed in the old Roles & Permissions page.</p>}
        <Tabs defaultValue="access">
          <TabsList className="flex w-full justify-start overflow-x-auto">
            <TabsTrigger value="access">Access</TabsTrigger>
            <TabsTrigger value="shops">Shops</TabsTrigger>
            <TabsTrigger value="roles">Roles</TabsTrigger>
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>

          <TabsContent value="access"><EffectiveAccess user={user} data={data} /></TabsContent>

          <TabsContent value="shops" className="space-y-3">
            <label className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
              <span className="text-sm font-medium">All shops</span>
              <Switch checked={allShops} onCheckedChange={setAllShops} disabled={user.isAdmin} />
            </label>
            {!allShops && <PickList items={data.shops.map((s) => ({ id: s.id, label: s.name }))} value={shopSel} onChange={setShopSel} />}
            <Button className="w-full" disabled={!shopDirty || busy || user.isAdmin}
              onClick={() => run(() => setUserShops(user, shopSel, allShops, data.shops), "Shops saved")}>Save Shops</Button>
          </TabsContent>

          <TabsContent value="roles" className="space-y-3">
            <PickList items={data.roles.map((r) => ({ id: r.id, label: <RoleBadge name={r.name} color={r.color} icon={r.icon} muted={r.status !== "active"} /> }))} value={roleSel} onChange={setRoleSel} />
            <Button className="w-full" disabled={!roleSaveDirty || busy} onClick={() => run(() => setUserRoles(user.id, roleSel, user.roleIds, data.roles), "Roles saved")}>Save Roles</Button>
            {user.roleIds.length > 0 && (
              <div className="space-y-2">
                <p className="text-sm font-semibold">Where each role applies</p>
                <p className="text-[11px] text-muted-foreground">Leave empty to apply the role in all of this user's shops.</p>
                {user.roleIds.map((rid) => {
                  const r = data.roles.find((x) => x.id === rid); if (!r) return null;
                  return <RoleScopeRow key={rid} user={user} role={r} data={data} onSaved={onChanged} />;
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="profile" className="space-y-2.5">
            <AvatarPicker value={prof.avatar_url} onChange={(v) => setProf({ ...prof, avatar_url: v })} />
            <Input value={prof.full_name} onChange={(e) => setProf({ ...prof, full_name: e.target.value })} placeholder="Full name" />
            <Input value={prof.mobile} onChange={(e) => setProf({ ...prof, mobile: e.target.value })} placeholder="Mobile" />
            <div className="grid grid-cols-2 gap-2">
              <Input value={prof.employee_id} onChange={(e) => setProf({ ...prof, employee_id: e.target.value })} placeholder="Employee ID" />
              <Input value={prof.designation} onChange={(e) => setProf({ ...prof, designation: e.target.value })} placeholder="Designation" />
            </div>
            <Textarea rows={2} value={prof.notes} onChange={(e) => setProf({ ...prof, notes: e.target.value })} placeholder="Notes" />
            <Button className="w-full" disabled={busy || !prof.full_name.trim()} onClick={() => run(() => update({ data: { user_id: user.id, ...prof } }), "Profile saved")}>Save Profile</Button>
            {!user.isAdmin && (
              <>
                <div className="flex gap-2 pt-2">
                  <Input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password (min 6)" />
                  <Button variant="outline" disabled={pw.length < 6 || busy} onClick={() => run(async () => { await reset({ data: { user_id: user.id, password: pw } }); setPw(""); }, "Password reset")}>
                    <KeyRound className="mr-1 h-4 w-4" />Reset
                  </Button>
                </div>
                <Button variant="outline" className={cn("w-full", !user.accountDisabled && "text-destructive")} disabled={busy} onClick={async () => {
                  if (!user.accountDisabled && !(await confirm({ tone: "danger", title: `Disable ${user.name}?`, description: "They will not be able to sign in. Their data is kept.", confirmText: "Disable User" }))) return;
                  run(() => setDisabled({ data: { user_id: user.id, disabled: !user.accountDisabled } }), user.accountDisabled ? "User enabled" : "User disabled");
                }}><Power className="mr-1 h-4 w-4" />{user.accountDisabled ? "Enable User" : "Disable User"}</Button>
              </>
            )}
          </TabsContent>

          <TabsContent value="activity"><LogList data={data} filter={{ userId: user.id }} /></TabsContent>
        </Tabs>
        {shopsOpen.length === 0 && !user.isAdmin && user.enabled && <p className="text-[12px] text-destructive">This user has no shops, so they cannot open any shop data.</p>}
      </DialogContent>
    </Dialog>
  );
}

function RoleScopeRow({ user, role, data, onSaved }: { user: RbaUser; role: any; data: RbaData; onSaved: () => void }) {
  const [sel, setSel] = useState(user.roleScopes[role.id] ?? []);
  const [open, setOpen] = useState(false);
  const dirty = JSON.stringify([...sel].sort()) !== JSON.stringify([...(user.roleScopes[role.id] ?? [])].sort());
  const label = sel.length ? data.shops.filter((s) => sel.includes(s.id)).map((s) => s.name).join(", ") : "All assigned shops";
  return (
    <div className="rounded-xl border border-border/60 p-2.5">
      <button type="button" className="flex w-full items-center justify-between gap-2 text-left" onClick={() => setOpen(!open)}>
        <RoleBadge name={role.name} color={role.color} icon={role.icon} />
        <span className="truncate text-[12px] text-muted-foreground"><Store className="mr-1 inline h-3 w-3" />{label}</span>
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <PickList items={data.shops.map((s) => ({ id: s.id, label: s.name }))} value={sel} onChange={setSel} />
          <Button size="sm" className="w-full" disabled={!dirty} onClick={async () => {
            try { await setRoleScope(user, role, sel, data.shops); toast.success("Role scope saved"); onSaved(); } catch (e) { showActionError(e); }
          }}>Save</Button>
        </div>
      )}
    </div>
  );
}

/** Per-shop, per-section access viewer with ✓ / ✗ and which role granted it. */
export function EffectiveAccess({ user, data }: { user: RbaUser; data: RbaData }) {
  const shops = userShops(user, data);
  const [shopId, setShopId] = useState(shops[0]?.id ?? "");
  const map = useMemo(() => (shopId ? effectiveForShop(user, data, shopId) : new Map<string, string[]>()), [user, data, shopId]);
  if (user.isAdmin) return <p className="py-4 text-sm text-muted-foreground">Admin — full access to every shop and action.</p>;
  if (!user.enabled) return <p className="py-4 text-sm text-muted-foreground">Rules By Ahsan is off for this user — the old system controls them.</p>;
  if (user.disabled) return <p className="py-4 text-sm text-destructive">Access disabled — this user has no permissions.</p>;
  if (!shops.length) return <p className="py-4 text-sm text-muted-foreground">No shops assigned.</p>;
  return (
    <div className="space-y-2">
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {shops.map((s) => (
          <button key={s.id} onClick={() => setShopId(s.id)} className={cn("shrink-0 rounded-full border px-3 py-1.5 text-[12px]", s.id === shopId ? "border-primary bg-primary text-primary-foreground" : "border-border")}>{s.name}</button>
        ))}
      </div>
      {RBA_TREE.map((m) => {
        const secs = m.sections.filter((s) => s.actions.some((a) => map.has(permKey(m.key, s.key, a))));
        if (!secs.length) return null;
        return (
          <div key={m.key} className="rounded-xl border border-border/60 p-2.5">
            <p className="text-sm font-semibold">{m.label}</p>
            {secs.map((s) => (
              <div key={s.key} className="mt-1.5">
                <p className="text-[12px] font-medium">{s.label}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {s.actions.map((a) => {
                    const by = map.get(permKey(m.key, s.key, a));
                    return (
                      <span key={a} title={by ? `Granted by: ${by.join(", ")}` : "Not granted"} className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px]", by ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground")}>
                        {by ? <Check className="h-3 w-3" /> : <X className="h-3 w-3" />}{ACTION_LABEL[a]}
                      </span>
                    );
                  })}
                </div>
                {(() => { const by = [...new Set(s.actions.flatMap((a) => map.get(permKey(m.key, s.key, a)) ?? []))]; return by.length ? <p className="mt-0.5 text-[10px] text-muted-foreground">Granted by: {by.join(", ")}</p> : null; })()}
              </div>
            ))}
          </div>
        );
      })}
      {map.size === 0 && <p className="text-sm text-muted-foreground">No access in this shop.</p>}
    </div>
  );
}
