import { useMemo, useState, type ReactNode } from "react";
import { PickSelect } from "@/components/purchaser/pick-select";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Building2, Pencil, Plus, Power, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { FeatureHint } from "@/components/feature-hint";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import { friendlyPmError, pmSb, useCompanies, type PmCompany } from "@/lib/purchaser/api";
import { CompanyPicker } from "./company-picker";

type Filter = "all" | "active" | "inactive";
type Sort = "alpha" | "added" | "updated";

/** Optional extension points let Purchase Tax Management reuse this directory with its own supplier form and header actions, without changing Purchase Management behavior (defaults keep the original dialog and Add button). */
export function CompaniesPanel({ keys, renderDialog, headerActions, hideAdd, supplierMode }: {
  keys: Set<string>;
  renderDialog?: (value: PmCompany | "new" | null, onClose: () => void, onOpen: (v: PmCompany | "new") => void) => ReactNode;
  headerActions?: ReactNode;
  hideAdd?: boolean;
  /** Purchase Tax "Suppliers" presentation: supplier wording, single All count, no picker preview, archive icon instead of power toggle. Display only. */
  supplierMode?: boolean;
}) {
  const { data = [], isLoading, error } = useCompanies();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("alpha");
  const [edit, setEdit] = useState<PmCompany | "new" | null>(null);
  const [pick, setPick] = useState<string | null>(null);
  const canCreate = keys.has("companies.create"), canEdit = keys.has("companies.edit"), canStatus = keys.has("companies.status");

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const r = data.filter((c) => (filter === "all" || (filter === "active") === c.is_active)
      && (!s || c.name.toLowerCase().includes(s) || (c.code ?? "").toLowerCase().includes(s) || (c.phone ?? "").replace(/\s/g, "").includes(s.replace(/\s/g, ""))));
    return [...r].sort((a, b) => sort === "alpha" ? a.name.localeCompare(b.name)
      : sort === "added" ? b.created_at.localeCompare(a.created_at) : b.updated_at.localeCompare(a.updated_at));
  }, [data, q, filter, sort]);

  async function toggle(c: PmCompany) {
    const ok = await confirm({
      title: c.is_active ? "Deactivate company?" : "Activate company?",
      description: c.is_active ? "It stays in the directory and history but will not be offered for new purchase entries." : "It will be available again for new purchase entries.",
      confirmText: c.is_active ? "Deactivate" : "Activate", tone: c.is_active ? "warning" : "safe",
    });
    if (!ok) return;
    const { error } = await pmSb.from("purchaser_companies").update({ is_active: !c.is_active }).eq("id", c.id);
    if (error) return toast.error(friendlyPmError(error));
    toast.success(c.is_active ? "Company deactivated" : "Company activated");
    qc.invalidateQueries({ queryKey: ["pm"] });
  }

  const counts = { all: data.length, active: data.filter((c) => c.is_active).length, inactive: data.filter((c) => !c.is_active).length };

  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-2", !supplierMode && "flex-wrap")}>
        <div className="relative min-w-0 flex-1 basis-40">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={supplierMode ? "Search suppliers..." : "Search name, code or phone"} className="h-10 rounded-full pl-9 pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pm.co.search" /></span>
        </div>
        {canCreate && !hideAdd && <Button className="h-10 shrink-0 rounded-full" onClick={() => setEdit("new")}><Plus className="mr-1 h-4 w-4" />Add<FeatureHint id="pm.company.add" className="ml-1 text-primary-foreground/70" /></Button>}
        {headerActions}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {(supplierMode ? ["all"] as Filter[] : ["all", "active", "inactive"] as Filter[]).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1 text-xs font-medium capitalize", filter === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            {f === "all" ? (supplierMode ? "All Suppliers" : "All Companies") : f} <span className="opacity-70">{counts[f]}</span><FeatureHint id="pm.co.filter" />
          </button>
        ))}
        <PickSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="ml-auto h-8 rounded-full border border-border bg-background px-2 text-xs">
          <option value="alpha">Alphabetical</option><option value="added">Recently Added</option><option value="updated">Recently Updated</option>
        </PickSelect>
      </div>

      {isLoading ? <div className="h-32 animate-pulse rounded-2xl bg-muted" />
        : error ? <p className="rounded-2xl border border-destructive/30 p-4 text-sm text-destructive">{friendlyPmError(error)}</p>
        : !list.length ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center">
            <Building2 className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{supplierMode ? (data.length ? "No suppliers match." : "No suppliers yet.") : (data.length ? "No companies match." : "No companies yet.")}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {list.map((c) => (
              <div key={c.id} className={cn("flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3", !c.is_active && "opacity-70")}>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-sm font-semibold text-primary">{c.name.slice(0, 2).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.name} {c.code && <span className="text-xs font-normal text-muted-foreground">· {c.code}</span>}</p>
                  <p className="truncate text-xs text-muted-foreground">{c.phone || "No phone"} · Added {new Date(c.created_at).toLocaleDateString()}</p>
                </div>
                {!supplierMode && <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", c.is_active ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground")}>{c.is_active ? "Active" : "Inactive"}</span>}
                {supplierMode && !c.is_active && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Archived</span>}
                {canEdit && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /><FeatureHint id="pm.co.edit" /></Button>}
                {canStatus && supplierMode && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={c.is_active ? "Archive Supplier" : "Restore Supplier"} title={c.is_active ? "Archive Supplier" : "Restore Supplier"} onClick={() => toggle(c)}>{c.is_active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}</Button>}
                {canStatus && !supplierMode && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={c.is_active ? "Deactivate" : "Activate"} onClick={() => toggle(c)}><Power className="h-4 w-4" /><FeatureHint id="pm.co.toggle" /></Button>}
              </div>
            ))}
          </div>
        )}

      {!supplierMode && <div className="rounded-2xl border border-border/60 bg-muted/30 p-3">
        <p className="mb-2 flex items-center gap-1 text-xs font-semibold text-muted-foreground">Company selector preview <FeatureHint id="pm.company.picker" /></p>
        <CompanyPicker value={pick} onChange={setPick} />
      </div>}

      {renderDialog ? renderDialog(edit, () => setEdit(null), setEdit) : <CompanyDialog value={edit} onClose={() => setEdit(null)} />}
    </div>
  );
}

