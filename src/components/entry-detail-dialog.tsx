import { useMemo, useState } from "react";
import { useEnteredBy } from "@/hooks/use-entered-by";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { ModalHeader, ModalBody, SummaryCard, DetailSection, DetailRow, ModalActions, shareButtonClass } from "@/components/ui/detail-modal";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SARAmount } from "@/components/sar-amount";
import { softDelete } from "@/lib/soft-delete";
import { toast } from "sonner";
import {
  Pencil, Trash2, Paperclip, Sparkles, ScanLine, CalendarDays,
  Store, User2, FileText, Loader2, MessageCircle, Receipt, Wallet, Banknote, Landmark, Clock, CreditCard, Scale,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useSignedAttachmentUrl } from "@/lib/attachment-url";
import { AttachmentLightbox } from "@/components/attachment-lightbox";
import { shareToWhatsApp } from "@/lib/whatsapp-share";
import { SAR } from "@/lib/format";
import { useConfirm } from "@/hooks/use-confirm";

type Props = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  entryId: string | null;
  kind: "cash_sale" | "bank_sale" | "pos_sale" | "credit_sale" | "bank_withdraw" | "purchase" | "cash_in" | "expense" | null;
};

export function EntryDetailDialog({ open, onOpenChange, entryId, kind }: Props) {
  const qc = useQueryClient();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [deleting, setDeleting] = useState(false);
  const [lightbox, setLightbox] = useState<string | null>(null);

  const { data: entry, isLoading } = useQuery<any | null>({
    queryKey: ["entry-detail", entryId],
    enabled: !!entryId && open,
    queryFn: async () => {
      if (!entryId) return null;
      const { data } = await supabase
        .from("shop_entries")
        .select("*, shops(name), cashiers(name)")
        .eq("id", entryId)
        .maybeSingle();
      return data;
    },
  });

  const enteredBy = useEnteredBy(entry?.created_by);

  const totalSale = useMemo(() => {
    if (!entry) return 0;
    return Number(entry.cash_sale ?? 0) + Number(entry.bank_sale ?? 0) + Number(entry.credit_sale ?? 0);
  }, [entry]);

  const handleEdit = () => {
    if (!entry) return;
    onOpenChange(false);
    navigate({ to: "/shop", search: { edit: entry.id } as any });
  };

  const handleDelete = async () => {
    if (!entry) return;
    if (!(await confirm({ title: "Move entry to Recycle Bin?", description: "Linked stock and ledger effects will be reversed. You can restore this entry from the Recycle Bin.", confirmText: "Move to Bin", icon: "recycle", tone: "warning" }))) return;
    setDeleting(true);
    const { error } = await softDelete("shop_entries", entry.id);
    setDeleting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Moved to Recycle Bin");
    qc.invalidateQueries({ queryKey: ["drill"] });
    qc.invalidateQueries({ queryKey: ["shop_entries"] });
    qc.invalidateQueries({ queryKey: ["txns"] });
    qc.invalidateQueries({ queryKey: ["trash"] });
    onOpenChange(false);
  };

  const isPurchase = kind === "purchase" || entry?.entry_type === "purchase";
  const isWithdraw = kind === "bank_withdraw" || entry?.entry_type === "withdraw";
  const isExpense = kind === "expense" || entry?.entry_type === "expense";
  const isSale = !isPurchase && !isWithdraw && !isExpense;
  const isImage = entry?.attachment_url && /\.(png|jpe?g|webp|gif)$/i.test(entry.attachment_url);

  const handleShare = async () => {
    if (!entry) return;
    const title = isSale ? "Sale Entry" : isPurchase ? "Purchase Entry" : isExpense ? "Expense Entry" : "Withdraw Entry";
    const amount = isSale
      ? totalSale
      : isPurchase
        ? Number(entry.purchase_amount ?? 0)
        : isExpense
          ? Number(entry.expense_amount ?? 0)
          : Number(entry.withdraw_amount ?? 0);
    const rows = [{ label: "Date", value: entry.txn_date as string }];
    if (entry.shops?.name) rows.push({ label: "Shop", value: entry.shops.name });
    if (entry.cashiers?.name) rows.push({ label: "Cashier", value: entry.cashiers.name });
    if (isSale) {
      rows.push({ label: "POS Sale", value: SAR(entry.pos_sale) });
      rows.push({ label: "Total Sale", value: SAR(totalSale) });
      rows.push({ label: "Cash Sale", value: SAR(entry.cash_sale) });
      rows.push({ label: "Bank Sale", value: SAR(entry.bank_sale) });
      rows.push({ label: "Credit Sale", value: SAR(entry.credit_sale) });
      rows.push({ label: "Plus / Minus", value: SAR(entry.difference) });
    } else {
      rows.push({ label: "Amount", value: SAR(amount) });
    }
    const captionParts: string[] = [title];
    if (entry.shops?.name) captionParts.push(`Shop: ${entry.shops.name}`);
    if (entry.cashiers?.name) captionParts.push(`Cashier: ${entry.cashiers.name}`);
    if (entry.txn_date) captionParts.push(`Date: ${entry.txn_date}`);
    captionParts.push(`Amount: ${SAR(amount)}`);
    await shareToWhatsApp({
      title,
      subtitle: [entry.shops?.name, entry.cashiers?.name].filter(Boolean).join(" · ") || undefined,
      amount: SAR(amount),
      amountLabel: isSale ? "Total Sale" : isPurchase ? "Purchase Amount" : isExpense ? "Expense Amount" : "Withdraw Amount",
      date: entry.txn_date,
      rows,
      notes: entry.notes,
      accent: isSale ? "in" : "out",
      caption: captionParts.join(" · "),
    });
  };


  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="entry-popup max-w-md gap-0 p-0">
        <ModalHeader
          icon={isSale ? Receipt : Wallet}
          tone={isSale ? "success" : "danger"}
          title={isSale ? "Sale Entry" : isPurchase ? "Purchase Entry" : isExpense ? "Expense Entry" : "Withdraw Entry"}
          subtitle={[entry?.shops?.name, entry?.cashiers?.name].filter(Boolean).join(" · ") || undefined}
          extra={entry?.ocr_scan_id ? (
            <Badge variant="secondary" className="mt-1 w-fit gap-1 rounded-full px-2 py-0.5 text-[10px]">
              <Sparkles className="h-3 w-3" /> OCR linked
            </Badge>
          ) : undefined}
        />

        {isLoading || !entry ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <ModalBody>
            <SummaryCard
              tone={isSale ? "success" : "danger"}
              label={isSale ? "Total Sale" : isPurchase ? "Purchase Amount" : isExpense ? "Expense Amount" : "Withdraw Amount"}
              amount={<SARAmount value={isSale ? totalSale : isPurchase ? Number(entry.purchase_amount ?? 0) : isExpense ? Number(entry.expense_amount ?? 0) : Number(entry.withdraw_amount ?? 0)} size="2xl" whole={false} />}
              meta={entry.txn_date}
              status="Recorded"
            />

            <DetailSection>
              {entry.shops?.name && <DetailRow icon={Store} label="Shop">{entry.shops.name}</DetailRow>}
              {entry.cashiers?.name && <DetailRow icon={User2} label="Cashier">{entry.cashiers.name}</DetailRow>}
              <DetailRow icon={User2} label="Entered by">{enteredBy ?? "—"}</DetailRow>
              <DetailRow icon={CalendarDays} label="Date">{entry.txn_date}</DetailRow>
              {isSale && (
                <>
                  <DetailRow icon={Banknote} label="Cash Sale"><SARAmount value={entry.cash_sale} size="sm" /></DetailRow>
                  <DetailRow icon={Landmark} label="Bank Sale"><SARAmount value={entry.bank_sale} size="sm" /></DetailRow>
                  <DetailRow icon={Clock} tone="warning" label="Credit Sale"><SARAmount value={entry.credit_sale} size="sm" /></DetailRow>
                  <DetailRow icon={Receipt} tone="success" label="Total Sale"><SARAmount value={totalSale} size="sm" /></DetailRow>
                  <DetailRow icon={CreditCard} label="POS Sale"><SARAmount value={entry.pos_sale} size="sm" /></DetailRow>
                  <DetailRow icon={Scale} label="Plus / Minus">
                    <span className={cn(Number(entry.difference) < 0 ? "text-destructive" : "text-success")}>
                      <SARAmount value={entry.difference} size="sm" />
                    </span>
                  </DetailRow>
                </>
              )}
              {isPurchase && <DetailRow icon={Wallet} tone="danger" label="Purchase Amount"><SARAmount value={entry.purchase_amount} size="sm" /></DetailRow>}
              {isWithdraw && <DetailRow icon={Landmark} tone="danger" label="Withdraw Amount"><SARAmount value={entry.withdraw_amount} size="sm" /></DetailRow>}
              {isExpense && <DetailRow icon={Wallet} tone="danger" label="Expense Amount"><SARAmount value={entry.expense_amount} size="sm" /></DetailRow>}
              {entry.notes && <DetailRow icon={FileText} label="Notes" multiline>{entry.notes}</DetailRow>}
            </DetailSection>

            {entry.attachment_url && (
              <AttachmentBlock url={entry.attachment_url} isImage={!!isImage} onOpenLightbox={(u) => setLightbox(u)} />
            )}

            {entry.ocr_scan_id && (
              <Button
                variant="outline"
                className="h-11 w-full rounded-[18px]"
                onClick={() => {
                  onOpenChange(false);
                  navigate({ to: "/summary", search: { scan: entry.ocr_scan_id } as any });
                }}
              >
                <ScanLine className="mr-1.5 h-4 w-4" /> View OCR Details
              </Button>
            )}

          </ModalBody>
        )}

        <div className="space-y-2 px-4 pb-4 pt-2">
          <div className="flex gap-2 [&>*]:h-10 [&>*]:flex-1 [&>*]:rounded-2xl [&>*]:text-sm [&>*]:font-semibold">
            <Button variant="outline" className="shadow-sm" onClick={handleEdit} disabled={!entry}>
              <Pencil className="mr-1.5 h-4 w-4" /> Edit
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={!entry || deleting}>
              {deleting ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Trash2 className="mr-1.5 h-4 w-4" />}
              Delete
            </Button>
          </div>
          <Button className="h-12 w-full rounded-2xl text-base font-semibold" onClick={handleShare} disabled={!entry}>
            <MessageCircle className="mr-2 h-5 w-5" /> Share via WhatsApp
          </Button>
        </div>
        <AttachmentLightbox open={!!lightbox} url={lightbox} onClose={() => setLightbox(null)} />
      </DialogContent>
    </Dialog>
  );
}


