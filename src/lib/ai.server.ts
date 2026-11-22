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
};

const ANTHROPIC_MODEL = { fast: "claude-haiku-5-5", smart: "claude-sonnet-5-5" } as const;
const WORKERS_AI_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

async function workersAiBinding(): Promise<any | null> {
  try {
    const mod: any = await import(/* @vite-ignore */ "cloudflare:workers");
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
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: ANTHROPIC_MODEL[r.tier ?? "fast"], max_tokens: r.maxTokens ?? 1500, system: r.system, messages: [{ role: "user", content }] }),
  });
  if (res.status === 429) throw new AiError("AI is busy right now. Try again shortly.", "RATE_LIMITED");
  if (res.status === 402 || res.status === 401 || res.status === 403) throw new AiError("AI service key or credits problem. Check the Anthropic account.", "CREDITS");
  if (!res.ok) throw new AiError(`AI service is unavailable (${res.status}).`);
  const j: any = await res.json();
  return (j?.content ?? []).filter((c: any) => c.type === "text").map((c: any) => c.text).join("").trim();
}

async function viaWorkersAi(ai: any, r: AiRequest): Promise<string> {
  if (r.imageDataUrl) throw new AiError("Reading photos needs the ANTHROPIC_API_KEY secret to be added in Cloudflare.", "IMAGE_UNSUPPORTED");
  try {
    const out = await ai.run(WORKERS_AI_MODEL, {
      messages: [{ role: "system", content: r.system }, { role: "user", content: r.user }],
      max_tokens: r.maxTokens ?? 400,
      temperature: 0.1,
    });
    const raw = typeof out === "string" ? out : out?.response ?? out?.result?.response ?? "";
    // Workers AI hands back an already-parsed object when the answer looks like JSON.
    return (typeof raw === "string" ? raw : JSON.stringify(raw ?? "")).trim();
  } catch (e: any) {
    throw new AiError(`AI service is unavailable (${String(e?.message ?? e).slice(0, 120)}).`);
  }
}

export async function aiComplete(r: AiRequest): Promise<string> {
  const key = process.env.ANTHROPIC_API_KEY;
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
