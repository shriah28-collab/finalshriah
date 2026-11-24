import { useState } from "react";
import { Wand2, ShieldAlert, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { aiAnalyze } from "@/lib/ai.functions";
import { useUserAccess } from "@/hooks/use-user-access";

export function AiAnalysisCard() {
  const access = useUserAccess();
  const [busy, setBusy] = useState<"monthly" | "anomaly" | null>(null);
  const [text, setText] = useState("");
  const [by, setBy] = useState<"free" | "claude">("claude");
  if (!access.isAdmin) return null;

  async function run(kind: "monthly" | "anomaly") {
    setBusy(kind); setText("");
    try {
      const { computeSnapshot } = await import("@/routes/_app/monthly-snapshot");
      const now = new Date();
      const snap = await computeSnapshot(now.getFullYear(), now.getMonth());
      const label = now.toLocaleString("en-US", { month: "long", year: "numeric" });
      const r = await aiAnalyze({ data: { kind, title: `ShRiAh Group - ${label} (month to date)`, dataJson: JSON.stringify(snap).slice(0, 38000) } });
      setText(r.text); setBy(r.by);
    } catch (e: any) {
      toast.error(e?.message || "AI analysis failed");
    } finally { setBusy(null); }
  }

  return (
    <Card className="mb-3 rounded-2xl px-3.5 py-3">
      <p className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">AI Analysis (this month)</p>
      <div className="grid grid-cols-2 gap-2">
        <button disabled={!!busy} onClick={() => run("monthly")} className="flex items-center justify-center gap-1.5 rounded-xl bg-primary/10 px-2 py-2.5 text-xs font-semibold text-primary disabled:opacity-60">
          {busy === "monthly" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Wand2 className="h-4 w-4" />}Monthly summary
        </button>
        <button disabled={!!busy} onClick={() => run("anomaly")} className="flex items-center justify-center gap-1.5 rounded-xl bg-amber-500/10 px-2 py-2.5 text-xs font-semibold text-amber-700 disabled:opacity-60">
          {busy === "anomaly" ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldAlert className="h-4 w-4" />}Find unusual
        </button>
      </div>
      {text && <div className="mt-3 whitespace-pre-wrap rounded-xl bg-muted/40 p-3 text-[13px] leading-relaxed"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wider text-primary/80">{by === "claude" ? "Claude" : "ShRiAh AI"}</span>{text}</div>}
    </Card>
  );
}
