import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, AlertTriangle, Loader2, Store } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { useAuth } from "@/hooks/use-auth";
import { format, parseISO } from "date-fns";
import { sortShops } from "@/lib/shop-order";
import { SARAmount } from "@/components/sar-amount";
import { FeatureHint } from "@/components/feature-hint";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { summarizeShopDay, reportBusinessDate, type ShopDaySummary } from "@/lib/daily-report/shop-summary";
import { WholesaleDailyTab, EmployeeDailyTab, CompanyDailyTab } from "@/components/daily-report/daily-report-tabs";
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
  const { user } = useAuth();
  const [date, setDate] = useState<string>(() => reportBusinessDate());
  const [shopSel, setShopSel] = useState<string>("all");
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [tab, setTab] = useState("shop");
  const canView = access.hasPage("daily-report");

  const shopsQ = useQuery<Shop[]>({
    queryKey: ["daily-report", "shops", user?.id],
    enabled: !access.loading && canView,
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

  const shopIds = shops.map((s) => s.id).sort();
  const entriesQ = useQuery<any[]>({
    queryKey: ["daily-report", "shop_entries", user?.id, date, shopIds],
    enabled: !access.loading && canView && shopIds.length > 0,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const rows: any[] = [];
      // txn_date is the stored business date: never convert it through UTC.
      for (let offset = 0; ; offset += 1000) {
        const { data, error } = await (supabase as any)
          .from("shop_entries")
          .select("id,shop_id,entry_type,pos_sale,cash_sale,bank_sale,credit_sale,due_receivable,difference,expense_amount,withdraw_amount,purchase_amount")
          .eq("is_deleted", false)
          .eq("txn_date", date)
          .in("shop_id", shopIds)
          .order("id")
          .range(offset, offset + 999);
        if (error) throw error;
        rows.push(...(data ?? []));
        if ((data ?? []).length < 1000) return rows;
      }
    },
  });

  const visibleShops = shopSel === "all" ? shops : shops.filter((s) => s.id === shopSel);
  const summaries: ShopDaySummary[] = useMemo(
    () => visibleShops.map((s) => summarizeShopDay(s.id, entriesQ.data ?? [])),
    [visibleShops, entriesQ.data],
  );

  const loading = access.loading || shopsQ.isLoading || (shopIds.length > 0 && entriesQ.isFetching);
  const error = shopsQ.error || entriesQ.error;
  const dateLabel = format(parseISO(date), "dd MMM yyyy");

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4 p-3 md:p-6">
      <header className="space-y-3">
        <h1 className="font-display text-2xl font-bold tracking-tight">Daily Report <FeatureHint id="dr.page" /></h1>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
          <Popover open={calendarOpen} onOpenChange={setCalendarOpen}>
            <PopoverTrigger asChild>
              <Button variant="outline" className="h-10 justify-start font-normal" aria-label={`Business date: ${dateLabel}`}>
                <CalendarDays className="h-4 w-4" />{dateLabel}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar mode="single" selected={parseISO(date)} defaultMonth={parseISO(date)} captionLayout="dropdown" startMonth={new Date(1900, 0)} endMonth={parseISO(reportBusinessDate())} disabled={{ after: parseISO(reportBusinessDate()) }}
                onSelect={(selected) => { if (selected) { setDate(format(selected, "yyyy-MM-dd")); setCalendarOpen(false); } }}
                autoFocus className="pointer-events-auto" />
            </PopoverContent>
          </Popover>
          <Select value={shopSel} onValueChange={setShopSel}>
            <SelectTrigger className="h-10 sm:w-56" aria-label="Shop"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Authorized Shops</SelectItem>
              {shops.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <span className="col-span-2 flex items-center gap-3 sm:col-span-1">
            <FeatureHint id="dr.date" />
            <FeatureHint id="dr.shop" />
          </span>
        </div>
      </header>

      <Tabs value={tab} onValueChange={setTab}>
        <div className="overflow-x-auto">
          <TabsList aria-label="Daily report sections" className="w-max min-w-full justify-start">
            <TabsTrigger value="shop">Shop <FeatureHint id="dr.tab.shop" /></TabsTrigger>
            <TabsTrigger value="wholesale">Wholesale <FeatureHint id="dr.tab.wholesale" /></TabsTrigger>
            <TabsTrigger value="employees">Employee Management <FeatureHint id="dr.tab.employees" /></TabsTrigger>
            <TabsTrigger value="company">Company Transaction <FeatureHint id="dr.tab.company" /></TabsTrigger>
          </TabsList>
        </div>
      <TabsContent value="shop" className="mt-4">
      <section aria-label="Shop summary" className="space-y-3">
        {!access.loading && !canView ? (
          <State icon={<AlertTriangle className="h-5 w-5" />} text="You do not have access to the Daily Report." />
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
      </TabsContent>
      <TabsContent value="wholesale" className="mt-4">
        <WholesaleDailyTab date={date} />
      </TabsContent>
      <TabsContent value="employees" className="mt-4">
        <EmployeeDailyTab date={date} />
      </TabsContent>
      <TabsContent value="company" className="mt-4">
        <CompanyDailyTab date={date} />
      </TabsContent>
      </Tabs>
    </div>
  );
}

function State({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 border border-dashed border-border p-5 text-sm text-muted-foreground">
      {icon}<span>{text}</span>
    </div>
  );
}

function Row({ label, value, tone, hint }: { label: string; value: number; tone?: "plus" | "minus"; hint?: string }) {
  return (
    <div className="flex items-center justify-between py-1.5 text-sm">
      <span className="flex items-center gap-1 text-muted-foreground">{label}{hint && <FeatureHint id={hint} />}</span>
      <SARAmount value={value} size="sm" className={cn(tone === "plus" && value > 0 && "text-primary", tone === "minus" && value > 0 && "text-destructive")} />
    </div>
  );
}

function ShopCard({ name, dateLabel, sum }: { name: string; dateLabel: string; sum: ShopDaySummary }) {
  return (
    <article className="rounded-lg border border-border bg-card p-4">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <h3 className="flex min-w-0 items-center gap-1 truncate font-display text-lg font-bold"><span className="truncate">{name}</span><FeatureHint id="dr.shop.card" /></h3>
        <span className="shrink-0 text-xs text-muted-foreground">{dateLabel}</span>
      </div>
      {sum.entryCount === 0 && <p className="mb-1 text-xs text-muted-foreground">No entries recorded for this date.</p>}
      <div className="divide-y divide-border/60">
        <Row label="POS Sale" value={sum.pos} hint="dr.shop.pos" />
        <Row label="Cash Sale" value={sum.cash} hint="dr.shop.cash" />
        <Row label="Bank Sale" value={sum.bank} hint="dr.shop.bank" />
        <Row label="Credit Sale" value={sum.credit} hint="dr.shop.credit" />
        <Row label="Due Receivable" value={sum.dueReceivable} hint="dr.shop.due" />
      </div>
      <div className="my-2 flex items-center justify-between rounded-md bg-primary/10 px-3 py-2.5">
        <span className="flex items-center gap-1 text-sm font-semibold">Total Sale<FeatureHint id="dr.shop.total" /></span>
        <SARAmount value={sum.totalSale} size="md" className="text-primary" />
      </div>
      <div className="divide-y divide-border/60">
        <Row label="Purchase" value={sum.purchase} hint="dr.shop.purchase" />
        <Row label="Withdraw" value={sum.withdraw} hint="dr.shop.withdraw" />
        <Row label="Expense" value={sum.expense} hint="dr.shop.expense" />
      </div>
    </article>
  );
}
