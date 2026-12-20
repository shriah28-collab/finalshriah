import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { aiFreeThenClaude, AiError } from "@/lib/ai.server";
import { cleanTags, MIN_GOOD_TAGS, parseTagList, TAG_SYSTEM_PROMPT, tagUserPrompt } from "@/lib/price-compare/tags";

const STALE_MS = 10 * 60_000;     // a 'processing' product older than this was interrupted → pending again
const RETRY_GAP_MS = 5 * 60_000;  // a failed product waits this long before the next automatic try
const MAX_ATTEMPTS = 3;

/**
 * Background tag job, one small batch per call. The browser calls it again and again until it
 * reports 0 processed, so a closed tab just pauses it; the state lives in price_compare_products.
 * Claims each product atomically, so two tabs never generate the same product twice.
 */
export const aiTagBatch = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((i) => z.object({ limit: z.number().int().min(1).max(3).default(2) }).parse(i))
  .handler(async ({ data, context }) => {
    const sb = (context as any).supabase;
    const userId = (context as any).userId as string;
    const now = Date.now();

    await sb.from("price_compare_products").update({ tag_status: "pending", tag_started_at: null })
      .eq("tag_status", "processing").lt("tag_started_at", new Date(now - STALE_MS).toISOString());

    const { data: rows, error } = await sb.from("price_compare_products")
      .select("id,name,brand,unit,barcode,category,notes,tag_attempts,tag_status,tag_started_at")
      .or(`tag_status.eq.pending,and(tag_status.eq.failed,tag_attempts.lt.${MAX_ATTEMPTS},tag_started_at.lt.${new Date(now - RETRY_GAP_MS).toISOString()})`)
      .order("created_at", { ascending: false })
      .limit(data.limit);
    if (error) throw new Error(error.message);

    let done = 0, failed = 0;
    for (const p of rows ?? []) {
      const attempts = (p.tag_attempts ?? 0) + 1;
      const { data: claimed } = await sb.from("price_compare_products")
        .update({ tag_status: "processing", tag_started_at: new Date().toISOString(), tag_attempts: attempts })
        .eq("id", p.id).eq("tag_status", p.tag_status).select("id");
      if (!claimed?.length) continue;

      try {
        const { text } = await aiFreeThenClaude(
          { system: TAG_SYSTEM_PROMPT, user: tagUserPrompt(p), maxTokens: 3000, tier: "fast", feature: "Product tags", userId },
          (t) => cleanTags(parseTagList(t), p).length >= MIN_GOOD_TAGS,
        );
        const tags = cleanTags(parseTagList(text), p);
        if (tags.length < MIN_GOOD_TAGS) {
          // Not good enough: flag for review instead of filling the list with weak tags.
          await sb.from("price_compare_products").update({
            tag_status: "failed", tag_attempts: MAX_ATTEMPTS, tag_started_at: new Date().toISOString(),
            tag_error: `needs review: only ${tags.length} good tags`,
          }).eq("id", p.id);
          failed++;
          continue;
        }
        // Replace only the AI tags. Manual tags and voice / name rules are separate tables and are never touched.
        const { error: delErr } = await sb.from("price_compare_ai_tags").delete().eq("product_id", p.id).eq("source", "ai");
        if (delErr) throw new Error(delErr.message);
        const payload = tags.map((t) => ({ product_id: p.id, tag: t.tag, tag_key: t.key, lang: t.lang, source: "ai", enabled: true }));
        for (let i = 0; i < payload.length; i += 100) {
          const { error: insErr } = await sb.from("price_compare_ai_tags")
            .upsert(payload.slice(i, i + 100), { onConflict: "product_id,tag_key", ignoreDuplicates: true });
          if (insErr) throw new Error(insErr.message);
        }
        await sb.from("price_compare_products").update({
          tag_status: "completed", tag_error: null, tag_started_at: null, tags_done_at: new Date().toISOString(),
        }).eq("id", p.id);
        done++;
      } catch (e) {
        const msg = e instanceof AiError ? e.message : (e as Error)?.message ?? "unknown error";
        await sb.from("price_compare_products").update({
          tag_status: "failed", tag_error: String(msg).slice(0, 300), tag_started_at: new Date().toISOString(),
        }).eq("id", p.id);
        failed++;
      }
    }
    return { processed: done + failed, done, failed };
  });
