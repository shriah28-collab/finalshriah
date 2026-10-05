import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Landmark, Wallet, Building2, Globe, CheckCircle2, XCircle, Clock,
  AlertCircle, Paperclip, Upload, Camera, FileText, Eye, X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { getSignedAttachmentUrl } from "@/lib/attachment-url";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/cash-deposit")({
  component: SalesmanCashDeposit,
});

const METHOD_META: Record<string, { label: string; Icon: any; cls: string }> = {
  cash:            { label: "Cash",             Icon: Wallet,    cls: "bg-emerald-500/10 text-emerald-600" },
  bank:            { label: "Bank",             Icon: Building2, cls: "bg-sky-500/10 text-sky-600" },
  online_transfer: { label: "Online Transfer",  Icon: Globe,     cls: "bg-violet-500/10 text-violet-600" },
};

type Deposit = {
  id: string; deposit_date: string; amount: number; method: string;
  reference_number: string | null; notes: string | null; status: string;
  admin_notes: string | null; attachment_url: string | null;
  attachment_mime: string | null; created_at: string;
};

function statusBadge(status: string) {
  const map: Record<string, { label: string; cls: string; Icon: any }> = {
    pending: { label: "Pending", cls: "border-amber-500/40 bg-amber-500/10 text-amber-700", Icon: Clock },
    approved: { label: "Approved", cls: "border-emerald-500/40 bg-emerald-500/10 text-emerald-700", Icon: CheckCircle2 },
    rejected: { label: "Rejected", cls: "border-rose-500/40 bg-rose-500/10 text-rose-700", Icon: XCircle },
  };
  const it = map[status] ?? map.pending;
  const { Icon } = it;
  return <Badge variant="outline" className={`gap-1 ${it.cls}`}><Icon className="h-3 w-3" />{it.label}</Badge>;
}

function todayISO() { return new Date().toISOString().slice(0, 10); }

