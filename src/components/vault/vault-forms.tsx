// Company Vault — add/edit forms (document, transaction, note) and renew / replace file.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { FileUp, FilePlus2, RefreshCcw, ChevronDown, Plus, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { ModalHeader, ModalBody, ModalActions } from "@/components/ui/detail-modal";
import { cn } from "@/lib/utils";
import { handleEntryRuleError } from "@/lib/entry-rules";
import { PAYMENT_METHODS, dayLabel, friendlyVaultError, todayISO, type VaultDoc, type VaultFile, type VaultNote, type VaultTxn } from "@/lib/vault";
import type { VaultData } from "./vault-data";
import { FilePicker, uploadAll, versionFiles, type PickItem } from "./vault-files";

const sb = supabase as any;
const fail = (e: unknown) => { if (!handleEntryRuleError(e as any)) toast.error(friendlyVaultError(e)); };

async function saveExtra(versionId: string, extra: VaultFile[]) {
  if (!extra.length) return;
  const { error } = await sb.rpc("vault_set_version_files", { _version: versionId, _files: extra });
  if (error) throw error;
}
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

function ShopSelect({ value, onChange, shops }: { value: string; onChange: (v: string) => void; shops: VaultData["shops"] }) {
  return (
    <Field label="Shop">
      <NSelect value={value} onChange={onChange} className="h-11 rounded-xl">
        <option value="">Company-wide</option>
        {shops.filter((x) => x.status !== "archived" || x.id === value).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
      </NSelect>
    </Field>
  );
}
function More({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-2xl border border-border/60">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex h-11 w-full items-center justify-between px-3 text-sm font-semibold">
        More<ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
      </button>
      {open && <div className="space-y-3 px-3 pb-3">{children}</div>}
    </div>
  );
}
function RemindPicker({ base, days, onDays, time, onTime, emptyTimeNote }: {
  base: number[]; days: number[]; onDays: (d: number[]) => void; time: string; onTime: (t: string) => void; emptyTimeNote?: boolean;
}) {
  const [own, setOwn] = useState("");
  const all = [...new Set([...base, ...days])].sort((a, b) => b - a);
  const addOwn = () => {
    const n = Math.floor(Number(own));
    if (!(n >= 1 && n <= 365)) { toast.error("Enter 1 to 365 days"); return; }
    if (!days.includes(n)) onDays([...days, n]);
    setOwn("");
  };
  return (
    <div className="space-y-2">
      <Field label="Remind me (tap one or more)">
        <div className="flex flex-wrap gap-1.5">
          {all.map((n) => (
            <button key={n} type="button" aria-pressed={days.includes(n)} onClick={() => onDays(days.includes(n) ? days.filter((x) => x !== n) : [...days, n])}
              className={cn("h-11 rounded-full border px-3 text-xs font-semibold", days.includes(n) ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
              {dayLabel(n)}
            </button>
          ))}
        </div>
      </Field>
      <div className="flex gap-2">
        <Input type="number" inputMode="numeric" min="1" max="365" value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Other: days before" className="h-11 rounded-xl" />
        <Button type="button" variant="outline" className="h-11 rounded-xl" onClick={addOwn}>Add</Button>
      </div>
      <Field label="Reminder time (Saudi)">
        <Input type="time" value={time} onChange={(e) => onTime(e.target.value)} className="h-11 rounded-xl" />
        {emptyTimeNote && !time && <p className="text-[11px] text-muted-foreground">Empty: the app's alert time is used.</p>}
      </Field>
    </div>
  );
}

export type EntryKind = "doc" | "txn" | "note";
export type EntryState = { kind: EntryKind; doc?: VaultDoc | null; txn?: VaultTxn | null; note?: VaultNote | null; docId?: string | null; shop?: string };

const KIND_TABS: [EntryKind, string][] = [["doc", "Document"], ["txn", "Transaction"], ["note", "Note"]];

/** One sheet for adding (with tabs) and editing. Name, shop and files survive a tab switch. */
export function EntryDialog({ state, allowed, data, onClose, onSaved }: {
  state: EntryState | null; allowed: Record<EntryKind, boolean>; data: VaultData; onClose: () => void; onSaved: (kind: EntryKind, shop: string) => void;
}) {
  const { user } = useAuth();
  const [kind, setKind] = useState<EntryKind>("doc");
  const [name, setName] = useState(""); const [shop, setShop] = useState(""); const [files, setFiles] = useState<PickItem[]>([]);
  const [filesTouched, setFilesTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  // document
  const [expiry, setExpiry] = useState(""); const [number, setNumber] = useState(""); const [docNote, setDocNote] = useState("");
  const [docDays, setDocDays] = useState<number[]>([30, 7]); const [docTime, setDocTime] = useState(""); const [priv, setPriv] = useState(false);
  // transaction
  const [amount, setAmount] = useState(""); const [type, setType] = useState("payment"); const [party, setParty] = useState("");
  const [date, setDate] = useState(todayISO()); const [method, setMethod] = useState("cash"); const [ref, setRef] = useState(""); const [txnNote, setTxnNote] = useState("");
  // note
  const [body, setBody] = useState(""); const [fields, setFields] = useState<{ name: string; value: string }[]>([]); const [rdate, setRdate] = useState(""); const [rdays, setRdays] = useState<number[]>([1, 0]);
  const [rtime, setRtime] = useState("09:00"); const [pin, setPin] = useState(false);

  useEffect(() => {
    if (!state) return;
    const { doc, txn, note } = state;
    setKind(allowed[state.kind] ? state.kind : (KIND_TABS.find(([k]) => allowed[k])?.[0] ?? "note"));
    setName(doc?.name ?? txn?.title ?? note?.title ?? "");
    setShop(doc?.shop_id ?? txn?.shop_id ?? note?.shop_id ?? state.shop ?? "");
    const current = doc ? data.versions.find((v) => v.document_id === doc.id && v.is_current) : undefined;
    setFiles(doc ? versionFiles(current)
      : txn ? [...(txn.receipt_path ? [{ path: txn.receipt_path, name: null, mime: txn.receipt_mime }] : []), ...(txn.extra_files ?? [])]
      : note?.files ?? []);
    setFilesTouched(false);
    setExpiry(doc?.expiry_date ?? ""); setNumber(doc?.doc_number ?? ""); setDocNote(doc?.notes ?? "");
    setDocDays(doc ? doc.reminder_days ?? [] : [30, 7]); setDocTime(doc?.remind_time?.slice(0, 5) ?? ""); setPriv(doc?.is_sensitive ?? false);
    setAmount(txn ? String(txn.amount) : ""); setType(txn?.txn_type ?? "payment"); setParty(txn?.party ?? ""); setDate(txn?.txn_date ?? todayISO());
    setMethod(txn?.payment_method ?? "cash"); setRef(txn?.reference ?? ""); setTxnNote(txn?.notes ?? "");
    setBody(note?.body ?? ""); setFields(note?.fields ?? []); setRdate(note?.remind_date ?? ""); setRdays(note?.remind_days ?? [1, 0]); setRtime(note?.remind_time?.slice(0, 5) ?? "09:00"); setPin(note?.pinned ?? false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  if (!state) return null;
  const editing = !!(state.doc || state.txn || state.note);
  // Note files live in the writer's private folder, so only the writer can change them.
  const ownNote = !state.note || state.note.created_by === user?.id;
  const pick = (v: PickItem[]) => { setFiles(v); setFilesTouched(true); };

  async function saveDoc() {
    const doc = state!.doc;
    const payload: any = {
      name: name.trim(), shop_id: shop || null, doc_number: number.trim() || null, notes: docNote.trim() || null,
      expiry_date: expiry || null, reminder_days: docDays, remind_time: docTime || null, is_sensitive: priv,
    };
    if (expiry && doc?.issue_date && expiry < doc.issue_date) throw new Error("Expiry date cannot be before issue date");
    let id = doc?.id;
    if (doc) {
      const { error } = await sb.from("vault_documents").update(payload).eq("id", doc.id);
      if (error) throw error;
    } else {
      const { data: row, error } = await sb.from("vault_documents").insert(payload).select("id").single();
      if (error) throw error;
      id = row.id;
    }
    if (doc && !filesTouched) return;
    const [first, ...extra] = await uploadAll(files, `docs/${id}`);
    const { data: vid, error } = await sb.rpc("vault_add_version", {
      _doc: id, _file_path: first?.path ?? null, _file_name: first?.name ?? null, _mime: first?.mime ?? null,
      _issue: doc?.issue_date ?? null, _expiry: expiry || null, _cost: null, _notes: null,
      _label: doc ? "Replaced file" : "Original", _kind: doc ? "upload" : "initial", _create_txn: false, _txn_method: null,
    });
    if (error) throw error;
    await saveExtra(vid, extra);
  }

  async function saveTxn() {
    const txn = state!.txn;
    const amt = Number(amount);
    if (amount === "" || !(amt > 0)) throw new Error("Enter a valid amount");
    const [first, ...extra] = await uploadAll(files, "receipts");
    const payload: any = {
      title: name.trim(), txn_type: type, amount: amt, txn_date: date || todayISO(), party: party.trim() || null, payment_method: method,
      reference: ref.trim() || null, shop_id: shop || null, notes: txnNote.trim() || null,
    };
    if (!txn && state!.docId) payload.document_id = state!.docId;
    if (!txn || filesTouched) Object.assign(payload, { receipt_path: first?.path ?? null, receipt_mime: first?.mime ?? null, extra_files: extra });
    const { error } = txn ? await sb.from("vault_transactions").update(payload).eq("id", txn.id) : await sb.from("vault_transactions").insert(payload);
    if (error) throw error;
  }

  async function saveNote() {
    const note = state!.note;
    const payload: any = {
      title: name.trim(), body: body.trim() || null, shop_id: shop || null, pinned: pin,
      remind_date: rdate || null, remind_days: rdays, remind_time: rtime || "09:00",
    };
    payload.fields = fields.map((f) => ({ name: f.name.trim(), value: f.value.trim() })).filter((f) => f.value);
    if (fields.some((f) => f.name.trim() && !f.value.trim())) throw new Error("Enter the number, or remove the empty copy field");
    if (rdate && !rdays.length) throw new Error("Choose when to remind you");
    if (rdate && (rdate !== note?.remind_date)) payload.is_done = false;
    if (ownNote && (!note || filesTouched)) payload.files = await uploadAll(files, `notes/${user!.id}`);
    if (note) payload.updated_at = new Date().toISOString();
    const { error } = note ? await sb.from("vault_notes").update(payload).eq("id", note.id) : await sb.from("vault_notes").insert(payload);
    if (error) throw error;
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) { toast.error(kind === "doc" ? "Document name is required" : "Title is required"); return; }
    setSaving(true);
    try {
      await (kind === "doc" ? saveDoc() : kind === "txn" ? saveTxn() : saveNote());
      toast.success("Saved");
      onSaved(kind, shop); onClose();
    } catch (err) { fail(err); } finally { setSaving(false); }
  }

  const shopField = <ShopSelect value={shop} onChange={setShop} shops={data.shops} />;
  const nameField = (label: string, placeholder: string) => (
    <Field label={label}><Input value={name} onChange={(e) => setName(e.target.value)} placeholder={placeholder} className="h-11 rounded-xl" /></Field>
  );
  const editTitle = kind === "doc" ? "Edit Document" : kind === "txn" ? "Edit Transaction" : "Edit Note";

  return (
    <Dialog open onOpenChange={(o) => !o && !saving && onClose()}>
      <DialogContent className="max-w-lg gap-0 p-0">
        <ModalHeader icon={FilePlus2} tone="info" title={editing ? editTitle : "Add new"} subtitle="Company Vault" />
        {!editing && (
          <div className="px-5 pb-1 sm:px-6">
            <div className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1">
              {KIND_TABS.filter(([k]) => allowed[k]).map(([k, l]) => (
                <button key={k} type="button" onClick={() => setKind(k)} className={cn("h-10 rounded-full text-xs font-semibold", kind === k ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground")}>{l}</button>
              ))}
            </div>
          </div>
        )}
        <form onSubmit={save} className="contents">
          <ModalBody className="space-y-3">
            {shopField}
            {kind === "doc" && (
              <>
                {nameField("Document name *", "e.g. Trade License")}
                <FilePicker items={files} onChange={pick} />
                <Field label="Expiry date (optional)"><Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="h-11 rounded-xl" /></Field>
                <More>
                  <Field label="Document / Ref no."><Input value={number} onChange={(e) => setNumber(e.target.value)} className="h-11 rounded-xl" /></Field>
                  <Field label="Notes"><Textarea rows={3} value={docNote} onChange={(e) => setDocNote(e.target.value)} /></Field>
                  <RemindPicker base={[60, 30, 7, 1]} days={docDays} onDays={setDocDays} time={docTime} onTime={setDocTime} emptyTimeNote />
                  <div className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
                    <span className="text-sm">Private (admin only)</span><Switch checked={priv} onCheckedChange={setPriv} />
                  </div>
                </More>
              </>
            )}
            {kind === "txn" && (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Amount (SAR) *"><Input type="number" inputMode="decimal" step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className="h-11 rounded-xl" /></Field>
                  <Field label="Type"><NSelect value={type} onChange={setType} className="h-11 rounded-xl"><option value="payment">Paid</option><option value="receipt">Received</option></NSelect></Field>
                </div>
                {nameField("For what *", "e.g. License renewal fee")}
                <Field label={type === "receipt" ? "Received from" : "Paid to"}><Input value={party} onChange={(e) => setParty(e.target.value)} className="h-11 rounded-xl" /></Field>
                <Field label="Date"><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-11 rounded-xl" /></Field>
                <FilePicker items={files} onChange={pick} />
                <More>
                  <Field label="Payment method"><NSelect value={method} onChange={setMethod} className="h-11 rounded-xl">{PAYMENT_METHODS.map((m) => <option key={m} value={m}>{m[0].toUpperCase() + m.slice(1)}</option>)}</NSelect></Field>
                  <Field label="Reference no."><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-11 rounded-xl" /></Field>
                  <Field label="Notes"><Textarea rows={3} value={txnNote} onChange={(e) => setTxnNote(e.target.value)} /></Field>
                </More>
              </>
            )}
            {kind === "note" && (
              <>
                {nameField("Title *", "e.g. Collect money from Harun")}
                <Field label="Note"><Textarea rows={4} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
                <Field label="Copy fields (only if you need to copy)">
                  <div className="space-y-1.5">
                    {fields.map((f, i) => {
                      const set = (change: Partial<typeof f>) => setFields(fields.map((x, j) => (j === i ? { ...x, ...change } : x)));
                      return (
                        <div key={i} className="flex gap-1.5">
                          <Input value={f.name} onChange={(e) => set({ name: e.target.value })} placeholder="Name" className="h-11 min-w-0 flex-1 rounded-xl" />
                          <Input value={f.value} onChange={(e) => set({ value: e.target.value })} placeholder="Number" className="h-11 min-w-0 flex-[1.3] rounded-xl" />
                          <Button type="button" variant="outline" size="icon" className="h-11 w-11 shrink-0 rounded-xl" aria-label="Remove" onClick={() => setFields(fields.filter((_, j) => j !== i))}><X className="h-4 w-4" /></Button>
                        </div>
                      );
                    })}
                    {fields.length < 30 && <Button type="button" variant="outline" className="h-11 w-full rounded-xl border-dashed" onClick={() => setFields([...fields, { name: "", value: "" }])}><Plus className="mr-1.5 h-4 w-4" />Add copy field</Button>}
                  </div>
                </Field>
                <Field label="Reminder date (optional)"><Input type="date" value={rdate} onChange={(e) => setRdate(e.target.value)} className="h-11 rounded-xl" /></Field>
                {rdate && <RemindPicker base={[5, 3, 1, 0]} days={rdays} onDays={setRdays} time={rtime} onTime={setRtime} />}
                {ownNote && <FilePicker items={files} onChange={pick} />}
                <div className="flex items-center justify-between rounded-xl border border-border/60 px-3 py-2.5">
                  <span className="text-sm">Pin to top</span><Switch checked={pin} onCheckedChange={setPin} />
                </div>
              </>
            )}
          </ModalBody>
          <ModalActions>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Saving…" : "Save"}</Button>
          </ModalActions>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ---------------- Renew / Replace file ----------------
export function RenewDialog({ open, onOpenChange, doc, mode, canAddTxn, onSaved }: {
  open: boolean; onOpenChange: (o: boolean) => void; doc: VaultDoc | null; mode: "renew" | "replace"; canAddTxn: boolean; onSaved: () => void;
}) {
  const [files, setFiles] = useState<PickItem[]>([]);
  const [issue, setIssue] = useState(""); const [expiry, setExpiry] = useState("");
  const [cost, setCost] = useState(""); const [notes, setNotes] = useState("");
  const [createTxn, setCreateTxn] = useState(true); const [method, setMethod] = useState("cash");
  const [saving, setSaving] = useState(false);
  useEffect(() => { if (open) { setFiles([]); setIssue(mode === "renew" ? todayISO() : doc?.issue_date ?? ""); setExpiry(mode === "renew" ? "" : doc?.expiry_date ?? ""); setCost(""); setNotes(""); setCreateTxn(canAddTxn); setMethod("cash"); } }, [open, mode, doc, canAddTxn]);
  if (!doc) return null;
  async function save() {
    if (mode === "replace" && !files.length) { toast.error("Choose the new file"); return; }
    if (mode === "renew" && !expiry) { toast.error("Enter the new expiry date"); return; }
    if (issue && expiry && expiry < issue) { toast.error("Expiry date cannot be before issue date"); return; }
    setSaving(true);
    try {
      const [up, ...extra] = await uploadAll(files, `docs/${doc!.id}`);
      const c = cost === "" ? null : Number(cost);
      const { data: vid, error } = await sb.rpc("vault_add_version", {
        _doc: doc!.id, _file_path: up?.path ?? null, _file_name: up?.name ?? null, _mime: up?.mime ?? null,
        _issue: issue || null, _expiry: expiry || null, _cost: c, _notes: notes.trim() || null,
        _label: mode === "renew" ? `${(issue || todayISO()).slice(0, 4)} Version` : "Replaced file",
        _kind: mode === "renew" ? "renewal" : "upload", _create_txn: mode === "renew" && createTxn, _txn_method: method,
      });
      if (error) throw error;
      await saveExtra(vid, extra);
      toast.success(mode === "renew" ? "Document renewed" : "New file uploaded");
      onSaved(); onOpenChange(false);
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 p-0">
        <ModalHeader icon={mode === "renew" ? RefreshCcw : FileUp} tone="info" title={mode === "renew" ? "Renew Document" : "Replace File"} subtitle={`${doc.name} — previous version is kept in history`} />
        <ModalBody className="space-y-3">
          <Field label={mode === "renew" ? "New document file" : "New file *"}><FilePicker items={files} onChange={setFiles} /></Field>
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
