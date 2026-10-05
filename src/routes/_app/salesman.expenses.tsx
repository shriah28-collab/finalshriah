import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus, Pencil, Trash2, CheckCircle2, XCircle, Clock, Receipt,
  Paperclip, Upload, Camera, FileText, Eye, AlertCircle, X,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { SAR_WHOLE } from "@/lib/format";
import { getSignedAttachmentUrl } from "@/lib/attachment-url";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { toast } from "sonner";

export const Route = createFileRoute("/_app/salesman/expenses")({
  component: SalesmanExpenses,
});

type Category = { id: string; key: string; label: string; sort_order: number; active: boolean };
type Expense = {
  id: string; expense_date: string; category: string; amount: number;
  description: string | null; status: string; admin_notes: string | null;
  attachment_url: string | null; attachment_mime: string | null; created_at: string;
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

function SalesmanExpenses() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [details, setDetails] = useState<Expense | null>(null);

  const { data: categories = [] } = useQuery({
    queryKey: ["salesman-expense-categories"],
    queryFn: async (): Promise<Category[]> => {
      const { data } = await supabase.from("salesman_expense_categories" as any)
        .select("id, key, label, sort_order, active")
        .eq("active", true).order("sort_order").order("label");
      return (data ?? []) as any;
    },
  });
  const catMap = useMemo(() => Object.fromEntries(categories.map((c) => [c.key, c.label])), [categories]);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["salesman-expenses", user?.id],
    enabled: !!user,
    queryFn: async (): Promise<Expense[]> => {
      const { data } = await supabase.from("salesman_expenses")
        .select("id, expense_date, category, amount, description, status, admin_notes, attachment_url, attachment_mime, created_at")
        .eq("salesman_id", user!.id)
        .order("expense_date", { ascending: false }).limit(500);
      return (data ?? []) as any;
    },
  });

  const stats = useMemo(() => {
    const today = todayISO();
    const monthStart = today.slice(0, 8) + "01";
    let t = 0, m = 0, pending = 0, approved = 0;
    for (const r of rows) {
      const amt = Number(r.amount || 0);
      if (r.expense_date >= today) t += amt;
      if (r.expense_date >= monthStart) m += amt;
      if (r.status === "pending") pending += amt;
      if (r.status === "approved") approved += amt;
    }
    return { today: t, month: m, pending, approved };
  }, [rows]);

  const del = useMutation({
    mutationFn: async (r: Expense) => {
      if (r.attachment_url) { try { await supabase.storage.from("attachments").remove([r.attachment_url]); } catch {} }
      const { error } = await supabase.from("salesman_expenses").delete().eq("id", r.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Expense deleted"); qc.invalidateQueries({ queryKey: ["salesman-expenses", user?.id] }); },
    onError: (e: any) => toast.error(e?.message ?? "Failed"),
  });

  return (
    <div className="mx-auto max-w-3xl space-y-4 px-4 py-4 pb-24">
      <div className="flex justify-end">
        <Button size="sm" className="gap-1.5 rounded-full" onClick={() => { setEditing(null); setOpen(true); }}>
          <Plus className="h-4 w-4" /> New
        </Button>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <StatCard label="Today" value={SAR_WHOLE(stats.today)} tone="amber" />
        <StatCard label="This month" value={SAR_WHOLE(stats.month)} tone="sky" />
        <StatCard label="Pending" value={SAR_WHOLE(stats.pending)} tone="amber" />
        <StatCard label="Approved" value={SAR_WHOLE(stats.approved)} tone="emerald" />
      </div>

      {isLoading ? (
        <div className="space-y-2">{Array.from({ length: 4 }).map((_, i) => <Card key={i} className="h-16 animate-pulse bg-muted/40" />)}</div>
      ) : rows.length === 0 ? (
        <Empty onNew={() => { setEditing(null); setOpen(true); }} />
      ) : (
        <div className="space-y-2">
          {rows.map((r) => (
            <Card key={r.id} className="cursor-pointer border-border/60 p-3 active:scale-[0.99]" onClick={() => setDetails(r)}>
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-amber-500/10 text-amber-600">
                  <Receipt className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">{catMap[r.category] ?? r.category}</p>
                      <p className="text-[11px] text-muted-foreground">{r.expense_date}</p>
                    </div>
                    <p className="font-bold">{SAR_WHOLE(r.amount)}</p>
                  </div>
                  {r.description && <p className="mt-1 truncate text-[11px] text-muted-foreground">{r.description}</p>}
                  {r.admin_notes && <p className="mt-1 truncate text-[11px] italic text-muted-foreground">Admin: {r.admin_notes}</p>}
                  <div className="mt-2 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      {statusBadge(r.status)}
                      {r.attachment_url && (
                        <Badge variant="outline" className="gap-1 border-emerald-500/40 bg-emerald-500/10 text-emerald-700">
                          <Paperclip className="h-3 w-3" /> File
                        </Badge>
                      )}
                    </div>
                    {r.status === "pending" && (
                      <div className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs" onClick={() => { setEditing(r); setOpen(true); }}>
                          <Pencil className="h-3 w-3" /> Edit
                        </Button>
                        <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs text-rose-600" onClick={() => del.mutate(r)}>
                          <Trash2 className="h-3 w-3" /> Delete
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}

      <ExpenseDialog
        open={open}
        onOpenChange={(v) => { setOpen(v); if (!v) setEditing(null); }}
        editing={editing}
        categories={categories}
      />

      <Sheet open={!!details} onOpenChange={(v) => !v && setDetails(null)}>
        <SheetContent side="bottom" className="max-h-[92vh] overflow-y-auto rounded-t-2xl">
          <SheetHeader><SheetTitle>Expense details</SheetTitle></SheetHeader>
          {details && <ExpenseDetails row={details} categoryLabel={catMap[details.category] ?? details.category} />}
        </SheetContent>
      </Sheet>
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
      <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10">
        <Receipt className="h-7 w-7 text-amber-600" />
      </div>
      <h3 className="mt-3 text-sm font-semibold">No expenses yet</h3>
      <p className="mt-1 text-xs text-muted-foreground">Log fuel, food and route costs — admin approves each entry.</p>
      <Button size="sm" className="mt-4 gap-1.5" onClick={onNew}><Plus className="h-4 w-4" /> New expense</Button>
    </Card>
  );
}

function AttachmentPreview({
  storagePath, mime,
}: { storagePath: string; mime: string | null }) {
  const [url, setUrl] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState(false);
  const isPdf = (mime ?? "").includes("pdf");
  useEffect(() => { let dead = false; (async () => { const u = await getSignedAttachmentUrl(storagePath); if (!dead) setUrl(u); })(); return () => { dead = true; }; }, [storagePath]);

  return (
    <div className="space-y-2">
      <div className="overflow-hidden rounded-xl border border-border bg-muted/40">
        {isPdf ? (
          <div className="flex h-56 flex-col items-center justify-center gap-2 text-muted-foreground">
            <FileText className="h-10 w-10" />
            <span className="text-xs">PDF document</span>
          </div>
        ) : url ? (
          <button type="button" onClick={() => setLightbox(true)} className="block w-full">
            <img src={url} alt="attachment" className="max-h-72 w-full object-contain" />
          </button>
        ) : (
          <div className="h-56 animate-pulse bg-muted" />
        )}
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

function ExpenseDetails({ row, categoryLabel }: { row: Expense; categoryLabel: string }) {
  return (
    <div className="mt-4 space-y-3">
      <div className="rounded-2xl border border-border bg-gradient-to-br from-amber-500/10 to-amber-500/0 p-4 text-center">
        <p className="text-[11px] uppercase tracking-wider text-muted-foreground">Amount</p>
        <p className="mt-1 text-3xl font-bold text-amber-600">{SAR_WHOLE(row.amount)}</p>
        <div className="mt-2 flex items-center justify-center gap-2">
          <Badge variant="outline">{categoryLabel}</Badge>
          {statusBadge(row.status)}
        </div>
      </div>
      <div className="space-y-2 rounded-xl border border-border p-3 text-sm">
        <DRow k="Expense date" v={row.expense_date} />
        <DRow k="Submitted" v={new Date(row.created_at).toLocaleString()} />
        {row.description && <DRow k="Description" v={row.description} />}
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
        <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">No attachment</div>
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

function ExpenseDialog({
  open, onOpenChange, editing, categories,
}: { open: boolean; onOpenChange: (v: boolean) => void; editing: Expense | null; categories: Category[] }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [date, setDate] = useState(todayISO());
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [existingPath, setExistingPath] = useState<string | null>(null);
  const [existingMime, setExistingMime] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const camRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDate(editing?.expense_date ?? todayISO());
    setCategory(editing?.category ?? categories[0]?.key ?? "");
    setAmount(editing ? String(editing.amount) : "");
    setDescription(editing?.description ?? "");
    setFile(null);
    setPreviewUrl(null);
    setExistingPath(editing?.attachment_url ?? null);
    setExistingMime(editing?.attachment_mime ?? null);
  }, [open, editing, categories]);

  useEffect(() => {
    if (!existingPath) return;
    let dead = false;
    (async () => { const u = await getSignedAttachmentUrl(existingPath); if (!dead) setPreviewUrl(u); })();
    return () => { dead = true; };
  }, [existingPath]);

  const onPick = (f: File | null) => {
    if (!f) return;
    if (!(f.type.startsWith("image/") || f.type === "application/pdf")) {
      toast.error("Only image or PDF files allowed");
      return;
    }
    if (f.size > 10 * 1024 * 1024) { toast.error("Max 10MB"); return; }
    setFile(f);
    setExistingPath(null);
    setPreviewUrl(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
    setExistingMime(f.type);
  };

  const save = useMutation({
    mutationFn: async () => {
      const amt = Number(amount);
      if (!amt || amt <= 0) throw new Error("Amount must be greater than 0");
      if (!category) throw new Error("Select a category");
      if (!file && !existingPath) throw new Error("Attachment is required");

      let storagePath = existingPath;
      let mime = existingMime;
      if (file) {
        setUploading(true);
        const ext = (file.name.split(".").pop() || "bin").toLowerCase();
        const path = `salesman-expenses/${user!.id}/${crypto.randomUUID()}.${ext}`;
        const up = await supabase.storage.from("attachments").upload(path, file, { contentType: file.type, upsert: false });
        setUploading(false);
        if (up.error) throw up.error;
        storagePath = path;
        mime = file.type;
      }

      const payload: any = {
        expense_date: date, category, amount: amt,
        description: description.trim() || null,
        attachment_url: storagePath, attachment_mime: mime,
      };
      if (editing) {
        const { error } = await supabase.from("salesman_expenses").update(payload).eq("id", editing.id);
        if (error) throw error;
        // Remove replaced attachment
        if (file && editing.attachment_url && editing.attachment_url !== storagePath) {
          try { await supabase.storage.from("attachments").remove([editing.attachment_url]); } catch {}
        }
      } else {
        const { error } = await supabase.from("salesman_expenses").insert({ ...payload, salesman_id: user!.id });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(editing ? "Expense updated" : "Expense submitted");
      qc.invalidateQueries({ queryKey: ["salesman-expenses", user?.id] });
      onOpenChange(false);
    },
    onError: (e: any) => { setUploading(false); toast.error(e?.message ?? "Failed"); },
  });

  const isPdf = (existingMime ?? "").includes("pdf");
  const hasAttachment = !!(file || existingPath);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92vh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle>{editing ? "Edit expense" : "New expense"}</DialogTitle></DialogHeader>
        <div className="space-y-3">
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
            <label className="text-[11px] font-medium text-muted-foreground">Category *</label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-10"><SelectValue placeholder="Select category" /></SelectTrigger>
              <SelectContent>
                {categories.map((c) => <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Textarea placeholder="Description (optional)" rows={2} value={description} onChange={(e) => setDescription(e.target.value)} />

          <div>
            <label className="text-[11px] font-medium text-muted-foreground">Attachment * (image or PDF)</label>
            <input ref={fileRef} type="file" accept="image/*,application/pdf" hidden
              onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
            <input ref={camRef} type="file" accept="image/*" capture="environment" hidden
              onChange={(e) => { onPick(e.target.files?.[0] ?? null); e.currentTarget.value = ""; }} />
            {hasAttachment ? (
              <div className="mt-1 overflow-hidden rounded-xl border border-border bg-muted/30">
                {isPdf || !previewUrl ? (
                  <div className="flex h-32 items-center justify-center gap-2 text-muted-foreground">
                    <FileText className="h-8 w-8" /> <span className="text-xs">{file?.name ?? "PDF attached"}</span>
                  </div>
                ) : (
                  <img src={previewUrl} alt="preview" className="max-h-48 w-full object-contain" />
                )}
                <div className="flex gap-2 border-t border-border/60 p-2">
                  <Button type="button" size="sm" variant="outline" className="flex-1 gap-1.5" onClick={() => fileRef.current?.click()}>
                    <Upload className="h-4 w-4" /> Replace
                  </Button>
                  <Button type="button" size="sm" variant="ghost" className="gap-1.5 text-rose-600" onClick={() => { setFile(null); setPreviewUrl(null); setExistingPath(null); setExistingMime(null); }}>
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
            {!hasAttachment && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-amber-600"><AlertCircle className="h-3 w-3" /> Attachment required to submit</p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button disabled={save.isPending || uploading || !hasAttachment} onClick={() => save.mutate()}>
            {uploading ? "Uploading…" : editing ? "Save changes" : "Submit"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
