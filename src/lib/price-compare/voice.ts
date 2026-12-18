// Price Compare voice search helpers: phone's own Google recogniser (app), clean recording (browser),
// and the shop's learned "what we say → which product" memory.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { supabase } from "@/integrations/supabase/client";

type SpeechApi = {
  listen(o: { lang?: string }): Promise<{ matches: string[] }>;
  stop(): Promise<void>;
  addListener(ev: "level", fn: (e: { v: number }) => void): Promise<{ remove: () => void }>;
  addListener(ev: "partial", fn: (e: { text: string }) => void): Promise<{ remove: () => void }>;
};
const Speech = registerPlugin<SpeechApi>("Speech");

/** Same rule as pc_voice_learn() in the database. */
export function voiceKey(s: string): string {
  return s.toLowerCase().replace(/[.,!?।"'“”:;-]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 120);
}

export function nativeSpeechAvailable(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("Speech"); } catch { return false; }
}

/**
 * Phone's Google recogniser with NO popup — the mic just turns on. Up to 5 guesses; [] when nothing heard.
 * onLevel 0…1 for the live meter, onPartial shows words while speaking.
 */
export async function nativeListen(onLevel?: (v: number) => void, onPartial?: (t: string) => void): Promise<string[]> {
  const subs: { remove: () => void }[] = [];
  try {
    if (onLevel) subs.push(await Speech.addListener("level", (e) => onLevel(Number(e.v) || 0)));
    if (onPartial) subs.push(await Speech.addListener("partial", (e) => onPartial(e.text)));
    const r = await Speech.listen({});
    return (r.matches ?? []).map((s) => s.trim()).filter(Boolean);
  } catch (e: any) {
    if (e?.code === "CANCELLED" || /cancel/i.test(String(e?.message))) return [];
    throw e;
  } finally {
    subs.forEach((x) => x.remove());
    onLevel?.(0);
  }
}
export function nativeStop() { void Speech.stop().catch(() => {}); }

export type VoiceMemory = { id?: string; key: string; heard: string; name: string; productId: string; hits: number; manual: boolean }[];

export async function loadVoiceMemory(): Promise<VoiceMemory> {
  const { data } = await (supabase as any)
    .from("price_compare_voice_aliases")
    .select("id,heard_key,heard,hits,manual,product_id,price_compare_products(name)")
    .order("hits", { ascending: false })
    .limit(400);
  return (data ?? [])
    .filter((r: any) => r.price_compare_products?.name)
    .map((r: any) => ({ id: r.id, key: r.heard_key, heard: r.heard ?? r.heard_key, name: r.price_compare_products.name, productId: r.product_id, hits: r.hits, manual: !!r.manual }));
}

function lev(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/** 0…1 how alike two words / phrases look. */
export function alike(a: string, b: string): number {
  if (!a || !b) return 0;
  return 1 - lev(a, b) / Math.max(a.length, b.length);
}

/** A product we already learned for this phrase — exact, or close enough ("kukar" ≈ "cooker", "kudrot" ≈ "kudrat"). */
export function learnedMatch(heard: string[], mem: VoiceMemory): string | null {
  let best: { name: string; s: number; hits: number } | null = null;
  for (const h of heard) {
    const k = voiceKey(h);
    if (!k) continue;
    for (const m of mem) {
      const s = m.key === k ? 1 : alike(k, m.key);
      if (s >= 0.8 && (!best || s > best.s || (s === best.s && m.hits > best.hits))) best = { name: m.name, s, hits: m.hits };
    }
  }
  return best?.name ?? null;
}

const words = (s: string) => voiceKey(s).split(" ").filter((w) => w.length >= 2);

/**
 * Short list for the AI: products whose words look like what was heard (e.g. "cooker" → CROCKER),
 * plus products taught for similar phrases. Non-Latin speech (Bengali / Arabic letters) → whole list.
 */
export function voiceCandidates(heard: string[], names: string[], mem: VoiceMemory, max = 15): string[] {
  const latin = heard.some((h) => /[a-z]{2,}/i.test(h));
  if (!latin || names.length <= max) return names;
  const hw = [...new Set(heard.flatMap(words))].filter((w) => w.length >= 3);
  const scored = names.map((n) => {
    const nw = words(n);
    let s = 0;
    for (const w of hw) { let b = 0; for (const x of nw) b = Math.max(b, alike(w, x), x.startsWith(w) || w.startsWith(x) ? 0.85 : 0); s = Math.max(s, b); }
    return { n, s };
  });
  for (const m of mem) {
    const sim = Math.max(...heard.map((h) => alike(voiceKey(h), m.key)));
    const row = scored.find((x) => x.n === m.name);
    if (row && sim >= 0.5) row.s = Math.max(row.s, sim + 0.1);
  }
  return scored.sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.n);
}

export async function learnVoice(heard: string, productId: string) {
  if (!heard.trim()) return;
  await (supabase as any).rpc("pc_voice_learn", { p_heard: heard, p_product: productId });
}

/**
 * Browser recording with noise suppression; stops by itself ~1.1 s after you stop talking
 * (or after 8 s, or when stop() is called). onLevel gets 0…1 for a live meter.
 */
export function startCleanRecording(onLevel: (v: number) => void): { stop: () => void; done: Promise<Blob | null> } {
  let stopFn = () => {};
  const done = (async () => {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
    });
    const ac = new AudioContext();
    await ac.resume().catch(() => {});
    const vad = ac.state === "running"; // if the level can't be read, just record up to 6 s
    const src = ac.createMediaStreamSource(stream);
    const an = ac.createAnalyser(); an.fftSize = 1024; src.connect(an);
    const buf = new Float32Array(an.fftSize);
    const mr = new MediaRecorder(stream);
    const chunks: BlobPart[] = [];
    mr.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const started = Date.now();
    let spoke = false, lastLoud = Date.now(), noise = 0.01, raf = 0;
    const tick = () => {
      if (!vad) { if (Date.now() - started > 6000) { spoke = true; stopFn(); return; } raf = requestAnimationFrame(tick); return; }
      an.getFloatTimeDomainData(buf);
      let sum = 0; for (const v of buf) sum += v * v;
      const rms = Math.sqrt(sum / buf.length);
      if (!spoke) noise = noise * 0.95 + rms * 0.05;
      const loud = rms > Math.max(0.02, noise * 3);
      if (loud) { spoke = true; lastLoud = Date.now(); }
      onLevel(Math.min(1, rms * 8));
      const t = Date.now();
      if ((spoke && t - lastLoud > 1100) || t - started > 8000 || (!spoke && t - started > 5000)) { stopFn(); return; }
      raf = requestAnimationFrame(tick);
    };
    const result = new Promise<Blob | null>((res) => {
      mr.onstop = () => {
        cancelAnimationFrame(raf); onLevel(0);
        stream.getTracks().forEach((tr) => tr.stop()); void ac.close();
        res((spoke || !vad) && chunks.length ? new Blob(chunks, { type: mr.mimeType || "audio/webm" }) : null);
      };
    });
    stopFn = () => { if (mr.state === "recording") mr.stop(); };
    mr.start(); raf = requestAnimationFrame(tick);
    return result;
  })();
  return { stop: () => stopFn(), done };
}

/** Owner teaches: "when someone says this, it means that product". */
export async function teachVoice(productId: string, phrases: string[]) {
  for (const p of phrases) {
    const k = voiceKey(p);
    if (!k) continue;
    const { error } = await (supabase as any).from("price_compare_voice_aliases")
      .upsert({ heard_key: k, heard: p.trim(), product_id: productId, hits: 100, manual: true }, { onConflict: "heard_key,product_id" });
    if (error) throw error;
  }
}
export async function deleteVoiceAlias(id: string) {
  const { error } = await (supabase as any).from("price_compare_voice_aliases").delete().eq("id", id);
  if (error) throw error;
}
