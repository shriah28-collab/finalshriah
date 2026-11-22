// Rules By Ahsan — simple permission editor (levels per page) + role matrix.
// Pure presentation over the same permission keys: nothing here changes what a key means.
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronRight, Eye, Sparkles } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { supabase } from "@/integrations/supabase/client";
import { showActionError } from "@/lib/permission-warning";
import {
  ACTION_LABEL, ALL_KEYS, LEVELS, RBA_PAGES, ROLE_TEMPLATES, featureKey, featureKeys, featureLevel, pageKeys, pageLevel, pageViewKey,
  setFeatureLevel, setPageLevel, templateKeys, type Level, type RbaPage,
} from "@/lib/rba/registry";
import { chk, db, effectiveKeys, type Data, type Role, type U } from "@/components/rba/rba-access";

/* ───────── level dropdown ───────── */

const SIMPLE_LEVELS = LEVELS.filter((l) => l.value === "none" || l.value === "full").map((l) => l.value === "full" ? { ...l, label: "Allowed", hint: "Can open and use this page" } : l);

export function LevelSelect({ value, onChange, simple, id }: { value: Level | "custom"; onChange: (l: Level) => void; simple?: boolean; id?: string }) {
  const opts = simple ? SIMPLE_LEVELS : LEVELS;
  const tone = value === "none" ? "text-muted-foreground" : value === "full" ? "text-emerald-700 dark:text-emerald-400" : "text-foreground";
  return (
    <select id={id} value={value} onChange={(e) => onChange(e.target.value as Level)}
      className={`h-9 min-w-[8.5rem] rounded-lg border border-input bg-background px-2 text-sm font-medium ${tone}`}>
      {value === "custom" && <option value="custom" disabled>Custom</option>}
      {opts.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
    </select>
  );
}

/* ───────── role editor ───────── */

export function RoleLevelEditor({ role, roles, onClose, onSaved }: { role: Role | null; roles: Role[]; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [active, setActive] = useState((role?.status ?? "active") === "active");
  const [keys, setKeys] = useState<Set<string>>(new Set([...(role?.keys ?? [])].filter((k) => ALL_KEYS.includes(k))));
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const set = (list: string[], on: boolean) => setKeys((prev) => { const n = new Set(prev); list.forEach((k) => (on ? n.add(k) : n.delete(k))); return n; });
  const pages = RBA_PAGES.filter((p) => p.label.toLowerCase().includes(q.trim().toLowerCase()));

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
      const rem = had.filter((k) => !want.includes(k));
      const add = want.filter((k) => !had.includes(k));
      if (rem.length) chk(await db.from("rba_role_permissions").delete().eq("role_id", id).in("permission_key", rem));
      if (add.length) chk(await db.from("rba_role_permissions").insert(add.map((permission_key) => ({ role_id: id, permission_key }))));
      toast.success("Role saved");
      onSaved();
    } catch (e) { showActionError(e, "Could not save role"); } finally { setBusy(false); }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent className="flex max-h-[94dvh] max-w-xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3"><DialogTitle>{role ? `Edit role · ${role.name}` : "Create role"}</DialogTitle></DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
          <Input placeholder="Role name *" value={name} disabled={!!role?.base} onChange={(e) => setName(e.target.value)} />
          <Textarea placeholder="What can this role do? (shown to you when assigning)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />
          {!role?.base && (
            <label className="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2 text-sm">Role active
              <Switch checked={active} onCheckedChange={setActive} />
            </label>
          )}
          <div className="flex flex-wrap items-center gap-1.5">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search pages" className="h-8 max-w-[11rem]" />
            <select className="h-8 rounded-md border border-input bg-background px-2 text-sm" value="" onChange={(e) => { const r = roles.find((x) => x.id === e.target.value); if (r) { setKeys(new Set(r.keys)); toast.success(`Copied from ${r.name}`); } }}>
              <option value="">Copy from role…</option>
              {roles.filter((r) => r.id !== role?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </select>
            <Button size="sm" variant="ghost" onClick={() => setKeys(new Set())}>Clear all</Button>
          </div>
          <p className="text-[12px] text-muted-foreground">Pick a level for each page. Tap a page to fine-tune parts of it or individual actions.</p>
          <div className="divide-y divide-border/50 rounded-xl border border-border/60">
            {pages.map((p) => (
              <PageRow key={p.key} page={p} keys={keys} setKeys={setKeys} set={set} open={open === p.key} onToggle={() => setOpen(open === p.key ? null : p.key)} />
            ))}
          </div>
        </div>
        <div className="flex gap-2 border-t border-border/50 bg-background px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={onClose} disabled={busy}>Cancel</Button>
          <Button className="flex-1" onClick={save} disabled={busy}>{busy ? "Saving…" : "Save role"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PageRow({ page: p, keys, setKeys, set, open, onToggle }: { page: RbaPage; keys: Set<string>; setKeys: (f: (k: Set<string>) => Set<string>) => void; set: (l: string[], on: boolean) => void; open: boolean; onToggle: () => void }) {
  const level = pageLevel(p, keys);
  const [adv, setAdv] = useState(false);
  const detail = p.features.length > 0;
  return (
    <div className="px-3 py-2">
      <div className="flex items-center gap-2">
        <button type="button" className="flex min-w-0 flex-1 items-center gap-1 text-left" onClick={detail ? onToggle : undefined} aria-expanded={open}>
          {detail ? (open ? <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" /> : <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />) : <span className="w-4" />}
          <span className="truncate text-sm font-semibold">{p.label}</span>
          {p.shopScoped && <Badge variant="outline" className="ml-1 hidden text-[10px] sm:inline-flex">per shop</Badge>}
        </button>
        <LevelSelect simple={!detail} value={level} onChange={(l) => setKeys((prev) => (detail ? setPageLevel(p, prev, l) : l === "none" ? (() => { const n = new Set(prev); pageKeys(p).forEach((k) => n.delete(k)); return n; })() : new Set([...prev, pageViewKey(p)])))} />
      </div>
      {open && detail && (
        <div className="mt-2 space-y-1.5 border-l-2 border-primary/20 pl-3">
          {p.features.map((f, i) => (
            <div key={i}>
              <div className="flex items-center gap-2">
                <p className="min-w-0 flex-1 truncate text-[13px]">{f.label}</p>
                <LevelSelect value={featureLevel(p, f, keys)} onChange={(l) => setKeys((prev) => setFeatureLevel(p, f, prev, l))} />
              </div>
              {adv && (
                <div className="mt-1 grid grid-cols-2 gap-x-2 gap-y-1.5 rounded-lg bg-muted/40 p-2">
                  {f.actions.map((a) => {
                    const k = featureKey(p, f, a);
                    return (
                      <label key={a} className="flex items-center gap-1.5 text-[12px]">
                        <Checkbox checked={keys.has(k)} onCheckedChange={(c) => set(!c ? [k] : [k, pageViewKey(p)], !!c)} />{ACTION_LABEL[a] ?? a}
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
          <button type="button" className="text-[11px] font-medium text-primary hover:underline" onClick={() => setAdv(!adv)}>{adv ? "Hide advanced options" : "Advanced: individual permissions"}</button>
        </div>
      )}
    </div>
  );
}

/* ───────── standard roles ───────── */

/** Creates every standard role that does not exist yet (matched by name). Existing roles are never touched. */
export async function installStandardRoles(existing: Role[]) {
  const { data: me } = await supabase.auth.getUser();
  let made = 0;
  for (const t of ROLE_TEMPLATES) {
    if (existing.some((r) => r.name.toLowerCase() === t.name.toLowerCase())) continue;
    const id = chk(await db.from("rba_roles").insert({ name: t.name, description: t.description, status: "active", created_by: me.user?.id }).select("id").single()).data.id;
    const ks = templateKeys(t);
    if (ks.length) chk(await db.from("rba_role_permissions").insert(ks.map((permission_key) => ({ role_id: id, permission_key }))));
    made++;
  }
  return made;
}

export const missingStandardRoles = (roles: Role[]) => ROLE_TEMPLATES.filter((t) => !roles.some((r) => r.name.toLowerCase() === t.name.toLowerCase()));

export function StandardRolesCard({ roles, refresh }: { roles: Role[]; refresh: () => void }) {
  const [busy, setBusy] = useState(false);
  const missing = missingStandardRoles(roles);
  if (!missing.length) return null;
  const run = async () => {
    setBusy(true);
    try { const n = await installStandardRoles(roles); toast.success(`${n} standard role${n === 1 ? "" : "s"} created`); refresh(); }
    catch (e) { showActionError(e, "Could not create standard roles"); } finally { setBusy(false); }
  };
  return (
    <div className="rounded-2xl border border-primary/30 bg-primary/5 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold"><Sparkles className="h-4 w-4 text-primary" />Standard roles</p>
      <p className="mt-1 text-[12px] text-muted-foreground">{missing.map((t) => t.name).join(", ")} — ready-made, you can edit them afterwards.</p>
      <Button className="mt-2 w-full" onClick={run} disabled={busy}>{busy ? "Creating…" : `Create ${missing.length} standard role${missing.length === 1 ? "" : "s"}`}</Button>
    </div>
  );
}

/* ───────── matrix ───────── */

const CELL: Record<string, { label: string; cls: string }> = {
  none: { label: "–", cls: "bg-red-500/10 text-red-700/70 dark:text-red-300/70" },
  view: { label: "View", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  entry: { label: "Entry", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  custom: { label: "Custom", cls: "bg-amber-500/15 text-amber-800 dark:text-amber-300" },
  full: { label: "Full", cls: "bg-emerald-500/15 text-emerald-800 dark:text-emerald-300" },
};

export function MatrixView({ data, onUser }: { data: Data; onUser: (id: string) => void }) {
  const [mode, setMode] = useState<"role" | "user">("role");
  const [q, setQ] = useState("");
  const pages = useMemo(() => RBA_PAGES.filter((p) => !["ai_insights"].includes(p.key)), []);
  const rows = useMemo(() => {
    if (mode === "role") return data.roles.filter((r) => r.status === "active" && r.name.toLowerCase().includes(q.toLowerCase())).map((r) => ({ id: r.id, name: r.name, sub: r.base ? "everyone" : `${r.users} user${r.users === 1 ? "" : "s"}`, keys: r.keys as Set<string>, full: false }));
    return data.users.filter((u) => u.name.toLowerCase().includes(q.toLowerCase())).map((u) => ({ id: u.id, name: u.name, sub: u.isSuper ? "Super Admin" : u.isAdmin ? "Manager" : u.assigns.map((a) => data.roles.find((r) => r.id === a.roleId)?.name).filter(Boolean).join(", ") || "Basic", keys: effectiveKeysWithBase(u, data), full: u.isAdmin }));
  }, [mode, data, q]);
  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-border p-0.5 text-sm">
          {(["role", "user"] as const).map((m) => (
            <button key={m} type="button" onClick={() => setMode(m)} className={`rounded-md px-3 py-1 ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>{m === "role" ? "By role" : "By user"}</button>
          ))}
        </div>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={mode === "role" ? "Search roles" : "Search users"} className="h-9 max-w-[12rem]" />
        <div className="ml-auto flex items-center gap-2 text-[11px] text-muted-foreground">
          <span className="rounded bg-emerald-500/15 px-1.5 py-0.5">Full</span><span className="rounded bg-amber-500/15 px-1.5 py-0.5">Partial</span><span className="rounded bg-red-500/10 px-1.5 py-0.5">None</span>
        </div>
      </div>
      <div className="max-h-[70dvh] overflow-auto rounded-xl border border-border/60">
        <table className="w-max min-w-full border-collapse text-[12px]">
          <thead className="sticky top-0 z-10 bg-muted">
            <tr>
              <th className="sticky left-0 z-20 min-w-[9rem] bg-muted px-2 py-2 text-left font-semibold">{mode === "role" ? "Role" : "User"}</th>
              {pages.map((p) => <th key={p.key} className="min-w-[4.5rem] px-1.5 py-2 text-center font-medium leading-tight">{p.label.replace(" Management", "").replace("Home / ", "")}</th>)}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t border-border/40">
                <td className="sticky left-0 z-10 bg-background px-2 py-1.5">
                  <button type="button" className="flex items-center gap-1 text-left" disabled={mode === "role"} onClick={() => onUser(r.id)}>
                    <span><span className="block max-w-[9rem] truncate font-semibold">{r.name}</span><span className="block max-w-[9rem] truncate text-[10px] text-muted-foreground">{r.sub}</span></span>
                    {mode === "user" && <Eye className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  </button>
                </td>
                {pages.map((p) => {
                  const lv = r.full ? "full" : pageLevel(p, r.keys);
                  const c = CELL[lv];
                  return <td key={p.key} className="px-1 py-1 text-center"><span className={`inline-block min-w-[3.25rem] rounded-md px-1.5 py-1 font-semibold ${c.cls}`}>{c.label}</span></td>;
                })}
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={pages.length + 1} className="py-6 text-center text-muted-foreground">Nothing to show</td></tr>}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">{mode === "user" ? "Tap a user to see exactly what they can see." : "A user with several roles gets everything from all of them."}</p>
    </div>
  );
}

/** Active-role keys plus the automatic Basic role. */
function effectiveKeysWithBase(u: U, data: Data) {
  const keys = effectiveKeys(u, data);
  data.roles.filter((r) => r.base && r.status === "active").forEach((r) => r.keys.forEach((k) => keys.add(k)));
  return keys;
}

