import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Integrates an overlay (dialog / sheet / drawer / fullscreen viewer) with the
 * browser history stack so that the hardware / browser Back button closes the
 * topmost overlay before navigating away from the page.
 *
 * Behavior:
 *  - When `open` becomes true, a sentinel entry is pushed onto window.history.
 *  - Pressing Back fires popstate → we pop the topmost overlay and call its
 *    onOpenChange(false). The page itself is NOT navigated.
 *  - When the overlay is closed programmatically (X button, outside click,
 *    Escape, action button), we transparently rewind the sentinel entry so the
 *    history stack stays clean.
 *  - Nested overlays work: each push adds its own entry, Back unwinds them in
 *    LIFO order, only then leaves the page.
 *
 * Safe to call with `open` undefined (no-op) for uncontrolled primitives.
 */

type Entry = { id: number; close: () => void; fromPop: boolean };

const stack: Entry[] = [];
let initialized = false;
let suppressNextPop = false;
// Sentinel entries whose overlay was closed programmatically while newer history
// entries sat above them. They cannot be removed, so Back auto-skips over them.
const dead = new Set<number>();
// Overlays whose Back step was used but which may have refused to close (e.g. "Close without
// saving?" → Keep editing). They get a new sentinel, so the next Back does not leave the page.
const unsettled: Entry[] = [];

function restoreRefused() {
  if (!unsettled.length) return;
  window.setTimeout(() => {
    // Closed overlays removed themselves from the list. While something newer (the question itself)
    // is open, wait: this runs again after that one closes.
    if (!unsettled.length || suppressNextPop) return;
    const oldest = Math.min(...unsettled.map((e) => e.id));
    if (stack.some((e) => e.id > oldest)) return;
    for (const entry of unsettled.splice(0).sort((a, b) => a.id - b.id)) {
      entry.fromPop = false;
      stack.push(entry);
      try {
        window.history.pushState({ __overlayId: entry.id }, "");
      } catch {
        /* ignore */
      }
    }
  }, 30);
}

function ensureInit() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  const skipDead = () => {
    // Landed on a leftover sentinel of an already-closed overlay: skip it so a
    // single Back press always does exactly one visible step.
    const st = window.history.state as { __overlayId?: number } | null;
    if (st && typeof st.__overlayId === "number" && dead.has(st.__overlayId)) {
      suppressNextPop = true;
      try {
        window.history.back();
      } catch {
        suppressNextPop = false;
      }
    }
  };
  window.addEventListener("popstate", () => {
    if (suppressNextPop) {
      suppressNextPop = false;
      skipDead();
      restoreRefused();
      return;
    }
    const top = stack.pop();
    if (top) {
      top.fromPop = true;
      unsettled.push(top);
      try {
        top.close();
      } catch {
        /* ignore */
      }
    }
    skipDead();
    restoreRefused();
  });
}

let nextId = 1;

export function useBackClose(open?: boolean, onOpenChange?: (o: boolean) => void) {
  const onOpenChangeRef = useRef(onOpenChange);

  useEffect(() => {
    onOpenChangeRef.current = onOpenChange;
  }, [onOpenChange]);

  useEffect(() => {
    if (!open || !onOpenChange || typeof window === "undefined") return;
    ensureInit();

    const entry: Entry = {
      id: nextId++,
      fromPop: false,
      close: () => onOpenChangeRef.current?.(false),
    };
    stack.push(entry);

    try {
      window.history.pushState({ __overlayId: entry.id }, "");
    } catch {
      /* ignore */
    }

    return () => {
      const idx = stack.indexOf(entry);
      if (idx >= 0) stack.splice(idx, 1);
      const un = unsettled.indexOf(entry);
      if (un >= 0) unsettled.splice(un, 1);

      // Programmatic close: rewind the sentinel we pushed so the history
      // stack doesn't accumulate phantom entries. Defer to a microtask so
      // any in-flight router navigation (e.g. clicking a <Link> inside the
      // overlay) lands first — otherwise history.back() would undo it.
      if (!entry.fromPop) {
        const id = entry.id;
        setTimeout(() => {
          const state = window.history.state as { __overlayId?: number } | null;
          if (state && state.__overlayId === id) {
            try {
              suppressNextPop = true;
              window.history.back();
            } catch {
              suppressNextPop = false;
              /* ignore */
            }
          } else {
            dead.add(id);
            restoreRefused();
          }
        }, 0);
      }
    };
  }, [open]);
}

/**
 * Like useBackClose, but also works for uncontrolled Radix roots
 * (open / defaultOpen / onOpenChange): returns controlled props to spread.
 */
export function useBackCloseControl(props: {
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const { open: openProp, defaultOpen, onOpenChange: onChangeProp } = props;
  const [inner, setInner] = useState(!!defaultOpen);
  const controlled = openProp !== undefined;
  const open = controlled ? !!openProp : inner;
  const onOpenChange = useCallback(
    (o: boolean) => {
      if (!controlled) setInner(o);
      onChangeProp?.(o);
    },
    [controlled, onChangeProp],
  );
  // A controlled root without a change handler cannot be closed by us.
  useBackClose(open, controlled && !onChangeProp ? undefined : onOpenChange);
  return { open, onOpenChange };
}
