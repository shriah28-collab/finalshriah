// Step 2 transaction dialogs. Each submit sends one idempotency key so repeated taps never create duplicates;
// the server re-checks permission, shop scope and balance on every call.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { FeatureHint } from "@/components/feature-hint";
import { PickSelect } from "@/components/purchaser/pick-select";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CompanyPicker } from "@/components/purchaser/company-picker";
import { useAssignments, usePmAccess, usePmShops, usePmUsers, userLabel, type PmUser } from "@/lib/purchaser/api";
import { friendlyLedgerError, uploadInvoice, useBalance, useLedgerRpc, useMe, type CashReturn, type Purchase } from "@/lib/purchaser/ledger-api";
import { formatSAR, parseSAR, riyadhToday } from "@/lib/purchaser/money";

/** Who I am in the module and which people/shops I may act on. */
export function usePmCtx() {
  const { data: me } = useMe();
  const { data: acc } = usePmAccess();
  const { data: asg } = useAssignments();
  const { data: users = [] } = usePmUsers();
  const { data: shops = [] } = usePmShops();
  return useMemo(() => {
    const uMap = new Map<string, PmUser>(users.map((u) => [u.id, u]));
    const sMap = new Map(shops.map((s) => [s.id, s.name]));
    const purchaserAsg = (asg?.assignments ?? []).filter((a) => a.is_active && a.responsibility === "purchaser");
    const mine = purchaserAsg.find((a) => a.user_id === me);
    const mgrMaps = (asg?.managers ?? []).filter((m) => m.is_active);
    const myManagers = mgrMaps.filter((m) => m.purchaser_user_id === me).map((m) => m.other_user_id);
    const myPurchasers = purchaserAsg.filter((a) => a.user_id !== me && (acc?.is_admin || mgrMaps.some((m) => m.other_user_id === me && m.purchaser_user_id === a.user_id)));
    return {
      me: me ?? null, acc, keys: new Set(acc?.keys ?? []), uMap, sMap, purchaserAsg,
      myShops: mine?.shop_ids ?? [], myManagers, myPurchasers, allShops: shops.map((x) => x.id),
      name: (id?: string | null) => (id ? userLabel(uMap.get(id)) : "—"),
      shopName: (id?: string | null) => (id ? sMap.get(id) ?? "Shop" : "—"),
    };
  }, [me, acc, asg, users, shops]);
}

function useIdem(open: boolean) {
  const [k, setK] = useState(() => crypto.randomUUID());
  useEffect(() => { if (open) setK(crypto.randomUUID()); }, [open]);
  return k;
}

const CashHelpContext = createContext("cash");

function Shell({ open, onClose, title, desc, children, embedded }: { open: boolean; onClose: () => void; title: string; desc?: string; children: ReactNode; embedded?: boolean }) {
  // Embedded: render the same form inline (e.g. inside the New Entry sheet) — same fields, same submit logic.
  if (embedded) return open ? <CashHelpContext.Provider value={title}><div className="space-y-3">{desc && <p className="text-[11px] text-muted-foreground">{desc}</p>}{children}</div></CashHelpContext.Provider> : null;
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{title}<FeatureHint id={title.includes("Purchase") ? "pm.d.edit" : title.includes("Return") ? "pm.return" : title.includes("Cash") ? "pm.give" : "pm.field.reason"} /></DialogTitle>{desc && <DialogDescription className="whitespace-pre-line">{desc}</DialogDescription>}</DialogHeader>
        <CashHelpContext.Provider value={title}><div className="space-y-3">{children}</div></CashHelpContext.Provider>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  const title = useContext(CashHelpContext);
  const id = label.includes("correction") || label.includes("reason") || label.includes("Reason") || label.includes("mismatch") || label.includes("wrong") ? "pm.field.reason"
    : label.includes("counted") ? "pm.field.counted"
    : label.includes("Source of funds") ? "pm.field.funding.source"
    : label.includes("destination") ? "pm.field.destination"
    : label.includes("amount") || label === "Amount" ? title.includes("Request") ? "pm.field.request.amount" : title.includes("Give") ? "pm.field.give.amount" : title.includes("Return") ? "pm.field.return.amount" : title.includes("Purchase") ? "pm.new.amount" : "pm.money.amount"
    : label.includes("Manager") ? title.includes("Return") || title.includes("Request") ? "pm.field.manager" : "pm.money.manager"
    : label.includes("Purchaser") ? title.includes("Give") ? "pm.give" : "pm.new.owner"
    : label.includes("Shop") ? title.includes("Purchase") ? "pm.new.shop" : "pm.money.shop"
    : label.includes("date") ? "pm.date" : label.includes("Company") ? "pm.new.company"
    : label.includes("attachment") ? "pm.new.invoice" : label.includes("Invoice number") ? "pm.new.invoiceno"
    : label.includes("Payment") ? "pm.new.pay" : label.includes("Bank") ? "pm.new.bankref"
    : label.includes("Reference") ? "pm.field.reference" : "pm.field.note";
  return <label className="block space-y-1"><span className="text-xs font-medium text-muted-foreground">{label}<FeatureHint id={id} /></span>{children}{hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}</label>;
}
const Select = (p: React.ComponentProps<typeof PickSelect>) => <PickSelect {...p} className="h-11 w-full rounded-xl border border-border bg-background px-3 text-sm" />;

function AmountInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex h-11 items-center rounded-xl border border-border bg-background px-3 focus-within:ring-2 focus-within:ring-ring">
      <span className="mr-2 text-sm font-semibold text-muted-foreground">SAR</span>
      <input inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value)} placeholder="0.00" className="h-full flex-1 bg-transparent text-base font-semibold outline-none" />
    </div>
  );
}

function Submit({ busy, disabled, children, onClick, variant }: { busy: boolean; disabled?: boolean; children: ReactNode; onClick: () => void; variant?: "destructive" }) {
  const title = useContext(CashHelpContext);
  const help = title.includes("Purchase") ? "pm.d.edit" : title.includes("Request") ? "pm.entry.request" : title.includes("Give") ? "pm.give" : title.includes("Return") ? "pm.return" : "pm.action.submit";
  return <Button className="h-11 w-full rounded-xl" variant={variant} disabled={busy || disabled} onClick={onClick}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{children}<FeatureHint id={help} /></Button>;
}

function useRun(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  return { busy, run: async (fn: () => Promise<unknown>, ok: string) => {
    if (busy) return; setBusy(true);
    try { await fn(); toast.success(ok); onDone(); } catch (e) { toast.error(friendlyLedgerError(e)); } finally { setBusy(false); }
  } };
}

// ---------- Manager: Give Cash ----------
export function GiveCashDialog({ open, onClose, purchaser: p0, shop: s0 , embedded }: { embedded?: boolean;  open: boolean; onClose: () => void; purchaser?: string; shop?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [pid, setPid] = useState(""); const [shop, setShop] = useState(""); const [amt, setAmt] = useState(""); const [note, setNote] = useState(""); const [ref, setRef] = useState(""); const [q, setQ] = useState("");
  useEffect(() => { if (open) { setPid(p0 ?? ""); setShop(s0 ?? ""); setAmt(""); setNote(""); setRef(""); setQ(""); } }, [open, p0, s0]);
  const list = ctx.myPurchasers.filter((a) => !q || ctx.name(a.user_id).toLowerCase().includes(q.toLowerCase()));
  const sel = ctx.myPurchasers.find((a) => a.user_id === pid);
  const shops = sel?.shop_ids ?? [];
  useEffect(() => { if (sel && !shops.includes(shop)) setShop(shops.length === 1 ? shops[0] : ""); }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  const cents = parseSAR(amt);
  const { busy, run } = useRun(onClose);
  return (
    <Shell embedded={embedded} open={open} onClose={onClose} title="Give Cash" desc="Hand cash to a Purchaser. It counts toward their balance only after they confirm receipt.">
      <Field label="Purchaser">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search purchaser" className="mb-1 h-9" />
        <Select value={pid} onChange={(e) => setPid(e.target.value)}>
          <option value="">Select purchaser</option>{list.map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}
        </Select>
      </Field>
      <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)} disabled={!sel}>
        <option value="">{sel ? "Select shop" : "Choose a purchaser first"}</option>{shops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}
      </Select></Field>
      <Field label="Amount"><AmountInput value={amt} onChange={setAmt} /></Field>
      <Field label="Reference (optional)"><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" /></Field>
      <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
      <Submit busy={busy} disabled={!pid || !shop || !cents} onClick={() => run(() => rpc("pm_give_cash", { _purchaser: pid, _shop: shop, _amount: cents, _note: note, _reference: ref, _idem: idem }), `Sent ${formatSAR(cents)} — waiting for the Purchaser to confirm`)}>
        Give {cents ? formatSAR(cents) : "Cash"}
      </Submit>
    </Shell>
  );
}

