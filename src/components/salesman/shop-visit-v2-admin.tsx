import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Clock, ExternalLink, MapPin, Camera, Wallet, Banknote, Landmark, CreditCard, Ban } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useProfileMap, displayProfile } from "@/hooks/use-profile-map";
import { cn } from "@/lib/utils";
import { ShopVisitV2Map } from "@/components/salesman/shop-visit-v2-map";
import {
  SV2_PAY_CLASS, SV2_PAY_LABEL, SV2_TABLE, sv2DayBounds, sv2MapsUrl, sv2PhotoUrls,
  sv2Summary, sv2Time, type SV2PaymentType, type SV2Record,
} from "@/lib/shop-visit-v2";

/** Admin view of the Shop Visit V2 module (read-only). */
export function ShopVisitV2AdminTab({ salesmanId }: { salesmanId: string }) {
  const [day, setDay] = useState(() => new Date().toISOString().slice(0, 10));
  const [scope, setScope] = useState<"one" | "all">("one");
  const [payFilter, setPayFilter] = useState<"all" | SV2PaymentType>("all");
  const [customer, setCustomer] = useState("all");
  const profiles = useProfileMap();

  const { data: allRows = [], isLoading } = useQuery({
    queryKey: ["sv2-admin", scope === "all" ? "all" : salesmanId, day],
    queryFn: async () => {
      const { fromISO, toISO } = sv2DayBounds(day);
      let q = supabase
        .from(SV2_TABLE as any)
        .select("*")
        .gte("photo_captured_at", fromISO)
        .lt("photo_captured_at", toISO);
      if (scope === "one") q = q.eq("salesman_id", salesmanId);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as unknown as SV2Record[];
    },
  });

  const customerOptions = useMemo(() => {
    const m = new Map<string, string>();
    allRows.forEach((r) => m.set(r.customer_id ?? r.customer_name, r.customer_name));
    return Array.from(m, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
  }, [allRows]);

  const rows = useMemo(
    () =>
      allRows.filter(
        (r) =>
          (payFilter === "all" || r.payment_type === payFilter) &&
          (customer === "all" || (r.customer_id ?? r.customer_name) === customer),
      ),
    [allRows, payFilter, customer],
  );

  const summary = useMemo(() => sv2Summary(rows), [rows]);

  const bySalesman = useMemo(() => {
    const m = new Map<string, SV2Record[]>();
    rows.forEach((r) => m.set(r.salesman_id, [...(m.get(r.salesman_id) ?? []), r]));
    return Array.from(m, ([id, list]) => ({ id, ...sv2Summary(list) })).sort((a, b) => b.amount - a.amount);
  }, [rows]);

  const { data: photoMap = {} } = useQuery({
    queryKey: ["sv2-admin-photos", rows.map((r) => r.photo_url).join(",")],
    enabled: rows.length > 0,
    queryFn: () => sv2PhotoUrls(rows.map((r) => r.photo_url)),
  });

  return (
    <div className="space-y-3">
      <Card className="flex flex-wrap items-end gap-3 p-3">
        <div>
          <Label>Date</Label>
          <Input type="date" value={day} onChange={(e) => setDay(e.target.value)} className="h-9 w-44" />
        </div>
        <div>
          <Label>Salesman</Label>
          <div className="flex gap-1">
            {(["one", "all"] as const).map((s) => (
              <Button
                key={s}
                size="sm"
                variant={scope === s ? "default" : "outline"}
                className="h-9 text-[11.5px]"
                onClick={() => setScope(s)}
              >
                {s === "one" ? "This salesman" : "All salesmen"}
              </Button>
            ))}
          </div>
        </div>
        <div>
          <Label>Payment type</Label>
          <Select value={payFilter} onValueChange={(v) => setPayFilter(v as any)}>
            <SelectTrigger className="h-9 w-40 text-[12.5px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All payment types</SelectItem>
              {(["cash", "bank", "credit", "partial", "no_sale"] as SV2PaymentType[]).map((t) => (
                <SelectItem key={t} value={t}>{SV2_PAY_LABEL[t]}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div>
          <Label>Customer</Label>
          <Select value={customer} onValueChange={setCustomer}>
            <SelectTrigger className="h-9 w-48 text-[12.5px]"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All customers</SelectItem>
              {customerOptions.map((c) => (
                <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
        <Chip icon={Camera} label="Visits" value={String(summary.total)} />
        <Chip icon={MapPin} label="Unique shops" value={String(summary.unique)} />
        <Chip icon={Wallet} label="Total sale" value={summary.amount.toFixed(2)} />
        <Chip icon={Banknote} label={`Cash (${summary.cashCount})`} value={summary.cash.toFixed(2)} />
        <Chip icon={Landmark} label={`Bank (${summary.bankCount})`} value={summary.bank.toFixed(2)} />
        <Chip icon={CreditCard} label={`Credit (${summary.creditCount})`} value={summary.credit.toFixed(2)} />
        <Chip icon={Wallet} label={`Partial (${summary.partialCount})`} value={summary.partialAmount.toFixed(2)} />
        <Chip icon={Ban} label="Zero-sale visits" value={String(summary.zeroSales)} />
      </div>

      <Card className="flex flex-wrap gap-2 p-3">
        <Chip icon={Clock} label="Avg. gap" value={summary.avgGap} />
        <Chip icon={Clock} label="First visit" value={sv2Time(summary.first)} />
        <Chip icon={Clock} label="Last visit" value={sv2Time(summary.last)} />
      </Card>

      <Tabs defaultValue="records">
        <TabsList className="h-9 gap-1 bg-muted/60 p-1">
          {[["records", "Visit Records"], ["breakdown", "Salesman Breakdown"], ["map", "Daily Map"], ["timeline", "Daily Timeline"]].map(([v, l]) => (
            <TabsTrigger
              key={v}
              value={v}
              className="h-7 rounded-md px-3 text-[12px] data-[state=active]:bg-primary data-[state=active]:text-primary-foreground"
            >
              {l}
            </TabsTrigger>
          ))}
        </TabsList>

        <TabsContent value="records" className="mt-3 space-y-2">
          {isLoading && <p className="py-6 text-center text-[12.5px] text-muted-foreground">Loading…</p>}
          {!isLoading && summary.rows.length === 0 && (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">No Shop Visit V2 records for this day.</p>
          )}
          {summary.rows.map((r) => (
            <Card key={r.id} className="flex gap-3 p-3">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[12px] font-bold text-primary-foreground">
                {r.seq}
              </div>
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <p className="truncate text-[13.5px] font-semibold">{r.customer_name}</p>
                  {r.shop_name && <span className="truncate text-[11.5px] text-muted-foreground">{r.shop_name}</span>}
                  <Badge variant="outline" className={cn("text-[9.5px]", SV2_PAY_CLASS[r.payment_type ?? "cash"])}>
                    {SV2_PAY_LABEL[r.payment_type ?? "cash"]}
                  </Badge>
                  <Badge variant="outline" className="text-[9.5px]">{r.location_status.replace("_", " ")}</Badge>
                  {scope === "all" && (
                    <span className="text-[11px] text-muted-foreground">{displayProfile(profiles[r.salesman_id])}</span>
                  )}
                </div>
                <p className="text-[12px] font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {Number(r.sale_amount).toFixed(2)} SAR
                </p>
                <p className="text-[11px] tabular-nums text-muted-foreground">
                  Cash {Number(r.cash_amount ?? 0).toFixed(2)} · Bank {Number(r.bank_amount ?? 0).toFixed(2)} · Credit {Number(r.credit_amount ?? 0).toFixed(2)}
                </p>
                {r.notes && <p className="text-[11px] italic text-muted-foreground">“{r.notes}”</p>}
                <p className="text-[11px] text-muted-foreground">
                  Photo {sv2Time(r.photo_captured_at)} · Submitted {sv2Time(r.submitted_at)} · From previous shop: {r.gapLabel}
                </p>
                <p className="truncate text-[11px] text-muted-foreground">{r.captured_address ?? "—"}</p>
                {sv2MapsUrl(r.lat, r.lng) && (
                  <a href={sv2MapsUrl(r.lat, r.lng)!} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary">
                    <ExternalLink className="h-3 w-3" /> Google Maps
                  </a>
                )}
              </div>
              {photoMap[r.photo_url] && (
                <img src={photoMap[r.photo_url]} alt="" className="h-24 w-24 shrink-0 rounded-lg object-cover" />
              )}
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="breakdown" className="mt-3 space-y-2">
          {bySalesman.length === 0 && (
            <p className="py-6 text-center text-[12.5px] text-muted-foreground">Nothing to show.</p>
          )}
          {bySalesman.map((s) => (
            <Card key={s.id} className="space-y-1 p-3">
              <p className="text-[13px] font-semibold">{displayProfile(profiles[s.id])}</p>
              <p className="text-[11.5px] tabular-nums text-muted-foreground">
                {s.total} visits · {s.unique} shops · Total {s.amount.toFixed(2)} SAR
              </p>
              <p className="text-[11.5px] tabular-nums text-muted-foreground">
                Cash {s.cash.toFixed(2)} · Bank {s.bank.toFixed(2)} · Credit {s.credit.toFixed(2)} · Zero-sale {s.zeroSales}
              </p>
            </Card>
          ))}
        </TabsContent>

        <TabsContent value="map" className="mt-3">
          <ShopVisitV2Map
            rows={summary.rows}
            photoMap={photoMap}
            salesmanName={(id: string) => displayProfile(profiles[id])}
          />
        </TabsContent>


        <TabsContent value="timeline" className="mt-3">
          <Card className="p-3">
            {summary.rows.length === 0 ? (
              <p className="py-6 text-center text-[12.5px] text-muted-foreground">Nothing to show.</p>
            ) : (
              <ol className="relative ml-3 space-y-4 border-l border-border pl-5">
                {summary.rows.map((r) => (
                  <li key={r.id} className="relative flex gap-3">
                    <span className="absolute -left-[27px] flex h-5 w-5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
                      {r.seq}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
                        {r.customer_name}
                        <Badge variant="outline" className={cn("text-[9.5px]", SV2_PAY_CLASS[r.payment_type ?? "cash"])}>
                          {SV2_PAY_LABEL[r.payment_type ?? "cash"]}
                        </Badge>
                      </p>
                      <p className="text-[11.5px] text-muted-foreground">
                        {sv2Time(r.photo_captured_at)} · {Number(r.sale_amount).toFixed(2)} SAR · from previous shop: {r.gapLabel}
                      </p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        Cash {Number(r.cash_amount ?? 0).toFixed(2)} · Bank {Number(r.bank_amount ?? 0).toFixed(2)} · Credit {Number(r.credit_amount ?? 0).toFixed(2)}
                      </p>
                      <p className="truncate text-[11px] text-muted-foreground">{r.captured_address ?? "—"}</p>
                    </div>
                    {photoMap[r.photo_url] && (
                      <img src={photoMap[r.photo_url]} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                    )}
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return (
    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
      {children}
    </label>
  );
}

function Chip({ icon: Icon, label, value }: { icon: any; label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border/60 bg-muted/30 px-2.5 py-1.5">
      <p className="flex items-center gap-1 text-[9.5px] uppercase tracking-wider text-muted-foreground">
        <Icon className="h-3 w-3" /> {label}
      </p>
      <p className="text-[13px] font-semibold tabular-nums">{value}</p>
    </div>
  );
}
