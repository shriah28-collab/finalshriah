// Purchase Reports → Companies popup: Add Company (live duplicate suggestions) | Added Companies (searchable list + details).
// Reuses purchaser_companies + existing RLS; DB unique indexes on name_norm/code_norm are the authoritative duplicate guard.
import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, ArrowLeft, Building2, ChevronRight, Pencil, Search } from "lucide-react";
import { toast } from "sonner";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { similarity } from "@/lib/alias-matching";
import { cn } from "@/lib/utils";
import { friendlyPmError, pmSb, useCompanies, type PmCompany } from "@/lib/purchaser/api";
import { CompanyDialog } from "./companies-panel";

/** Same normalization as the database name_norm column. */
export const normCompany = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

export type CompanyMatch = { company: PmCompany; exact: boolean; score: number };

/** Live suggestions: exact normalized name/code, partial name/code, then close spelling (never auto-merged). */
export function matchCompanies(input: string, list: PmCompany[], limit = 8): CompanyMatch[] {
  const q = normCompany(input);
  if (!q) return [];
  const out: CompanyMatch[] = [];
  for (const c of list) {
    const n = normCompany(c.name), code = normCompany(c.code ?? "");
    const exact = n === q;
    let score = exact ? 1 : code && code === q ? 0.97 : n.includes(q) ? 0.9 - n.indexOf(q) * 0.001 : code && code.includes(q) ? 0.85 : 0;
    if (!score && q.length >= 3) { const s = similarity(q, n); if (s >= 0.72) score = s * 0.8; }
    if (score) out.push({ company: c, exact, score });
  }
  return out.sort((a, b) => b.score - a.score || a.company.name.localeCompare(b.company.name)).slice(0, limit);
}

const Status = ({ on }: { on: boolean }) => (
  <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold", on ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground")}>{on ? "Active" : "Inactive"}<FeatureHint id="pm.co.active" /></span>
);

export function CompaniesDialog({ open, onClose, canCreate, canEdit }: { open: boolean; onClose: () => void; canCreate: boolean; canEdit: boolean }) {
  const [tab, setTab] = useState<"add" | "list">(canCreate ? "add" : "list");
  const [detail, setDetail] = useState<PmCompany | null>(null);
  const [edit, setEdit] = useState<PmCompany | null>(null);
  const { data = [] } = useCompanies(open);

  return (
    <>
      <Dialog open={open && !edit} onOpenChange={(o) => { if (!o) { setDetail(null); onClose(); } }}>
        <DialogContent className="flex max-h-[90dvh] max-w-md flex-col overflow-hidden">
          <DialogHeader>
            <DialogTitle>Companies<FeatureHint id="pm.co.popup" /></DialogTitle>
            <DialogDescription className="sr-only">Add a company or browse existing companies.</DialogDescription>
          </DialogHeader>
          {detail ? (
            <Details c={detail} canEdit={canEdit} onBack={() => setDetail(null)} onEdit={() => setEdit(detail)} />
          ) : (
            <>
              <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1 text-sm">
                {canCreate && <button onClick={() => setTab("add")} className={cn("rounded-full py-1.5 font-medium", tab === "add" ? "bg-background shadow-sm" : "text-muted-foreground")}>Add Company<FeatureHint id="pm.co.addtab" /></button>}
                <button onClick={() => setTab("list")} className={cn("rounded-full py-1.5 font-medium", !canCreate && "col-span-2", tab === "list" || !canCreate ? "bg-background shadow-sm" : "text-muted-foreground")}>Added Companies<FeatureHint id="pm.co.list" /></button>
              </div>
              <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1 pb-1">
                {tab === "add" && canCreate
                  ? <AddForm companies={data} onOpen={setDetail} onDone={() => setTab("list")} />
                  : <List companies={data} onOpen={setDetail} />}
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
      <CompanyDialog value={edit} onClose={() => { setEdit(null); setDetail(null); }} />
    </>
  );
}

function AddForm({ companies, onOpen, onDone }: { companies: PmCompany[]; onOpen: (c: PmCompany) => void; onDone: () => void }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ name: "", code: "", phone: "", description: "", is_active: true });
  const [saving, setSaving] = useState(false);
  const [focus, setFocus] = useState(false);
  const dName = useDebouncedValue(form.name, 200);
  const matches = useMemo(() => matchCompanies(dName, companies), [dName, companies]);
  const exact = companies.find((c) => form.name.trim() && normCompany(c.name) === normCompany(form.name));
  const codeHit = form.code.trim() ? companies.find((c) => c.code && normCompany(c.code) === normCompany(form.code)) : undefined;
  const similar = !exact && matches.length > 0 && matches[0].score < 0.97;
  const nameErr = !form.name.trim() ? "Company name is required" : form.name.trim().length > 160 ? "Max 160 characters" : null;

  async function save() {
    if (nameErr || exact || codeHit) return;
    setSaving(true);
    const row = { name: form.name.trim().replace(/\s+/g, " "), code: form.code.trim() || null, phone: form.phone.trim() || null, description: form.description.trim() || null, is_active: form.is_active };
    const { error } = await pmSb.from("purchaser_companies").insert(row);
    setSaving(false);
    if (error) {
      // Database unique index is the final guard (also covers simultaneous adds).
      qc.invalidateQueries({ queryKey: ["pm", "companies"] });
      return toast.error(/name/.test(error.message) ? "This company already exists." : friendlyPmError(error));
    }
    toast.success("Company added");
    qc.invalidateQueries({ queryKey: ["pm"] });
    setForm({ name: "", code: "", phone: "", description: "", is_active: true });
    onDone();
  }

  return (
    <div className="space-y-3 pt-1">
      <div className="relative">
        <Label>Company Name *<FeatureHint id="pm.co.name" /></Label>
        <Input value={form.name} maxLength={160} autoComplete="off" onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)}
          onChange={(e) => setForm({ ...form, name: e.target.value })} className="mt-1" placeholder="Start typing to check existing companies" />
        {focus && matches.length > 0 && (
          <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-48 overflow-y-auto rounded-xl border border-border bg-popover shadow-lg">
            {matches.map(({ company: c, exact: ex }) => (
              <button key={c.id} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => onOpen(c)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-muted">
                <span className="min-w-0 flex-1 truncate">{c.name}<FeatureHint id="pm.co.matches" />{c.code && <span className="text-xs text-muted-foreground"> — {c.code}</span>}</span>
                {ex && <span className="text-[10px] font-semibold text-destructive">Exact</span>}
                <Status on={c.is_active} />
              </button>
            ))}
          </div>
        )}
        {exact ? (
          <button type="button" onClick={() => onOpen(exact)} className="mt-1 flex w-full items-center gap-1 text-left text-xs text-destructive">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0" />This company already exists: <FeatureHint id="pm.co.duplicate" /><b className="truncate">{exact.name}</b> — view
          </button>
        ) : similar ? (
          <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground"><AlertTriangle className="h-3.5 w-3.5 shrink-0" />A similar company already exists. Please check before adding.<FeatureHint id="pm.co.duplicate" /></p>
        ) : form.name && nameErr ? <p className="mt-1 text-xs text-destructive">{nameErr}</p> : null}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div><Label>Company Code<FeatureHint id="pm.co.code" /></Label><Input value={form.code} maxLength={40} onChange={(e) => setForm({ ...form, code: e.target.value })} className="mt-1" />
          {codeHit && <p className="mt-1 text-xs text-destructive">Code used by {codeHit.name}</p>}</div>
        <div><Label>Phone<FeatureHint id="pm.co.phone" /></Label><Input value={form.phone} maxLength={40} inputMode="tel" onChange={(e) => setForm({ ...form, phone: e.target.value })} className="mt-1" /></div>
      </div>
      <div><Label>Description<FeatureHint id="pm.co.description" /></Label><Textarea rows={2} maxLength={1000} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="mt-1" /></div>
      <label className="flex items-center justify-between rounded-xl border border-border p-3 text-sm">Active <FeatureHint id="pm.co.active" /><Switch checked={form.is_active} onCheckedChange={(v) => setForm({ ...form, is_active: v })} /></label>
      <Button className="h-11 w-full rounded-xl" disabled={saving || !!nameErr || !!exact || !!codeHit} onClick={save}>{saving ? "Saving…" : "Add Company"}<FeatureHint id="pm.co.save" /></Button>
    </div>
  );
}

