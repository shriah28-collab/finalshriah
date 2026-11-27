import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useEntryRules } from "@/lib/entry-rules";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

const REPORT_PATHS = ["/reports", "/summary", "/profit-summary", "/daily-report", "/monthly-snapshot", "/monthly-closing"];
const LOCK_AFTER_MS = 60_000; // PIN is asked again after the app was in the background for a minute

async function sha(text: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("shriah-pin:" + text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Applies the admin's Entry Rules that live in the browser: idle sign-out, app PIN, reports access. */
export function RulesRuntime() {
  const { user, signOut } = useAuth() as any;
  const { rules, isAdminUser } = useEntryRules();
  const nav = useNavigate();
  const path = useRouterState({ select: (s) => s.location.pathname });
  const key = user ? `erp-pin-${user.id}` : "";
  const [locked, setLocked] = useState(false);
  const [pin, setPin] = useState("");
  const [hasPin, setHasPin] = useState(true);
  const hiddenAt = useRef<number | null>(null);
  const inited = useRef(false);

  // Reports access
  useEffect(() => {
    if (isAdminUser || rules.can_view_reports) return;
    if (REPORT_PATHS.some((p) => path === p || path.startsWith(p + "/"))) {
      toast.warning("Reports are not allowed for your account");
      nav({ to: "/shop" as any, replace: true });
    }
  }, [path, rules.can_view_reports, isAdminUser, nav]);

  // Idle sign-out
  useEffect(() => {
    const mins = rules.idle_logout_min;
    if (!user || isAdminUser || !mins || mins <= 0) return;
    let timer: ReturnType<typeof setTimeout>;
    const arm = () => { clearTimeout(timer); timer = setTimeout(async () => { toast.info("Signed out because you were idle"); await signOut?.(); nav({ to: "/login" as any }); }, mins * 60_000); };
    const ev = ["pointerdown", "keydown", "touchstart", "scroll"];
    ev.forEach((e) => window.addEventListener(e, arm, { passive: true }));
    arm();
    return () => { clearTimeout(timer); ev.forEach((e) => window.removeEventListener(e, arm)); };
  }, [user, isAdminUser, rules.idle_logout_min, signOut, nav]);

  // App PIN: asked when the app opens and after it was in the background for a minute
  const needPin = !!user && !isAdminUser && rules.require_pin;
  useEffect(() => {
    if (!needPin) { setLocked(false); return; }
    try { setHasPin(!!localStorage.getItem(key)); } catch { setHasPin(false); }
    if (!inited.current) { inited.current = true; setLocked(true); }
    const onVis = () => {
      if (document.hidden) hiddenAt.current = Date.now();
      else if (hiddenAt.current && Date.now() - hiddenAt.current > LOCK_AFTER_MS) { hiddenAt.current = null; setLocked(true); }
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [needPin, key]);

  const submit = useCallback(async () => {
    if (!/^\d{4,6}$/.test(pin)) { toast.warning("PIN must be 4 to 6 digits"); return; }
    const h = await sha(pin);
    try {
      const saved = localStorage.getItem(key);
      if (!saved) { localStorage.setItem(key, h); setHasPin(true); setLocked(false); setPin(""); toast.success("PIN saved"); return; }
      if (saved === h) { setLocked(false); setPin(""); } else { toast.error("Wrong PIN"); setPin(""); }
    } catch { setLocked(false); }
  }, [pin, key]);

  if (!locked || !needPin) return null;
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-background/95 px-6 backdrop-blur" data-no-enter-next>
      <div className="w-full max-w-xs space-y-4 text-center">
        <Lock className="mx-auto h-8 w-8 text-primary" />
        <p className="text-sm font-medium">{hasPin ? "Enter your PIN" : "Set a 4–6 digit PIN for this phone"}</p>
        <Input type="password" inputMode="numeric" autoFocus maxLength={6} value={pin} className="h-12 text-center text-lg tracking-[0.4em]"
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") void submit(); }} />
        <Button className="h-11 w-full rounded-xl" onClick={() => void submit()}>{hasPin ? "Unlock" : "Save PIN"}</Button>
        <button type="button" className="text-xs text-muted-foreground underline" onClick={async () => { await signOut?.(); nav({ to: "/login" as any }); }}>Forgot PIN? Sign out</button>
      </div>
    </div>
  );
}
