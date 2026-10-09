import { useEffect, useState } from "react";
const KEY = "pm.header-shop";
const EVT = "pm-header-shop";
/** Page-level Shop context for Purchaser Management. Only ever resolves to an id in `allowed`. */
export function pickHeaderShop(saved: string | null, allowed: string[]) {
  return saved && allowed.includes(saved) ? saved : allowed[0] ?? "";
}
export function useHeaderShop(allowed: string[]) {
  const [saved, setSaved] = useState<string | null>(null);
  useEffect(() => {
    const read = () => { try { setSaved(localStorage.getItem(KEY)); } catch { /* ignore */ } };
    read(); window.addEventListener(EVT, read); return () => window.removeEventListener(EVT, read);
  }, []);
  const shop = pickHeaderShop(saved, allowed);
  const set = (id: string) => { try { localStorage.setItem(KEY, id); } catch { /* ignore */ } setSaved(id); window.dispatchEvent(new Event(EVT)); };
  return [shop, set] as const;
}