function Row({ label, children, highlight }: { label: string; children: React.ReactNode; highlight?: boolean }) {
  return (
    <div className={cn("flex items-center justify-between px-4 py-2.5", highlight && "bg-primary/5")}>
      <dt className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="text-sm font-medium">{children}</dd>
    </div>
  );
}

function AttachmentBlock({ url, isImage, onOpenLightbox }: { url: string; isImage: boolean; onOpenLightbox: (u: string) => void }) {
  const signed = useSignedAttachmentUrl(url);
  if (!signed) return null;
  return (
    <div className="mt-4">
      <p className="mb-2 flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        <Paperclip className="h-3 w-3" /> Attachment
      </p>
      {isImage ? (
        <button
          type="button"
          onClick={() => onOpenLightbox(signed)}
          className="block w-full overflow-hidden rounded-xl border border-border transition-all hover:border-primary/40"
        >
          <img loading="lazy" decoding="async" src={signed} alt="Attachment" className="max-h-64 w-full object-contain bg-muted/30" />
        </button>
      ) : (
        <Button asChild size="sm" variant="outline" className="w-full">
          <a href={signed} target="_blank" rel="noreferrer">
            <Paperclip className="mr-1.5 h-3.5 w-3.5" /> View Attachment
          </a>
        </Button>
      )}
    </div>
  );
}

