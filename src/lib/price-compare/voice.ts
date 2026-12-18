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

export type VoiceMemory = { key: string; heard: string; name: string; productId: string; hits: number }[];

export async function loadVoiceMemory(): Promise<VoiceMemory> {
  const { data } = await (supabase as any)
    .from("price_compare_voice_aliases")
    .select("heard_key,heard,hits,product_id,price_compare_products(name)")
    .order("hits", { ascending: false })
    .limit(400);
  return (data ?? [])
    .filter((r: any) => r.price_compare_products?.name)
    .map((r: any) => ({ key: r.heard_key, heard: r.heard ?? r.heard_key, name: r.price_compare_products.name, productId: r.product_id, hits: r.hits }));
}

/** A product we already learned for exactly this phrase (most used wins). */
export function learnedMatch(heard: string[], mem: VoiceMemory): string | null {
  for (const h of heard) {
    const k = voiceKey(h);
    const hit = mem.find((m) => m.key === k);
    if (hit) return hit.name;
  }
  return null;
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
