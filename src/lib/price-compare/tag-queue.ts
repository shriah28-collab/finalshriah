// Browser side of the AI tag job: keeps calling the server batch until nothing is left, and
// gives the Matching Rules "AI tags" panel its numbers and tag edits.
import { supabase } from "@/integrations/supabase/client";

import { aiTagBatch } from "@/lib/pc-tags.functions";
import { tagKey, tagLang } from "./tags";
import { resetSearchIndex } from "./smart-search";

// The generated types do not know the newer Price Compare tables yet, so these calls are untyped.
const db = supabase as any;

let running = false;
let stopAsked = false;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const isTagQueueRunning = () => running;
export function stopTagQueue() { stopAsked = true; }

/** Runs the job until no product is left (or the user pauses it). Safe to call many times. */
export async function kickTagQueue(): Promise<void> {
  if (running) return;
  running = true;
  stopAsked = false;
  let idle = 0;
  try {
    while (!stopAsked) {
      const r = await aiTagBatch({ data: { limit: 2 } });
      if (!r.processed) { if (++idle >= 2) break; await sleep(4000); continue; }
      idle = 0;
      await sleep(1200);
    }
  } catch {
    // network / AI error: stop quietly; the next visit to Price Compare starts it again
  } finally {
    running = false;
  }
}

export type TagSummary = {
  total: number; completed: number; processing: number; pending: number; failed: number;
  tags: number; costUsd: number;
};

export async function loadTagSummary(): Promise<TagSummary> {
  const [prods, tags, usage] = await Promise.all([
    db.from("price_compare_products").select("tag_status"),
    db.from("price_compare_ai_tags").select("id", { count: "exact", head: true }),
    db.from("ai_usage_log").select("cost_usd").eq("feature", "Product tags"),
  ]);
  if (prods.error) throw prods.error;
  const rows = (prods.data ?? []) as { tag_status: string }[];
  const count = (s: string) => rows.filter((r) => r.tag_status === s).length;
  return {
    total: rows.length,
    completed: count("completed"),
    processing: count("processing"),
    pending: count("pending"),
    failed: count("failed"),
    tags: tags.count ?? 0,
    costUsd: ((usage.data ?? []) as { cost_usd: number }[]).reduce((a, x) => a + Number(x.cost_usd || 0), 0),
  };
}

/** Failed products get a fresh set of attempts. */
export async function retryFailedTags() {
  const { error } = await db.from("price_compare_products")
    .update({ tag_status: "pending", tag_attempts: 0, tag_error: null }).eq("tag_status", "failed");
  if (error) throw error;
}

/** Re-generate one product's AI tags (manual tags stay). */
export async function regenerateProductTags(productId: string) {
  const { error } = await db.from("price_compare_products")
    .update({ tag_status: "pending", tag_attempts: 0, tag_error: null }).eq("id", productId);
  if (error) throw error;
  resetSearchIndex();
}

export type ProductTag = { id: string; tag: string; lang: string | null; source: "ai" | "manual"; enabled: boolean };

export async function loadProductTags(productId: string): Promise<ProductTag[]> {
  const { data, error } = await db.from("price_compare_ai_tags")
    .select("id,tag,lang,source,enabled").eq("product_id", productId).order("tag");
  if (error) throw error;
  return (data ?? []) as ProductTag[];
}

export async function setProductTagEnabled(id: string, enabled: boolean) {
  const { error } = await db.from("price_compare_ai_tags").update({ enabled }).eq("id", id);
  if (error) throw error;
  resetSearchIndex();
}

export async function deleteProductTag(id: string) {
  const { error } = await db.from("price_compare_ai_tags").delete().eq("id", id);
  if (error) throw error;
  resetSearchIndex();
}

/** A tag typed by a user. Kept on regenerate because source = 'manual'. */
export async function addManualTag(productId: string, text: string) {
  const tag = text.replace(/\s+/g, " ").trim();
  const key = tagKey(tag);
  if (!key) throw new Error("Empty tag");
  const { error } = await db.from("price_compare_ai_tags")
    .upsert({ product_id: productId, tag, tag_key: key, lang: tagLang(tag), source: "manual", enabled: true },
      { onConflict: "product_id,tag_key" });
  if (error) throw error;
  resetSearchIndex();
}
