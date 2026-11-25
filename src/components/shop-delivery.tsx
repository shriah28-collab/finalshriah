import { useState } from "react";
import { SwipeClosePanel } from "@/components/swipe-close-panel";
import { useEnteredBy } from "@/hooks/use-entered-by";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike, Plus, X, Pencil, Trash2, Share2, Maximize2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { useSignedAttachmentUrl } from "@/lib/attachment-url";
import { shareToWhatsApp } from "@/lib/whatsapp-share";
import { SAR } from "@/lib/format";
import { SARAmount } from "@/components/sar-amount";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

/**
 * Delivery log — completely separate from sales / cash / purchases / expenses.
 * Nothing here is read by any total, dashboard or report.
 */
export type DeliveryMan = { id: string; shop_id: string; name: string; active: boolean };
export type DeliveryLine = { man_id: string; name: string; count: number };
export type DeliveryRow = {
  id: string; shop_id: string; entry_date: string; lines: DeliveryLine[];
  total_count: number; total_amount: number; created_by: string; created_at: string;
  notes?: string | null; attachment_url?: string | null;
};

export function useDeliveryMen(shopId: string | null | undefined) {
  return useQuery<DeliveryMan[]>({
    queryKey: ["shop_delivery_men", shopId ?? "none"],
    enabled: !!shopId,
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("shop_delivery_men")
        .select("id,shop_id,name,active").eq("shop_id", shopId).eq("active", true).order("name");
      if (error) throw error;
      return (data ?? []) as DeliveryMan[];
    },
  });
}

export function useDeliveries() {
  return useQuery<DeliveryRow[]>({
    queryKey: ["shop_deliveries"],
    queryFn: async () => {
      const { data, error } = await (supabase as any).from("shop_deliveries")
        .select("*").order("entry_date", { ascending: false }).order("created_at", { ascending: false }).limit(500);
      if (error) throw error;
      return ((data ?? []) as any[]).map((r) => ({ ...r, total_amount: Number(r.total_amount) || 0 }));
    },
  });
}

const digits = (s: string) => s.replace(/[^0-9]/g, "");

