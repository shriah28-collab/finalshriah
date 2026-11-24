import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

const TRIGGER = 64;   // px of (damped) pull needed to refresh
const MAX = 96;

/** Elements where a downward drag must keep its normal meaning (map pan, sheets, form fields, inner scrollers). */
function blocked(el: EventTarget | null): boolean {
  let n = el as HTMLElement | null;
  if (!n || !(n instanceof HTMLElement)) return false;
  if (n.closest(".maplibregl-map, .maplibregl-canvas-container, [role=dialog], [role=listbox], [role=menu], [data-radix-popper-content-wrapper], [data-vaul-drawer], input, textarea, select, canvas, [data-no-pull]")) return true;
  for (; n && n !== document.body; n = n.parentElement) {
    const oy = getComputedStyle(n).overflowY;
    if ((oy === "auto" || oy === "scroll") && n.scrollHeight > n.clientHeight && n.scrollTop > 0) return true;
  }
  return false;
}

/** Pull down from the top of any page (phone) to refresh everything on screen. */
export function PullToRefresh() {
  const qc = useQueryClient();
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const st = useRef({ y: 0, x: 0, active: false, pull: 0, busy: false });

  useEffect(() => {
    if (typeof window === "undefined" || !("ontouchstart" in window)) return;
    const s = st.current;
    const start = (e: TouchEvent) => {
      s.active = false;
      if (s.busy || e.touches.length !== 1 || window.scrollY > 0 || blocked(e.target)) return;
      s.y = e.touches[0].clientY; s.x = e.touches[0].clientX; s.active = true; s.pull = 0;
    };
    const move = (e: TouchEvent) => {
      if (!s.active) return;
      const dy = e.touches[0].clientY - s.y, dx = e.touches[0].clientX - s.x;
      if (window.scrollY > 0 || dy <= 0 || Math.abs(dx) > Math.abs(dy)) { if (s.pull) { s.pull = 0; setPull(0); } if (dy <= 0) s.active = false; return; }
      if (e.cancelable) e.preventDefault(); // stop the browser's own pull-to-reload so it doesn't fire twice
      s.pull = Math.min(MAX, dy * 0.5);
      setPull(s.pull);
    };
    const end = async () => {
      if (!s.active) return;
      s.active = false;
      const hit = s.pull >= TRIGGER;
      s.pull = 0;
      if (!hit) { setPull(0); return; }
      s.busy = true; setBusy(true); setPull(TRIGGER * 0.8);
      try { await Promise.all([qc.invalidateQueries(), new Promise((r) => setTimeout(r, 700))]); } finally { s.busy = false; setBusy(false); setPull(0); }
    };
    document.addEventListener("touchstart", start, { passive: true });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("touchend", end, { passive: true });
    document.addEventListener("touchcancel", end, { passive: true });
    return () => {
      document.removeEventListener("touchstart", start); document.removeEventListener("touchmove", move);
      document.removeEventListener("touchend", end); document.removeEventListener("touchcancel", end);
    };
  }, [qc]);

  const shown = busy || pull > 4;
  return (
    <div aria-hidden={!shown} className="pointer-events-none fixed inset-x-0 z-30 flex justify-center md:hidden" style={{ top: "var(--mobile-topbar-height)" }}>
      <div
        className={cn("grid h-10 w-10 place-items-center rounded-full border bg-background text-primary shadow-lg", !busy && pull === 0 ? "" : "")}
        style={{ transform: `translateY(${shown ? Math.max(0, pull) - 8 : -56}px)`, opacity: shown ? 1 : 0, transition: pull > 0 && !busy ? "none" : "transform .25s, opacity .2s" }}
      >
        <RefreshCw className={cn("h-5 w-5", busy && "animate-spin")} style={busy ? undefined : { transform: `rotate(${pull * 4}deg)` }} />
      </div>
    </div>
  );
}
