import { useEffect, useMemo, useState } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Pencil, Plus, Search, UserCog } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FeatureHint } from "@/components/feature-hint";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import {
  RESP_LABEL, fetchUserShopOk, friendlyPmError, pmSb, syncMappings, useAssignments, usePmShops, usePmUsers, userLabel,
  type PmAssignment, type PmResp, type PmUser,
} from "@/lib/purchaser/api";

const RESP_TONE: Record<PmResp, string> = {
  purchaser: "bg-sky-500/10 text-sky-600", manager: "bg-amber-500/10 text-amber-600", verifier: "bg-violet-500/10 text-violet-600",
};
type F = "all" | PmResp | "active" | "inactive";

export function AssignmentsPanel({ keys }: { keys: Set<string> }) {
  const { data, isLoading, error } = useAssignments();
  const { data: users = [] } = usePmUsers();
  const { data: shops = [] } = usePmShops();
  const [q, setQ] = useState("");
  const [f, setF] = useState<F>("all");
  const [shop, setShop] = useState("");
  const [edit, setEdit] = useState<PmAssignment | "new" | null>(null);
  const uMap = useMemo(() => new Map(users.map((u) => [u.id, u])), [users]);
  const sMap = useMemo(() => new Map(shops.map((s) => [s.id, s.name])), [shops]);
  const A = data?.assignments ?? [];

  const list = A.filter((a) => {
    if (f === "active" && !a.is_active) return false;
    if (f === "inactive" && a.is_active) return false;
    if ((f === "purchaser" || f === "manager" || f === "verifier") && a.responsibility !== f) return false;
    if (shop && !a.shop_ids.includes(shop)) return false;
    const s = q.trim().toLowerCase();
    const u = uMap.get(a.user_id);
    return !s || [u?.full_name, u?.username, u?.email].some((x) => (x ?? "").toLowerCase().includes(s));
  });

  const linked = (a: PmAssignment, kind: "managers" | "verifiers") => {
    const maps = (data?.[kind] ?? []).filter((m) => m.is_active);
    const ids = a.responsibility === "purchaser"
      ? maps.filter((m) => m.purchaser_user_id === a.user_id).map((m) => m.other_user_id)
      : maps.filter((m) => m.other_user_id === a.user_id).map((m) => m.purchaser_user_id);
    return ids.map((id) => userLabel(uMap.get(id))).join(", ");
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search people" className="h-10 rounded-full pl-9 pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pm.setup.people.search" /></span>
        </div>
        {keys.has("assignments.create") && <Button className="h-10 rounded-full" onClick={() => setEdit("new")}><Plus className="mr-1 h-4 w-4" />Assign<FeatureHint id="pm.assign.add" className="ml-1 text-primary-foreground/70" /></Button>}
      </div>
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {(["all", "purchaser", "manager", "verifier", "active", "inactive"] as F[]).map((x) => (
          <button key={x} onClick={() => setF(x)} className={cn("shrink-0 rounded-full border px-3 py-1 text-xs font-medium capitalize", f === x ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            {x === "all" ? "All" : x === "purchaser" ? "Purchasers" : x === "manager" ? "Managers" : x === "verifier" ? "Verifiers" : x}
          </button>
        ))}
        <PickSelect value={shop} onChange={(e) => setShop(e.target.value)} className="h-7 shrink-0 rounded-full border border-border bg-background px-2 text-xs">
          <option value="">All shops</option>{shops.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </PickSelect>
      </div>

      {isLoading ? <div className="h-32 animate-pulse rounded-2xl bg-muted" />
        : error ? <p className="rounded-2xl border border-destructive/30 p-4 text-sm text-destructive">{friendlyPmError(error)}</p>
        : !list.length ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center">
            <UserCog className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{A.length ? "No assignments match." : "No one is assigned yet."}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {list.map((a) => {
              const u = uMap.get(a.user_id);
              const mgr = linked(a, "managers"), ver = linked(a, "verifiers");
              return (
                <div key={a.id} className={cn("rounded-2xl border border-border/60 bg-card p-3", !a.is_active && "opacity-70")}>
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold">{userLabel(u)}</p>
                      <p className="truncate text-xs text-muted-foreground">{u?.username ? `@${u.username}` : u?.email}</p>
                    </div>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", RESP_TONE[a.responsibility])}>{RESP_LABEL[a.responsibility]}</span>
                    <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", a.is_active ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground")}>{a.is_active ? "Active" : "Inactive"}</span>
                    {(keys.has("assignments.edit") || keys.has("assignments.deactivate")) && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit assignment" onClick={() => setEdit(a)}><Pencil className="h-4 w-4" /><FeatureHint id="pm.setup.save" /></Button>}
                  </div>
                  <div className="mt-2 grid gap-0.5 text-[11px] text-muted-foreground">
                    <p><b className="text-foreground/80">Shops:</b> {a.shop_ids.map((s) => sMap.get(s) ?? "Hidden shop").join(", ") || "Not assigned"}</p>
                    {a.responsibility === "purchaser" ? <>
                      <p><b className="text-foreground/80">Manager:</b> {mgr || "Not assigned"}</p>
                      <p><b className="text-foreground/80">Verifier:</b> {ver || "Not assigned"}</p>
                    </> : <p><b className="text-foreground/80">{a.responsibility === "manager" ? "Supervises" : "Verifies"}:</b> {(a.responsibility === "manager" ? mgr : ver) || "No purchasers"}</p>}
                    <p>Last changed by {userLabel(uMap.get(a.updated_by ?? a.created_by ?? ""))} · {new Date(a.updated_at).toLocaleString()}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

      <AssignmentDialog value={edit} onClose={() => setEdit(null)} keys={keys} users={users} />
    </div>
  );
}

function MultiPick({ options, value, onChange, placeholder, disabled }: {
  options: { id: string; label: string; sub?: string; disabled?: boolean }[]; value: string[]; onChange: (v: string[]) => void; placeholder: string; disabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  const names = options.filter((o) => value.includes(o.id)).map((o) => o.label);
  return (
    <Popover>
      <PopoverTrigger asChild disabled={disabled}>
        <Button variant="outline" className="mt-1 h-auto min-h-11 w-full justify-between whitespace-normal rounded-xl text-left font-normal">
          <span className={cn("line-clamp-2", !names.length && "text-muted-foreground")}>{names.length ? names.join(", ") : placeholder}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[--radix-popover-trigger-width] p-2" align="start" onOpenAutoFocus={(e) => e.preventDefault()}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search" className="mb-2 h-9" />
        <div className="max-h-60 overflow-y-auto">
          {!shown.length && <p className="p-3 text-center text-xs text-muted-foreground">Nothing to choose.</p>}
          {shown.map((o) => {
            const on = value.includes(o.id);
            return (
              <button key={o.id} type="button" disabled={o.disabled && !on}
                onClick={() => onChange(on ? value.filter((x) => x !== o.id) : [...value, o.id])}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted disabled:opacity-40">
                <Check className={cn("h-4 w-4", on ? "opacity-100" : "opacity-0")} />
                <span className="flex-1 truncate">{o.label}</span>
                {o.sub && <span className="text-[10px] text-muted-foreground">{o.sub}</span>}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function AssignmentDialog({ value, onClose, keys, users }: { value: PmAssignment | "new" | null; onClose: () => void; keys: Set<string>; users: PmUser[] }) {
  const isNew = value === "new";
  const a = value && value !== "new" ? value : null;
  const qc = useQueryClient();
  const confirm = useConfirm();
  const { data } = useAssignments();
  const { data: shops = [] } = usePmShops();
  const [userId, setUserId] = useState("");
  const [resp, setResp] = useState<PmResp>("purchaser");
  const [shopIds, setShopIds] = useState<string[]>([]);
  const [mgrs, setMgrs] = useState<string[]>([]);
  const [vers, setVers] = useState<string[]>([]);
  const [purch, setPurch] = useState<string[]>([]);
  const [active, setActive] = useState(true);
  const [notes, setNotes] = useState("");
  const [okShops, setOkShops] = useState<Set<string> | null>(null);
  const [saving, setSaving] = useState(false);
  const [uq, setUq] = useState("");

  const A = data?.assignments ?? [];
  const activeOf = (r: PmResp) => A.filter((x) => x.is_active && x.responsibility === r).map((x) => x.user_id);
  const uMap = new Map(users.map((u) => [u.id, u]));

  useEffect(() => {
    if (!value) return;
    const uid = a?.user_id ?? "";
    setUserId(uid); setResp(a?.responsibility ?? "purchaser"); setShopIds(a?.shop_ids ?? []);
    setActive(a?.is_active ?? true); setNotes(a?.notes ?? ""); setUq("");
    const mm = (data?.managers ?? []).filter((m) => m.is_active), vv = (data?.verifiers ?? []).filter((m) => m.is_active);
    setMgrs(a?.responsibility === "purchaser" ? mm.filter((m) => m.purchaser_user_id === uid).map((m) => m.other_user_id) : []);
    setVers(a?.responsibility === "purchaser" ? vv.filter((m) => m.purchaser_user_id === uid).map((m) => m.other_user_id) : []);
    setPurch(a?.responsibility === "manager" ? mm.filter((m) => m.other_user_id === uid).map((m) => m.purchaser_user_id)
      : a?.responsibility === "verifier" ? vv.filter((m) => m.other_user_id === uid).map((m) => m.purchaser_user_id) : []);
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setOkShops(null);
    if (!userId || !shops.length) return;
    let live = true;
    fetchUserShopOk(userId, shops.map((s) => s.id)).then((s) => { if (live) setOkShops(s); });
    return () => { live = false; };
  }, [userId, shops]);

  const canShops = keys.has("shop_scope.manage");
  const canEdit = isNew || keys.has("assignments.edit");
  const dup = isNew && !!userId && A.some((x) => x.is_active && x.user_id === userId && x.responsibility === resp);
  const userOpts = users.filter((u) => !u.is_disabled && (!uq || userLabel(u).toLowerCase().includes(uq.toLowerCase()) || (u.username ?? "").includes(uq.toLowerCase())));
  const opt = (ids: string[]) => ids.filter((id) => id !== userId).map((id) => ({ id, label: userLabel(uMap.get(id)) }));

  async function save() {
    if (!userId) return toast.error("Select a user");
    if (dup) return toast.error("This user already has an active assignment for this responsibility.");
    const deactivating = !!a && a.is_active && !active;
    const ok = await confirm({
      title: isNew ? "Create assignment?" : deactivating ? "Deactivate assignment?" : "Save assignment changes?",
      description: deactivating ? "History is kept. The user loses this responsibility's access immediately." : "Access for this user updates immediately.",
      tone: deactivating ? "warning" : "safe", confirmText: isNew ? "Create" : "Save",
      details: [{ label: "User", value: userLabel(uMap.get(userId)) }, { label: "Responsibility", value: RESP_LABEL[resp] }],
    });
    if (!ok) return;
    setSaving(true);
    try {
      let id = a?.id;
      if (isNew) {
        const { data: row, error } = await pmSb.from("purchaser_assignments").insert({ user_id: userId, responsibility: resp, is_active: active, notes: notes.trim() || null }).select("id").single();
        if (error) throw error;
        id = row.id;
      } else {
        const patch: any = { is_active: active };
        if (keys.has("assignments.edit")) patch.notes = notes.trim() || null;
        const { error } = await pmSb.from("purchaser_assignments").update(patch).eq("id", id);
        if (error) throw error;
      }
      if (canShops) {
        const before = new Set(a?.shop_ids ?? []);
        const rm = [...before].filter((s) => !shopIds.includes(s));
        const add = shopIds.filter((s) => !before.has(s));
        if (rm.length) { const { error } = await pmSb.from("purchaser_assignment_shops").delete().eq("assignment_id", id).in("shop_id", rm); if (error) throw error; }
        if (add.length) { const { error } = await pmSb.from("purchaser_assignment_shops").insert(add.map((shop_id) => ({ assignment_id: id, shop_id }))); if (error) throw error; }
      }
      if (active && canEdit && data) {
        if (resp === "purchaser") {
          await syncMappings("purchaser_manager_mappings", "manager_user_id", data.managers, mgrs.map((o) => ({ purchaser: userId, other: o })), (m) => m.purchaser_user_id === userId);
          await syncMappings("purchaser_verifier_mappings", "verifier_user_id", data.verifiers, vers.map((o) => ({ purchaser: userId, other: o })), (m) => m.purchaser_user_id === userId);
        } else {
          const [t, c, cur] = resp === "manager"
            ? ["purchaser_manager_mappings", "manager_user_id", data.managers] as const
            : ["purchaser_verifier_mappings", "verifier_user_id", data.verifiers] as const;
          await syncMappings(t, c, cur, purch.map((p) => ({ purchaser: p, other: userId })), (m) => m.other_user_id === userId);
        }
      }
      toast.success("Assignment saved");
      qc.invalidateQueries({ queryKey: ["pm"] });
      qc.invalidateQueries({ queryKey: ["pm-access"] });
      onClose();
    } catch (e) {
      toast.error(friendlyPmError(e));
      qc.invalidateQueries({ queryKey: ["pm"] });
    } finally { setSaving(false); }
  }

  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isNew ? "New Assignment" : "Edit Assignment"}</DialogTitle>
          <DialogDescription>Give an existing app user a Purchaser Management responsibility.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div>
            <Label>User<FeatureHint id="pm.setup.user" /></Label>
            {isNew ? (
              <div className="mt-1 rounded-xl border border-border">
                <Input value={uq} onChange={(e) => setUq(e.target.value)} placeholder="Search existing users" className="h-9 rounded-b-none border-0 border-b" />
                <div className="max-h-40 overflow-y-auto p-1">
                  {userOpts.slice(0, 100).map((u) => (
                    <button key={u.id} type="button" onClick={() => setUserId(u.id)} className={cn("flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm", userId === u.id ? "bg-primary/10 text-primary" : "hover:bg-muted")}>
                      <Check className={cn("h-3.5 w-3.5", userId === u.id ? "opacity-100" : "opacity-0")} />
                      <span className="flex-1 truncate">{userLabel(u)}</span>
                      <span className="truncate text-[10px] text-muted-foreground">{u.username ? `@${u.username}` : u.email}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : <p className="mt-1 rounded-xl bg-muted/50 px-3 py-2 text-sm">{userLabel(uMap.get(userId))}</p>}
          </div>
          <div>
            <Label>Responsibility<FeatureHint id="pm.setup.responsibility" /></Label>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              {(["purchaser", "manager", "verifier"] as PmResp[]).map((r) => (
                <button key={r} type="button" disabled={!isNew} onClick={() => setResp(r)}
                  className={cn("rounded-xl border px-2 py-2 text-xs font-medium disabled:opacity-60", resp === r ? "border-primary bg-primary/10 text-primary" : "border-border")}>
                  {r === "manager" ? "Manager" : RESP_LABEL[r]}
                </button>
              ))}
            </div>
            {dup && <p className="mt-1 text-xs text-destructive">Already active for this user.</p>}
          </div>
          <div>
            <Label className="flex items-center gap-1">Assigned Shops <FeatureHint id="pm.shop" /></Label>
            <MultiPick disabled={!canShops || !userId} value={shopIds} onChange={setShopIds}
              placeholder={!userId ? "Select a user first" : okShops === null ? "Checking shop access…" : "Select shops"}
              options={shops.map((s) => ({ id: s.id, label: s.name, disabled: !okShops?.has(s.id), sub: okShops && !okShops.has(s.id) ? "Not authorized" : undefined }))} />
            {!canShops && <p className="mt-1 text-[11px] text-muted-foreground">You can't change shop scope.</p>}
          </div>
          {resp === "purchaser" ? <>
            <div><Label className="flex items-center gap-1">Manager(s) <FeatureHint id="pm.manager" /></Label>
              <MultiPick disabled={!canEdit} value={mgrs} onChange={setMgrs} placeholder="No manager" options={opt(activeOf("manager"))} /></div>
            <div><Label className="flex items-center gap-1">Verifier(s) <FeatureHint id="pm.verifier" /></Label>
              <MultiPick disabled={!canEdit} value={vers} onChange={setVers} placeholder="No verifier" options={opt(activeOf("verifier"))} /></div>
          </> : (
            <div><Label>{resp === "manager" ? "Supervised Purchasers" : "Purchasers to verify"}<FeatureHint id="pm.setup.linked" /></Label>
              <MultiPick disabled={!canEdit} value={purch} onChange={setPurch} placeholder="No purchasers" options={opt(activeOf("purchaser"))} /></div>
          )}
          <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">
            Active <FeatureHint id="pm.setup.active" /><Switch checked={active} disabled={!!a && a.is_active && !keys.has("assignments.deactivate")} onCheckedChange={setActive} />
          </label>
          <div><Label>Notes<FeatureHint id="pm.field.note" /></Label><Textarea rows={2} maxLength={1000} disabled={!canEdit} value={notes} onChange={(e) => setNotes(e.target.value)} className="mt-1" /></div>
          <Button className="h-11 w-full rounded-xl" disabled={saving || !userId || dup} onClick={save}>{saving ? "Saving…" : "Save Assignment"}<FeatureHint id="pm.setup.save" /></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
