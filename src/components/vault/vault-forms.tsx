// Company Vault — add/edit dialogs: document, transaction, renew/replace, next action, categories & folders.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FileUp, FilePlus2, Receipt, RefreshCcw, ListTodo, FolderCog, Trash2, Plus, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ModalHeader, ModalBody, ModalActions } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import {
  ACTION_TYPES, PAYMENT_METHODS, REMINDER_OPTIONS, VAULT_ROLES, friendlyVaultError, todayISO, uploadVaultFile,
  type VaultAction, type VaultDoc, type VaultTxn,
} from "@/lib/vault";
import type { VaultData } from "./vault-data";

const sb = supabase as any;

export function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("space-y-1", className)}>
      <label className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</label>
      {children}
    </div>
  );
}
export function NSelect({ value, onChange, children, className }: { value: string; onChange: (v: string) => void; children: React.ReactNode; className?: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)}
      className={cn("h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring", className)}>
      {children}
    </select>
  );
}
function FilePick({ file, onFile, label = "Attach file (PDF or image)" }: { file: File | null; onFile: (f: File | null) => void; label?: string }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 rounded-[16px] border-2 border-dashed border-border px-4 py-3 hover:bg-muted/40">
      <Upload className="h-4 w-4 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sm">{file ? file.name : label}</span>
      <input type="file" accept="application/pdf,image/*,.doc,.docx,.xls,.xlsx" className="hidden" onChange={(e) => onFile(e.target.files?.[0] ?? null)} />
    </label>
  );
}

// ---------------- Document ----------------
type DocForm = {
  name: string; category_id: string; folder_id: string; shop_id: string; doc_number: string; issued_by: string;
  issue_date: string; expiry_date: string; renewal_date: string; responsible_user_id: string;
  tags: string; notes: string; reminder_days: number[]; custom_reminders: string[];
  is_sensitive: boolean; allowed_roles: string[]; allowed_users: string[]; renewal_fee_pending: boolean;
};
const emptyDoc = (): DocForm => ({
  name: "", category_id: "", folder_id: "", shop_id: "", doc_number: "", issued_by: "", issue_date: "", expiry_date: "",
  renewal_date: "", responsible_user_id: "", tags: "", notes: "", reminder_days: [30, 7], custom_reminders: [],
  is_sensitive: false, allowed_roles: [], allowed_users: [], renewal_fee_pending: false,
});

