import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Coins, ChevronDown, Settings2, ImageIcon } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { aiStatus } from "@/lib/ai.functions";
import { serperAccount } from "@/lib/find-product-image.functions";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { riyadhToday, riyadhMonth } from "@/lib/riyadh-time";

const db = supabase as any;

export function AiUsagePanel() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [edit, setEdit] = useState(false);
  const [loaded, setLoaded] = useState("");
  const [limit, setLimit] = useState("");
  const [hard, setHard] = useState(false);

  const cfg = useQuery({
    queryKey: ["ai_config"], enabled: access.isAdmin,
    queryFn: async () => (await db.from("ai_config").select("*").eq("id", 1).maybeSingle()).data as any,
  });
  const usage = useQuery({
    queryKey: ["ai_usage"], enabled: access.isAdmin, refetchInterval: 60_000,
    queryFn: async () => {
      const { data } = await db.from("ai_usage_log").select("user_id,feature,cost_usd,input_tokens,output_tokens,ok,created_at")
        .order("created_at", { ascending: false }).limit(5000);
      return (data ?? []) as any[];
    },
  });
  const serper = useQuery({ queryKey: ["serper_account"], enabled: access.isAdmin, refetchInterval: 120_000, queryFn: () => serperAccount() });
  const status = useQuery({ queryKey: ["ai_status"], enabled: access.isAdmin, queryFn: () => aiStatus() });

  const stats = useMemo(() => {
    const rows = usage.data ?? [];
    const rate = Number(cfg.data?.usd_to_sar ?? 3.75);
    // Saudi calendar: the day and the month start at midnight Riyadh time (UTC+3).
    const mStart = new Date(`${riyadhMonth()}-01T00:00:00+03:00`).getTime();
    const dStart = new Date(`${riyadhToday()}T00:00:00+03:00`).getTime();
    const since = cfg.data?.credit_since ? new Date(cfg.data.credit_since).getTime() : 0;
    let today = 0, month = 0, sinceLoad = 0, calls = 0;
    const byFeature: Record<string, { cost: number; n: number }> = {};
    for (const r of rows) {
      const t = new Date(r.created_at).getTime(); const c = Number(r.cost_usd);
      if (t >= dStart) today += c;
      if (t >= mStart) { month += c; calls++; (byFeature[r.feature] ??= { cost: 0, n: 0 }).cost += c; byFeature[r.feature].n++; }
      if (t >= since) sinceLoad += c;
    }
    const loadedUsd = Number(cfg.data?.credit_loaded_usd ?? 0);
    return { today, month, calls, byFeature, sinceLoad, loadedUsd, remaining: loadedUsd - sinceLoad, rate };
  }, [usage.data, cfg.data]);

  if (!access.isAdmin) return null;
  const sar = (usd: number) => (usd * stats.rate).toFixed(2);
  const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;
  const pct = stats.loadedUsd > 0 ? Math.max(0, Math.min(100, (stats.remaining / stats.loadedUsd) * 100)) : 0;

  async function save() {
    const patch: any = { monthly_limit_usd: Number(limit) || 0, hard_stop: hard, updated_at: new Date().toISOString() };
    const newLoaded = Number(loaded);
    if (loaded !== "" && isFinite(newLoaded) && newLoaded !== Number(cfg.data?.credit_loaded_usd)) {
      patch.credit_loaded_usd = newLoaded; patch.credit_since = new Date().toISOString();
    }
    const { error } = await db.from("ai_config").update(patch).eq("id", 1);
    if (error) return toast.error(error.message);
    toast.success("Saved"); setEdit(false); qc.invalidateQueries({ queryKey: ["ai_config"] });
  }

  return (
    <Card className="mb-3 rounded-2xl px-3.5 py-3">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen((v) => !v)}>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-500/15 text-amber-600"><Coins className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">AI Credit</p>
          <p className="text-sm font-bold">
            {stats.loadedUsd > 0 ? <>{usd(stats.remaining)} left <span className="text-[11px] font-normal text-muted-foreground">(~{sar(stats.remaining)} SAR)</span></> : <>Today {usd(stats.today)} <span className="text-[11px] font-normal text-muted-foreground">· this month {usd(stats.month)}</span></>}
          </p>
        </div>
        <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {stats.loadedUsd > 0 && (
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted"><div className={cn("h-full rounded-full", pct < 15 ? "bg-red-500" : pct < 40 ? "bg-amber-500" : "bg-emerald-500")} style={{ width: `${pct}%` }} /></div>
      )}
      <div className="mt-2 flex items-center gap-2 border-t pt-2">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-sky-500/15 text-sky-600"><ImageIcon className="h-4 w-4" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Image search credit (Serper · Google)</p>
          {!serper.data ? <p className="text-sm text-muted-foreground">Loading…</p>
            : !serper.data.configured ? <p className="text-xs text-red-600">Not connected (SERPER_API_KEY missing in Cloudflare)</p>
            : serper.data.balance == null ? <p className="text-xs text-red-600">{serper.data.error ?? "Could not read the balance"}</p>
            : <>
                <p className="text-sm font-bold">{serper.data.balance.toLocaleString()} credits left <span className="text-[11px] font-normal text-muted-foreground">· about {serper.data.balance.toLocaleString()} Find Image searches</span></p>
                <p className="text-[10px] text-muted-foreground">1 search = 1 credit and shows up to 6 pictures. If the first search finds too little, the AI retries once (2 credits), so roughly {Math.floor(serper.data.balance / 2).toLocaleString()}–{serper.data.balance.toLocaleString()} searches.</p>
              </>}
        </div>
      </div>
      {open && (
        <div className="mt-3 space-y-3 text-xs">
          {status.data && !status.data.claude && (
            <p className="rounded-lg bg-red-500/10 px-2.5 py-2 text-red-600">Claude key is not connected yet (ANTHROPIC_API_KEY missing in Cloudflare). Receipt scan and analysis will not work.</p>
          )}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Today</p><p className="font-bold">{usd(stats.today)}</p><p className="text-[10px] text-muted-foreground">{sar(stats.today)} SAR</p></div>
            <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">This month</p><p className="font-bold">{usd(stats.month)}</p><p className="text-[10px] text-muted-foreground">{sar(stats.month)} SAR</p></div>
            <div className="rounded-lg bg-muted/50 p-2"><p className="text-[10px] text-muted-foreground">Requests</p><p className="font-bold">{stats.calls}</p><p className="text-[10px] text-muted-foreground">this month</p></div>
          </div>
          {Object.keys(stats.byFeature).length > 0 && (
            <div>
              <p className="mb-1 text-[10px] font-semibold uppercase text-muted-foreground">By feature (this month)</p>
              {Object.entries(stats.byFeature).sort((a, b) => b[1].cost - a[1].cost).map(([k, v]) => (
                <div key={k} className="flex justify-between py-0.5"><span>{k} <span className="text-muted-foreground">×{v.n}</span></span><span className="font-medium">{usd(v.cost)}</span></div>
              ))}
            </div>
          )}
          <p className="text-[10px] text-muted-foreground">Estimated from tokens used. The real balance is in your Anthropic console; keep "credit loaded" below in sync when you top up.</p>
          {access.isSuperAdmin && (
            edit ? (
              <div className="space-y-2 rounded-lg border p-2.5">
                <label className="block text-[11px]">Credit loaded (USD) — resets the counter<Input inputMode="decimal" className="mt-1" value={loaded} onChange={(e) => setLoaded(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
                <label className="block text-[11px]">Monthly limit (USD, 0 = none)<Input inputMode="decimal" className="mt-1" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^0-9.]/g, ""))} /></label>
                <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={hard} onChange={(e) => setHard(e.target.checked)} />Stop AI when the monthly limit is reached</label>
                <Button size="sm" className="w-full" onClick={save}>Save</Button>
              </div>
            ) : (
              <button className="flex items-center gap-1.5 text-[11px] font-medium text-primary" onClick={() => { setLoaded(String(cfg.data?.credit_loaded_usd ?? 0)); setLimit(String(cfg.data?.monthly_limit_usd ?? 0)); setHard(!!cfg.data?.hard_stop); setEdit(true); }}>
                <Settings2 className="h-3.5 w-3.5" />Credit &amp; limit settings
              </button>
            )
          )}
        </div>
      )}
    </Card>
  );
}
