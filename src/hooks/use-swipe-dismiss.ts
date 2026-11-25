import { useCallback, useEffect, useRef } from "react";
import { useConfirmOptional } from "@/hooks/use-confirm";

/**
 * Mobile-only "pull down to close" for popups / modals.
 *
 * Rules
 *  - Phones only (viewport < 768px, real touch events). Desktop is untouched.
 *  - Popup that does NOT scroll  -> drag from anywhere closes it.
 *  - Popup that scrolls          -> only a drag that starts in the top header strip
 *                                   (while scrolled to the very top) closes it, so normal
 *                                   scrolling inside lists / forms never closes anything.
 *  - Never starts from inputs, textareas, selects, sliders, maps, canvases, or anything
 *    marked data-no-swipe, and never from inside a nested scroller that is scrolled.
 *  - If the user typed / changed anything inside, they are asked before it closes.
 */

const HEADER_ZONE = 76; // px from the top edge of a scrollable popup
const MAX_W = 767;
const CLOSE_DIST = 110;
const CLOSE_VELOCITY = 0.55; // px / ms

const NO_START =
  "input,textarea,select,[contenteditable=true],[role=slider],[role=combobox],canvas,.maplibregl-map,.leaflet-container,[data-no-swipe]";
const NO_DIRTY =
  "input[type=search],[cmdk-input],[role=combobox],[role=searchbox],[data-no-dirty]";

function isScrollable(el: HTMLElement) {
  const oy = getComputedStyle(el).overflowY;
  return (oy === "auto" || oy === "scroll") && el.scrollHeight > el.clientHeight + 2;
}

function scrolledAncestor(from: HTMLElement | null, root: HTMLElement) {
  for (let n: HTMLElement | null = from; n && n !== root; n = n.parentElement) {
    if (isScrollable(n) && n.scrollTop > 2) return true;
    const ox = getComputedStyle(n).overflowX;
    if ((ox === "auto" || ox === "scroll") && n.scrollWidth > n.clientWidth + 2) return true;
  }
  return false;
}

// Dirty flag survives ref re-attachments (React may call a callback ref again on re-render).
const DIRTY = new WeakMap<HTMLElement, boolean>();

export type SwipeDismissOptions = {
  /** Called to actually close. Defaults to dispatching Escape (Radix dialogs/sheets). */
  onClose?: () => void;
  /** Turn the gesture off (e.g. side drawers, mandatory gates). */
  disabled?: boolean;
  /** Ask before closing when the user typed something (default true). Viewers/pickers pass false. */
  confirmDirty?: boolean;
};

export function pressEscape() {
  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true }));
}

/** Returns a callback ref — put it on the popup panel element. */
export function useSwipeDismiss(opts: SwipeDismissOptions = {}) {
  const confirm = useConfirmOptional();
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const confirmRef = useRef(confirm);
  confirmRef.current = confirm;
  const cleanup = useRef<(() => void) | null>(null);

  useEffect(() => () => { cleanup.current?.(); cleanup.current = null; }, []);

  return useCallback((el: HTMLElement | null) => {
    cleanup.current?.();
    cleanup.current = null;
    if (!el) return;

    let sy = 0, sx = 0, st = 0, dy = 0;
    let mode: "idle" | "pending" | "drag" | "ignore" = "idle";

    const onInput = (e: Event) => {
      if (!e.isTrusted) return;
      const t = e.target as HTMLElement | null;
      if (t && t.closest && t.closest(NO_DIRTY)) return;
      DIRTY.set(el, true);
    };
    const setY = (v: number, anim: boolean) => {
      el.style.transition = anim ? "transform 180ms ease-out, opacity 180ms ease-out" : "none";
      el.style.transform = `translateY(${v}px)`;
    };
    const reset = () => {
      el.style.transition = "transform 180ms ease-out, opacity 180ms ease-out";
      el.style.transform = "translateY(0px)";
      el.style.opacity = "";
      window.setTimeout(() => { el.style.transition = ""; el.style.transform = ""; }, 200);
    };
    const doClose = () => {
      (optsRef.current.onClose ?? pressEscape)();
      // If something vetoed the close (still mounted), put it back.
      window.setTimeout(() => { if (el.isConnected) reset(); }, 350);
    };

    const onStart = (e: TouchEvent) => {
      mode = "ignore";
      if (optsRef.current.disabled) return;
      // The innermost popup owns the gesture; outer popups must not react to the same touch.
      if ((e as any).__swipeOwned) return;
      (e as any).__swipeOwned = true;
      if (window.innerWidth > MAX_W || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target.closest(NO_START)) return;
      if (scrolledAncestor(target, el)) return;
      const t = e.touches[0];
      const rect = el.getBoundingClientRect();
      let inScroller = false;
      for (let n: HTMLElement | null = target; n; n = n.parentElement) {
        if (isScrollable(n)) { inScroller = true; break; }
        if (n === el) break;
      }
      if (inScroller || isScrollable(el)) {
        if (el.scrollTop > 4) return;
        if (t.clientY - rect.top > HEADER_ZONE) return;
      }
      sy = t.clientY; sx = t.clientX; st = performance.now(); dy = 0;
      mode = "pending";
    };
    const onMove = (e: TouchEvent) => {
      if (mode === "idle" || mode === "ignore") return;
      const t = e.touches[0];
      const ddy = t.clientY - sy;
      const ddx = t.clientX - sx;
      if (mode === "pending") {
        if (Math.abs(ddx) > 10 && Math.abs(ddx) > Math.abs(ddy)) { mode = "ignore"; return; }
        if (ddy < -8) { mode = "ignore"; return; }
        if (ddy < 10) return;
        mode = "drag";
      }
      dy = Math.max(0, ddy);
      if (e.cancelable) e.preventDefault();
      setY(dy, false);
      el.style.opacity = String(Math.max(0.35, 1 - dy / 600));
    };
    const onEnd = async () => {
      if (mode !== "drag") { mode = "idle"; return; }
      mode = "idle";
      const dt = Math.max(1, performance.now() - st);
      const fast = dy > 50 && dy / dt > CLOSE_VELOCITY;
      if (dy < CLOSE_DIST && !fast) { reset(); return; }
      if (DIRTY.get(el) && optsRef.current.confirmDirty !== false && confirmRef.current) {
        reset();
        const ok = await confirmRef.current({
          title: "Close without saving?",
          description: "What you entered here will be lost.",
          confirmText: "Discard",
          cancelText: "Keep editing",
          tone: "warning",
        });
        if (ok) window.setTimeout(doClose, 170);
        return;
      }
      setY(window.innerHeight, true);
      el.style.opacity = "0";
      window.setTimeout(doClose, 170);
    };

    el.addEventListener("input", onInput, true);
    el.addEventListener("change", onInput, true);
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd, { passive: true });
    el.addEventListener("touchcancel", onEnd, { passive: true });
    cleanup.current = () => {
      el.removeEventListener("input", onInput, true);
      el.removeEventListener("change", onInput, true);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
    };
  }, []);
}

/** Merge several refs (forwarded ref + swipe ref). */
export function mergeRefs<T>(...refs: Array<React.Ref<T> | undefined>) {
  return (node: T | null) => {
    for (const r of refs) {
      if (typeof r === "function") r(node);
      else if (r) (r as React.MutableRefObject<T | null>).current = node;
    }
  };
}
