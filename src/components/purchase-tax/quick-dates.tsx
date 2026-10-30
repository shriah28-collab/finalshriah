import { useState } from "react";
import { CalendarDays } from "lucide-react";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { riyadhToday } from "@/lib/purchase-tax/money";
function addDays(d: string, n: number) { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
export function fmtShort(d: string) { const x = new Date(d + "T12:00:00Z"); return x.toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" }); }

export function QuickDates({ date, onPick }: { date: string; onPick: (d: string) => void }) {
  const today = riyadhToday(); const yest = addDays(today, -1);
  const custom = date !== today && date !== yest;
  const [open, setOpen] = useState(false);
  const pill = (on: boolean) => cn("h-9 min-w-0 rounded-full px-2 text-xs font-semibold transition", on ? "border-primary bg-primary text-primary-foreground" : "border border-border bg-card text-muted-foreground hover:bg-muted");
  return (
    <div className="grid w-full grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_minmax(0,1fr)] items-center gap-1.5">
      <Button variant="outline" className={pill(date === yest)} onClick={() => onPick(yest)}>Yesterday<FeatureHint id="pt.date.yesterday" /></Button>
      <Button variant="outline" className={pill(date === today)} onClick={() => onPick(today)}>Today<FeatureHint id="pt.date.today" /></Button>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button variant="outline" aria-label="Pick a date" title={custom ? `Selected ${fmtShort(date)}` : "Calendar"} className={cn(pill(custom), "relative justify-center px-0")}>
            <CalendarDays className="h-4 w-4 shrink-0" /><FeatureHint id="pt.date.calendar" />{custom && <span className="absolute right-2 top-1.5 h-1.5 w-1.5 rounded-full bg-primary-foreground" />}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="z-[60] w-auto rounded-2xl p-1.5">
          <Calendar mode="single" selected={new Date(date + "T12:00:00")} defaultMonth={new Date(date + "T12:00:00")}
            disabled={{ after: new Date(today + "T12:00:00") }}
            onSelect={(d) => { if (!d) return; const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; onPick(s); setOpen(false); }}
            className="pointer-events-auto" />
        </PopoverContent>
      </Popover>
    </div>
  );
}

