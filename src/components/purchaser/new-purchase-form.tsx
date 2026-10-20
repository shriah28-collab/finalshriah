// New Entry → Purchase: compact fast-entry form. Saves through pm_add_purchase_v2 (server rechecks identity, shop, date lock, permission, cash balance).
import { useEffect, useMemo, useRef, useState } from "react";
import { FeatureHint } from "@/components/feature-hint";
import { PickSelect } from "@/components/purchaser/pick-select";
import { toast } from "sonner";
import { Banknote, Camera, ChevronDown, Clock3, FileText, Landmark, Loader2, Lock, Paperclip, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { CompanyPicker } from "@/components/purchaser/company-picker";
import { usePmCtx } from "@/components/purchaser/ledger-dialogs";
import { friendlyLedgerError, uploadInvoice, useBalance, useLedgerRpc } from "@/lib/purchaser/ledger-api";
import { formatSAR, parseSAR, riyadhToday } from "@/lib/purchaser/money";
import { cn } from "@/lib/utils";

type Pay = "cash" | "bank" | "due";
const PAYS: [Pay, string, any][] = [["cash", "Cash", Banknote], ["bank", "Bank", Landmark], ["due", "Due", Clock3]];

const Lbl = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-[11px] font-medium text-muted-foreground">{children}</span>;
const ReadOnly = ({ children }: { children: React.ReactNode }) => <div className="flex h-10 items-center truncate rounded-xl border border-border bg-muted/40 px-3 text-sm font-medium">{children}</div>;
const sel = "h-10 w-full rounded-xl border border-border bg-background px-3 text-sm";

export function NewPurchaseForm({ onDone, onCancel, shop: s0, purchaser: p0 }: { onDone: () => void; onCancel: () => void; shop?: string; purchaser?: string }) {
  const ctx = usePmCtx(); const rpc = useLedgerRpc();
  const isAdmin = !!ctx.acc?.is_admin;
  const [idem] = useState(() => crypto.randomUUID());
  const [mode, setMode] = useState<"own" | "for">(isAdmin && p0 && p0 !== ctx.me ? "for" : "own");
  const [pid, setPid] = useState(isAdmin && p0 && p0 !== ctx.me ? p0 : "");
  const owner = isAdmin ? (mode === "own" ? ctx.me ?? "" : pid) : ctx.me ?? "";
  // Rules By Ahsan typed creation: only granted payment types, and only shops in that type's Shop-wise Entry Access.
  const typed = !isAdmin && !!ctx.acc?.typed_create;
  const allowedPays = typed ? PAYS.filter(([k]) => ctx.keys.has(`purchases.create_${k}`)) : PAYS;
  const [pay, setPay] = useState<Pay>(() => (allowedPays[0]?.[0] ?? "cash") as Pay);
  const ownerShops = useMemo(() => isAdmin && mode === "own" ? ctx.allShops
    : typed ? (ctx.acc?.entry_shops?.[pay] ?? [])
    : ctx.purchaserAsg.find((a) => a.user_id === owner)?.shop_ids ?? [], [isAdmin, mode, owner, ctx, typed, pay]); // eslint-disable-line react-hooks/exhaustive-deps
  const [shop, setShop] = useState("");
  useEffect(() => { setShop(s0 && ownerShops.includes(s0) ? s0 : ownerShops.length === 1 ? ownerShops[0] : ""); }, [owner, ownerShops.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  const [date, setDate] = useState(riyadhToday());
  const [company, setCompany] = useState<string | null>(null);
  const [amt, setAmt] = useState("");
  const [bankRef, setBankRef] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const [inv, setInv] = useState(""); const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const camRef = useRef<HTMLInputElement>(null); const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!file || !file.type.startsWith("image/")) { setPreview(null); return; } const u = URL.createObjectURL(file); setPreview(u); return () => URL.revokeObjectURL(u); }, [file]);

  const { data: bal } = useBalance(owner || undefined, shop || undefined, date);
  const locked = bal?.ledger_status === "locked";
  const cents = parseSAR(amt);
  const over = pay === "cash" && !!cents && !!bal && cents > bal.available;
  const ready = !!owner && !!shop && !!date && !!company && !!cents && !over && !locked;
  const pickFile = (f?: File | null) => { if (!f) return; if (f.size > 8 * 1024 * 1024) return toast.error("Invoice attachment must be 8 MB or smaller."); setFile(f); };

  const save = async () => {
    if (busy || !ready) return; setBusy(true);
    try {
      const path = file && ctx.me ? await uploadInvoice(ctx.me, file) : null;
      await rpc("pm_add_purchase_v2", { _purchaser: owner, _shop: shop, _date: date, _company: company, _amount: cents, _payment: pay, _bank_ref: bankRef, _invoice_number: inv, _invoice_path: path, _notes: notes, _idem: idem });
      toast.success(`${pay === "cash" ? "Cash" : pay === "bank" ? "Bank" : "Due"} purchase of ${formatSAR(cents)} saved`);
      onDone();
    } catch (e) { toast.error(friendlyLedgerError(e)); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 gap-2">
        <label className="min-w-0"><Lbl>{isAdmin ? "Entry for" : "Purchaser"}<FeatureHint id={isAdmin ? "pm.new.owner.admin" : "pm.new.owner"} /></Lbl>
          {isAdmin
            ? <div className="relative"><PickSelect aria-label="Entry for" title="Entry for" value={owner} onChange={(e) => { setMode(e.target.value === ctx.me ? "own" : "for"); setPid(e.target.value === ctx.me ? "" : e.target.value); }} className={`${sel}${mode === "own" ? " pr-16" : ""}`}><option value={ctx.me ?? ""}>{ctx.name(ctx.me ?? "")}</option>{ctx.purchaserAsg.filter((a) => a.user_id !== ctx.me).map((a) => <option key={a.id} value={a.user_id}>{ctx.name(a.user_id)}</option>)}</PickSelect>{mode === "own" && <span className="pointer-events-none absolute right-7 top-1/2 -translate-y-1/2 rounded-full bg-primary/10 px-1.5 text-[9px] font-bold uppercase text-primary">Own</span>}</div>
            : <ReadOnly>{ctx.name(owner)}</ReadOnly>}
        </label>
        <label className="min-w-0"><Lbl>Shop<FeatureHint id="pm.new.shop" /></Lbl>
          {ownerShops.length === 1 ? <ReadOnly>{ctx.shopName(ownerShops[0])}</ReadOnly>
            : <PickSelect value={shop} onChange={(e) => setShop(e.target.value)} disabled={!owner} className={sel}><option value="">{owner ? "Select shop" : "Pick purchaser"}</option>{ownerShops.map((s) => <option key={s} value={s}>{ctx.shopName(s)}</option>)}</PickSelect>}
        </label>
      </div>
      <label className="block"><Lbl>Purchase date<FeatureHint id="pm.new.date" /></Lbl><Input type="date" value={date} max={riyadhToday()} onChange={(e) => setDate(e.target.value || riyadhToday())} className="h-10 rounded-xl" /></label>
      {typed && !allowedPays.length && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">Your role does not allow creating purchases. Ask an Admin to enable Cash, Bank or Due purchase in Rules By Ahsan.</p>}
      {typed && !!allowedPays.length && !ownerShops.length && <p className="rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive">No shop is selected in your role's Shop-wise Entry Access for {pay} purchases, so entries can't be saved.</p>}
      {locked && <p className="flex items-center gap-1.5 rounded-xl bg-destructive/10 px-3 py-2 text-xs text-destructive"><Lock className="h-3.5 w-3.5 shrink-0" />This business date has already been closed. New entries are not allowed.</p>}
      <div><Lbl>Company<FeatureHint id="pm.new.company" /></Lbl><CompanyPicker value={company} onChange={(id) => setCompany(id)} placeholder="Search company name or code" /></div>
      <label className="block"><Lbl>Amount<FeatureHint id="pm.new.amount" /></Lbl>
        <div className={cn("flex h-11 items-center rounded-xl border bg-background px-3 focus-within:ring-2 focus-within:ring-ring", over ? "border-destructive" : "border-border")}>
          <span className="mr-2 text-sm font-semibold text-muted-foreground">SAR</span>
          <input inputMode="decimal" value={amt} onChange={(e) => { const v = e.target.value.replace(/[^\d.,]/g, ""); if (/^[\d,]*(\.\d{0,2})?$/.test(v)) setAmt(v); }} placeholder="0.00" className="h-full min-w-0 flex-1 bg-transparent text-base font-semibold outline-none" />
        </div>
        {pay === "cash" && bal && <span className={cn("mt-1 block text-[11px]", over ? "font-semibold text-destructive" : "text-muted-foreground")}>Available cash on this date: {formatSAR(bal.available)}<FeatureHint id="pm.bal.available" /></span>}
      </label>
      <div><Lbl>Payment type<FeatureHint id="pm.new.pay" /></Lbl>
        <div className={cn("grid gap-1 rounded-xl bg-muted/60 p-1", allowedPays.length === 3 ? "grid-cols-3" : allowedPays.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
          {allowedPays.map(([k, l, I]) => <button key={k} type="button" onClick={() => setPay(k)} className={cn("flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition", pay === k ? "bg-background text-foreground shadow-sm" : "text-muted-foreground")}><I className="h-3.5 w-3.5" />{l}<FeatureHint id={`pm.s.${k}`} /></button>)}
        </div>
        {pay !== "cash" && <span className="mt-1 block text-[11px] text-muted-foreground">{pay === "bank" ? "Counts in Total Purchase; not taken from cash in hand." : "Recorded as outstanding due; not taken from cash in hand."}</span>}
      </div>
      {pay === "bank" && <><FeatureHint id="pm.new.bankref" /><Input value={bankRef} onChange={(e) => setBankRef(e.target.value)} aria-label="Bank reference (optional)" placeholder="Bank reference (optional)" className="h-10 rounded-xl" /></>}
      <div><Lbl>Invoice attachment (optional)<FeatureHint id="pm.new.invoice" /></Lbl>
        {file ? (
          <div className="flex items-center gap-2 rounded-xl border border-border p-2">
            {preview ? <a href={preview} target="_blank" rel="noopener"><img src={preview} alt="Invoice preview" className="h-10 w-10 rounded-lg object-cover" /></a> : <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-muted"><FileText className="h-4 w-4" /></span>}
            <span className="min-w-0 flex-1 truncate text-xs">{file.name}</span>
            <Button type="button" size="sm" variant="ghost" className="h-8 rounded-lg px-2 text-xs" onClick={() => fileRef.current?.click()}>Replace<FeatureHint id="pm.new.replace" /></Button>
            <button type="button" aria-label="Remove attachment" onClick={() => setFile(null)} className="rounded-lg p-1.5 text-muted-foreground hover:bg-muted"><X className="h-4 w-4" /><FeatureHint id="pm.new.remove" /></button>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-2">
            <Button type="button" variant="outline" className="h-10 rounded-xl text-xs" onClick={() => camRef.current?.click()}><Camera className="mr-1.5 h-4 w-4" />Camera<FeatureHint id="pm.new.camera" /></Button>
            <Button type="button" variant="outline" className="h-10 rounded-xl text-xs" onClick={() => fileRef.current?.click()}><Paperclip className="mr-1.5 h-4 w-4" />Image / PDF<FeatureHint id="pm.new.file" /></Button>
          </div>
        )}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" hidden onChange={(e) => { pickFile(e.target.files?.[0]); e.target.value = ""; }} />
      </div>
      <button type="button" onClick={() => setMore((m) => !m)} className="flex items-center gap-1 text-[11px] font-semibold text-muted-foreground"><ChevronDown className={cn("h-3.5 w-3.5 transition", more && "rotate-180")} />Invoice no. & notes<FeatureHint id="pm.new.more" /></button>
      {more && <div className="space-y-2"><FeatureHint id="pm.new.invoiceno" /><Input value={inv} onChange={(e) => setInv(e.target.value)} placeholder="Invoice number (optional)" className="h-10 rounded-xl" /><Textarea value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notes (optional)" rows={2} /><FeatureHint id="pm.new.notes" /></div>}
      <div className="sticky bottom-0 -mx-1 grid grid-cols-[auto_1fr] gap-2 bg-background px-1 pb-[env(safe-area-inset-bottom)] pt-2">
        <Button type="button" variant="ghost" className="h-11 rounded-xl" onClick={onCancel}>Cancel<FeatureHint id="pm.close.dialog" /></Button>
        <Button type="button" className="h-11 rounded-xl" disabled={!ready || busy} onClick={save}>{busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Save Purchase{cents ? ` · ${formatSAR(cents)}` : ""}<FeatureHint id="pm.new.save" /></Button>
      </div>
    </div>
  );
}
