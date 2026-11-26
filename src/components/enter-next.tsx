import { useEffect } from "react";

const FIELD = "input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file]):not([type=range]):not([type=button]):not([type=submit]):not([type=reset]):not([type=color]):not([type=image]), select, textarea, button[role=combobox]";
const PRIMARY = "button.text-primary-foreground:not([disabled]):not(.bg-destructive), button[type=submit]:not([disabled])";

const usable = (el: HTMLElement) => {
  if ((el as HTMLInputElement).disabled || (el as HTMLInputElement).readOnly) return false;
  if (el.tabIndex < 0 && !el.matches("input,select,textarea")) return false;
  if (el.closest("[aria-hidden=true],[inert],[hidden]")) return false;
  return el.getClientRects().length > 0;
};

/**
 * Enter in a form / pop-up: goes to the next field; on the last field it presses the form's main
 * (submit) button. Search boxes, suggestion lists and multi-line boxes keep their own Enter.
 */
export function EnterNext() {
  useEffect(() => {
    if (typeof document === "undefined") return;
    let lastSubmit = 0;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Enter" || e.defaultPrevented || e.isComposing || e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (!t) return;
      // Short note boxes (1-2 rows) behave like a line: Enter moves on / submits, Shift+Enter makes a new line.
      const shortNote = t.tagName === "TEXTAREA" && (t as HTMLTextAreaElement).rows <= 2;
      if (t.tagName !== "INPUT" && !shortNote) return;
      const input = t as HTMLInputElement;
      if (["checkbox", "radio", "button", "submit", "file", "range", "reset", "search"].includes(input.type)) return;
      if (input.readOnly || input.disabled || input.dataset.noEnterNext !== undefined) return;
      if (input.getAttribute("aria-expanded") === "true" || input.getAttribute("role") === "combobox" || input.hasAttribute("list")) return;
      if (input.closest("[cmdk-root],[role=listbox],[role=search],[data-no-enter-next]")) return;
      const box = input.closest("form") ?? input.closest("[role=dialog],[role=alertdialog]");
      if (!box) return;
      const fields = Array.from(box.querySelectorAll<HTMLElement>(FIELD)).filter(usable);
      const i = fields.indexOf(input);
      if (i < 0) return;
      const next = fields[i + 1];
      if (next) {
        e.preventDefault();
        next.focus();
        if (next instanceof HTMLInputElement && /^(text|number|tel|email|url|password|)$/.test(next.type)) { try { next.select(); } catch { /* ignore */ } }
        return;
      }
      const submits = Array.from(box.querySelectorAll<HTMLButtonElement>("button[type=submit]:not([disabled])")).filter(usable);
      let buttons = submits.length ? submits : Array.from(box.querySelectorAll<HTMLButtonElement>(PRIMARY)).filter(usable);
      if (!buttons.length) {
        // Fallback: the last real action button (skip Cancel / Close / Back / Delete and the corner X)
        buttons = Array.from(box.querySelectorAll<HTMLButtonElement>("button:not([disabled])")).filter(
          (b) => usable(b) && !b.classList.contains("absolute") && !b.classList.contains("bg-destructive") && !/^(cancel|close|back|no|delete|remove)\b/i.test(b.innerText.trim()) && b.innerText.trim().length > 0 && !b.matches("[role=combobox],[role=tab],[role=checkbox],[role=switch]"),
        );
      }
      const go = buttons[buttons.length - 1];
      if (go) {
        e.preventDefault();
        // Guard against a fast double Enter saving the same record twice
        if (e.repeat || Date.now() - lastSubmit < 1200) return;
        lastSubmit = Date.now();
        go.click();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return null;
}
