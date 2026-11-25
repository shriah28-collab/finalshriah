import { forwardRef, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from "react";
import { completeWord } from "@/lib/erp-dictionary";
import { cn } from "@/lib/utils";

type Props = {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  onFocus?: () => void;
  onBlur?: () => void;
  deps?: unknown[];
};

/**
 * Text box that finishes the word you are typing, like a browser address bar:
 * "Azz" shows a grey "ouz". Tab / → accepts on a keyboard; on a phone just tap the grey word.
 * The grey text copies the box's real font so it never overlaps what you typed.
 */
export const GhostInput = forwardRef<HTMLInputElement, Props>(function GhostInput(
  { value, onChange, placeholder, className, onFocus, onBlur, deps = [] },
  ref,
) {
  const inner = useRef<HTMLInputElement>(null);
  useImperativeHandle(ref, () => inner.current as HTMLInputElement);
  const [focused, setFocused] = useState(false);
  const [font, setFont] = useState<React.CSSProperties>({});

  const ghost = useMemo(() => {
    if (!value || /\s$/.test(value)) return "";
    const m = value.match(/([A-Za-z][A-Za-z0-9]*)$/);
    if (!m) return "";
    const full = completeWord(m[1]);
    if (!full || !full.toLowerCase().startsWith(m[1].toLowerCase())) return "";
    return full.slice(m[1].length);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, ...deps]);

  // Copy the real input's font + padding so the two layers line up exactly (phones use a bigger font).
  useLayoutEffect(() => {
    const el = inner.current;
    if (!el || !ghost) return;
    const cs = getComputedStyle(el);
    setFont({
      fontFamily: cs.fontFamily, fontSize: cs.fontSize, fontWeight: cs.fontWeight, letterSpacing: cs.letterSpacing,
      paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight,
    });
  }, [ghost, value]);

  // Finish the word, add a space, and park the cursor at the very end (ready for the next word).
  function accept() {
    if (!ghost) return;
    const next = value + ghost + " ";
    onChange(next);
    const park = () => { const el = inner.current; if (!el) return; el.focus(); try { el.setSelectionRange(next.length, next.length); } catch { /* ignore */ } };
    requestAnimationFrame(park);
    setTimeout(park, 60); // after the browser places the caret where the finger tapped
    setTimeout(park, 200);
  }
  // While a grey suggestion is showing, a tap anywhere in the box takes it (no cursor jump into the word).
  const takeOnTap = (e: React.SyntheticEvent) => { if (ghost && focused) { e.preventDefault(); accept(); } };

  return (
    <div className="relative flex min-w-0 flex-1 items-center">
      <input
        ref={inner}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onClick={() => { if (ghost && focused) accept(); }}
        onFocus={() => { setFocused(true); onFocus?.(); }}
        onBlur={() => { setTimeout(() => setFocused(false), 150); onBlur?.(); }}
        onMouseDown={takeOnTap}
        onTouchStart={takeOnTap}
        onKeyDown={(e) => {
          if (!ghost) return;
          const el = e.currentTarget;
          const atEnd = el.selectionStart === value.length && el.selectionEnd === value.length;
          if ((e.key === "Tab" || e.key === "ArrowRight") && atEnd && !e.shiftKey) { e.preventDefault(); accept(); }
        }}
        placeholder={placeholder}
        autoComplete="off"
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="search"
        className={cn("w-full min-w-0 !border-0 !bg-transparent !shadow-none !outline-none !ring-0 placeholder:text-muted-foreground", className)}
      />
      {ghost && focused && (
        <div aria-hidden className="pointer-events-none absolute inset-0 z-10 flex items-center overflow-hidden whitespace-pre" style={font}>
          <span className="invisible">{value}</span>
          <button
            type="button"
            tabIndex={-1}
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => { e.preventDefault(); e.stopPropagation(); accept(); }}
            className="pointer-events-auto cursor-pointer rounded-md bg-primary/10 text-primary/80 underline decoration-dotted"
            style={{ font: "inherit", letterSpacing: "inherit", padding: 0 }}
            aria-label={`Complete the word`}
          >
            {ghost}
          </button>
          <span className="pointer-events-none ml-2 hidden shrink-0 rounded border border-border bg-muted px-1 text-[10px] font-semibold text-muted-foreground md:inline [@media(pointer:coarse)]:!hidden">Tab ↹</span>
        </div>
      )}
    </div>
  );
});
