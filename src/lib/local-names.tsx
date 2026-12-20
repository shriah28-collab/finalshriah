// Shows product / company names in the user's language (Bangla for now) when the app language is Bangla.
// Names are collected from the screen, asked from the server in small batches and remembered on this device.
import { useEffect, useSyncExternalStore } from "react";
import { useI18n } from "@/lib/i18n";
import { translateNames } from "@/lib/name-translate.functions";

const LS = "bn-names-v1";
const map = new Map<string, string>();
const asked = new Set<string>();
const subs = new Set<() => void>();
let ver = 0;
let pending = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;

if (typeof window !== "undefined") { try { const s = JSON.parse(localStorage.getItem(LS) || "{}"); for (const k in s) map.set(k, s[k]); } catch { /* none */ } }

function emit() { ver++; subs.forEach((f) => f()); }
function save() { try { localStorage.setItem(LS, JSON.stringify(Object.fromEntries([...map].slice(-3000)))); } catch { /* full */ } }

function flush() {
  timer = null;
  const batch = [...pending].slice(0, 15);
  batch.forEach((n) => pending.delete(n));
  if (!batch.length) return;
  translateNames({ data: { names: batch, lang: "bn" } })
    .then((r) => { for (const [k, v] of Object.entries(r.map ?? {})) map.set(k, v); save(); emit(); })
    .catch(() => { /* keep English */ })
    .finally(() => { if (pending.size) timer = setTimeout(flush, 50); });
}

function request(name: string) {
  const n = name.trim();
  if (!n || map.has(n) || asked.has(n)) return;
  asked.add(n);
  pending.add(n);
  if (!timer) timer = setTimeout(flush, 200);
}

function useVersion() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => ver, () => 0);
}

/** Bangla name already known on this device (for search), or "". */
export function cachedLocalName(name: string): string { return map.get(name.trim()) ?? ""; }

/** Returns a function that gives the local-language name (falls back to the original). */
export function useLocalName(): (name?: string | null) => string {
  const { lang } = useI18n();
  useVersion();
  return (name) => {
    const n = (name ?? "").trim();
    if (!n || lang !== "bn") return name ?? "";
    const hit = map.get(n);
    if (hit) return hit;
    request(n);
    return n;
  };
}

/** Asks the Arabic-sound readings for names now, whatever the app language (so search finds them). */
export function prefetchReadings(names: (string | null | undefined)[]) { names.forEach((n) => n && request(n)); }

/** Pre-asks a list of names (e.g. a whole product list) so they come back in one batch. */
export function usePrefetchLocalNames(names: (string | null | undefined)[]) {
  const { lang } = useI18n();
  const key = names.join("\u0001");
  useEffect(() => { if (lang === "bn") names.forEach((n) => n && request(n)); }, [lang, key]); // eslint-disable-line react-hooks/exhaustive-deps
}

/** Inline name in the user's language. */
export function LName({ text }: { text?: string | null }) {
  const ln = useLocalName();
  return <>{ln(text) || text || ""}</>;
}
