import { companyMatches } from "@/lib/company-directory";
import { handleEntryRuleError, useEntryRules } from "@/lib/entry-rules";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useMemo, useState, type ReactNode } from "react";
import { PickSelect } from "@/components/purchase-tax/pick-select";
import { useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, Building2, Pencil, Plus, Power, Search } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FeatureHint } from "@/components/feature-hint";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import { friendlySupplierError, supplierDb, useCompanies, type Supplier } from "@/lib/purchase-tax/suppliers";


type Filter = "all" | "active" | "inactive";
type Sort = "alpha" | "added" | "updated";

/** Purchase Tax supplier directory; supplier records retain their existing storage. */
export function CompaniesPanel({ keys, renderDialog, headerActions, hideAdd, supplierMode }: {
  keys: Set<string>;
  renderDialog?: (value: Supplier | "new" | null, onClose: () => void, onOpen: (v: Supplier | "new") => void) => ReactNode;
  headerActions?: ReactNode;
  hideAdd?: boolean;
  /** Purchase Tax "Suppliers" presentation: supplier wording, single All count, no picker preview, archive icon instead of power toggle. Display only. */
  supplierMode?: boolean;
}) {
  const { data = [], isLoading, error } = useCompanies();
  const qc = useQueryClient();
  const confirm = useConfirm();
  const er = useEntryRules();
  const needsReason = !er.isAdminUser && er.rules.modules.purchase_tax.sup_needs_approval === true;
  const [reasonFor, setReasonFor] = useState<Supplier | null>(null);
  const [reasonText, setReasonText] = useState("");
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [sort, setSort] = useState<Sort>("alpha");
  const [edit, setEdit] = useState<Supplier | "new" | null>(null);

  const canCreate = keys.has("companies.create"), canEdit = keys.has("companies.edit"), canStatus = keys.has("companies.status");

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const r = data.filter((c) => (filter === "all" || (filter === "active") === c.is_active)
      && (!s || companyMatches(c as any, s) || (c.phone ?? "").replace(/\s/g, "").includes(s.replace(/\s/g, ""))));
    return [...r].sort((a, b) => sort === "alpha" ? a.name.localeCompare(b.name)
      : sort === "added" ? b.created_at.localeCompare(a.created_at) : b.updated_at.localeCompare(a.updated_at));
  }, [data, q, filter, sort]);

  async function toggle(c: Supplier, reason?: string) {
    if (needsReason && reason === undefined) { setReasonText(""); setReasonFor(c); return; }
    const ok = needsReason ? true : await confirm({
      title: c.is_active ? "Deactivate company?" : "Activate company?",
      description: c.is_active ? "It stays in the directory and history but will not be offered for new purchase entries." : "It will be available again for new purchase entries.",
      confirmText: c.is_active ? "Deactivate" : "Activate", tone: c.is_active ? "warning" : "safe",
    });
    if (!ok) return;
    const { error } = await supplierDb.from("purchaser_companies").update(needsReason ? { is_active: !c.is_active, review_reason: reason } : { is_active: !c.is_active }).eq("id", c.id);
    if (error) { if (handleEntryRuleError(error)) return; return toast.error(friendlySupplierError(error)); }
    toast.success(c.is_active ? "Company deactivated" : "Company activated");
    qc.invalidateQueries({ queryKey: ["pt", "companies"] });
  }

  const counts = { all: data.length, active: data.filter((c) => c.is_active).length, inactive: data.filter((c) => !c.is_active).length };

  return (
    <div className="space-y-3">
      <div className={cn("flex items-center gap-2", !supplierMode && "flex-wrap")}>
        <div className="relative min-w-0 flex-1 basis-40">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={supplierMode ? "Search companies..." : "Search name, code or phone"} className="h-10 rounded-full pl-9 pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pt.s.search" /></span>
        </div>
        {canCreate && !hideAdd && <Button className="h-10 shrink-0 rounded-full" onClick={() => setEdit("new")}><Plus className="mr-1 h-4 w-4" />Add<FeatureHint id="pt.s.add" className="ml-1 text-primary-foreground/70" /></Button>}
        {headerActions}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {(supplierMode ? ["all"] as Filter[] : ["all", "active", "inactive"] as Filter[]).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={cn("rounded-full border px-3 py-1 text-xs font-medium capitalize", filter === f ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            {f === "all" ? (supplierMode ? "All Companies" : "All Companies") : f} <span className="opacity-70">{counts[f]}</span><FeatureHint id="pt.s.filter" />
          </button>
        ))}
        <PickSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)} className="ml-auto h-8 rounded-full border border-border bg-background px-2 text-xs">
          <option value="alpha">Alphabetical</option><option value="added">Recently Added</option><option value="updated">Recently Updated</option>
        </PickSelect>
      </div>

      {isLoading ? <div className="h-32 animate-pulse rounded-2xl bg-muted" />
        : error ? <p className="rounded-2xl border border-destructive/30 p-4 text-sm text-destructive">{friendlySupplierError(error)}</p>
        : !list.length ? (
          <div className="rounded-2xl border border-dashed border-border p-8 text-center">
            <Building2 className="mx-auto mb-2 h-8 w-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{supplierMode ? (data.length ? "No companies match." : "No companies yet.") : (data.length ? "No companies match." : "No companies yet.")}</p>
          </div>
        ) : (
          <div className="space-y-2">
            {list.map((c) => (
              <div key={c.id} className={cn("flex items-center gap-3 rounded-2xl border border-border/60 bg-card p-3", !c.is_active && "opacity-70")}>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-sm font-semibold text-primary">{(c.code || c.name).slice(0, 2).toUpperCase()}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{c.code || c.name}</p>
                  {c.code && <p className="truncate text-xs text-foreground/80">{c.name}</p>}
                  <p className="truncate text-xs text-muted-foreground">{c.phone || "No phone"} · Added {new Date(c.created_at).toLocaleDateString()}</p>
                </div>
                {c.review_status && c.review_status !== "approved" && <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", c.review_status === "pending" ? "bg-amber-500/15 text-amber-700" : "bg-destructive/10 text-destructive")}>{c.review_status === "pending" ? "Pending review" : "Rejected"}</span>}
                {!supplierMode && <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", c.is_active ? "bg-emerald-500/10 text-emerald-600" : "bg-muted text-muted-foreground")}>{c.is_active ? "Active" : "Inactive"}</span>}
                {supplierMode && !c.is_active && <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">Archived</span>}
                {canEdit && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label="Edit" onClick={() => setEdit(c)}><Pencil className="h-4 w-4" /><FeatureHint id="pt.s.edit" /></Button>}
                {canStatus && supplierMode && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={c.is_active ? "Archive Company" : "Restore Company"} title={c.is_active ? "Archive Company" : "Restore Company"} onClick={() => toggle(c)}>{c.is_active ? <Archive className="h-4 w-4" /> : <ArchiveRestore className="h-4 w-4" />}</Button>}
                {canStatus && !supplierMode && <Button size="icon" variant="ghost" className="h-8 w-8" aria-label={c.is_active ? "Deactivate" : "Activate"} onClick={() => toggle(c)}><Power className="h-4 w-4" /><FeatureHint id="pt.s.archive" /></Button>}
              </div>
            ))}
          </div>
        )}

      {renderDialog?.(edit, () => setEdit(null), setEdit)}
      <Dialog open={!!reasonFor} onOpenChange={(o) => { if (!o) setReasonFor(null); }}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader><DialogTitle>{reasonFor?.is_active ? "Why deactivate?" : "Why activate?"}</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">{reasonFor?.name}. The admin will see your reason.</p>
          <Textarea rows={3} maxLength={300} className="rounded-xl" placeholder="Write the reason" value={reasonText} onChange={(e) => setReasonText(e.target.value)} />
          <DialogFooter className="gap-2">
            <Button variant="ghost" className="h-11 rounded-xl" onClick={() => setReasonFor(null)}>Cancel</Button>
            <Button className="h-11 rounded-xl" disabled={!reasonText.trim()} onClick={() => { const c = reasonFor!; setReasonFor(null); void toggle(c, reasonText.trim()); }}>Submit</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

