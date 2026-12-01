// Runtime UI translator: swaps visible English text for Arabic / Bangla using ui-translations.tsv (en<TAB>ar<TAB>bn).
// Works on text nodes and common attributes, restores English when the language is switched back.
import type { Lang } from "@/lib/i18n";

type Table = Map<string, string>;
const tables: Partial<Record<Lang, Table>> = {};
const phraseRx: Partial<Record<Lang, RegExp>> = {};
let loading: Promise<void> | null = null;

async function load() {
  if (tables.ar) return;
  loading ??= import("./ui-translations.tsv?raw").then(m => {
    const ar: Table = new Map(), bn: Table = new Map();
    for (const line of (m.default as string).split("\n")) {
      const [en, a, b] = line.split("\t");
      if (!en) continue;
      const k = en.trim().toLowerCase();
      if (a) ar.set(k, a.trim());
      if (b) bn.set(k, b.trim());
    }
    tables.ar = ar; tables.bn = bn; langOf.set(ar, "ar"); langOf.set(bn, "bn");
    for (const [l, t] of [["ar", ar], ["bn", bn]] as const) {
      const keys = [...t.keys()].filter(k => k.length >= 4 && /^[a-z]/.test(k)).sort((a, b) => b.length - a.length)
        .map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
      phraseRx[l] = new RegExp("(?<![A-Za-z])(" + keys.join("|") + ")(?![A-Za-z])", "gi");
    }
  });
  await loading;
}

const ATTRS = ["placeholder", "title", "aria-label", "alt"] as const;
const origText = new WeakMap<Text, string>();
const origAttr = new WeakMap<Element, Record<string, string>>();
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "CODE", "PRE"]);

const langOf = new WeakMap<Table, Lang>();
function lookup(table: Table, raw: string): string | null {
  const full = lookupExact(table, raw);
  if (full) return full;
  const t = raw.trim();
  const rx = phraseRx[langOf.get(table) as Lang];
  if (!rx || !t || t.length > 160 || !/[A-Za-z]{3}/.test(t)) return null;
  rx.lastIndex = 0;
  let changed = false;
  const out = t.replace(rx, m => { const h = table.get(m.toLowerCase()); if (h) { changed = true; return h; } return m; });
  return changed ? out : null;
}
function lookupExact(table: Table, raw: string): string | null {
  const t = raw.trim();
  if (!t || t.length > 120) return null;
  const hit = table.get(t.toLowerCase().replace(/\s+/g, " "));
  if (hit) return hit;
  // "Label *" / "Label:" variants
  const m = t.match(/^(.*?)(\s*[*:…]+)$/);
  if (m) { const h = table.get(m[1].toLowerCase().trim()); if (h) return h + m[2]; }
  return null;
}

function inSkipped(el: Element | null) {
  for (let e = el; e; e = e.parentElement) if (SKIP.has(e.tagName) || e.hasAttribute("data-no-translate")) return true;
  return false;
}

function doText(node: Text, table: Table | null) {
  const stored = origText.get(node);
  const cur = node.nodeValue ?? "";
  if (stored !== undefined && table) {
    // already translated by us and still showing our translation → keep; if React changed it, re-evaluate below
    const tr = lookup(table, stored);
    if (tr && cur.includes(tr)) return;
  }
  if (!table) { if (stored !== undefined) { node.nodeValue = stored; origText.delete(node); } return; }
  if (inSkipped(node.parentElement)) return;
  const tr = lookup(table, cur);
  if (!tr) return;
  origText.set(node, cur);
  node.nodeValue = cur.replace(cur.trim(), tr);
}

function doAttrs(el: Element, table: Table | null) {
  const saved = origAttr.get(el) ?? {};
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (v == null) continue;
    if (!table) { if (a in saved) { el.setAttribute(a, saved[a]); } continue; }
    if (a in saved && lookup(table, saved[a]) === v) continue;
    const tr = lookup(table, v);
    if (tr) { saved[a] = v; el.setAttribute(a, tr); }
  }
  if (Object.keys(saved).length) origAttr.set(el, saved);
  if (!table) origAttr.delete(el);
}

function walk(root: Node, table: Table | null) {
  if (root.nodeType === 3) { doText(root as Text, table); return; }
  if (root.nodeType !== 1) return;
  const el = root as Element;
  if (SKIP.has(el.tagName)) return;
  doAttrs(el, table);
  for (const c of Array.from(el.childNodes)) walk(c, table);
}

let observer: MutationObserver | null = null;

/** Start translating the document for `lang`; returns a stop function. */
export function startDomTranslation(lang: Lang): () => void {
  if (typeof document === "undefined") return () => {};
  observer?.disconnect(); observer = null;
  let stopped = false;
  const apply = (table: Table | null) => {
    walk(document.body, table);
    if (!table) return;
    let busy = false;
    observer = new MutationObserver(muts => {
      if (busy) return; busy = true;
      try {
        for (const m of muts) {
          if (m.type === "characterData") doText(m.target as Text, table);
          else if (m.type === "attributes") doAttrs(m.target as Element, table);
          else m.addedNodes.forEach(n => walk(n, table));
        }
      } finally { setTimeout(() => { busy = false; }, 0); }
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
  };
  if (lang === "en") { apply(null); return () => {}; }
  load().then(() => { if (!stopped) { walk(document.body, null); apply(tables[lang] ?? null); } });
  return () => { stopped = true; observer?.disconnect(); observer = null; };
}
