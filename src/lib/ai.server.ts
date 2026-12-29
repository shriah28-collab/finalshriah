import { riyadhMonth } from "@/lib/riyadh-time";
// Shared AI helper (server only). The old "Lovable AI gateway" no longer exists on Cloudflare, so:
//  1. If the secret ANTHROPIC_API_KEY is set, Claude is used (text and images).
//  2. Otherwise the free Cloudflare Workers AI binding "AI" is used (text only, e.g. name translation).
// Throws AiError with a short, user-readable message when nothing is available.

export class AiError extends Error {
  code: "NOT_CONFIGURED" | "RATE_LIMITED" | "CREDITS" | "UNAVAILABLE" | "IMAGE_UNSUPPORTED";
  constructor(message: string, code: "NOT_CONFIGURED" | "RATE_LIMITED" | "CREDITS" | "UNAVAILABLE" | "IMAGE_UNSUPPORTED" = "UNAVAILABLE") {
    super(message);
    this.code = code;
  }
}

export type AiRequest = {
  system: string;
  user: string;
  imageDataUrl?: string;
  maxTokens?: number;
  /** "fast" = cheap model for short text, "smart" = better reading of photos */
  tier?: "fast" | "smart";
  /** Which part of the app is asking (shown in the usage panel). */
  feature?: string;
  userId?: string;
  /** "auto" (default): Claude when the key exists, otherwise free. "free": only the free model. "claude": only Claude. */
  provider?: "auto" | "free" | "claude";
};

// Estimated price in USD per 1 million tokens (input / output). Used only for the usage panel.
const PRICE_PER_MTOK: Record<string, { in: number; out: number }> = {
  "claude-haiku-5-5": { in: 1, out: 5 },
  "claude-sonnet-5-5": { in: 3, out: 15 },
  "@cf/meta/llama-4-scout-17b-16e-instruct": { in: 0, out: 0 },
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast": { in: 0, out: 0 },
};

async function logUsage(r: AiRequest, model: string, inTok: number, outTok: number, ok: boolean, error?: string) {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const price = PRICE_PER_MTOK[model] ?? { in: 3, out: 15 };
    const cost = (inTok * price.in + outTok * price.out) / 1_000_000;
    await (supabaseAdmin as any).from("ai_usage_log").insert({
      user_id: r.userId ?? null, feature: r.feature ?? "other", model,
      input_tokens: inTok, output_tokens: outTok, cost_usd: cost, ok, error: error?.slice(0, 200) ?? null,
    });
  } catch { /* logging must never break the feature */ }
}

async function checkBudget() {
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as any;
    const { data: cfg, error: cfgError } = await db.from("ai_config").select("*").eq("id", 1).maybeSingle();
    if (cfgError) throw cfgError;
    if (!cfg?.hard_stop || !(Number(cfg.monthly_limit_usd) > 0)) return;
    const start = new Date(`${riyadhMonth()}-01T00:00:00+03:00`); // month starts at midnight Saudi time
    const { data, error } = await db.rpc("ai_spend_since", { _since: start.toISOString() });
    if (error) throw error;
    const spent = Number(data ?? 0);
    if (spent >= Number(cfg.monthly_limit_usd)) throw new AiError("Monthly AI limit reached. Super Admin can raise it in the AI page.", "CREDITS");
  } catch (e) {
    if (e instanceof AiError) throw e;
    // Never spend when the limit cannot be checked.
    throw new AiError("AI limit could not be checked. Please try again.", "CREDITS");
  }
}

const ANTHROPIC_MODEL = { fast: "claude-haiku-5-5", smart: "claude-sonnet-5-5" } as const;
const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
// Free model that can also read photos (used for memo scan when no Claude key is set).
const WORKERS_AI_VISION_MODEL = "@cf/meta/llama-4-scout-17b-16e-instruct";

export async function workersAiBinding() {
  try {
    const mod = await import(/* @vite-ignore */ "cloudflare:workers");
    return mod?.env?.AI ?? null;
  } catch { return null; }
}

function splitDataUrl(url: string): { media: string; data: string } {
  const m = /^data:([^;,]+);base64,(.*)$/s.exec(url);
  if (!m) throw new AiError("The image could not be read.", "IMAGE_UNSUPPORTED");
  return { media: m[1], data: m[2] };
}

