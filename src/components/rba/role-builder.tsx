import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useConfirm } from "@/hooks/use-confirm";
import { showActionError } from "@/lib/permission-warning";
import { ALL_PERMISSION_KEYS } from "@/lib/rba/registry";
import { RBA_TEMPLATES } from "@/lib/rba/templates";
import { saveRole, type RbaData, type RbaRole } from "@/lib/rba/api";
import { PermissionTree } from "./permission-tree";
import { ROLE_COLORS, ROLE_ICONS, RoleIcon } from "./role-visuals";
import { cn } from "@/lib/utils";

export function RoleBuilder({ open, onClose, role, copyOf, data, onSaved }: {
  open: boolean; onClose: () => void; role?: RbaRole | null; copyOf?: RbaRole | null; data: RbaData; onSaved: () => void;
}) {
  const confirm = useConfirm();
  const init = useMemo(() => {
    const src = role ?? copyOf;
    return {
      name: role ? role.name : copyOf ? `${copyOf.name} (Copy)` : "",
      description: src?.description ?? "",
      icon: src?.icon ?? "shield",
      color: src?.color ?? "primary",
      status: role?.status ?? "active",
      perms: new Set(src ? data.rolePerms[src.id] ?? [] : []),
    };
  }, [role, copyOf, data, open]);
  const [f, setF] = useState(init);
  const [saving, setSaving] = useState(false);
  const [copyFrom, setCopyFrom] = useState("");
  useEffect(() => { setF(init); setCopyFrom(""); }, [init]);

  const sig = (x: typeof f) => JSON.stringify({ ...x, perms: [...x.perms].sort() });
  const dirty = sig(f) !== sig(init);

  const requestClose = async () => {
    if (dirty && !saving) {
      const discard = await confirm({
        tone: "warning", title: "Unsaved Changes",
        description: "You have permission changes that haven't been saved.",
        confirmText: "Discard Changes", cancelText: "Stay & Continue Editing",
      });
      if (!discard) return;
    }
    onClose();
  };

  const submit = async () => {
    if (!f.name.trim()) return toast.error("Role name is required");
    const dup = data.roles.find((r) => r.name.toLowerCase() === f.name.trim().toLowerCase() && r.id !== role?.id);
    if (dup) return toast.error("A role with this name already exists");
    setSaving(true);
    try {
      await saveRole({ id: role?.id, ...f }, { role: role ?? undefined, perms: role ? data.rolePerms[role.id] : undefined });
      toast.success(role ? "Role saved" : "Role created");
      onSaved();
      onClose();
    } catch (e) { showActionError(e, "Could not save role"); }
    finally { setSaving(false); }
  };

  const viewOnly = () => setF({ ...f, perms: new Set(ALL_PERMISSION_KEYS.filter((k) => k.endsWith(".view"))) });

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) requestClose(); }}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0">
        <DialogHeader className="border-b border-border/50 px-4 py-3">
          <DialogTitle>{role ? "Edit Role" : "Create Role"}</DialogTitle>
        </DialogHeader>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4">
          <div className="grid gap-3">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Role name, e.g. Wholesale Sales Manager" maxLength={60} />
            <Textarea value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="Description" rows={2} maxLength={240} />
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">Icon</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(ROLE_ICONS).map((k) => (
                  <button key={k} type="button" onClick={() => setF({ ...f, icon: k })}
                    className={cn("flex h-10 w-10 items-center justify-center rounded-xl border", f.icon === k ? "border-primary bg-primary/10" : "border-border")}>
                    <RoleIcon icon={k} className="h-4 w-4" />
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="mb-1.5 text-[12px] font-medium text-muted-foreground">Color label</p>
              <div className="flex flex-wrap gap-1.5">
                {Object.entries(ROLE_COLORS).map(([k, cls]) => (
                  <button key={k} type="button" onClick={() => setF({ ...f, color: k })}
                    className={cn("h-8 rounded-full px-3 text-[12px] font-medium", cls, f.color === k && "ring-2 ring-ring ring-offset-1")}>{k}</button>
                ))}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
              <span className="text-sm font-medium">Role active</span>
              <Switch checked={f.status === "active"} onCheckedChange={(c) => setF({ ...f, status: c ? "active" : "disabled" })} />
            </label>
          </div>

          <div>
            <p className="mb-2 text-sm font-semibold">Permissions <span className="text-muted-foreground">({f.perms.size})</span></p>
            <div className="mb-3 flex flex-wrap gap-1.5">
              <Button size="sm" variant="outline" onClick={() => setF({ ...f, perms: new Set(ALL_PERMISSION_KEYS) })}>Select All</Button>
              <Button size="sm" variant="outline" onClick={() => setF({ ...f, perms: new Set() })}>Clear All</Button>
              <Button size="sm" variant="outline" onClick={viewOnly}>View Only</Button>
              <Button size="sm" variant="outline" onClick={() => setF({ ...f, perms: new Set(ALL_PERMISSION_KEYS) })}>Full Access</Button>
              {!role && (
                <select value="" onChange={(e) => {
                  const t = RBA_TEMPLATES.find((x) => x.key === e.target.value);
                  if (t) setF({ ...f, name: f.name || t.name, description: f.description || t.description, icon: t.icon, perms: new Set(t.perms.filter((k) => ALL_PERMISSION_KEYS.includes(k))) });
                }} className="h-8 rounded-md border border-border bg-background px-2 text-[12px]">
                  <option value="">Start from template…</option>
                  {RBA_TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.name}</option>)}
                </select>
              )}
              <select value={copyFrom} onChange={(e) => {
                const id = e.target.value; setCopyFrom(id);
                if (id) setF({ ...f, perms: new Set(data.rolePerms[id] ?? []) });
              }} className="h-8 rounded-md border border-border bg-background px-2 text-[12px]">
                <option value="">Copy From Existing Role…</option>
                {data.roles.filter((r) => r.id !== role?.id).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </div>
            <PermissionTree value={f.perms} onChange={(perms) => setF({ ...f, perms })} />
          </div>
        </div>
        <div className="flex gap-2 border-t border-border/50 bg-background px-4 py-3">
          <Button variant="outline" className="flex-1" onClick={requestClose}>Cancel</Button>
          <Button className="flex-1" onClick={submit} disabled={saving || (!dirty && !!role)}>{saving ? "Saving…" : role ? "Save Role" : "Create Role"}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