export function CompanyDialog({ value, onClose }: { value: PmCompany | "new" | null; onClose: () => void }) {
  const isNew = value === "new";
  const c = value && value !== "new" ? value : null;
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", code: "", phone: "", description: "", is_active: true });
  const [saving, setSaving] = useState(false);
  const [key, setKey] = useState<string | null>(null);
  const k = isNew ? "new" : c?.id ?? null;
  if (k !== key) {
    setKey(k);
    setForm({ name: c?.name ?? "", code: c?.code ?? "", phone: c?.phone ?? "", description: c?.description ?? "", is_active: c?.is_active ?? true });
  }
  const nameErr = !form.name.trim() ? "Company name is required" : form.name.trim().length > 160 ? "Max 160 characters" : null;

  async function save() {
    if (nameErr) return toast.error(nameErr);
    setSaving(true);
    const row = { name: form.name.trim().replace(/\s+/g, " "), code: form.code.trim() || null, phone: form.phone.trim() || null, description: form.description.trim() || null };
    const res = isNew
      ? await pmSb.from("purchaser_companies").insert({ ...row, is_active: form.is_active })
      : await pmSb.from("purchaser_companies").update(row).eq("id", c!.id);
    setSaving(false);
    if (res.error) return toast.error(friendlyPmError(res.error));
    toast.success(isNew ? "Company added" : "Company updated");
    qc.invalidateQueries({ queryKey: ["pm"] });
    onClose();
  }

  return (
    <Dialog open={!!value} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{isNew ? "Add Company" : "Edit Company"}<FeatureHint id="pm.co.popup" /></DialogTitle>
          <DialogDescription>Companies Purchasers can record purchases from.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div><Label>Company Name *<FeatureHint id="pm.co.name" /></Label><Input value={form.name} maxLength={160} onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" />
            {form.name && nameErr && <p className="mt-1 text-xs text-destructive">{nameErr}</p>}</div>
          <div className="grid grid-cols-2 gap-2">
            <div><Label>Company Code<FeatureHint id="pm.co.code" /></Label><Input value={form.code} maxLength={40} onChange={(e) => setForm({ ...form, code: e.target.value })} className="mt-1" /></div>
            <div><Label>Phone<FeatureHint id="pm.co.phone" /></Label><Input value={form.phone} maxLength={40} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" /></div>
          </div>
          <div><Label>Description<FeatureHint id="pm.co.description" /></Label><Textarea rows={2} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" /></div>
          {isNew && <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">Active <FeatureHint id="pm.co.active" /><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /></label>}
          <Button className="h-11 w-full rounded-xl" disabled={saving || !!nameErr} onClick={save}>{saving ? "Saving…" : isNew ? "Add Company" : "Save Changes"}<FeatureHint id="pm.co.save" /></Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