/** Form body shown when the "Delivery" tab is selected in New Entry. */
export function DeliveryPanel({
  shopId, counts, setCounts, amount, setAmount, legacyLines, isAdmin, onDelete,
  notes, setNotes, file, setFile, attachmentUrl,
}: {
  shopId: string;
  counts: Record<string, string>;
  setCounts: (v: Record<string, string>) => void;
  amount: string;
  setAmount: (v: string) => void;
  legacyLines: DeliveryLine[];
  isAdmin: boolean;
  onDelete?: () => void;
  notes: string; setNotes: (v: string) => void;
  file: File | null; setFile: (f: File | null) => void;
  attachmentUrl: string | null;
}) {
  const { data: men = [], isLoading } = useDeliveryMen(shopId);
  const known = new Set(men.map((m) => m.id));
  const rows = [
    ...men.map((m) => ({ id: m.id, name: m.name })),
    ...legacyLines.filter((l) => !known.has(l.man_id)).map((l) => ({ id: l.man_id, name: l.name })),
  ];
  const total = rows.reduce((s, r) => s + (Number(counts[r.id]) || 0), 0);

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">Delivery By</p>
        {rows.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
            {isLoading ? "Loading…" : "No delivery men for this shop. Admin can add them in Shop Management."}
          </p>
        ) : (
          <div className="mt-2 space-y-2">
            {rows.map((r) => (
              <div key={r.id} className="flex items-center gap-3 rounded-2xl border border-border bg-background px-3 py-2.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/15 text-base font-extrabold text-primary">
                  {r.name.trim().charAt(0).toUpperCase()}
                </span>
                <span className="min-w-0 flex-1 truncate text-base font-semibold">{r.name}</span>
                <Input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  placeholder="0"
                  value={counts[r.id] ?? ""}
                  onChange={(e) => setCounts({ ...counts, [r.id]: digits(e.target.value) })}
                  className="h-14 w-32 text-center font-display text-3xl font-extrabold tabular-nums"
                />
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
        <span className="text-[11px] font-bold uppercase tracking-wider text-primary/80">Total Delivery</span>
        <span className="font-display text-2xl font-extrabold tabular-nums">{total}</span>
      </div>

      <div>
        <Label className="text-xs">Total Amount</Label>
        <div className="relative mt-1">
          <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground">SAR</span>
          <Input
            type="number" inputMode="decimal" step="0.01" placeholder="0.00"
            value={amount} onChange={(e) => setAmount(e.target.value)}
            className="h-12 pl-12 font-display text-xl font-bold tabular-nums tracking-tight"
          />
        </div>
      </div>

      <div>
        <Label className="text-xs">Notes</Label>
        <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="mt-1" />
      </div>

      <div>
        <Label className="text-xs">Attachment (image / PDF)</Label>
        <Input type="file" accept="image/*,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1" />
        {attachmentUrl && !file && (
          <p className="mt-1 truncate text-xs text-muted-foreground">Current: {attachmentUrl.split("/").pop()}</p>
        )}
      </div>

      {onDelete && isAdmin && (
        <button type="button" onClick={onDelete} className="w-full rounded-xl border border-destructive/40 py-2 text-sm font-semibold text-destructive hover:bg-destructive/10">
          Delete this delivery entry
        </button>
      )}
    </div>
  );
}

/** Solid colour per shop (stable: by sorted shop id) so every shop is easy to tell apart in lists. */
export const SHOP_TONES = [
  "border-transparent bg-fuchsia-600 text-white",
  "border-transparent bg-cyan-600 text-white",
  "border-transparent bg-lime-600 text-white",
  "border-transparent bg-violet-600 text-white",
  "border-transparent bg-yellow-500 text-black",
  "border-transparent bg-teal-700 text-white",
  "border-transparent bg-pink-600 text-white",
  "border-transparent bg-slate-600 text-white",
];
export function buildShopTones(shops: { id: string }[]): Map<string, string> {
  const ids = [...new Set(shops.map((s) => s.id))].sort();
  return new Map(ids.map((id, i) => [id, SHOP_TONES[i % SHOP_TONES.length]]));
}

/** Deliveries matching the shop + date filters of Recent Entries. */
export function useFilteredDeliveries(shopFilter: string, from: string, to: string): DeliveryRow[] {
  const { data = [] } = useDeliveries();
  return data.filter((r) =>
    (shopFilter === "all" || r.shop_id === shopFilter) && (!from || r.entry_date >= from) && (!to || r.entry_date <= to));
}

/** One Delivery row (same look as other entry rows, tagged DELIVERY, never counted in totals). */
export function DeliveryListItem({ row: r, shopName, shopTone, onOpen }: { row: DeliveryRow; shopName: string; shopTone?: string; onOpen: (row: DeliveryRow) => void }) {
  return (
    <li onClick={() => onOpen(r)} className="flex cursor-pointer items-center gap-3 border-l-2 border-dashed border-primary/60 bg-primary/[0.03] px-4 py-3 hover:bg-muted/40">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary"><Bike className="h-4 w-4" /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-nowrap items-center gap-1 overflow-hidden">
          <span className={cn("inline-flex h-[18px] max-w-[90px] shrink items-center truncate rounded-md border px-1.5 text-[10px] font-semibold", shopTone ?? "border-border bg-background")}>{shopName}</span>
          <span className="inline-flex h-[18px] shrink-0 items-center rounded-md border border-primary/30 bg-primary/15 px-1.5 text-[9.5px] font-bold uppercase text-primary">Delivery</span>
        </div>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{r.entry_date}</p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-display text-base font-bold tabular-nums"><span className="mr-1 text-[10px] font-medium text-muted-foreground">SAR</span>{r.total_amount.toFixed(2)}</p>
        <p className="text-[11px] font-semibold text-primary">{r.total_count} deliveries</p>
      </div>
    </li>
  );
}

/** Delivery-only list (Delivery filter). */
export function DeliveryRows({
  shopFilter, from, to, shopNames, shopTones, onOpen,
}: {
  shopFilter: string; from: string; to: string; shopNames: Map<string, string>; shopTones?: Map<string, string>;
  onOpen: (row: DeliveryRow) => void;
}) {
  const rows = useFilteredDeliveries(shopFilter, from, to);
  if (rows.length === 0) return null;
  return (
    <ul className="divide-y divide-border border-b border-border">
      {rows.map((r) => <DeliveryListItem key={r.id} row={r} shopName={shopNames.get(r.shop_id) ?? "—"} shopTone={shopTones?.get(r.shop_id)} onOpen={onOpen} />)}
    </ul>
  );
}

/** Admin-only: choose who the delivery men of a shop are. */
export function DeliveryMenManager({ shopId }: { shopId: string }) {
  const qc = useQueryClient();
  const { data: men = [] } = useDeliveryMen(shopId);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = () => qc.invalidateQueries({ queryKey: ["shop_delivery_men"] });

  const add = async () => {
    const n = name.trim();
    if (!n) return;
    setBusy(true);
    const { error } = await (supabase as any).from("shop_delivery_men").insert({ shop_id: shopId, name: n });
    setBusy(false);
    if (error) return toast.error(error.message.includes("duplicate") ? "This name is already added" : error.message);
    setName(""); refresh();
  };
  const remove = async (id: string) => {
    const { error } = await (supabase as any).from("shop_delivery_men").update({ active: false }).eq("id", id);
    if (error) return toast.error(error.message);
    refresh();
  };

  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 p-3">
      <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
        <Bike className="h-3.5 w-3.5" /> Delivery Men
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {men.length === 0 && <span className="text-xs text-muted-foreground">No delivery men yet</span>}
        {men.map((m) => (
          <span key={m.id} className="inline-flex items-center gap-1 rounded-full bg-primary/15 px-3 py-1.5 text-sm font-semibold text-primary">
            {m.name}
            <button type="button" aria-label={`Remove ${m.name}`} onClick={() => remove(m.id)} className="rounded-full p-0.5 hover:bg-primary/20"><X className="h-3.5 w-3.5" /></button>
          </span>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Delivery man name" className="h-10"
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void add(); } }} />
        <Button type="button" onClick={add} disabled={busy || !name.trim()} className={cn("h-10 gap-1")}><Plus className="h-4 w-4" /> Add</Button>
      </div>
    </div>
  );
}

function DRow({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5 last:border-0 last:pb-0">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">{k}</span>
      <span className="text-right">{v}</span>
    </div>
  );
}

/** Same look/buttons as other shop entries: Edit, Delete, Share as Image. */
export function DeliveryDetail({
  row, shopName, onClose, onEdit, onDelete, canEdit, canDelete,
}: {
  row: DeliveryRow | null; shopName: string; onClose: () => void;
  onEdit: (r: DeliveryRow) => void; onDelete: (r: DeliveryRow) => void;
  canEdit: boolean; canDelete: boolean;
}) {
  const [full, setFull] = useState(false);
  const enteredBy = useEnteredBy(row?.created_by);
  const url = useSignedAttachmentUrl(row?.attachment_url ?? null);
  if (!row) return null;
  const isImg = url ? /\.(png|jpe?g|webp|gif|svg)($|\?)/i.test(url) : false;
  const isPdf = url ? /\.pdf($|\?)/i.test(url) : false;
  const share = () => {
    const dateStr = new Date(row.entry_date).toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
    void shareToWhatsApp({
      title: "ShRiAh Group",
      subtitle: `${shopName} • Accountant: AhsAN`,
      subtitleSecondary: "Delivery Entry",
      amount: SAR(row.total_amount),
      amountLabel: "Delivery Amount",
      date: dateStr,
      badge: "Delivery Entry",
      accentColor: "#6366f1",
      rows: [
        { label: "Date", value: row.entry_date },
        ...(row.lines ?? []).map((l) => ({ label: l.name, value: `${l.count} deliveries` })),
        { label: "Total Delivery", value: String(row.total_count) },
        ...(row.attachment_url ? [{ label: "Attachment", value: "Yes" }] : []),
      ],
      notes: row.notes ?? null,
      brand: "Accountant: AhsAN",
      footerNote: "Delivery Entry By ShRiAh Group",
      caption: "Delivery Entry By ShRiAh Group",
    });
  };
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="entry-popup max-h-[90dvh] gap-2 overflow-y-auto p-4 pt-5 sm:max-w-md">
        <DialogHeader><DialogTitle>Delivery entry</DialogTitle></DialogHeader>
        <div className="space-y-1.5 text-sm">
          <DRow k="Date" v={row.entry_date} />
          <DRow k="Shop" v={shopName} />
          <DRow k="Entered by" v={enteredBy ?? "—"} />
          {(row.lines ?? []).map((l) => <DRow key={l.man_id} k={l.name} v={<b className="tabular-nums">{l.count}</b>} />)}
          <DRow k="Total Delivery" v={<b className="tabular-nums">{row.total_count}</b>} />
          <DRow k="Total Amount" v={<SARAmount value={row.total_amount} size="sm" />} />
          {row.notes && <DRow k="Notes" v={row.notes} />}
          {url && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Attachment</span>
                <button onClick={() => setFull(true)} className="text-xs text-primary hover:underline"><Maximize2 className="mr-1 inline h-3 w-3" /> Fullscreen</button>
              </div>
              {isImg ? <img loading="lazy" src={url} alt="" className="max-h-64 w-full rounded-md object-contain" />
                : isPdf ? <iframe src={url} className="h-64 w-full rounded-md border border-border" />
                : <a href={url} target="_blank" rel="noreferrer" className="text-sm text-primary hover:underline">Open attachment</a>}
            </div>
          )}
        </div>
        <DialogFooter className="flex-col gap-2 sm:flex-col sm:!justify-start sm:space-x-0">
          <div className="flex w-full items-stretch gap-2 [&>*]:min-w-0 [&>*]:flex-1 [&_button]:w-full">
            {canEdit && <Button variant="outline" size="sm" onClick={() => onEdit(row)}><Pencil className="mr-1 h-3.5 w-3.5" /> Edit</Button>}
            {canDelete && <Button variant="destructive" size="sm" onClick={() => onDelete(row)}><Trash2 className="mr-1 h-3.5 w-3.5" /> Delete</Button>}
          </div>
          <Button className="h-12 w-full text-base font-semibold" onClick={share}><Share2 className="mr-2 h-5 w-5" /> Share as Image</Button>
        </DialogFooter>
        {full && url && (
          <SwipeClosePanel onClose={() => setFull(false)} className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4">
            <button onClick={() => setFull(false)} className="absolute right-4 top-4 text-white"><X className="h-6 w-6" /></button>
            {isImg ? <img src={url} className="max-h-full max-w-full object-contain" alt="" /> : <iframe src={url} className="h-full w-full bg-white" />}
          </SwipeClosePanel>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Delivery filter view: who delivered how many (per delivery man) for the selected shop + period. */
export function DeliverySummary({
  shopFilter, from, to, periodLabel,
}: { shopFilter: string; from: string; to: string; periodLabel: string }) {
  const { data = [] } = useDeliveries();
  const rows = data.filter((r) =>
    (shopFilter === "all" || r.shop_id === shopFilter) && (!from || r.entry_date >= from) && (!to || r.entry_date <= to));
  const total = rows.reduce((s, r) => s + r.total_count, 0);
  const amount = rows.reduce((s, r) => s + r.total_amount, 0);
  const byMan = new Map<string, { name: string; count: number; days: Set<string> }>();
  for (const r of rows) for (const l of r.lines ?? []) {
    const k = l.name.trim().toLowerCase();
    const cur = byMan.get(k) ?? { name: l.name, count: 0, days: new Set<string>() };
    cur.count += l.count; cur.days.add(r.entry_date);
    byMan.set(k, cur);
  }
  const list = [...byMan.values()].sort((a, b) => b.count - a.count);
  const max = list[0]?.count || 1;
  return (
    <div className="border-b border-border/60 bg-gradient-to-r from-primary/8 via-primary/5 to-transparent px-4 py-3">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-primary/80">Total Delivery</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">{periodLabel} · {rows.length} {rows.length === 1 ? "entry" : "entries"}</p>
        </div>
        <div className="text-right">
          <p className="font-display text-3xl font-extrabold leading-none tabular-nums text-primary">{total}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">Amount <b className="tabular-nums text-foreground">SAR {amount.toFixed(2)}</b></p>
        </div>
      </div>

      {list.length > 0 && (
        <div className="mt-3 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Delivery man wise</p>
          {list.map((m, i) => {
            const pct = total ? Math.round((m.count / total) * 100) : 0;
            return (
              <div key={m.name} className="rounded-2xl border border-border bg-background px-3 py-2.5">
                <div className="flex items-center gap-3">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/15 text-sm font-extrabold text-primary">{m.name.trim().charAt(0).toUpperCase()}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{m.name}{i === 0 && list.length > 1 && <span className="ml-1.5 rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[9px] font-extrabold uppercase text-amber-600">Top</span>}</p>
                    <p className="text-[11px] text-muted-foreground">{m.days.size} {m.days.size === 1 ? "day" : "days"} · {pct}%</p>
                  </div>
                  <p className="font-display text-2xl font-extrabold tabular-nums">{m.count}</p>
                </div>
                <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(4, (m.count / max) * 100)}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
      {rows.length === 0 && <p className="mt-3 text-center text-sm text-muted-foreground">No deliveries for this period.</p>}
    </div>
  );
}
