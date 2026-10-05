import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Camera, RotateCcw, Loader2, MapPin, CheckCircle2, AlertTriangle,
  Search, Store, Phone, ExternalLink, Clock, UserPlus,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  SV2_LOC_LABEL, SV2_PAY_CLASS, SV2_PAY_LABEL, SV2_TABLE, sv2DayBounds, sv2GetFix, sv2MapsUrl,
  sv2PhotoUrls, sv2ReverseGeocode, sv2Summary, sv2Time, sv2UploadPhoto,
  type SV2LocStatus, type SV2PaymentType, type SV2Record,
} from "@/lib/shop-visit-v2";

export const Route = createFileRoute("/_app/salesman/shop-visit-v2")({
  component: ShopVisitV2Page,
});

type Assigned = {
  id: string;
  party_id: string;
  shop_name: string | null;
  area: string | null;
  parties: { id: string; name: string; phone: string | null; address: string | null } | null;
};

const NOTES_MAX = 500;
const num = (v: string) => (v.trim() === "" ? 0 : Number(v));

function ShopVisitV2Page() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [payType, setPayType] = useState<SV2PaymentType | "">("");
  const [pCash, setPCash] = useState("");
  const [pBank, setPBank] = useState("");
  const [pCredit, setPCredit] = useState("");
  const [notes, setNotes] = useState("");
  const [photo, setPhoto] = useState<{ blob: Blob; url: string; at: string } | null>(null);
  const [locStatus, setLocStatus] = useState<SV2LocStatus>("idle");
  const [fix, setFix] = useState<{ lat: number; lng: number; accuracy: number | null } | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [touched, setTouched] = useState(false);
  const [addOpen, setAddOpen] = useState(false);

  // ---- assigned customers only (own assignments) ----
  const { data: customers = [] } = useQuery({
    queryKey: ["sv2-customers", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("salesman_customer_assignments")
        .select("id, party_id, shop_name, area, parties:party_id ( id, name, phone, address )")
        .eq("salesman_id", user!.id);
      if (error) throw error;
      return (data ?? []) as unknown as Assigned[];
    },
  });

  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return customers.slice(0, 25);
    return customers.filter((c) =>
      [c.parties?.name, c.shop_name, c.parties?.phone, c.parties?.address, c.area]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(s)),
    ).slice(0, 25);
  }, [customers, q]);

  const picked = customers.find((c) => c.id === pickedId) ?? null;

  // ---- today's visits ----
  const today = new Date().toISOString().slice(0, 10);
  const { data: todayRows = [] } = useQuery({
    queryKey: ["sv2-today", user?.id, today],
    enabled: !!user,
    queryFn: async () => {
      const { fromISO, toISO } = sv2DayBounds(today);
      const { data, error } = await supabase
        .from(SV2_TABLE as any)
        .select("*")
        .eq("salesman_id", user!.id)
        .gte("photo_captured_at", fromISO)
        .lt("photo_captured_at", toISO);
      if (error) throw error;
      return (data ?? []) as unknown as SV2Record[];
    },
  });

  const summary = useMemo(() => sv2Summary(todayRows), [todayRows]);

  const { data: photoMap = {} } = useQuery({
    queryKey: ["sv2-today-photos", todayRows.map((r) => r.photo_url).join(",")],
    enabled: todayRows.length > 0,
    queryFn: () => sv2PhotoUrls(todayRows.map((r) => r.photo_url)),
  });

  async function captureLocation() {
    setLocStatus("capturing");
    try {
      const f = await sv2GetFix();
      setFix(f);
      setLocStatus(f.accuracy != null && f.accuracy > 100 ? "low_accuracy" : "captured");
      void sv2ReverseGeocode(f.lat, f.lng).then(setAddress);
    } catch (e: any) {
      setFix(null);
      setLocStatus(e?.code === 1 ? "permission" : "failed");
    }
  }

  function onPhoto(file: File | null) {
    if (!file) return;
    if (photo?.url) URL.revokeObjectURL(photo.url);
    setPhoto({ blob: file, url: URL.createObjectURL(file), at: new Date().toISOString() });
    void captureLocation();
  }

  function reset() {
    if (photo?.url) URL.revokeObjectURL(photo.url);
    setPhoto(null);
    setPickedId(null);
    setAmount("");
    setPayType("");
    setPCash(""); setPBank(""); setPCredit("");
    setNotes("");
    setQ("");
    setFix(null);
    setAddress(null);
    setLocStatus("idle");
    setTouched(false);
  }

  // ---- validation ----
  const amtRaw = amount.trim();
  const amt = amtRaw === "" ? NaN : Number(amtRaw);
  const amtValid = amtRaw !== "" && !isNaN(amt) && amt >= 0;
  const isZero = amtValid && amt === 0;
  const breakdown =
    payType === "partial" ? num(pCash) + num(pBank) + num(pCredit)
    : payType === "cash" || payType === "bank" || payType === "credit" ? (amtValid ? amt : 0)
    : 0;
  const diff = amtValid ? Math.round((breakdown - amt) * 100) / 100 : 0;

  const errCustomer = !picked ? "Customer is required" : null;
  const errAmount =
    amtRaw === "" ? "Sale Amount is required"
    : isNaN(amt) ? "Sale Amount must be a number"
    : amt < 0 ? "Sale Amount cannot be negative"
    : null;
  const errPayment =
    !amtValid || isZero ? null
    : !payType ? "Please complete payment information"
    : payType === "partial" && diff !== 0 ? "Payment breakdown must equal the Sale Amount"
    : null;
  const errNotes = isZero && notes.trim() === "" ? "No sale was made. Please enter a reason in Notes." : null;
  const errPhoto = !photo ? "Camera capture is required" : null;
  const errLocation = !fix ? "Current location is required" : null;

  const canSubmit = !errCustomer && !errAmount && !errPayment && !errNotes && !errPhoto && !errLocation;

  async function submit() {
    setTouched(true);
    if (!user || !picked || !photo || !fix || saving || !canSubmit) return;
    setSaving(true);
    try {
      const pt: SV2PaymentType = isZero ? "no_sale" : (payType as SV2PaymentType);
      const cash = pt === "cash" ? amt : pt === "partial" ? num(pCash) : 0;
      const bank = pt === "bank" ? amt : pt === "partial" ? num(pBank) : 0;
      const credit = pt === "credit" ? amt : pt === "partial" ? num(pCredit) : 0;

      const path = await sv2UploadPhoto(user.id, photo.blob);
      const { error } = await supabase.from(SV2_TABLE as any).insert({
        salesman_id: user.id,
        customer_id: picked.party_id,
        customer_name: picked.parties?.name ?? "Customer",
        shop_name: picked.shop_name,
        sale_amount: amt,
        payment_type: pt,
        cash_amount: cash,
        bank_amount: bank,
        credit_amount: credit,
        is_zero_sale: isZero,
        notes: notes.trim() || null,
        photo_url: path,
        lat: fix.lat,
        lng: fix.lng,
        gps_accuracy: fix.accuracy,
        captured_address: address,
        location_status: locStatus,
        photo_captured_at: photo.at,
        submitted_at: new Date().toISOString(),
        device_time: new Date().toISOString(),
      });
      if (error) throw error;
      toast.success("Shop Visit V2 saved");
      reset();
      qc.invalidateQueries({ queryKey: ["sv2-today", user.id, today] });
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to save visit");
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => () => { if (photo?.url) URL.revokeObjectURL(photo.url); }, [photo?.url]);

  const showErr = (msg: string | null) =>
    touched && msg ? <p className="text-[11px] font-medium text-rose-500">{msg}</p> : null;

  return (
    <div className="mx-auto max-w-xl space-y-3 px-3 py-3">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Salesman</p>
        <h1 className="text-lg font-semibold leading-tight">Shop Visit V2</h1>
      </div>

      {/* ---- Form ---- */}
      <Card className="space-y-3 p-3">
        {/* Customer */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              Select Customer / Shop <span className="text-rose-500">*</span>
            </label>
            <Button type="button" size="sm" variant="ghost" className="h-7 px-2 text-[11px] text-primary"
              onClick={() => setAddOpen(true)} disabled={saving}>
              <UserPlus className="mr-1 h-3.5 w-3.5" /> Add New Customer
            </Button>
          </div>
          {picked ? (
            <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/30 p-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-semibold">{picked.parties?.name}</p>
                <p className="flex items-center gap-2 truncate text-[11.5px] text-muted-foreground">
                  {picked.shop_name && <span className="inline-flex items-center gap-1"><Store className="h-3 w-3" />{picked.shop_name}</span>}
                  {picked.parties?.phone && <span className="inline-flex items-center gap-1"><Phone className="h-3 w-3" />{picked.parties.phone}</span>}
                </p>
              </div>
              <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => setPickedId(null)} disabled={saving}>
                Change
              </Button>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search name, shop, phone or address"
                  className="h-9 pl-8 text-[13px]"
                />
              </div>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {filtered.length === 0 && (
                  <p className="py-3 text-center text-[12px] text-muted-foreground">No assigned customers found</p>
                )}
                {filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setPickedId(c.id)}
                    className="w-full rounded-lg border border-border/60 px-2.5 py-2 text-left hover:bg-muted/50"
                  >
                    <p className="truncate text-[13px] font-medium">{c.parties?.name}</p>
                    <p className="truncate text-[11px] text-muted-foreground">
                      {[c.shop_name, c.parties?.phone, c.area ?? c.parties?.address].filter(Boolean).join(" · ") || "—"}
                    </p>
                  </button>
                ))}
              </div>
            </>
          )}
          {showErr(errCustomer)}
        </div>

        {/* Sale amount */}
        <div className="space-y-1.5">
          <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            Sale Amount (SAR) <span className="text-rose-500">*</span>
          </label>
          <Input
            inputMode="decimal"
            type="number"
            step="0.01"
            min="0"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="0.00"
            className="h-10 text-[15px] tabular-nums"
          />
          {showErr(errAmount)}
          <p className="text-[10.5px] text-muted-foreground">Reported visit amount only — no invoice is created.</p>
        </div>

        {/* Payment type */}
        {amtValid && !isZero && (
          <div className="space-y-1.5">
            <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
              Payment Type <span className="text-rose-500">*</span>
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {(["cash", "bank", "credit", "partial"] as SV2PaymentType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setPayType(t)}
                  className={cn(
                    "rounded-lg border py-2 text-[12px] font-medium",
                    payType === t ? "border-primary bg-primary text-primary-foreground" : "border-border hover:bg-muted/50",
                  )}
                >
                  {SV2_PAY_LABEL[t]}
                </button>
              ))}
            </div>

            {payType === "partial" && (
              <div className="space-y-2 rounded-xl border border-border/60 bg-muted/20 p-2.5">
                <div className="grid grid-cols-3 gap-2">
                  {([["Cash", pCash, setPCash], ["Bank", pBank, setPBank], ["Credit", pCredit, setPCredit]] as const).map(
                    ([lbl, val, set]) => (
                      <div key={lbl} className="space-y-1">
                        <label className="text-[10px] uppercase tracking-wider text-muted-foreground">{lbl}</label>
                        <Input
                          inputMode="decimal" type="number" step="0.01" min="0" value={val}
                          onChange={(e) => (set as (v: string) => void)(e.target.value)}
                          placeholder="0.00" className="h-9 text-[13px] tabular-nums"
                        />
                      </div>
                    ),
                  )}
                </div>
                <div className="space-y-0.5 text-[11.5px]">
                  <p className="flex justify-between"><span className="text-muted-foreground">Entered Sale Amount</span>
                    <span className="font-semibold tabular-nums">{amt.toFixed(2)} SAR</span></p>
                  <p className="flex justify-between"><span className="text-muted-foreground">Payment Breakdown Total</span>
                    <span className="font-semibold tabular-nums">{breakdown.toFixed(2)} SAR</span></p>
                  <p className={cn("font-medium",
                    diff === 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-500")}>
                    {diff === 0
                      ? "Payment breakdown completed"
                      : diff < 0
                        ? `Payment breakdown is ${Math.abs(diff).toFixed(2)} SAR less than Sale Amount`
                        : `Payment breakdown is ${diff.toFixed(2)} SAR more than Sale Amount`}
                  </p>
                </div>
              </div>
            )}
            {showErr(errPayment)}
          </div>
        )}

        {isZero && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-2.5 text-[12px] text-amber-700 dark:text-amber-400">
            No sale was made. Please enter a reason in Notes.
          </div>
        )}

        {/* Notes */}
        <div className="space-y-1.5">
          <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            Notes {isZero ? <span className="text-rose-500">*</span> : <span className="normal-case">(optional)</span>}
          </label>
          <Textarea
            value={notes}
            maxLength={NOTES_MAX}
            rows={3}
            onChange={(e) => setNotes(e.target.value.slice(0, NOTES_MAX))}
            placeholder={isZero ? "Reason for no sale…" : "Any note about this visit…"}
            className="text-[13px]"
          />
          <p className="text-right text-[10.5px] text-muted-foreground">{notes.length}/{NOTES_MAX}</p>
          {showErr(errNotes)}
        </div>

        {/* Camera */}
        <div className="space-y-1.5">
          <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
            Shop Photo <span className="text-rose-500">*</span>
          </label>
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => { onPhoto(e.target.files?.[0] ?? null); e.target.value = ""; }}
          />
          {photo ? (
            <div className="space-y-2">
              <img src={photo.url} alt="Shop" className="w-full rounded-xl object-cover" />
              <Button type="button" variant="outline" className="w-full" onClick={() => fileRef.current?.click()} disabled={saving}>
                <RotateCcw className="mr-1.5 h-4 w-4" /> Retake
              </Button>
            </div>
          ) : (
            <Button type="button" size="lg" className="w-full" onClick={() => fileRef.current?.click()}>
              <Camera className="mr-2 h-4 w-4" /> Take Shop Photo
            </Button>
          )}
          {showErr(errPhoto)}
        </div>

        {/* Location status */}
        <div className={cn(
          "flex items-center gap-2 rounded-xl border p-2.5 text-[12px]",
          locStatus === "captured" ? "border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
            : locStatus === "low_accuracy" ? "border-amber-500/40 text-amber-600 dark:text-amber-400"
            : locStatus === "idle" || locStatus === "capturing" ? "border-border text-muted-foreground"
            : "border-rose-500/40 text-rose-600 dark:text-rose-400",
        )}>
          {locStatus === "capturing" ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
            : locStatus === "captured" ? <CheckCircle2 className="h-3.5 w-3.5" />
            : locStatus === "idle" ? <MapPin className="h-3.5 w-3.5" />
            : <AlertTriangle className="h-3.5 w-3.5" />}
          <div className="min-w-0 flex-1">
            <p className="font-medium">{SV2_LOC_LABEL[locStatus]}</p>
            {fix && (
              <p className="truncate text-[11px] text-muted-foreground">
                ±{Math.round(fix.accuracy ?? 0)}m · {address ?? "Resolving address…"}
              </p>
            )}
          </div>
          {locStatus !== "capturing" && !fix && (
            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={captureLocation}>
              {locStatus === "idle" ? "Capture" : "Retry"}
            </Button>
          )}
          {fix && locStatus === "low_accuracy" && (
            <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={captureLocation}>Retry</Button>
          )}
        </div>
        {showErr(errLocation)}

        <Button className="w-full" size="lg" disabled={!canSubmit || saving} onClick={submit}>
          {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1.5 h-4 w-4" />}
          {saving ? "Submitting…" : "Submit Visit"}
        </Button>
      </Card>

      {/* ---- Today's visits ---- */}
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Shops Visited" value={String(summary.total)} />
        <Stat label="Unique Shops" value={String(summary.unique)} />
        <Stat label="Reported Sale" value={summary.amount.toFixed(2)} />
        <Stat label="Total Cash" value={summary.cash.toFixed(2)} />
        <Stat label="Total Bank" value={summary.bank.toFixed(2)} />
        <Stat label="Total Credit" value={summary.credit.toFixed(2)} />
        <Stat label="Zero-Sale Visits" value={String(summary.zeroSales)} />
        <Stat label="First Visit" value={sv2Time(summary.first)} />
        <Stat label="Last Visit" value={sv2Time(summary.last)} />
        <Stat label="Avg. Time Between Shops" value={summary.avgGap} />
      </div>

      <div className="space-y-2">
        {summary.rows.length === 0 && (
          <p className="py-6 text-center text-[12.5px] text-muted-foreground">No visits submitted today yet.</p>
        )}
        {summary.rows.map((r) => (
          <Card key={r.id} className="overflow-hidden">
            <div className="flex gap-3 p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-primary-foreground">
                {r.seq}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-[13.5px] font-semibold">{r.customer_name}</p>
                  <Badge variant="outline" className={cn("text-[9.5px]", SV2_PAY_CLASS[r.payment_type ?? "cash"])}>
                    {SV2_PAY_LABEL[r.payment_type ?? "cash"]}
                  </Badge>
                  <Badge variant="outline" className="text-[9.5px]">{r.location_status.replace("_", " ")}</Badge>
                </div>
                <p className="text-[12px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {Number(r.sale_amount).toFixed(2)} SAR
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  Cash {Number(r.cash_amount ?? 0).toFixed(2)} · Bank {Number(r.bank_amount ?? 0).toFixed(2)} · Credit {Number(r.credit_amount ?? 0).toFixed(2)}
                </p>
                {r.notes && <p className="text-[11px] italic text-muted-foreground">“{r.notes}”</p>}
                <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                  <Clock className="h-3 w-3" /> {sv2Time(r.photo_captured_at)} · Approx. Time from Previous Shop: {r.gapLabel}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{r.captured_address ?? "—"}</p>
                {sv2MapsUrl(r.lat, r.lng) && (
                  <a
                    href={sv2MapsUrl(r.lat, r.lng)!}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary"
                  >
                    <ExternalLink className="h-3 w-3" /> Open in Google Maps
                  </a>
                )}
              </div>
              {photoMap[r.photo_url] && (
                <img src={photoMap[r.photo_url]} alt="" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
              )}
            </div>
          </Card>
        ))}
      </div>

      <AddCustomerDialog
        open={addOpen}
        onOpenChange={setAddOpen}
        salesmanId={user?.id ?? null}
        existingPhones={customers.map((c) => c.parties?.phone ?? "")}
        onCreated={async (assignmentId) => {
          await qc.invalidateQueries({ queryKey: ["sv2-customers", user?.id] });
          setPickedId(assignmentId);
          setQ("");
        }}
      />
    </div>
  );
}

