import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { setPasswordAfterReset } from "@/lib/password.functions";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { toast } from "sonner";

export const Route = createFileRoute("/reset-password")({ component: ResetPasswordPage });

function ResetPasswordPage() {
  const nav = useNavigate();
  const save = useServerFn(setPasswordAfterReset);
  const [ready, setReady] = useState<boolean | null>(null);
  const [pw, setPw] = useState("");
  const [pw2, setPw2] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let done = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => { if (s && !done) { done = true; setReady(true); } });
    const t = setTimeout(async () => {
      const { data } = await supabase.auth.getSession();
      if (!done) setReady(!!data.session);
    }, 2500);
    return () => { subscription.unsubscribe(); clearTimeout(t); };
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 6) return toast.error("At least 6 characters");
    if (pw !== pw2) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      await save({ data: { password: pw } });
      await supabase.auth.signOut();
      toast.success("Password changed. Sign in with the new password.");
      nav({ to: "/login" });
    } catch (err: any) {
      toast.error(err?.message ?? "Failed");
    } finally { setBusy(false); }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-background via-background to-accent/30 px-4 py-8">
      <Card className="w-full max-w-md space-y-5 bg-card p-8 shadow-[var(--shadow-elegant)]">
        <div className="flex justify-center"><BrandLogo variant="full" className="h-28 w-auto" fallback={<h1 className="font-display text-2xl font-bold">ShRiAh Group</h1>} /></div>
        <h1 className="text-center text-xl font-bold">New password</h1>
        {ready === null && <p className="text-center text-sm text-muted-foreground">Loading…</p>}
        {ready === false && <div className="space-y-3 text-center"><p className="text-sm text-destructive">This link is not valid or has expired.</p><Button className="w-full" onClick={() => nav({ to: "/login" })}>Back to sign in</Button></div>}
        {ready && <form onSubmit={submit} className="space-y-3">
          <Input type="password" autoComplete="new-password" placeholder="New password" className="h-12 text-base" value={pw} onChange={(e) => setPw(e.target.value)} />
          <Input type="password" autoComplete="new-password" placeholder="Repeat password" className="h-12 text-base" value={pw2} onChange={(e) => setPw2(e.target.value)} />
          <Button type="submit" className="h-12 w-full" disabled={busy}>{busy ? "Please wait…" : "Save password"}</Button>
        </form>}
      </Card>
    </div>
  );
}
