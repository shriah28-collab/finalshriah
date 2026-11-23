// Shared premium popup kit: header, summary/hero card, detail rows, action buttons.
// Visual only — use inside <DialogContent className="max-w-md gap-0 p-0">.
import * as React from "react";
import { CheckCircle2 } from "lucide-react";
import { DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export type ModalTone = "success" | "danger" | "warning" | "info" | "neutral";

const TONE: Record<ModalTone, { soft: string; text: string; ring: string }> = {
  success: { soft: "bg-success/12", text: "text-success", ring: "border-success/25" },
  danger: { soft: "bg-destructive/10", text: "text-destructive", ring: "border-destructive/20" },
  warning: { soft: "bg-warning/15", text: "text-warning-foreground dark:text-warning", ring: "border-warning/30" },
  info: { soft: "bg-primary/10", text: "text-primary", ring: "border-primary/20" },
  neutral: { soft: "bg-muted", text: "text-foreground/80", ring: "border-border" },
};
export const toneClasses = (t: ModalTone) => TONE[t];

export function ModalHeader({
  icon: Icon, title, subtitle, tone = "info", extra,
}: { icon: React.ElementType; title: React.ReactNode; subtitle?: React.ReactNode; tone?: ModalTone; extra?: React.ReactNode }) {
  const t = TONE[tone];
  return (
    <div className="flex items-center gap-3 px-4 pb-2 pr-14 pt-5 text-left">
      <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-full", t.soft, t.text)}>
        <Icon className="h-5 w-5" />
      </div>
      <div className="min-w-0">
        <DialogTitle className="truncate font-display text-lg font-bold leading-tight">{title}</DialogTitle>
        {subtitle ? (
          <DialogDescription className="mt-0.5 text-xs text-muted-foreground">{subtitle}</DialogDescription>
        ) : null}
        {extra}
      </div>
    </div>
  );
}

export function SummaryCard({
  label, amount, meta, status, tone = "info", statusIcon: StatusIcon = CheckCircle2,
}: { label: string; amount: React.ReactNode; meta?: React.ReactNode; status?: string; tone?: ModalTone; statusIcon?: React.ElementType }) {
  const t = TONE[tone];
  return (
    <div className={cn("rounded-[20px] border p-3", t.soft, t.ring)}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className={cn("text-[10.5px] font-semibold uppercase tracking-wider", t.text)}>{label}</p>
          <div className="mt-1 break-words text-2xl font-bold">{amount}</div>
          {meta ? <div className="mt-1.5 text-[11px] text-muted-foreground">{meta}</div> : null}
        </div>
        {status ? (
          <div className="flex shrink-0 flex-col items-center gap-1">
            <StatusIcon className={cn("h-7 w-7", t.text)} />
            <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", t.soft, t.text)}>{status}</span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function DetailSection({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <div className={cn("divide-y divide-border/60 overflow-hidden rounded-[22px] border border-border/60 bg-card shadow-sm", className)}>
      {children}
    </div>
  );
}

export function DetailRow({
  icon: Icon, label, children, tone = "neutral", multiline,
}: { icon?: React.ElementType; label: string; children: React.ReactNode; tone?: ModalTone; multiline?: boolean }) {
  const t = TONE[tone];
  return (
    <div className={cn("flex gap-3 px-3.5 py-2.5", multiline ? "items-start" : "items-center")}>
      {Icon ? (
        <div className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-[12px]", t.soft, t.text)}>
          <Icon className="h-4 w-4" />
        </div>
      ) : null}
      <div className={cn("min-w-0 flex-1", !multiline && "flex items-center justify-between gap-3")}>
        <p className="text-xs text-muted-foreground">{label}</p>
        <div className={cn("text-sm font-semibold", multiline ? "mt-0.5 whitespace-pre-wrap break-words font-medium leading-relaxed" : "text-right")}>
          {children}
        </div>
      </div>
    </div>
  );
}

export function ModalBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("space-y-2.5 px-4 pb-2", className)}>{children}</div>;
}

export function ModalActions({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex gap-3 px-5 pb-5 pt-3 [&>*]:h-12 [&>*]:flex-1 [&>*]:rounded-[18px] [&>*]:text-sm [&>*]:font-semibold", className)}>{children}</div>;
}

export const shareButtonClass =
  "h-12 w-full rounded-[18px] border-success/40 bg-success/10 text-sm font-semibold text-success hover:bg-success/15 hover:text-success";