function AddCustomerDialog({
  open, onOpenChange, salesmanId, existingPhones, onCreated,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  salesmanId: string | null;
  existingPhones: string[];
  onCreated: (assignmentId: string) => void | Promise<void>;
}) {
  const [name, setName] = useState("");
  const [shop, setShop] = useState("");
  const [phone, setPhone] = useState("");
  const [addr, setAddr] = useState("");
  const [note, setNote] = useState("");
  const [gps, setGps] = useState<{ lat: number; lng: number } | null>(null);
  const [gpsBusy, setGpsBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState(false);

  useEffect(() => {
    if (!open) {
      setName(""); setShop(""); setPhone(""); setAddr(""); setNote("");
      setGps(null); setTouched(false);
    }
  }, [open]);

  const phoneDigits = phone.replace(/\D/g, "");
  const errName = name.trim() === "" ? "Customer Name is required" : null;
  const errPhone =
    phone.trim() === "" ? "Mobile Number is required"
    : phoneDigits.length < 8 ? "Enter a valid mobile number"
    : null;
  const dup = !errPhone && existingPhones.some((p) => p && p.replace(/\D/g, "") === phoneDigits);

  async function save() {
    setTouched(true);
    if (!salesmanId || errName || errPhone || busy) return;
    setBusy(true);
    try {
      const { data: party, error: pErr } = await supabase
        .from("parties")
        .insert({
          name: name.trim(),
          phone: phone.trim(),
          address: addr.trim() || null,
          party_type: "customer",
          created_by: salesmanId,
        })
        .select("id")
        .single();
      if (pErr) throw pErr;

      const { data: asg, error: aErr } = await supabase
        .from("salesman_customer_assignments")
        .insert({
          salesman_id: salesmanId,
          party_id: party!.id,
          shop_name: shop.trim() || null,
          notes: note.trim() || null,
          gps_lat: gps?.lat ?? null,
          gps_lng: gps?.lng ?? null,
        })
        .select("id")
        .single();
      if (aErr) throw aErr;

      toast.success("Customer added");
      onOpenChange(false);
      await onCreated(asg!.id);
    } catch (e: any) {
      toast.error(e?.message ?? "Failed to add customer");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[90dvh] flex-col gap-0 p-0 sm:max-w-md">
        <DialogHeader className="border-b px-4 py-3">
          <DialogTitle className="text-[15px]">Add New Customer</DialogTitle>
        </DialogHeader>
        <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3" style={{ WebkitOverflowScrolling: "touch" }}>
          <Field label="Customer Name" required error={touched ? errName : null}>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="h-9 text-[13px]" />
          </Field>
          <Field label="Shop Name">
            <Input value={shop} onChange={(e) => setShop(e.target.value)} className="h-9 text-[13px]" />
          </Field>
          <Field label="Mobile Number" required error={touched ? errPhone : null}>
            <Input inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className="h-9 text-[13px]" />
            {dup && (
              <p className="text-[11px] font-medium text-amber-600 dark:text-amber-400">
                A customer with this mobile number already exists.
              </p>
            )}
          </Field>
          <Field label="Address">
            <Input value={addr} onChange={(e) => setAddr(e.target.value)} className="h-9 text-[13px]" />
          </Field>
          <Field label="Current Shop Location">
            <div className="flex items-center gap-2">
              <Button type="button" size="sm" variant="outline" className="h-8 text-[11.5px]" disabled={gpsBusy}
                onClick={async () => {
                  setGpsBusy(true);
                  try { const f = await sv2GetFix(); setGps({ lat: f.lat, lng: f.lng }); }
                  catch { toast.error("Unable to capture location"); }
                  finally { setGpsBusy(false); }
                }}>
                {gpsBusy ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <MapPin className="mr-1 h-3.5 w-3.5" />}
                Capture
              </Button>
              <span className="text-[11.5px] text-muted-foreground">
                {gps ? `${gps.lat.toFixed(5)}, ${gps.lng.toFixed(5)}` : "Not captured"}
              </span>
            </div>
          </Field>
          <Field label="Notes">
            <Textarea value={note} rows={2} onChange={(e) => setNote(e.target.value)} className="text-[13px]" />
          </Field>
        </div>
        <div className="border-t px-4 py-3">
          <Button className="w-full" onClick={save} disabled={busy}>
            {busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} Save Customer
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, required, error, children }: {
  label: string; required?: boolean; error?: string | null; children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10.5px] font-semibold uppercase tracking-wider text-muted-foreground">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {error && <p className="text-[11px] font-medium text-rose-500">{error}</p>}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-2.5">
      <p className="text-[9.5px] uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-0.5 truncate text-[13px] font-semibold tabular-nums">{value}</p>
    </Card>
  );
}