async function viaAnthropic(key: string, r: AiRequest): Promise<string> {
  const content: any[] = [];
  if (r.imageDataUrl) {
    const { media, data } = splitDataUrl(r.imageDataUrl);
    content.push({ type: "image", source: { type: "base64", media_type: media, data } });
  }
  content.push({ type: "text", text: r.user });
  await checkBudget();
  const model = ANTHROPIC_MODEL[r.tier ?? "fast"];
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: r.maxTokens ?? 1500, system: r.system, messages: [{ role: "user", content }] }),
  });
  if (!res.ok) await logUsage(r, model, 0, 0, false, `HTTP ${res.status}`);
  if (res.status === 429) throw new AiError("AI is busy right now. Try again shortly.", "RATE_LIMITED");
  if (res.status === 402 || res.status === 401 || res.status === 403) throw new AiError("AI service key or credits problem. Check the Anthropic account.", "CREDITS");
  if (!res.ok) throw new AiError(`AI service is unavailable (${res.status}).`);
  const j: any = await res.json();
  await logUsage(r, model, Number(j?.usage?.input_tokens ?? 0), Number(j?.usage?.output_tokens ?? 0), true);
  return (j?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("").trim();
}

async function viaWorkersAi(ai: import("cloudflare:workers").WorkersAI, r: AiRequest): Promise<string> {
  const model = r.imageDataUrl ? WORKERS_AI_VISION_MODEL : WORKERS_AI_MODEL;
  const userContent = r.imageDataUrl
    ? [{ type: "text", text: r.user }, { type: "image_url", image_url: { url: r.imageDataUrl } }]
    : r.user;
  try {
    const out = await ai.run(model, {
      messages: [{ role: "system", content: r.system }, { role: "user", content: userContent }],
      max_tokens: r.maxTokens ?? 400,
      temperature: 0.1,
    });
    if (r.imageDataUrl) {
      const usage = typeof out === "string" ? undefined : out?.usage;
      await logUsage(r, model, Number(usage?.prompt_tokens ?? 0), Number(usage?.completion_tokens ?? 0), true);
    }
    const raw = typeof out === "string" ? out : out?.response ?? out?.result?.response ?? "";
    // Workers AI hands back an already-parsed object when the answer looks like JSON.
    return (typeof raw === "string" ? raw : JSON.stringify(raw ?? "")).trim();
  } catch (e: any) {
    throw new AiError(`AI service is unavailable (${String(e?.message ?? e).slice(0, 120)}).`);
  }
}

/**
 * Free model first. The answer is accepted only if `accept` says it is good;
 * otherwise (error, empty, wrong language...) Claude is asked instead.
 * Returns which one answered so the UI/logs can tell.
 */
/** Writes a note row (ok = false, no cost) to ai_usage_log, e.g. why a free answer was not used. */
export async function logAiNote(r: AiRequest, model: string, note: string) {
  await logUsage(r, model, 0, 0, false, note);
}

export async function aiFreeThenClaude(
  r: AiRequest,
  accept: (text: string) => boolean,
): Promise<{ text: string; by: "free" | "claude" }> {
  let freeError: unknown = null;
  try {
    const text = await aiComplete({ ...r, provider: "free" });
    if (text && accept(text)) return { text, by: "free" };
  } catch (e) { freeError = e; }
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) {
    if (freeError instanceof AiError) throw freeError;
    throw new AiError("The free AI could not give a good answer, and the Claude key is not added yet.", "NOT_CONFIGURED");
  }
  const text = await aiComplete({ ...r, provider: "claude" });
  return { text, by: "claude" };
}

export async function aiComplete(r: AiRequest): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (r.provider === "claude") {
    if (!key) throw new AiError("AI service is not configured.", "NOT_CONFIGURED");
    return viaAnthropic(key, r);
  }
  if (r.provider === "free") {
    const ai = await workersAiBinding();
    if (!ai) throw new AiError("Free AI is not available.", "NOT_CONFIGURED");
    return viaWorkersAi(ai, r);
  }
  if (key) return viaAnthropic(key, r);
  const ai = await workersAiBinding();
  if (ai) return viaWorkersAi(ai, r);
  throw new AiError("AI service is not configured.", "NOT_CONFIGURED");
}

/** Pulls the first JSON object out of a model answer. */
export function parseJsonLoose(text: string): any {
  try { return JSON.parse(text); } catch { /* fall through */ }
  const m = text.match(/\{[\s\S]*\}/);
  if (!m) throw new AiError("AI returned an unreadable answer.");
  try { return JSON.parse(m[0]); } catch { throw new AiError("AI returned an unreadable answer."); }
}
