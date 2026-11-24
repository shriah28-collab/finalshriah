import { useEffect } from "react";

const EDITABLE = "input:not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=button]):not([type=submit]), textarea, select, [contenteditable=true]";

/**
 * Phone keyboard helper: keeps the focused field visible (centered) when the on-screen keyboard
 * opens — inside bottom sheets and pop-ups too. Layout itself is resized by the viewport meta
 * (interactive-widget=resizes-content), so bottom sheets sit above the keyboard.
 */
export function KeyboardAssist() {
  useEffect(() => {
    if (typeof window === "undefined" || !("ontouchstart" in window)) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const reveal = () => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || !el.matches?.(EDITABLE)) return;
      // Only move the page when the field is really hidden (under the keyboard or off-screen).
      // Always scrolling to the centre made the screen jump every time you tapped the next field.
      const vp = window.visualViewport;
      const top = vp?.offsetTop ?? 0;
      const height = vp?.height ?? window.innerHeight;
      const r = el.getBoundingClientRect();
      const margin = 16;
      if (r.top >= top + margin && r.bottom <= top + height - margin) return;
      try { el.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "auto" }); } catch { /* old browser */ }
    };
    const later = (ms: number) => { clearTimeout(t); t = setTimeout(reveal, ms); };
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement | null;
      if (el?.matches?.(EDITABLE)) later(300); // wait for the keyboard animation
    };
    const vv = window.visualViewport;
    const onResize = () => later(250);
    document.addEventListener("focusin", onFocus);
    vv?.addEventListener("resize", onResize);
    return () => {
      clearTimeout(t);
      document.removeEventListener("focusin", onFocus);
      vv?.removeEventListener("resize", onResize);
    };
  }, []);
  return null;
}
