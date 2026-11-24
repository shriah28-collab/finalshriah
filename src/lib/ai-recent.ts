// Every question typed into Ask AI, kept ONLY in this phone's browser (localStorage). Never sent to the database.
const KEY = "ai-recent-questions-v1";
const MAX = 200;
export type RecentQ = { id: string; text: string; at: number };

export function loadRecent(): RecentQ[] {
  try { const a = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(a) ? a : []; } catch { return []; }
}
function save(list: RecentQ[]) { try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX))); } catch { /* storage unavailable */ } }
export function pushRecent(text: string) {
  const t = text.trim(); if (!t) return;
  const list = loadRecent().filter((x) => x.text.toLowerCase() !== t.toLowerCase());
  save([{ id: Math.random().toString(36).slice(2, 9), text: t, at: Date.now() }, ...list]);
}
export function removeRecent(id: string) { save(loadRecent().filter((x) => x.id !== id)); }
export function clearRecent() { try { localStorage.removeItem(KEY); } catch { /* ignore */ } }
