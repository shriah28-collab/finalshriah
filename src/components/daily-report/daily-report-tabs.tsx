import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format } from "date-fns";
import {
  AlertTriangle, Loader2, TrendingUp, TrendingDown, Truck, Wallet,
  Users, Building2, ChevronDown, HandCoins, Banknote,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { useUserAccess } from "@/hooks/use-user-access";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";
import { SARAmount } from "@/components/sar-amount";
import { FeatureHint } from "@/components/feature-hint";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { PosSaleDetailsDialog } from "@/components/pos-sale-details-dialog";
import { PurchaseDetailDialog } from "@/components/wholesale-dashboard";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

function timeOf(ts: string | null | undefined): string {
  if (!ts) return "—";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleTimeString("en-US", { timeZone: "Asia/Riyadh", hour: "2-digit", minute: "2-digit" });
}

async function fetchAll(build: () => any): Promise<any[]> {
  const rows: any[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await build().range(offset, offset + 999);
    if (error) throw error;
    rows.push(...(data ?? []));
    if ((data ?? []).length < 1000) return rows;
  }
}

function State({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <div className="flex items-center gap-3 border border-dashed border-border p-5 text-sm text-muted-foreground">
      {icon}<span>{text}</span>
    </div>
  );
}

type Tone = "success" | "danger" | "warning";
const TONE_TEXT: Record<Tone, string> = {
  success: "text-success",
  danger: "text-destructive",
  warning: "text-amber-600",
};

function Section({
  value, icon: Icon, label, hint, total, count, tone, children,
}: {
  value: string;
  icon: any;
  label: string;
  hint: string;
  total: number;
  count: number;
  tone: Tone;
  children: React.ReactNode;
}) {
  return (
    <AccordionItem value={value} className="rounded-lg border border-border bg-card px-3">
      <AccordionTrigger className="py-3 hover:no-underline">
        <div className="flex w-full items-center justify-between gap-2 pr-2">
          <span className="flex min-w-0 items-center gap-2">
            <Icon className={cn("h-4 w-4 shrink-0", TONE_TEXT[tone])} />
            <span className="truncate text-sm font-semibold">{label}</span>
            <FeatureHint id={hint} />
            <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">
              {count}
            </span>
          </span>
          <SARAmount value={total} size="sm" className={cn("shrink-0", TONE_TEXT[tone])} />
        </div>
      </AccordionTrigger>
      <AccordionContent className="pb-3">
        {count === 0 ? (
          <p className="rounded-md bg-muted/40 px-3 py-3 text-center text-xs text-muted-foreground">
            No transactions for this date.
          </p>
        ) : children}
      </AccordionContent>
    </AccordionItem>
  );
}

function TxnRow({
  title, amount, time, refLabel, by, tone, onClick,
}: {
  title: string;
  amount: number;
  time: string;
  refLabel?: string | null;
  by?: string | null;
  tone: Tone;
  onClick?: () => void;
}) {
  const inner = (
    <>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[13px] font-medium">{title}</p>
        <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
          {time}
          {refLabel ? ` · ${refLabel}` : ""}
          {by ? ` · by ${by}` : ""}
        </p>
      </div>
      <SARAmount value={amount} size="sm" className={cn("shrink-0", TONE_TEXT[tone])} />
    </>
  );
  const cls = "flex items-center justify-between gap-3 rounded-md px-2 py-2";
  return onClick ? (
    <button type="button" onClick={onClick} className={cn(cls, "w-full text-left transition-colors hover:bg-muted/50")}>
      {inner}
    </button>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

/** Nested per-entity (employee / category) collapsible group. */
function Group({
  name, total, tone, hint, children,
}: {
  name: string;
  total: number;
  tone: Tone;
  hint?: string;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-md border border-border/70">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-2.5 py-2 text-left transition-colors hover:bg-muted/40"
        aria-expanded={open}
      >
        <span className="flex min-w-0 items-center gap-1.5">
          <ChevronDown className={cn("h-3.5 w-3.5 shrink-0 text-muted-foreground transition-transform", !open && "-rotate-90")} />
          <span className="truncate text-[13px] font-semibold">{name}</span>
          {hint && <FeatureHint id={hint} />}
        </span>
        <SARAmount value={total} size="sm" className={cn("shrink-0", TONE_TEXT[tone])} />
      </button>
      {open && <div className="divide-y divide-border/50 border-t border-border/70">{children}</div>}
    </div>
  );
}

function groupBy<T>(rows: T[], key: (r: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const arr = m.get(k);
    if (arr) arr.push(r);
    else m.set(k, [r]);
  }
  return m;
}

/* ------------------------------------------------------------------ */
/* Wholesale tab                                                       */
/* ------------------------------------------------------------------ */

export function WholesaleDailyTab({ date }: { date: string }) {
  const access = useUserAccess();
  const { user } = useAuth();
  const profiles = useProfileMap();
  const canView = access.allowed.includes("store-admin");
  const [saleId, setSaleId] = useState<string | null>(null);
  const [purchaseId, setPurchaseId] = useState<string | null>(null);

  const salesQ = useQuery<any[]>({
    queryKey: ["daily-report", "wholesale-sales", user?.id, date],
    enabled: !access.loading && canView,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      fetchAll(() =>
        supabase
          .from("shop_sales")
          .select("id,invoice_number,customer_name,total,status,txn_date,created_at,created_by")
          .eq("is_deleted", false)
          .eq("txn_date", date)
          .neq("status", "cancelled")
          .order("created_at"),
      ),
  });

  const purchasesQ = useQuery<any[]>({
    queryKey: ["daily-report", "wholesale-purchases", user?.id, date],
    enabled: !access.loading && canView,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      fetchAll(() =>
        supabase
          .from("shop_purchases")
          .select("id,invoice_number,supplier_name,total,status,txn_date,created_at,created_by")
          .eq("is_deleted", false)
          .eq("txn_date", date)
          .neq("status", "cancelled")
          .order("created_at"),
      ),
  });

  const expensesQ = useQuery<any[]>({
    queryKey: ["daily-report", "wholesale-expenses", user?.id, date],
    enabled: !access.loading && canView,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      fetchAll(() =>
        (supabase as any)
          .from("wholesale_expenses")
          .select("id,category,amount,notes,reference_no,expense_date,created_at,created_by")
          .eq("is_deleted", false)
          .eq("expense_date", date)
          .order("created_at"),
      ),
  });

  const sales = salesQ.data ?? [];
  const purchases = purchasesQ.data ?? [];
  const expenses = expensesQ.data ?? [];
  const saleTotal = useMemo(() => sales.reduce((s, r) => s + Number(r.total ?? 0), 0), [sales]);
  const purchaseTotal = useMemo(() => purchases.reduce((s, r) => s + Number(r.total ?? 0), 0), [purchases]);
  const expenseTotal = useMemo(() => expenses.reduce((s, r) => s + Number(r.amount ?? 0), 0), [expenses]);

  if (!access.loading && !canView)
    return <State icon={<AlertTriangle className="h-5 w-5" />} text="You do not have access to WholeSale data." />;
  if (access.loading || salesQ.isLoading || purchasesQ.isLoading || expensesQ.isLoading)
    return <State icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Loading wholesale summary…" />;
  if (salesQ.error || purchasesQ.error || expensesQ.error)
    return <State icon={<AlertTriangle className="h-5 w-5 text-destructive" />} text="Could not load wholesale data. Figures are unavailable — not zero. Please refresh." />;

  return (
    <section aria-label="Wholesale daily summary">
      <p className="mb-2 flex items-center gap-1.5 px-1 text-[11px] text-muted-foreground">
        Each row shows name, amount, time, invoice/reference and entry creator <FeatureHint id="dr.wholesale.txn" />
      </p>
      <Accordion type="single" collapsible className="space-y-2">
        <Section value="sale" icon={TrendingUp} label="Sale" hint="dr.wholesale.sale" total={saleTotal} count={sales.length} tone="success">
          <div className="divide-y divide-border/50">
            {sales.map((s) => (
              <TxnRow
                key={s.id}
                title={s.customer_name || "Walk-in Customer"}
                amount={Number(s.total ?? 0)}
                time={timeOf(s.created_at)}
                refLabel={s.invoice_number != null ? `Invoice #${s.invoice_number}` : null}
                by={s.created_by ? displayProfile(profiles[s.created_by]) : null}
                tone="success"
                onClick={() => setSaleId(s.id)}
              />
            ))}
          </div>
        </Section>

        <Section value="purchase" icon={Truck} label="Purchase" hint="dr.wholesale.purchase" total={purchaseTotal} count={purchases.length} tone="warning">
          <div className="divide-y divide-border/50">
            {purchases.map((p) => (
              <TxnRow
                key={p.id}
                title={p.supplier_name || "Supplier"}
                amount={Number(p.total ?? 0)}
                time={timeOf(p.created_at)}
                refLabel={p.invoice_number != null ? `Invoice #${p.invoice_number}` : null}
                by={p.created_by ? displayProfile(profiles[p.created_by]) : null}
                tone="warning"
                onClick={() => setPurchaseId(p.id)}
              />
            ))}
          </div>
        </Section>

        <Section value="expense" icon={Wallet} label="Expense" hint="dr.wholesale.expense" total={expenseTotal} count={expenses.length} tone="danger">
          <div className="divide-y divide-border/50">
            {expenses.map((e) => (
              <TxnRow
                key={e.id}
                title={e.category || "Expense"}
                amount={Number(e.amount ?? 0)}
                time={timeOf(e.created_at)}
                refLabel={e.reference_no ? `Ref ${e.reference_no}` : e.notes || null}
                by={e.created_by ? displayProfile(profiles[e.created_by]) : null}
                tone="danger"
              />
            ))}
          </div>
        </Section>
      </Accordion>

      <PosSaleDetailsDialog open={!!saleId} onOpenChange={(o) => !o && setSaleId(null)} saleId={saleId} />
      <PurchaseDetailDialog open={!!purchaseId} onOpenChange={(o) => !o && setPurchaseId(null)} purchaseId={purchaseId} />
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Employee Management tab                                             */
/* ------------------------------------------------------------------ */

export function EmployeeDailyTab({ date }: { date: string }) {
  const access = useUserAccess();
  const { user } = useAuth();
  const profiles = useProfileMap();
  const canView = access.allowed.includes("employees");

  const entriesQ = useQuery<any[]>({
    queryKey: ["daily-report", "employee-entries", user?.id, date],
    enabled: !access.loading && canView,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      fetchAll(() =>
        (supabase as any)
          .from("employee_entries")
          .select("id,employee_id,entry_type,amount,txn_date,notes,created_at,created_by, employees(name)")
          .eq("is_deleted", false)
          .eq("txn_date", date)
          .order("created_at"),
      ),
  });

  const entries = entriesQ.data ?? [];
  const given = useMemo(() => entries.filter((e) => e.entry_type === "given"), [entries]);
  const received = useMemo(() => entries.filter((e) => e.entry_type === "received"), [entries]);
  const givenTotal = useMemo(() => given.reduce((s, r) => s + Number(r.amount ?? 0), 0), [given]);
  const receivedTotal = useMemo(() => received.reduce((s, r) => s + Number(r.amount ?? 0), 0), [received]);
  const givenByEmp = useMemo(() => groupBy(given, (e) => e.employee_id), [given]);
  const receivedByEmp = useMemo(() => groupBy(received, (e) => e.employee_id), [received]);

  if (!access.loading && !canView)
    return <State icon={<AlertTriangle className="h-5 w-5" />} text="You do not have access to Employee Management data." />;
  if (access.loading || entriesQ.isLoading)
    return <State icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Loading employee summary…" />;
  if (entriesQ.error)
    return <State icon={<AlertTriangle className="h-5 w-5 text-destructive" />} text="Could not load employee data. Figures are unavailable — not zero. Please refresh." />;

  const renderGroups = (map: Map<string, any[]>, tone: Tone) => (
    <div className="space-y-1.5">
      {[...map.entries()].map(([empId, list]) => {
        const name = list[0]?.employees?.name || "Unknown Employee";
        const total = list.reduce((s, r) => s + Number(r.amount ?? 0), 0);
        return (
          <Group key={empId} name={name} total={total} tone={tone} hint="dr.emp.group">
            {list.map((e) => (
              <TxnRow
                key={e.id}
                title={e.notes || (tone === "danger" ? "Money Given" : "Money Received")}
                amount={Number(e.amount ?? 0)}
                time={timeOf(e.created_at)}
                by={e.created_by ? displayProfile(profiles[e.created_by]) : null}
                tone={tone}
              />
            ))}
          </Group>
        );
      })}
    </div>
  );

  return (
    <section aria-label="Employee daily summary">
      <Accordion type="single" collapsible className="space-y-2">
        <Section value="given" icon={HandCoins} label="Today Given" hint="dr.emp.given" total={givenTotal} count={given.length} tone="danger">
          {renderGroups(givenByEmp, "danger")}
        </Section>
        <Section value="received" icon={Banknote} label="Today Receivable" hint="dr.emp.received" total={receivedTotal} count={received.length} tone="success">
          {renderGroups(receivedByEmp, "success")}
        </Section>
      </Accordion>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Company Transaction tab                                             */
/* ------------------------------------------------------------------ */

export function CompanyDailyTab({ date }: { date: string }) {
  const access = useUserAccess();
  const { user } = useAuth();
  const profiles = useProfileMap();
  const canView = access.allowed.includes("company-transactions");

  const txnsQ = useQuery<any[]>({
    queryKey: ["daily-report", "company-txns", user?.id, date],
    enabled: !access.loading && canView,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: () =>
      fetchAll(() =>
        (supabase as any)
          .from("company_transactions")
          .select("id,txn_type,category,amount,notes,txn_date,created_at,created_by")
          .eq("is_deleted", false)
          .eq("txn_date", date)
          .order("created_at"),
      ),
  });

  const txns = txnsQ.data ?? [];
  const income = useMemo(() => txns.filter((t) => t.txn_type === "income"), [txns]);
  const expense = useMemo(() => txns.filter((t) => t.txn_type === "expense"), [txns]);
  const incomeTotal = useMemo(() => income.reduce((s, r) => s + Number(r.amount ?? 0), 0), [income]);
  const expenseTotal = useMemo(() => expense.reduce((s, r) => s + Number(r.amount ?? 0), 0), [expense]);
  const incomeByCat = useMemo(() => groupBy(income, (t) => t.category || "Other"), [income]);
  const expenseByCat = useMemo(() => groupBy(expense, (t) => t.category || "Other"), [expense]);

  if (!access.loading && !canView)
    return <State icon={<AlertTriangle className="h-5 w-5" />} text="You do not have access to Company Transaction data." />;
  if (access.loading || txnsQ.isLoading)
    return <State icon={<Loader2 className="h-5 w-5 animate-spin" />} text="Loading company summary…" />;
  if (txnsQ.error)
    return <State icon={<AlertTriangle className="h-5 w-5 text-destructive" />} text="Could not load company data. Figures are unavailable — not zero. Please refresh." />;

  const renderGroups = (map: Map<string, any[]>, tone: Tone) => (
    <div className="space-y-1.5">
      {[...map.entries()].map(([cat, list]) => {
        const total = list.reduce((s, r) => s + Number(r.amount ?? 0), 0);
        return (
          <Group key={cat} name={cat} total={total} tone={tone} hint="dr.company.group">
            {list.map((t) => (
              <TxnRow
                key={t.id}
                title={t.notes || cat}
                amount={Number(t.amount ?? 0)}
                time={timeOf(t.created_at)}
                by={t.created_by ? displayProfile(profiles[t.created_by]) : null}
                tone={tone}
              />
            ))}
          </Group>
        );
      })}
    </div>
  );

  return (
    <section aria-label="Company daily summary">
      <Accordion type="single" collapsible className="space-y-2">
        <Section value="income" icon={TrendingUp} label="Income" hint="dr.company.income" total={incomeTotal} count={income.length} tone="success">
          {renderGroups(incomeByCat, "success")}
        </Section>
        <Section value="expense" icon={TrendingDown} label="Expense" hint="dr.company.expense" total={expenseTotal} count={expense.length} tone="danger">
          {renderGroups(expenseByCat, "danger")}
        </Section>
      </Accordion>
    </section>
  );
}