export function DocumentDialog({ bare, tabs, open, onOpenChange, doc, data, onSaved }: {
  bare?: boolean; tabs?: React.ReactNode; open: boolean; onOpenChange: (o: boolean) => void; doc?: VaultDoc | null; data: VaultData; onSaved: (id: string) => void;
}) {
  const [f, setF] = useState<DocForm>(emptyDoc());
  const [file, setFile] = useState<File | null>(null);
  const [customDate, setCustomDate] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setFile(null); setCustomDate("");
    if (doc) setF({
      name: doc.name, category_id: doc.category_id ?? "", folder_id: doc.folder_id ?? "", shop_id: doc.shop_id ?? "", doc_number: doc.doc_number ?? "",
      issued_by: doc.issued_by ?? "", issue_date: doc.issue_date ?? "", expiry_date: doc.expiry_date ?? "",
      renewal_date: doc.renewal_date ?? "", responsible_user_id: doc.responsible_user_id ?? "", tags: (doc.tags ?? []).join(", "),
      notes: doc.notes ?? "", reminder_days: doc.reminder_days ?? [], custom_reminders: doc.custom_reminders ?? [],
      is_sensitive: doc.is_sensitive, allowed_roles: doc.allowed_roles ?? [], allowed_users: doc.allowed_users ?? [],
      renewal_fee_pending: doc.renewal_fee_pending,
    });
    else setF(emptyDoc());
  }, [open, doc]);
  const set = <K extends keyof DocForm>(k: K, v: DocForm[K]) => setF((x) => ({ ...x, [k]: v }));
  const toggle = <T,>(arr: T[], v: T) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  const docCats = data.categories.filter((c) => c.kind === "document" && (c.is_active || c.id === f.category_id));

  async function save() {
    if (!f.name.trim()) { toast.error("Document name is required"); return; }
    if (f.issue_date && f.expiry_date && f.expiry_date < f.issue_date) { toast.error("Expiry date cannot be before issue date"); return; }
    setSaving(true);
    try {
      const payload = {
        name: f.name.trim(), category_id: f.category_id || null, folder_id: f.folder_id || null, shop_id: f.shop_id || null,
        doc_number: f.doc_number.trim() || null, issued_by: f.issued_by.trim() || null,
        issue_date: f.issue_date || null, expiry_date: f.expiry_date || null, renewal_date: f.renewal_date || null,
        responsible_user_id: f.responsible_user_id || null,
        tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
        notes: f.notes.trim() || null, reminder_days: f.reminder_days, custom_reminders: f.custom_reminders,
        is_sensitive: f.is_sensitive, allowed_roles: f.is_sensitive ? f.allowed_roles : [],
        allowed_users: f.is_sensitive ? f.allowed_users : [], renewal_fee_pending: f.renewal_fee_pending,
      };
      let id = doc?.id;
      if (doc) {
        const { error } = await sb.from("vault_documents").update(payload).eq("id", doc.id);
        if (error) throw error;
        if (file) {
          // New attachment chosen while editing: keep the old file in history, make this the current one.
          const up = await uploadVaultFile(file, `docs/${doc.id}`);
          const { error: vErr } = await sb.rpc("vault_add_version", {
            _doc: doc.id, _file_path: up?.path ?? null, _file_name: up?.name ?? null, _mime: up?.mime ?? null,
            _issue: payload.issue_date, _expiry: payload.expiry_date, _cost: null, _notes: null,
            _label: "Replaced file", _kind: "upload", _create_txn: false, _txn_method: null,
          });
          if (vErr) throw vErr;
        }
      } else {
        const { data: row, error } = await sb.from("vault_documents").insert(payload).select("id").single();
        if (error) throw error;
        id = row.id;
        const up = file ? await uploadVaultFile(file, `docs/${id}`) : null;
        const { error: vErr } = await sb.rpc("vault_add_version", {
          _doc: id, _file_path: up?.path ?? null, _file_name: up?.name ?? null, _mime: up?.mime ?? null,
          _issue: payload.issue_date, _expiry: payload.expiry_date, _cost: null, _notes: null,
          _label: payload.issue_date ? `${payload.issue_date.slice(0, 4)} Version` : "Original", _kind: "initial",
          _create_txn: false, _txn_method: null,
        });
        if (vErr) throw vErr;
      }
      toast.success(doc ? "Document updated" : "Document added");
      onSaved(id!); onOpenChange(false);
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }

  const inner = (
      <>
        <ModalHeader icon={FilePlus2} tone="info" title={doc ? "Edit Document" : "Add Document"} subtitle="Company paper with expiry tracking" />
        {tabs}
        <ModalBody className="space-y-3">
          <Field label="Document name *"><Input value={f.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Trade License" autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Category">
              <NSelect value={f.category_id} onChange={(v) => set("category_id", v)}>
                <option value="">—</option>
                {docCats.filter((c) => !c.parent_id).map((c) => (
                  <optgroup key={c.id} label={c.name}>
                    <option value={c.id}>{c.name}</option>
                    {docCats.filter((s) => s.parent_id === c.id).map((s) => <option key={s.id} value={s.id}>— {s.name}</option>)}
                  </optgroup>
                ))}
              </NSelect>
            </Field>
            <Field label="Shop">
              <NSelect value={f.shop_id} onChange={(v) => set("shop_id", v)}>
                <option value="">Select Shop</option>
                {data.shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </NSelect>
            </Field>
            <Field label="Document / Ref no."><Input value={f.doc_number} onChange={(e) => set("doc_number", e.target.value)} /></Field>
            <Field label="Issued by"><Input value={f.issued_by} onChange={(e) => set("issued_by", e.target.value)} /></Field>
            <Field label="Issue date"><Input type="date" value={f.issue_date} onChange={(e) => set("issue_date", e.target.value)} /></Field>
            <Field label="Expiry date"><Input type="date" value={f.expiry_date} onChange={(e) => set("expiry_date", e.target.value)} /></Field>
            <Field label="Renewal date"><Input type="date" value={f.renewal_date} onChange={(e) => set("renewal_date", e.target.value)} /></Field>
            <Field label="Responsible person">
              <NSelect value={f.responsible_user_id} onChange={(v) => set("responsible_user_id", v)}>
                <option value="">—</option>
                {data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </NSelect>
            </Field>
          </div>
          <Field label="Tags (comma separated)"><Input value={f.tags} onChange={(e) => set("tags", e.target.value)} placeholder="government, 2026" /></Field>
          <Field label="Notes"><Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          <Field label={doc ? "Attachment file" : "File"}><FilePick file={file} onFile={setFile} label={doc ? "Replace attachment (optional) — PDF or image" : "Attach file (PDF or image)"} />{doc && <p className="mt-1 text-[11px] text-muted-foreground">The old file stays in the document's version history.</p>}</Field>

          <Field label="Reminders before expiry">
            <div className="flex flex-wrap gap-1.5">
              {REMINDER_OPTIONS.map((n) => (
                <button key={n} type="button" onClick={() => set("reminder_days", toggle(f.reminder_days, n))}
                  className={cn("rounded-full border px-3 py-1 text-xs font-medium", f.reminder_days.includes(n) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
                  {n} day{n > 1 ? "s" : ""}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Custom reminder dates">
            <div className="flex gap-2">
              <Input type="date" value={customDate} onChange={(e) => setCustomDate(e.target.value)} />
              <Button type="button" variant="outline" onClick={() => { if (customDate && !f.custom_reminders.includes(customDate)) set("custom_reminders", [...f.custom_reminders, customDate].sort()); setCustomDate(""); }}>Add</Button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {f.custom_reminders.map((d) => (
                <button key={d} type="button" onClick={() => set("custom_reminders", f.custom_reminders.filter((x) => x !== d))}
                  className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs">{d} ✕</button>
              ))}
            </div>
          </Field>

          <div className="flex items-center justify-between rounded-[16px] border border-border/60 px-3 py-2.5">
            <span className="text-sm">Renewal fee pending</span>
            <Switch checked={f.renewal_fee_pending} onCheckedChange={(v) => set("renewal_fee_pending", v)} />
          </div>
          <div className="rounded-[16px] border border-border/60 px-3 py-2.5">
            <div className="flex items-center justify-between">
              <span className="text-sm">Restricted / sensitive</span>
              <Switch checked={f.is_sensitive} onCheckedChange={(v) => set("is_sensitive", v)} />
            </div>
            {f.is_sensitive && (
              <div className="mt-2 space-y-2">
                <p className="text-[11px] text-muted-foreground">Visible only to admins, users allowed to view sensitive papers, and the roles/users below.</p>
                <div className="flex flex-wrap gap-1.5">
                  {VAULT_ROLES.map((r) => (
                    <button key={r} type="button" onClick={() => set("allowed_roles", toggle(f.allowed_roles, r))}
                      className={cn("rounded-full border px-2.5 py-0.5 text-xs", f.allowed_roles.includes(r) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
                      {r.replace("_", " ")}
                    </button>
                  ))}
                </div>
                <div className="flex max-h-28 flex-wrap gap-1.5 overflow-y-auto">
                  {data.users.map((u) => (
                    <button key={u.id} type="button" onClick={() => set("allowed_users", toggle(f.allowed_users, u.id))}
                      className={cn("rounded-full border px-2.5 py-0.5 text-xs", f.allowed_users.includes(u.id) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
                      {u.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </ModalBody>
        <ModalActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : doc ? "Save changes" : "Add document"}</Button>
        </ModalActions>
      </>
  );
  if (bare) return inner;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0">{inner}</DialogContent>
    </Dialog>
  );
}

// ---------------- Transaction ----------------
export function TransactionDialog({ bare, tabs, open, onOpenChange, txn, defaultDocId, data, onSaved }: {
  bare?: boolean; tabs?: React.ReactNode; open: boolean; onOpenChange: (o: boolean) => void; txn?: VaultTxn | null; defaultDocId?: string | null; data: VaultData; onSaved: () => void;
}) {
  const blank = { title: "", txn_type: "payment", category_id: "", amount: "", txn_date: todayISO(), party: "", payment_method: "cash", reference: "", shop_id: "", document_id: "", notes: "" };
  const [f, setF] = useState(blank);
  const [file, setFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    setFile(null);
    setF(txn ? {
      title: txn.title, txn_type: txn.txn_type, category_id: txn.category_id ?? "", amount: String(txn.amount), txn_date: txn.txn_date,
      party: txn.party ?? "", payment_method: txn.payment_method, reference: txn.reference ?? "", shop_id: txn.shop_id ?? "", document_id: txn.document_id ?? "", notes: txn.notes ?? "",
    } : { ...blank, document_id: defaultDocId ?? "" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, txn, defaultDocId]);
  const set = (k: keyof typeof blank, v: string) => setF((x) => ({ ...x, [k]: v }));
  const cats = data.categories.filter((c) => c.kind === "transaction" && (c.is_active || c.id === f.category_id));

  async function save() {
    const amt = Number(f.amount);
    if (!f.title.trim()) { toast.error("Title is required"); return; }
    if (!(amt >= 0) || f.amount === "") { toast.error("Enter a valid amount"); return; }
    setSaving(true);
    try {
      const up = file ? await uploadVaultFile(file, "receipts") : null;
      const payload: any = {
        title: f.title.trim(), txn_type: f.txn_type, category_id: f.category_id || null, amount: amt, txn_date: f.txn_date,
        party: f.party.trim() || null, payment_method: f.payment_method, reference: f.reference.trim() || null, shop_id: f.shop_id || null,
        document_id: f.document_id || null, notes: f.notes.trim() || null,
      };
      if (up) { payload.receipt_path = up.path; payload.receipt_mime = up.mime; }
      const { error } = txn ? await sb.from("vault_transactions").update(payload).eq("id", txn.id) : await sb.from("vault_transactions").insert(payload);
      if (error) throw error;
      toast.success(txn ? "Transaction updated" : "Transaction added");
      onSaved(); onOpenChange(false);
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }

  const inner = (
      <>
        <ModalHeader icon={Receipt} tone={f.txn_type === "receipt" ? "success" : "danger"} title={txn ? "Edit Transaction" : "Add Transaction"} subtitle="Occasional company payment or receipt" />
        {tabs}
        <ModalBody className="space-y-3">
          <Field label="Title *"><Input value={f.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. Trade License Renewal Fee" autoFocus /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Type">
              <NSelect value={f.txn_type} onChange={(v) => set("txn_type", v)}>
                <option value="payment">Payment (out)</option>
                <option value="receipt">Received (in)</option>
              </NSelect>
            </Field>
            <Field label="Amount *"><Input type="number" inputMode="decimal" step="0.01" value={f.amount} onChange={(e) => set("amount", e.target.value)} /></Field>
            <Field label="Date"><Input type="date" value={f.txn_date} onChange={(e) => set("txn_date", e.target.value)} /></Field>
            <Field label="Payment method">
              <NSelect value={f.payment_method} onChange={(v) => set("payment_method", v)}>
                {PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}
              </NSelect>
            </Field>
            <Field label={f.txn_type === "receipt" ? "Received from" : "Paid to"}><Input value={f.party} onChange={(e) => set("party", e.target.value)} /></Field>
            <Field label="Reference no."><Input value={f.reference} onChange={(e) => set("reference", e.target.value)} /></Field>
            <Field label="Category">
              <NSelect value={f.category_id} onChange={(v) => set("category_id", v)}>
                <option value="">—</option>
                {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </NSelect>
            </Field>
            <Field label="Shop (optional)">
              <NSelect value={f.shop_id} onChange={(v) => set("shop_id", v)}>
                <option value="">Company-wide</option>
                {data.shops.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </NSelect>
            </Field>
            <Field label="Related document">
              <NSelect value={f.document_id} onChange={(v) => set("document_id", v)}>
                <option value="">—</option>
                {data.docs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </NSelect>
            </Field>
          </div>
          <Field label="Notes"><Textarea rows={2} value={f.notes} onChange={(e) => set("notes", e.target.value)} /></Field>
          <Field label="Receipt"><FilePick file={file} onFile={setFile} label={txn?.receipt_path ? "Replace receipt (optional)" : "Attach receipt (PDF or image)"} /></Field>
        </ModalBody>
        <ModalActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : txn ? "Save changes" : "Add transaction"}</Button>
        </ModalActions>
      </>
  );
  if (bare) return inner;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0">{inner}</DialogContent>
    </Dialog>
  );
}

// ---------------- Renew / Replace file ----------------
export function RenewDialog({ open, onOpenChange, doc, mode, canAddTxn, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; doc: VaultDoc | null; mode: "renew" | "replace"; canAddTxn: boolean; onSaved: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [issue, setIssue] = useState(""); const [expiry, setExpiry] = useState("");
  const [cost, setCost] = useState(""); const [notes, setNotes] = useState("");
  const [createTxn, setCreateTxn] = useState(true); const [method, setMethod] = useState("cash");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setFile(null); setIssue(mode === "renew" ? todayISO() : doc?.issue_date ?? ""); setExpiry(mode === "renew" ? "" : doc?.expiry_date ?? ""); setCost(""); setNotes(""); setCreateTxn(canAddTxn); setMethod("cash"); } }, [open, mode, doc, canAddTxn]);
  if (!doc) return null;
  async function save() {
    if (mode === "replace" && !file) { toast.error("Choose the new file"); return; }
    if (mode === "renew" && !expiry) { toast.error("Enter the new expiry date"); return; }
    if (issue && expiry && expiry < issue) { toast.error("Expiry date cannot be before issue date"); return; }
    setSaving(true);
    try {
      const up = file ? await uploadVaultFile(file, `docs/${doc!.id}`) : null;
      const c = cost === "" ? null : Number(cost);
      const { error } = await sb.rpc("vault_add_version", {
        _doc: doc!.id, _file_path: up?.path ?? null, _file_name: up?.name ?? null, _mime: up?.mime ?? null,
        _issue: issue || null, _expiry: expiry || null, _cost: c, _notes: notes.trim() || null,
        _label: mode === "renew" ? `${(issue || todayISO()).slice(0, 4)} Version` : "Replaced file",
        _kind: mode === "renew" ? "renewal" : "upload", _create_txn: mode === "renew" && createTxn, _txn_method: method,
      });
      if (error) throw error;
      toast.success(mode === "renew" ? "Document renewed" : "New file uploaded");
      onSaved(); onOpenChange(false);
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0">
        <ModalHeader icon={mode === "renew" ? RefreshCcw : FileUp} tone="info" title={mode === "renew" ? "Renew Document" : "Replace File"} subtitle={`${doc.name} — previous version is kept in history`} />
        <ModalBody className="space-y-3">
          <Field label={mode === "renew" ? "New document file" : "New file *"}><FilePick file={file} onFile={setFile} /></Field>
          {mode === "renew" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="New issue date"><Input type="date" value={issue} onChange={(e) => setIssue(e.target.value)} /></Field>
                <Field label="New expiry date *"><Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} /></Field>
                <Field label="Renewal cost"><Input type="number" inputMode="decimal" step="0.01" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" /></Field>
                <Field label="Paid by">
                  <NSelect value={method} onChange={setMethod}>{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m}</option>)}</NSelect>
                </Field>
              </div>
              {canAddTxn && (
                <div className="flex items-center justify-between rounded-[16px] border border-border/60 px-3 py-2.5">
                  <span className="text-sm">Also record renewal fee as a transaction</span>
                  <Switch checked={createTxn} onCheckedChange={setCreateTxn} />
                </div>
              )}
            </>
          )}
          <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </ModalBody>
        <ModalActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : mode === "renew" ? "Renew" : "Upload"}</Button>
        </ModalActions>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Next action ----------------
export function ActionDialog({ open, onOpenChange, doc, action, data, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; doc: VaultDoc | null; action?: VaultAction | null; data: VaultData; onSaved: () => void;
}) {
  const [type, setType] = useState(ACTION_TYPES[0]); const [custom, setCustom] = useState("");
  const [due, setDue] = useState(""); const [who, setWho] = useState(""); const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (!open) return;
    const known = action && ACTION_TYPES.includes(action.action_type);
    setType(action ? (known ? action.action_type : "Custom Action") : ACTION_TYPES[0]);
    setCustom(action && !known ? action.action_type : "");
    setDue(action?.due_date ?? ""); setWho(action?.responsible_user_id ?? doc?.responsible_user_id ?? ""); setNotes(action?.notes ?? "");
  }, [open, action, doc]);
  if (!doc) return null;
  async function save() {
    const t = type === "Custom Action" ? custom.trim() : type;
    if (!t) { toast.error("Describe the action"); return; }
    setSaving(true);
    try {
      const payload = { document_id: doc!.id, action_type: t, due_date: due || null, responsible_user_id: who || null, notes: notes.trim() || null };
      const { error } = action ? await sb.from("vault_actions").update(payload).eq("id", action.id) : await sb.from("vault_actions").insert(payload);
      if (error) throw error;
      toast.success("Next action saved"); onSaved(); onOpenChange(false);
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0">
        <ModalHeader icon={ListTodo} tone="warning" title={action ? "Edit Next Action" : "Add Next Action"} subtitle={doc.name} />
        <ModalBody className="space-y-3">
          <Field label="Action"><NSelect value={type} onChange={setType}>{ACTION_TYPES.map((a) => <option key={a}>{a}</option>)}</NSelect></Field>
          {type === "Custom Action" && <Field label="Custom action"><Input value={custom} onChange={(e) => setCustom(e.target.value)} /></Field>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due date"><Input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
            <Field label="Responsible">
              <NSelect value={who} onChange={setWho}><option value="">—</option>{data.users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</NSelect>
            </Field>
          </div>
          <Field label="Notes"><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
        </ModalBody>
        <ModalActions>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button onClick={save} disabled={saving}>{saving ? "Saving…" : "Save action"}</Button>
        </ModalActions>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Categories & folders ----------------
export function ManageDialog({ open, onOpenChange, data, canCats, canFolders, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; data: VaultData; canCats: boolean; canFolders: boolean; onSaved: () => void;
}) {
  const [tab, setTab] = useState<"document" | "transaction" | "folders">("document");
  const [name, setName] = useState(""); const [parent, setParent] = useState("");
  async function add() {
    if (!name.trim()) return;
    const { error } = tab === "folders"
      ? await sb.from("vault_folders").insert({ name: name.trim() })
      : await sb.from("vault_categories").insert({ name: name.trim(), kind: tab, parent_id: parent || null, sort_order: 100 });
    if (error) { toast.error(friendlyVaultError(error)); return; }
    setName(""); setParent(""); onSaved();
  }
  async function remove(id: string) {
    if (tab === "folders") {
      const used = data.docs.some((d) => d.folder_id === id);
      const { error } = await sb.from("vault_folders").delete().eq("id", id);
      if (error) { toast.error(friendlyVaultError(error)); return; }
      toast.success(used ? "Folder removed — documents kept without folder" : "Folder removed");
    } else {
      const used = data.docs.some((d) => d.category_id === id) || data.txns.some((t) => t.category_id === id);
      const { error } = used
        ? await sb.from("vault_categories").update({ is_active: false }).eq("id", id)
        : await sb.from("vault_categories").delete().eq("id", id);
      if (error) { toast.error(friendlyVaultError(error)); return; }
      toast.success(used ? "Category is in use — archived instead" : "Category deleted");
    }
    onSaved();
  }
  const list = tab === "folders" ? data.folders.map((f) => ({ id: f.id, name: f.name, parent: null as string | null, active: true }))
    : data.categories.filter((c) => c.kind === tab).map((c) => ({ id: c.id, name: c.name, parent: c.parent_id, active: c.is_active }));
  const roots = data.categories.filter((c) => c.kind === tab && !c.parent_id && c.is_active);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0">
        <ModalHeader icon={FolderCog} tone="neutral" title="Categories" subtitle="Organise your company papers" />
        <ModalBody className="space-y-3">
          <div className="grid grid-cols-3 gap-1 rounded-[16px] bg-muted p-1">
            {([["document", "Doc categories"], ["transaction", "Txn categories"]] as const).map(([k, l]) => (
              <button key={k} disabled={!canCats} onClick={() => setTab(k)}
                className={cn("rounded-[12px] px-2 py-1.5 text-xs font-medium disabled:opacity-40", tab === k ? "bg-background shadow-sm" : "text-muted-foreground")}>{l}</button>
            ))}
          </div>
          <div className="flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder={tab === "folders" ? "New folder" : "New category"} onKeyDown={(e) => e.key === "Enter" && add()} />
            {tab !== "folders" && (
              <NSelect value={parent} onChange={setParent} className="w-36">
                <option value="">Top level</option>
                {roots.map((r) => <option key={r.id} value={r.id}>Sub of {r.name}</option>)}
              </NSelect>
            )}
            <Button onClick={add} size="icon" className="shrink-0"><Plus className="h-4 w-4" /></Button>
          </div>
          <div className="max-h-[45dvh] divide-y divide-border/60 overflow-y-auto rounded-[20px] border border-border/60">
            {list.length === 0 && <p className="p-4 text-center text-sm text-muted-foreground">Nothing yet</p>}
            {list.filter((x) => !x.parent).flatMap((x) => [x, ...list.filter((s) => s.parent === x.id)]).map((x) => (
              <div key={x.id} className={cn("flex items-center gap-2 px-4 py-2.5", !x.active && "opacity-50")}>
                <span className={cn("flex-1 text-sm", x.parent && "pl-4 text-muted-foreground")}>{x.parent ? "— " : ""}{x.name}{!x.active && " (archived)"}</span>
                {x.active && (
                  <button onClick={() => remove(x.id)} className="rounded-full p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label="Remove">
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </ModalBody>
        <ModalActions><Button variant="outline" onClick={() => onOpenChange(false)}>Done</Button></ModalActions>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Add (Document | Transaction tabs) ----------------
export function AddVaultDialog({ open, onOpenChange, data, canDoc, canTxn, onSavedDoc, onSavedTxn }: {
  open: boolean; onOpenChange: (o: boolean) => void; data: VaultData; canDoc: boolean; canTxn: boolean;
  onSavedDoc: (id: string) => void; onSavedTxn: () => void;
}) {
  const [mode, setMode] = useState<"doc" | "txn">("doc");
  useEffect(() => { if (open) setMode(canDoc ? "doc" : "txn"); }, [open, canDoc]);
  const tabs = (
    <div className="px-5 pb-1 sm:px-6">
      <div className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {([["doc", "Add Document", canDoc], ["txn", "Add Transaction", canTxn]] as const).map(([k, l, ok]) => (
          <button key={k} type="button" disabled={!ok} onClick={() => setMode(k)}
            className={cn("h-10 rounded-full text-sm font-semibold transition-all duration-200 disabled:opacity-40",
              mode === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {l}
          </button>
        ))}
      </div>
    </div>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg gap-0 p-0">
        {mode === "doc"
          ? <DocumentDialog key="doc" bare tabs={tabs} open={open} onOpenChange={onOpenChange} doc={null} data={data} onSaved={onSavedDoc} />
          : <TransactionDialog key="txn" bare tabs={tabs} open={open} onOpenChange={onOpenChange} txn={null} data={data} onSaved={onSavedTxn} />}
      </DialogContent>
    </Dialog>
  );
}
