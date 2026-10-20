import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, AlertTriangle, Loader2, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { sortShops } from "@/lib/shop-order";
import { SARAmount } from "@/components/sar-amount";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { summarizeShopDay, dhakaToday, type ShopDaySummary } from "@/lib/daily-report/shop-summary";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/daily-report")({
  head: () => ({
    meta: [
      { title: "Daily Report — Shop-wise Summary" },
      { name: "description", content: "Read-only shop-wise daily sales breakdown, expenses, withdrawals and purchases." },
      { property: "og:title", content: "Daily Report — Shop-wise Summary" },
      { property: "og:description", content: "Daily sales, expense, withdraw and purchase totals per shop." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DailyReportPage,
});

type Shop = { id: string; name: string };

function DailyReportPage() {
  const access = useUserAccess();
  const [date, setDate] = useState<string>(() => dhakaToday());
  const [shopSel, setShopSel] = useState<string>("all");

  const shopsQ = useQuery<Shop[]>({
    queryKey: ["daily-report", "shops"],
    queryFn: async () => {
      const { data, error } = await supabase.from("shops").select("id,name").eq("is_deleted", false);
      if (error) throw error;
      return sortShops((data ?? []) as Shop[]);
    },
  });
  const shops = useMemo(
    () => (shopsQ.data ?? []).filter((s) => access.canAccessShop(s.id)),
    [shopsQ.data, access],
  );

  const entriesQ = useQuery<any[]>({
    queryKey: ["daily-report", "shop_entries", date],
    enabled: !!date,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("shop_entries")
        .select("id,shop_id,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,difference,expense_amount,withdraw_amount,purchase_amount")
        .eq("is_deleted", false)
        .eq("txn_date", date)
        .limit(5000);
      if (error) throw error;
      return data ?? [];
    },
  });

  const visibleShops = shopSel === "all" ? shops : shops.filter((s) => s.id === shopSel);
  const summaries: ShopDaySummary[] = useMemo(
    () => visibleShops.map((s) => summarizeShopDay(s.id, entriesQ.data ?? [])),
    [visibleShops, entriesQ.data],
  );

  const canView = access.allowed.includes("shop");
  const loading = access.loading || shopsQ.isLoading || entriesQ.isLoading;
  const error = shopsQ.error || entriesQ.error;
  const dateLabel = new Date(date + "T00:00:00").toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 md:p-6">
      <header className="space-y-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">Daily Report</h1>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <label className="relative">
            <CalendarDays className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className="h-10 pl-8" aria-label="Business date" />
          </label>
          <Select value={shopSel} onValueChange={setShopSel}>
            <SelectTrigger className="h-10 sm:w-56" aria-label="Shop"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Authorized Shops</SelectItem>
              {shops.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </header>

      {/* Section: Shop Page summary. Future modules (Wholesale, Employee, Company, Purchase Management) add sibling sections here. */}
      <section aria-label="Shop summary" className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">Shop Summary</h2>
        {!access.loading && !canView ? (
          <State icon={<AlertTriangle className="h-5 w-5" />} text="You do not have access to Shop Page data." />
        ) : loading ? (
          <State icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Loading daily summary…" />
        ) : error ? (
          <State icon={<AlertTriangle className="h-5 w-5 text-destructive" />} text="Could not load shop data. Figures are unavailable — not zero. Please refresh." />
        ) : visibleShops.length === 0 ? (
          <State icon={<Store className="h-5 w-5" />} text="No authorized shops to show." />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleShops.map((s, i) => <ShopCard key={s.id} name={s.name} dateLabel={dateLabel} sum={summaries[i]} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function State({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-dashed border-border p-5 text-sm text-muted-foreground">
      {icon}<span>{text}</span>
    </div>
  );
}

function Row({ label, value, tone }: { label: string; value: number; tone?: "plus" | "minus" }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <SARAmount value={value} size="sm" className={cn(tone === "plus" && value > 0 && "text-primary", tone === "minus" && value > 0 && "text-destructive")} />
    </div>
  );
}

function ShopCard({ name, dateLabel, sum }: { name: string; dateLabel: string; sum: ShopDaySummary }) {
  return (
    <article className="rounded-2xl border border-border bg-card p-4 shadow-sm">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="truncate font-display text-lg font-bold">{name}</h3>
        <span className="shrink-0 text-xs text-muted-foreground">{dateLabel}</span>
      </div>
      {sum.entryCount === 0 && <p className="mb-1 text-xs text-muted-foreground">No entries recorded for this date.</p>}
      <div className="divide-y divide-border/60">
        <Row label="Cash Sale" value={sum.cash} />
        <Row label="Bank Sale" value={sum.bank} />
        <Row label="Credit Sale" value={sum.credit} />
        <Row label="POS Sale" value={sum.pos} />
        <Row label="Plus (+)" value={sum.plus} tone="plus" />
        <Row label="Minus (−)" value={sum.minus} tone="minus" />
      </div>
      <div className="my-2 flex items-center justify-between rounded-xl bg-primary/10 px-3 py-2.5">
        <span className="text-sm font-semibold">Total Sale</span>
        <SARAmount value={sum.totalSale} size="md" className="text-primary" />
      </div>
      <p className="mt-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Other Transactions</p>
      <div className="divide-y divide-border/60">
        <Row label="Expense" value={sum.expense} />
        <Row label="Withdraw" value={sum.withdraw} />
        <Row label="Purchase" value={sum.purchase} />
      </div>
    </article>
  );
}