function SalesmanCashDeposit() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [detailsFor, setDetailsFor] = useState<Deposit | null>(null);

  const { data: deposits = [], isLoading, refetch } = useQuery({
    queryKey: ["salesman-deposits", user?.id],
    enabled: !!user,
    refetchOnWindowFocus: true,
    queryFn: async (): Promise<Deposit[]> => {
      const { data } = await supabase.from("salesman_cash_deposits")
        .select("id, deposit_date, amount, method, reference_number, notes, status, admin_notes, attachment_url, attachment_mime, created_at")
        .eq("salesman_id", user!.id)
        .order("deposit_date", { ascending: false }).limit(500);
      return (data ?? []) as any;
    },
  });

  // Live wallet feed — cash sales, cash collections, cash expenses.
  const { data: wallet = { cashSales: [], cashCollections: [], cashExpenses: [] } } = useQuery({
    queryKey: ["salesman-wallet-feed", user?.id],
    enabled: !!user,
    refetchOnWindowFocus: true,
    refetchInterval: 20000,
    queryFn: async () => {
      const [salesRes, colRes, expRes] = await Promise.all([
        supabase.from("salesman_sales")
          .select("id, paid_amount, total, payment_method, txn_date, created_at, is_deleted")
          .eq("salesman_id", user!.id).eq("is_deleted", false),
        supabase.from("salesman_payments")
          .select("id, amount, method, created_at")
          .eq("salesman_id", user!.id),
        supabase.from("salesman_expenses")
          .select("id, amount, status, expense_date, created_at")
          .eq("salesman_id", user!.id),
      ]);
      return {
        cashSales: (salesRes.data ?? []).filter((r: any) => (r.payment_method ?? "cash") === "cash"),
        cashCollections: (colRes.data ?? []).filter((r: any) => (r.method ?? "cash") === "cash"),
        cashExpenses: (expRes.data ?? []).filter((r: any) => r.status !== "rejected"),
      };
    },
  });

  // Realtime — refetch on any relevant change.
  useEffect(() => {
    if (!user?.id) return;
    const ch = supabase
      .channel(`wallet-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_sales", filter: `salesman_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-wallet-feed", user.id] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_payments", filter: `salesman_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-wallet-feed", user.id] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_expenses", filter: `salesman_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-wallet-feed", user.id] }))
      .on("postgres_changes", { event: "*", schema: "public", table: "salesman_cash_deposits", filter: `salesman_id=eq.${user.id}` },
        () => qc.invalidateQueries({ queryKey: ["salesman-deposits", user.id] }))
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [user?.id, qc]);

  const cashInHand = useMemo(() => {
    const salesTotal = wallet.cashSales.reduce((s: number, r: any) => s + Number(r.paid_amount ?? r.total ?? 0), 0);
    const colTotal = wallet.cashCollections.reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);
    const expTotal = wallet.cashExpenses.reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);
    const depTotal = deposits
      .filter((r) => r.status !== "rejected")
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    return salesTotal + colTotal - depTotal - expTotal;
  }, [wallet, deposits]);

  const stats = useMemo(() => {
    const today = todayISO();
    const monthStart = today.slice(0, 8) + "01";
    let t = 0, m = 0, pending = 0, approved = 0;
    for (const r of deposits) {
      const amt = Number(r.amount || 0);
      if (r.deposit_date >= today) t += amt;
      if (r.deposit_date >= monthStart) m += amt;
      if (r.status === "pending") pending += amt;
      if (r.status === "approved") approved += amt;
    }
    const todaySales = wallet.cashSales
      .filter((r: any) => (r.txn_date ?? r.created_at?.slice(0, 10)) >= today)
      .reduce((s: number, r: any) => s + Number(r.paid_amount ?? r.total ?? 0), 0);
    const todayCol = wallet.cashCollections
      .filter((r: any) => (r.created_at ?? "").slice(0, 10) >= today)
      .reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);
    const todayExp = wallet.cashExpenses
      .filter((r: any) => (r.expense_date ?? r.created_at?.slice(0, 10)) >= today)
      .reduce((s: number, r: any) => s + Number(r.amount ?? 0), 0);
    return { today: t, month: m, pending, approved, todaySales, todayCol, todayExp };
  }, [deposits, wallet]);

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">
      <div className="flex justify-end">
        <Button size="sm" className="gap-1.5 rounded-full" onClick={() => setOpen(true)}>
          <Plus className="h-4 w-4" /> New
        </Button>
      </div>

      <Card className="overflow-hidden border-border/60 bg-gradient-to-br from-emerald-500/15 to-emerald-500/0 p-4">
        <p className="text-[11px] uppercase tracking-wider text-emerald-700 dark:text-emerald-300">Cash in hand</p>
        <p className={`mt-1 text-3xl font-bold ${cashInHand < 0 ? "text-rose-600" : "text-emerald-600"}`}>{SAR_WHOLE(cashInHand)}</p>
        <p className="text-[11px] text-muted-foreground">Live: cash sales + collections − deposits − cash expenses</p>
      </Card>

      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Cash sales today" value={SAR_WHOLE(stats.todaySales)} tone="emerald" />
        <StatCard label="Collections today" value={SAR_WHOLE(stats.todayCol)} tone="sky" />
        <StatCard label="Expenses today" value={SAR_WHOLE(stats.todayExp)} tone="amber" />
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="Deposit today" value={SAR_WHOLE(stats.today)} tone="sky" />
        <StatCard label="This month" value={SAR_WHOLE(stats.month)} tone="violet" />
        <StatCard label="Pending" value={SAR_WHOLE(stats.pending)} tone="amber" />
        <StatCard label="Approved" value={SAR_WHOLE(stats.approved)} tone="emerald" />
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-16 animate-pulse bg-muted/40" />)}</div>
      ) : deposits.length === 0 ? (
        <Empty onNew={() => setOpen(true)} />
      ) : (
        <div className="space-y-2">
          {deposits.map((r) => {
            const m = METHOD_META[r.method] ?? METHOD_META.cash;
            const Icon = m.Icon;
            return (
              <Card key={r.id} className="cursor-pointer border-border/60 p-3 active:scale-[0.99]" onClick={() => setDetailsFor(r)}>
                <div className="flex items-start gap-3">
                  <div className={`flex h-10 w-10 flex-none items-center justify-center rounded-xl ${m.cls}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold">{m.label}</p>
                        <p className="text-[11px] text-muted-foreground">{r.deposit_date}{r.reference_number ? ` · Ref ${r.reference_number}` : ""}</p>
                      </div>
                      <p className="font-bold">{SAR_WHOLE(r.amount)}</p>
                    </div>
                    <div className="mt-2 flex items-center gap-1.5">
                      {statusBadge(r.status)}
                      {r.attachment_url && (
                        <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700">
                          <Paperclip className="h-3 w-3" /> File
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <DepositDialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) refetch(); }} cashInHand={cashInHand} />

      <Sheet open={!!detailsFor} onOpenChange={(v) => !v && setDetailsFor(null)}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>Deposit details</SheetTitle></SheetHeader>
          {detailsFor && <DepositDetails row={detailsFor} />}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function AttachmentPreview({ storagePath, mime }: { storagePath: string; mime: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState(false);
  const isPdf = (mime ?? "").includes("pdf");
  useEffect(() => { let dead = false; (async () => { const u = await getSignedAttachmentUrl(storagePath); if (!dead) setUrl(u); })(); return () => { dead = true; }; }, [storagePath]);
  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
        {isPdf ? (
          <div className="flex h-56 flex-col items-center justify-center gap-2 text-muted-foreground">
            <FileText className="h-10 w-10" /><span className="text-xs">PDF document</span>
          </div>
        ) : url ? (
          <button type="button" onClick={() => setLightbox(true)} className="block w-full">
            <img src={url} alt="attachment" className="max-h-72 w-full object-contain" />
          </button>
        ) : <div className="h-56 animate-pulse bg-muted" />}
      </div>
      <div className="flex gap-2">
        {!isPdf && (
          <Button size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => setLightbox(true)} disabled={!url}>
            <Eye className="h-4 w-4" /> View · Zoom
          </Button>
        )}
        <a
          href={url ?? "#"} target="_blank" rel="noreferrer" download
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 py-2 text-sm hover:bg-muted ${!url ? "pointer-events-none opacity-50" : ""}`}
        >
          <Upload className="h-4 w-4 rotate-180" /> {isPdf ? "Open PDF" : "Download"}
        </a>
      </div>
      <AttachmentLightbox open={lightbox} url={url} onClose={() => setLightbox(false)} />
    </div>
  );
}

function DepositDetails({ row }: { row: Deposit }) {
  const m = METHOD_META[row.method] ?? METHOD_META.cash;
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-2xl border border-border bg-gradient-to-br from-sky-500/10 to-sky-500/0 p-4 text-center">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Amount</p>
        <p className="mt-1 text-3xl font-bold text-sky-600">{SAR_WHOLE(row.amount)}</p>
        <div className="mt-2 flex items-center justify-center gap-2">
          <Badge variant="outline">{m.label}</Badge>
          {statusBadge(row.status)}
        </div>
      </div>
      <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
        <DRow k="Deposit date" v={row.deposit_date} />
        <DRow k="Submitted" v={new Date(row.created_at).toLocaleString()} />
        {row.reference_number && <DRow k="Reference #" v={row.reference_number} />}
        {row.notes && <DRow k="Notes" v={row.notes} />}
        {row.status === "rejected" && row.admin_notes && (
          <div className="mt-1 rounded-lg border border-rose-500/40 bg-rose-500/10 p-2 text-xs text-rose-700 dark:text-rose-300">
            <div className="mb-1 flex items-center gap-1 font-semibold"><AlertCircle className="h-3.5 w-3.5" /> Admin remarks</div>
            {row.admin_notes}
          </div>
        )}
        {row.status !== "rejected" && row.admin_notes && <DRow k="Admin notes" v={row.admin_notes} />}
      </div>
      {row.attachment_url ? (
        <div className="space-y-1">
          <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">Attachment</p>
          <AttachmentPreview storagePath={row.attachment_url} mime={row.attachment_mime} />
        </div>
      ) : (
        <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No attachment uploaded</div>
      )}
    </div>
  );
}

function DRow({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-muted-foreground">{k}</span>
      <span className="text-right text-sm font-medium">{v}</span>
    </div>
  );
}

function StatCard({ label, value, tone }: { label: string; value: string; tone: "emerald" | "sky" | "violet" | "amber" }) {
  const cls =
    tone === "emerald" ? "from-emerald-500/10 to-emerald-500/0 text-emerald-600" :
    tone === "sky" ? "from-sky-500/10 to-sky-500/0 text-sky-600" :
    tone === "amber" ? "from-amber-500/10 to-amber-500/0 text-amber-600" :
    "from-violet-500/10 to-violet-500/0 text-violet-600";
  return (
    <Card className={`overflow-hidden border-border/60 bg-gradient-to-br ${cls} p-2.5`}>
      <p className="text-[10px] font-medium uppercase tracking-wide opacity-80">{label}</p>
      <p className="mt-0.5 truncate text-base font-bold text-foreground">{value}</p>
    </Card>
  );
}

function Empty({ onNew }: { onNew: () => void }) {
  return (
    <Card className="border-dashed border-border/60 p-10 text-center">
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-sky-500/10">
        <Landmark className="h-7 w-7 text-sky-600" />
      </div>
      <h3 className="mt-3 text-sm font-semibold">No deposits yet</h3>
      <p className="mt-1 text-xs text-muted-foreground">Hand over collected cash and keep a clean daily trail.</p>
      <Button size="sm" className="mt-4 gap-1.5" onClick={onNew}><Plus className="h-4 w-4" /> New deposit</Button>
    </Card>
  );
}

export function DepositDialog({ open, onOpenChange, cashInHand }: { open: boolean; onOpenChange: (v: boolean) => void; cashInHand: number }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("cash");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [confirmExceeds, setConfirmExceeds] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setDate(todayISO()); setAmount(""); setMethod("cash");
      setReference(""); setNotes(""); setFile(null); setPreviewUrl(null);
    }
  }, [open]);

  const amt = Number(amount) || 0;
  const exceeds = amt > cashInHand;

  const onPick = (f: File | null) => {
    if (!f) return;
    if (!(f.type.startsWith("image/") || f.type === "application/pdf")) { toast.error("Only image or PDF"); return; }
    if (f.size > 10 * 1024 * 1024) { toast.error("Max 10MB"); return; }
    setFile(f);
    setPreviewUrl(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  };

  const save = useMutation({
    mutationFn: async () => {
      if (!amt || amt <= 0) throw new Error("Enter amount");
      let storagePath: string | null = null;
      let mime: string | null = null;
      if (file) {
        setUploading(true);
        const ext = (file.name.split(".").pop() || "bin").toLowerCase();
        const path = `salesman-deposits/${user!.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type, upsert: false });
        setUploading(false);
        if (up.error) throw up.error;
        storagePath = path; mime = file.type;
      }
      const { error } = await supabase.from("salesman_cash_deposits").insert({
        salesman_id: user!.id, deposit_date: date, amount: amt, method,
        reference_number: reference.trim() || null, notes: notes.trim() || null,
        attachment_url: storagePath, attachment_mime: mime,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Deposit submitted");
      qc.invalidateQueries({ queryKey: ["salesman-deposits", user?.id] });
      qc.invalidateQueries({ queryKey: ["salesman-wallet-feed", user?.id] });
      setConfirmExceeds(false);
      onOpenChange(false);
    },
    onError: (e: any) => { setUploading(false); toast.error(e?.message ?? "Failed"); },
  });

  const submit = () => {
    if (!amt || amt <= 0) { toast.error("Enter amount"); return; }
    if (method === "cash" && exceeds) { setConfirmExceeds(true); return; }
    save.mutate();
  };

  const isPdf = file?.type === "application/pdf";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>New deposit</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="rounded-xl border border-border bg-muted/30 px-3 py-2 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">Cash in hand</span><span className="font-bold">{SAR_WHOLE(cashInHand)}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Date *</label>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} className="h-10" />
            </div>
            <div>
              <label className="text-[11px] font-medium text-muted-foreground">Amount *</label>
              <Input type="number" inputMode="decimal" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0.00" className="h-10 font-bold" />
            </div>
          </div>
          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Method *</label>
            <Select value={method} onValueChange={setMethod}>
              <SelectTrigger className="h-10"><SelectValue /></SelectTrigger>
              <SelectContent>
                {Object.entries(METHOD_META).map(([k, v]) => <SelectItem key={k} value={k}>{v.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Input placeholder="Reference number (optional)" value={reference} onChange={(e) => setReference(e.target.value)} />
          <Textarea placeholder="Notes (optional)" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />

          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Attachment (optional — slip / screenshot)</label>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden
              onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden
              onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
            {file ? (
              <div className="mt-1 overflow-hidden rounded-xl border border-border bg-muted/30">
                {isPdf || !previewUrl ? (
                  <div className="flex h-28 items-center justify-center gap-2 text-muted-foreground">
                    <FileText className="h-7 w-7" /><span className="text-xs">{file.name}</span>
                  </div>
                ) : (
                  <img src={previewUrl} alt="preview" className="max-h-40 w-full object-contain" />
                )}
                <div className="flex gap-2 border-t border-border/60 p-2">
                  <Button type="button" size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => fileRef.current?.click()}>
                    <Upload className="h-4 w-4" /> Replace
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-rose-600" onClick={() => { setFile(null); setPreviewUrl(null); }}>
                    <X className="h-4 w-4" /> Remove
                  </Button>
                </div>
              </div>
            ) : (
              <div className="mt-1 grid grid-cols-2 gap-2">
                <Button type="button" variant="outline" className="h-11 gap-1.5" onClick={() => camRef.current?.click()}>
                  <Camera className="h-4 w-4" /> Camera
                </Button>
                <Button type="button" variant="outline" className="h-11 gap-1.5" onClick={() => fileRef.current?.click()}>
                  <Upload className="h-4 w-4" /> File / PDF
                </Button>
              </div>
            )}
          </div>

          {exceeds && method === "cash" && (
            <div className="flex items-start gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-xs text-amber-700 dark:text-amber-300">
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>Deposit amount is greater than your current cash in hand ({SAR_WHOLE(cashInHand)}). Please verify before submitting.</span>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending || uploading || !amt} onClick={submit}>
            {uploading ? "Uploading…" : "Submit deposit"}
          </Button>
        </DialogFooter>
      </DialogContent>

      <AlertDialog open={confirmExceeds} onOpenChange={setConfirmExceeds}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Deposit exceeds cash in hand</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between"><span className="text-muted-foreground">Deposit amount</span><span className="font-bold">{SAR_WHOLE(amt)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Current cash in hand</span><span className="font-bold">{SAR_WHOLE(cashInHand)}</span></div>
                <p className="pt-1 text-xs text-muted-foreground">Do you want to continue?</p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setConfirmExceeds(false); save.mutate(); }}>Continue deposit</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