// ---------- Purchaser (or Admin on behalf of a Purchaser): Add / Edit Purchase ----------
export function PurchaseDialog({ open, onClose, edit, shop: s0, purchaser: p0 , embedded }: { embedded?: boolean;  open: boolean; onClose: () => void; edit?: Purchase | null; shop?: string; purchaser?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const isAdmin = !!ctx.acc?.is_admin;
  const selfIsPurchaser = ctx.purchaserAsg.some((a) => a.user_id === ctx.me);
  const [pid, setPid] = useState(""); const [pq, setPq] = useState(""); const [mode, setMode] = useState<"own" | "for">("own");
  const [shop, setShop] = useState(""); const [company, setCompany] = useState<string | null>(null); const [amt, setAmt] = useState("");
  const [inv, setInv] = useState(""); const [notes, setNotes] = useState(""); const [file, setFile] = useState<File | null>(null); const [reason, setReason] = useState("");
  const [pay, setPay] = useState<"cash" | "bank" | "due">("cash"); const [bankRef, setBankRef] = useState("");
  const owner = edit?.purchaser_user_id ?? (isAdmin && mode === "own" ? ctx.me ?? "" : pid);
  const ownMode = !edit && isAdmin && mode === "own";
  const ownerShops = ownMode ? ctx.allShops : ctx.purchaserAsg.find((a) => a.user_id === owner)?.shop_ids ?? [];
  useEffect(() => {
    if (!open) return;
    const m = isAdmin && p0 && p0 !== ctx.me ? "for" : "own"; setMode(m);
    const p = edit?.purchaser_user_id ?? (isAdmin ? (m === "for" ? p0 ?? "" : "") : p0 ?? (selfIsPurchaser ? ctx.me ?? "" : ""));
    const sh = isAdmin && m === "own" && !edit ? ctx.allShops : ctx.purchaserAsg.find((a) => a.user_id === p)?.shop_ids ?? [];
    setPid(p); setPq(""); setShop(edit?.shop_id ?? (s0 && sh.includes(s0) ? s0 : sh.length === 1 ? sh[0] : "")); setCompany(edit?.company_id ?? null);
    setAmt(edit ? (edit.amount_halalas / 100).toFixed(2) : ""); setInv(edit?.invoice_number ?? ""); setNotes(edit?.notes ?? ""); setFile(null); setReason(""); setPay(edit?.payment_type ?? "cash"); setBankRef(edit?.bank_reference ?? "");
  }, [open, edit]); // eslint-disable-line react-hooks/exhaustive-deps
  const onBehalf = !!owner && owner !== ctx.me;
  const { data: bal } = useBalance(owner || undefined, shop || undefined, edit?.business_date ?? riyadhToday());
  const cents = parseSAR(amt);
  const limit = (bal?.available ?? 0) + (edit && (edit.payment_type ?? "cash") === "cash" ? edit.amount_halalas : 0);
  const over = pay === "cash" && !!cents && !!bal && cents > limit;
  const { busy, run } = useRun(onClose);
  const save = () => run(async () => {
    let path = edit?.invoice_path ?? null;
    if (file && ctx.me) path = await uploadInvoice(ctx.me, file);
    if (edit) await rpc("pm_edit_purchase_v2", { _id: edit.id, _company: company, _amount: cents, _payment: pay, _bank_ref: bankRef, _invoice_number: inv, _invoice_path: path, _notes: notes, _reason: reason });
    else if (onBehalf || ownMode) await rpc("pm_add_purchase_for", { _purchaser: owner, _shop: shop, _company: company, _amount: cents, _invoice_number: inv, _invoice_path: path, _notes: notes, _idem: idem });
    else await rpc("pm_add_purchase", { _shop: shop, _company: company, _amount: cents, _invoice_number: inv, _invoice_path: path, _notes: notes, _idem: idem });
  }, edit ? "Purchase corrected — sent back for verification; original values kept in history" : `Purchase of ${formatSAR(cents)} saved${onBehalf ? ` for ${ctx.name(owner)}` : ownMode ? " in your own ledger" : ""}`);
  const plist = ctx.purchaserAsg.filter((a) => !pq || ctx.name(a.user_id).toLowerCase().includes(pq.toLowerCase()));
  return (
    <Shell embedded={embedded} open={open} onClose={onClose} title={edit ? "Correct Purchase" : "Add Purchase"} desc={edit ? "Allowed until verification (Admins: any time). The entry returns to Pending Verification and the original values stay in History." : "The amount is deducted from the Purchaser's available cash as soon as it is saved."}>
      {!edit && isAdmin && <EntryModeToggle mode={mode} onChange={(m) => { setMode(m); setPid(""); setShop(m === "own" && ctx.allShops.length === 1 ? ctx.allShops[0] : ""); }} />}
      {ownMode && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400"><b>Admin Own Entry</b> — saved in your own daily ledger and deducted from your own cash only.</p>}
      {!edit && isAdmin && mode === "for" && (
        <Field label="Purchaser (ledger owner)">
          <Input value={pq} onChange={(e) => setPq(e.target.value)} placeholder="Search purchaser" className="mb-1 h-9" />
          <Select value={pid} onChange={(e) => { setPid(e.target.value); const sh = ctx.purchaserAsg.find((a) => a.user_id === e.target.value)?.shop_ids ?? []; setShop(sh.length === 1 ? sh[0] : ""); }}>
            <option value="">Select purchaser</option>{plist.filter((a) => a.user_id !== ctx.me).map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}
          </Select>
        </Field>
      )}
      {onBehalf && !edit && <p className="rounded-xl bg-primary/10 px-3 py-2 text-xs text-primary"><b>Admin Action</b> — saved in {ctx.name(owner)}'s ledger and marked "Added by Admin" with you as creator.</p>}
      {!edit && ownerShops.length !== 1 && (
        <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)} disabled={!owner}>
          <option value="">{owner ? "Select shop" : "Choose a purchaser first"}</option>{ownerShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}
        </Select></Field>
      )}
      <Field label="Company"><CompanyPicker value={company} onChange={(id) => setCompany(id)} placeholder="Search company name or code" /></Field>
      <Field label="Purchase amount" hint={bal && <span className={over ? "font-semibold text-destructive" : ""}>{onBehalf ? `${ctx.name(owner)} — ` : ownMode ? "My own ledger — " : ""}Available to spend: {formatSAR(limit)}</span>}><AmountInput value={amt} onChange={setAmt} /></Field>
      {edit && <Field label="Payment type"><div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/60 p-1">{(["cash", "bank", "due"] as const).map((k) => <button key={k} type="button" onClick={() => setPay(k)} className={`rounded-lg py-2 text-xs font-semibold capitalize ${pay === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{k}</button>)}</div></Field>}
      {edit && pay === "bank" && <Field label="Bank reference (optional)"><Input value={bankRef} onChange={(e) => setBankRef(e.target.value)} className="h-11" /></Field>}
      <Field label="Invoice number (optional)"><Input value={inv} onChange={(e) => setInv(e.target.value)} className="h-11" /></Field>
      <Field label={edit?.invoice_path ? "Replace invoice attachment (optional)" : "Invoice attachment (optional)"} hint="JPG, PNG, WEBP, HEIC or PDF up to 8 MB.">
        <Input type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="h-11 pt-2" />
      </Field>
      <Field label="Notes (optional)"><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} /></Field>
      {edit && <Field label="Reason for correction"><Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-11" /></Field>}
      <Submit busy={busy} disabled={!owner || !shop || !company || !cents || over || (!!edit && !reason.trim())} onClick={save}>{edit ? "Save correction" : `Save ${cents ? formatSAR(cents) : "purchase"}`}</Submit>
    </Shell>
  );
}

export function EntryModeToggle({ mode, onChange }: { mode: "own" | "for"; onChange: (m: "own" | "for") => void }) {
  return (
    <div className="space-y-1"><span className="text-xs font-medium text-muted-foreground">Entry for</span>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted/60 p-1">
        {([["own", "My Own Entry"], ["for", "Select Purchaser"]] as const).map(([k, l]) => (
          <button key={k} type="button" onClick={() => onChange(k)} className={`rounded-lg px-2 py-2 text-xs font-semibold ${mode === k ? "bg-background shadow-sm" : "text-muted-foreground"}`}>{l}</button>
        ))}
      </div>
    </div>
  );
}

// ---------- Admin: own ledger — direct cash funding ----------
export function AdminOwnFundDialog({ open, onClose, shop: s0 , embedded }: { embedded?: boolean;  open: boolean; onClose: () => void; shop?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [shop, setShop] = useState(""); const [amt, setAmt] = useState(""); const [src, setSrc] = useState(""); const [ref, setRef] = useState("");
  useEffect(() => { if (open) { setShop(s0 ?? (ctx.allShops.length === 1 ? ctx.allShops[0] : "")); setAmt(""); setSrc(""); setRef(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const cents = parseSAR(amt); const { busy, run } = useRun(onClose);
  return (
    <Shell embedded={embedded} open={open} onClose={onClose} title="My Cash Received (Admin)" desc="Records real operating cash you are holding for purchasing today. It is added to your own ledger only and is fully audited.">
      <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)}><option value="">Select shop</option>{ctx.allShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</Select></Field>
      <Field label="Amount"><AmountInput value={amt} onChange={setAmt} /></Field>
      <Field label="Source of funds (required)" hint="e.g. Admin Direct Cash Funding, Main cash box, Bank withdrawal"><Input value={src} onChange={(e) => setSrc(e.target.value)} className="h-11" /></Field>
      <Field label="Reference (optional)"><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" /></Field>
      <Submit busy={busy} disabled={!shop || !cents || !src.trim()} onClick={() => run(() => rpc("pm_admin_own_fund", { _shop: shop, _amount: cents, _source: src, _reference: ref, _idem: idem }), `${formatSAR(cents)} added to your own ledger`)}>Record {cents ? formatSAR(cents) : "cash"}</Submit>
    </Shell>
  );
}

// ---------- Admin: own ledger — return remaining cash ----------
export function AdminOwnReturnDialog({ open, onClose, shop: s0 }: { open: boolean; onClose: () => void; shop?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [shop, setShop] = useState(""); const [date, setDate] = useState(riyadhToday()); const [amt, setAmt] = useState(""); const [dest, setDest] = useState(""); const [ref, setRef] = useState("");
  useEffect(() => { if (open) { setShop(s0 ?? (ctx.allShops.length === 1 ? ctx.allShops[0] : "")); setDate(riyadhToday()); setAmt(""); setDest(""); setRef(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: bal } = useBalance(ctx.me ?? undefined, shop || undefined, date);
  const cents = parseSAR(amt); const over = !!cents && !!bal && cents > bal.available;
  const { busy, run } = useRun(onClose);
  return (
    <Shell open={open} onClose={onClose} title="Return My Cash (Admin)" desc="Record where your remaining cash actually went back to. Confirmed immediately in your own ledger and audited.">
      <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)}><option value="">Select shop</option>{ctx.allShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</Select></Field>
      <Field label="Business date"><Input type="date" value={date} max={riyadhToday()} onChange={(e) => setDate(e.target.value || riyadhToday())} className="h-11" /></Field>
      <Field label="Return amount" hint={bal && <span className={over ? "font-semibold text-destructive" : ""}>Returnable balance: {formatSAR(bal.available)}</span>}>
        <AmountInput value={amt} onChange={setAmt} />
        {bal && bal.available > 0 && <button type="button" className="mt-1 text-xs font-semibold text-primary" onClick={() => setAmt((bal.available / 100).toFixed(2))}>Return full {formatSAR(bal.available)}</button>}
      </Field>
      <Field label="Cash destination (required)" hint="e.g. Main cash box, Bank deposit, Shop counter"><Input value={dest} onChange={(e) => setDest(e.target.value)} className="h-11" /></Field>
      <Field label="Reference (optional)"><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" /></Field>
      <Submit busy={busy} disabled={!shop || !cents || over || !dest.trim()} onClick={() => run(() => rpc("pm_admin_own_return", { _shop: shop, _date: date, _amount: cents, _destination: dest, _reference: ref, _idem: idem }), "Return recorded in your own ledger")}>Return {cents ? formatSAR(cents) : "cash"}</Submit>
    </Shell>
  );
}

// ---------- Admin: record a cash return handed directly to the Admin ----------
export function AdminRecordReturnDialog({ open, onClose, purchaser: p0, shop: s0 }: { open: boolean; onClose: () => void; purchaser?: string; shop?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [pid, setPid] = useState(""); const [shop, setShop] = useState(""); const [date, setDate] = useState(riyadhToday()); const [amt, setAmt] = useState(""); const [reason, setReason] = useState("");
  useEffect(() => { if (open) { setPid(p0 && p0 !== ctx.me ? p0 : ""); setShop(s0 ?? ""); setDate(riyadhToday()); setAmt(""); setReason(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const shops = ctx.purchaserAsg.find((a) => a.user_id === pid)?.shop_ids ?? [];
  const { data: bal } = useBalance(pid || undefined, shop || undefined, date);
  const cents = parseSAR(amt); const over = !!cents && !!bal && cents > bal.available;
  const { busy, run } = useRun(onClose);
  return (
    <Shell open={open} onClose={onClose} title="Record Cash Return (Admin)" desc="Use when a Purchaser hands remaining cash directly to you. It is confirmed immediately and fully audited.">
      <Field label="Purchaser"><Select value={pid} onChange={(e) => { setPid(e.target.value); setShop(""); }}>
        <option value="">Select purchaser</option>{ctx.purchaserAsg.filter((a) => a.user_id !== ctx.me).map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}
      </Select></Field>
      <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)} disabled={!pid}><option value="">Select shop</option>{shops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</Select></Field>
      <Field label="Business date"><Input type="date" value={date} max={riyadhToday()} onChange={(e) => setDate(e.target.value || riyadhToday())} className="h-11" /></Field>
      <Field label="Amount received" hint={bal && <span className={over ? "font-semibold text-destructive" : ""}>Returnable balance: {formatSAR(bal.available)}</span>}><AmountInput value={amt} onChange={setAmt} /></Field>
      <Field label="Reason (required)"><Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-11" /></Field>
      <Submit busy={busy} disabled={!pid || !shop || !cents || over || !reason.trim()} onClick={() => run(() => rpc("pm_admin_record_return", { _purchaser: pid, _shop: shop, _date: date, _amount: cents, _reason: reason, _idem: idem }), "Return recorded and confirmed")}>Record {cents ? formatSAR(cents) : "return"}</Submit>
    </Shell>
  );
}

// ---------- Purchaser: Return Cash ----------
export function ReturnCashDialog({ open, onClose, shop: s0, date, replaces }: { open: boolean; onClose: () => void; shop?: string; date?: string; replaces?: CashReturn | null }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [shop, setShop] = useState(""); const [mgr, setMgr] = useState(""); const [amt, setAmt] = useState(""); const [note, setNote] = useState(""); const [ref, setRef] = useState("");
  const d = replaces?.business_date ?? date ?? riyadhToday();
  useEffect(() => {
    if (!open) return;
    setShop(replaces?.shop_id ?? s0 ?? (ctx.myShops.length === 1 ? ctx.myShops[0] : "")); setMgr(replaces?.manager_user_id ?? (ctx.myManagers.length === 1 ? ctx.myManagers[0] : ""));
    setAmt(""); setNote(""); setRef("");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const { data: bal } = useBalance(ctx.me ?? undefined, shop || undefined, d);
  const returnable = (bal?.available ?? 0) + (replaces?.amount_halalas ?? 0);
  const cents = parseSAR(amt);
  const over = !!cents && cents > returnable;
  const { busy, run } = useRun(onClose);
  return (
    <Shell open={open} onClose={onClose} title={replaces ? "Submit Corrected Return" : "Return Cash"} desc="Hand the remaining money back to your Manager. It leaves your official balance only after the Manager confirms.">
      {replaces && <p className="rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">Replaces the disputed return of {formatSAR(replaces.amount_halalas)} (Manager counted {formatSAR(replaces.counted_halalas)}).</p>}
      {!replaces && ctx.myShops.length !== 1 && (
        <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)}><option value="">Select shop</option>{ctx.myShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</Select></Field>
      )}
      <Field label="Receiving Manager"><Select value={mgr} onChange={(e) => setMgr(e.target.value)}>
        <option value="">{ctx.myManagers.length ? "Select manager" : "No Manager assigned"}</option>{ctx.myManagers.map((m) => <option key={m} value={m}>{ctx.name(m)}</option>)}
      </Select></Field>
      <Field label="Return amount" hint={bal && <span className={over ? "font-semibold text-destructive" : ""}>Returnable balance ({d}): {formatSAR(returnable)}</span>}>
        <AmountInput value={amt} onChange={setAmt} />
        {bal && returnable > 0 && <button type="button" className="mt-1 text-xs font-semibold text-primary" onClick={() => setAmt((returnable / 100).toFixed(2))}>Return full {formatSAR(returnable)}</button>}
      </Field>
      <Field label="Reference (optional)"><Input value={ref} onChange={(e) => setRef(e.target.value)} className="h-11" /></Field>
      <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
      <Submit busy={busy} disabled={!shop || !mgr || !cents || over} onClick={() => run(() => rpc("pm_submit_return", { _shop: shop, _date: d, _manager: mgr, _amount: cents, _note: note, _reference: ref, _replaces: replaces?.id ?? null, _idem: idem }), "Return submitted — waiting for Manager confirmation")}>
        Submit return
      </Submit>
    </Shell>
  );
}

// ---------- Purchaser: Request Cash (never changes balance) ----------
export function RequestCashDialog({ open, onClose , embedded }: { embedded?: boolean;  open: boolean; onClose: () => void }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc(); const idem = useIdem(open);
  const [shop, setShop] = useState(""); const [mgr, setMgr] = useState(""); const [amt, setAmt] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { if (open) { setShop(ctx.myShops.length === 1 ? ctx.myShops[0] : ""); setMgr(ctx.myManagers.length === 1 ? ctx.myManagers[0] : ""); setAmt(""); setNote(""); } }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  const cents = parseSAR(amt); const { busy, run } = useRun(onClose);
  return (
    <Shell embedded={embedded} open={open} onClose={onClose} title="Request Cash" desc="Asks your Manager for more cash. This does not change your balance — only a confirmed transfer does.">
      {ctx.myShops.length !== 1 && <Field label="Shop"><Select value={shop} onChange={(e) => setShop(e.target.value)}><option value="">Select shop</option>{ctx.myShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</Select></Field>}
      <Field label="Manager"><Select value={mgr} onChange={(e) => setMgr(e.target.value)}><option value="">Select manager</option>{ctx.myManagers.map((m) => <option key={m} value={m}>{ctx.name(m)}</option>)}</Select></Field>
      <Field label="Amount needed"><AmountInput value={amt} onChange={setAmt} /></Field>
      <Field label="Note (optional)"><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>
      <Submit busy={busy} disabled={!shop || !mgr || !cents} onClick={() => run(() => rpc("pm_request_cash", { _shop: shop, _manager: mgr, _amount: cents, _note: note, _idem: idem }), "Request sent to your Manager")}>Send request</Submit>
    </Shell>
  );
}

// ---------- Manager: Confirm / report mismatch on a return ----------
export function ReviewReturnDialog({ ret, onClose }: { ret: CashReturn | null; onClose: () => void }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const [amt, setAmt] = useState(""); const [note, setNote] = useState("");
  useEffect(() => { if (ret) { setAmt((ret.amount_halalas / 100).toFixed(2)); setNote(""); } }, [ret]);
  const counted = amt.trim() === "0" || amt.trim() === "0.00" ? 0 : parseSAR(amt);
  const diff = ret && counted != null ? ret.amount_halalas - counted : 0;
  const { busy, run } = useRun(onClose);
  if (!ret) return null;
  const adminOv = !!ctx.acc?.is_admin && ret.manager_user_id !== ctx.me;
  return (
    <Shell open onClose={onClose} title="Confirm Cash Return" desc={`${ctx.name(ret.purchaser_user_id)} · ${ctx.shopName(ret.shop_id)} · ${ret.business_date}`}>
      <div className="rounded-xl bg-muted/50 p-3 text-sm">Declared by Purchaser: <b>{formatSAR(ret.amount_halalas)}</b></div>
      <Field label="Amount you actually counted"><AmountInput value={amt} onChange={setAmt} /></Field>
      {counted != null && diff !== 0 && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive">
          Amount mismatch: {formatSAR(Math.abs(diff))} {diff > 0 ? "short" : "over"}. This will be marked <b>Disputed</b> — nothing is confirmed until the Purchaser submits a corrected return.
        </div>
      )}
      {adminOv && <p className="rounded-xl bg-primary/10 px-3 py-2 text-xs text-primary"><b>Admin Override</b> — you are not the receiving Manager. A reason is required and recorded.</p>}
      {(diff !== 0 || adminOv) && <Field label={diff !== 0 ? "Explain the mismatch" : "Override reason"}><Textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} /></Field>}
      <Submit busy={busy} variant={diff !== 0 ? "destructive" : undefined} disabled={counted == null || ((diff !== 0 || adminOv) && !note.trim())}
        onClick={() => run(() => rpc("pm_review_return", { _id: ret.id, _counted: counted, _note: note }), diff === 0 ? "Return confirmed" : "Mismatch reported")}>
        {diff === 0 ? `Confirm ${formatSAR(ret.amount_halalas)} received` : "Report mismatch"}
      </Submit>
    </Shell>
  );
}

// ---------- Generic reason prompt (dispute / void / cancel) ----------
export function ReasonDialog({ state, onClose }: { state: { title: string; desc: string; label: string; required: boolean; action: string; fn: (reason: string) => Promise<unknown>; ok: string } | null; onClose: () => void }) {
  const [r, setR] = useState(""); useEffect(() => setR(""), [state]);
  const { busy, run } = useRun(onClose);
  if (!state) return null;
  return (
    <Shell open onClose={onClose} title={state.title} desc={state.desc}>
      <Field label={state.label}><Textarea value={r} onChange={(e) => setR(e.target.value)} rows={3} /></Field>
      <Submit busy={busy} variant="destructive" disabled={state.required && !r.trim()} onClick={() => run(() => state.fn(r), state.ok)}>{state.action}</Submit>
    </Shell>
  );
}
