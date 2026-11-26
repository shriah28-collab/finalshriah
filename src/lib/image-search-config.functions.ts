import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const providerEnum = z.enum(["serper", "serpapi", "brave", "duckduckgo", "bing"]);

async function requireAdmin(db: SupabaseClient<any>, userId: string) {
  const r = await db.from("user_roles").select("role").eq("user_id", userId);
  if (r.error || !(r.data ?? []).some((x: any) => x.role === "admin" || x.role === "super_admin")) throw new Error("Administrator access required.");
}
async function srv() { return await import("@/lib/image-search.server"); }

/** Everything the Settings → Find Image page shows. API keys are never sent: only whether one exists and its last 4 characters. */
export const getImageSearchConfig = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    const s = await srv();
    const [rows, settings] = await Promise.all([s.loadProviders(), s.loadSettings()]);
    return {
      settings,
      providers: rows.map((r) => ({
        provider: r.provider, label: s.PROVIDER_LABEL[r.provider], enabled: r.enabled, priority: r.priority,
        needsKey: r.provider === "serper" || r.provider === "serpapi" || r.provider === "brave",
        hasKey: !!r.api_key, keyTail: r.api_key ? r.api_key.slice(-4) : null,
        creditLimit: r.credit_limit, usedThisMonth: s.usedThisMonth(r), limitReached: s.limitReached(r),
        balance: r.balance, balanceAt: r.balance_at, lastError: r.last_error,
      })),
    };
  });

export const saveImageProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    provider: providerEnum,
    enabled: z.boolean().optional(),
    apiKey: z.string().max(300).optional(),       // only sent when the person pastes a new key
    clearKey: z.boolean().optional(),
    creditLimit: z.number().int().min(0).max(10_000_000).nullable().optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (data.enabled !== undefined) patch.enabled = data.enabled;
    if (data.clearKey) patch.api_key = null;
    else if (data.apiKey && data.apiKey.trim()) patch.api_key = data.apiKey.trim();
    if (data.creditLimit !== undefined) patch.credit_limit = data.creditLimit && data.creditLimit > 0 ? data.creditLimit : null;
    const { error } = await (supabaseAdmin as any).from("image_search_providers").update(patch).eq("provider", data.provider);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const saveImageOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ order: z.array(providerEnum).min(1).max(5) }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    for (let i = 0; i < data.order.length; i++) {
      const { error } = await (supabaseAdmin as any).from("image_search_providers").update({ priority: i + 1 }).eq("provider", data.order[i]);
      if (error) throw new Error(error.message);
    }
    return { ok: true };
  });

export const saveImageSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({
    autoFallback: z.boolean().optional(),
    cacheDays: z.number().int().min(1).max(365).optional(),
    resultsPerSearch: z.number().int().min(3).max(20).optional(),
  }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const patch: Record<string, unknown> = {};
    if (data.autoFallback !== undefined) patch.auto_fallback = data.autoFallback;
    if (data.cacheDays !== undefined) patch.cache_days = data.cacheDays;
    if (data.resultsPerSearch !== undefined) patch.results_per_search = data.resultsPerSearch;
    if (!Object.keys(patch).length) return { ok: true };
    const { error } = await (supabaseAdmin as any).from("image_search_settings").update(patch).eq("id", 1);
    if (error) throw new Error(error.message);
    return { ok: true };
  });

/** Reads the real balance from the sources that offer one. Spends no search. */
export const refreshImageBalances = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    await (await srv()).refreshBalances();
    return { ok: true };
  });

/** One small real search (uses 1 credit) so the person knows the key works. */
export const testImageProvider = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ provider: providerEnum, query: z.string().max(200).optional() }).parse(i))
  .handler(async ({ data, context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    const s = await srv();
    const row = (await s.loadProviders()).find((r) => r.provider === data.provider);
    if (!row) throw new Error("Unknown source");
    if ((row.provider === "serper" || row.provider === "serpapi" || row.provider === "brave") && !row.api_key) return { ok: false, count: 0, message: "Add the key first.", pictures: [] as Array<{ thumbnail: string; title: string }> };
    const res = await s.searchImages({ text: data.query?.trim() || "pepsi can", provider: data.provider, userId: context.userId, force: true });
    const rows = await s.loadProviders();
    const after = rows.find((r) => r.provider === data.provider);
    return { ok: res.suggestions.length > 0 && res.used === data.provider, count: res.suggestions.length, message: res.note || (res.suggestions.length ? "Working." : "No pictures returned."), balance: after?.balance ?? null, pictures: res.suggestions.slice(0, 6).map((x) => ({ thumbnail: x.thumbnail, title: x.title })) };
  });

export const clearImageCache = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    await requireAdmin(context.supabase as any, context.userId);
    await (await srv()).clearCache();
    return { ok: true };
  });