function List({ companies, onOpen }: { companies: PmCompany[]; onOpen: (c: PmCompany) => void }) {
  const [q, setQ] = useState("");
  const dq = useDebouncedValue(q, 150);
  const list = useMemo(() => {
    const s = normCompany(dq), digits = s.replace(/\s/g, "");
    return companies.filter((c) => !s || normCompany(c.name).includes(s) || normCompany(c.code ?? "").includes(s) || (!!digits && (c.phone ?? "").replace(/\s/g, "").includes(digits)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [companies, dq]);
  return (
    <div className="space-y-2 pt-1">
      <div className="relative">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, code or phone" className="h-9 rounded-full pl-9 pr-7" /><span className="absolute right-2 top-1/2 -translate-y-1/2"><FeatureHint id="pm.co.search" /></span>
      </div>
      <p className="text-xs text-muted-foreground">{list.length === companies.length ? `${companies.length} companies` : `${list.length} of ${companies.length} companies`}<FeatureHint id="pm.co.list" /></p>
      {!list.length ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
          <Building2 className="mx-auto mb-1 h-6 w-6 opacity-50" />{companies.length ? "No companies match." : "No companies yet."}
        </div>
      ) : (
        <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
          {list.map((c) => (
            <button key={c.id} onClick={() => onOpen(c)} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-muted">
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{c.name}</span>
                {c.code && <span className="block truncate text-xs text-muted-foreground">{c.code}</span>}</span>
              <Status on={c.is_active} /><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Details({ c, canEdit, onBack, onEdit }: { c: PmCompany; canEdit: boolean; onBack: () => void; onEdit: () => void }) {
  const row = (k: string, v: string | null) => (
    <div className="flex gap-3 py-2 text-sm"><span className="w-24 shrink-0 text-muted-foreground">{k}<FeatureHint id={({Name:"pm.co.name",Code:"pm.co.code",Phone:"pm.co.phone",Description:"pm.co.description"} as Record<string,string>)[k] ?? "pm.co.details"} /></span><span className="min-w-0 flex-1 break-words">{v || "—"}</span></div>
  );
  return (
    <div className="space-y-2">
      <div className="divide-y divide-border rounded-xl border border-border px-3">
        {row("Name", c.name)}{row("Code", c.code)}{row("Phone", c.phone)}{row("Description", c.description)}
        <div className="flex gap-3 py-2 text-sm"><span className="w-24 shrink-0 text-muted-foreground">Status</span><Status on={c.is_active} /></div>
      </div>
      <div className="flex gap-2">
        <Button variant="outline" className="flex-1 rounded-xl" onClick={onBack}><ArrowLeft className="mr-1 h-4 w-4" />Back<FeatureHint id="pm.co.back" /></Button>
        {canEdit && <Button variant="outline" className="flex-1 rounded-xl" onClick={onEdit}><Pencil className="mr-1 h-4 w-4" />Edit<FeatureHint id="pm.co.edit" /></Button>}
      </div>
    </div>
  );
}
