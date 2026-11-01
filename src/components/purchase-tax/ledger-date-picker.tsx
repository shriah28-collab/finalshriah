import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { LedgerFilterPopup } from "./ledger-filter-popup";
import { calendarDate, calendarDateString, displayLedgerDate, validLedgerDate } from "@/lib/purchase-tax/ledger-date-range";

export function LedgerDatePicker({ label, value, min, max, today, onChange }: {
  label: string; value: string; min?: string; max?: string; today: string; onChange: (value: string) => void;
}) {
  const [open, setOpen] = useState(false);
  return <div className="min-w-0">
    <span className="mb-1 block px-1 text-[11px] font-medium text-muted-foreground">{label}</span>
    <LedgerFilterPopup title={label} open={open} onOpenChange={setOpen} trigger={
      <Button variant="outline" aria-label={label} className="h-8 w-full justify-between gap-1 rounded-full border-border bg-card px-2.5 text-xs font-semibold"><span>{displayLedgerDate(value)}</span><CalendarDays className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /></Button>
    }>
      <div className="pointer-events-auto min-h-0 overflow-y-auto overscroll-contain px-1 py-2" data-vaul-no-drag>
        <Calendar mode="single" selected={calendarDate(value)} defaultMonth={calendarDate(value)} today={calendarDate(today)}
          captionLayout="dropdown" startMonth={calendarDate("1900-01-01")} endMonth={calendarDate(today)}
          disabled={[...(min ? [{ before: calendarDate(min) }] : []), ...(max ? [{ after: calendarDate(max) }] : [])]}
          onSelect={(date) => { if (!date) return; const next = calendarDateString(date); if (!validLedgerDate(next, min, max)) return; onChange(next); setOpen(false); }}
          className="pointer-events-auto mx-auto [--cell-size:2.5rem]" />
      </div>
    </LedgerFilterPopup>
  </div>;
}