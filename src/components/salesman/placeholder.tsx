import type { LucideIcon } from "lucide-react";
import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";

export function SalesmanPlaceholder({
  title,
  description,
  icon: Icon,
  hint,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  hint?: string;
}) {
  return (
    <div className="px-4 py-6">
      <Card className="relative overflow-hidden border-border/60 bg-gradient-to-br from-card via-card to-primary/5 p-6">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-primary/10 blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 -left-10 h-40 w-40 rounded-full bg-primary/5 blur-3xl"
        />

        <div className="relative flex flex-col items-center text-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/15 text-primary ring-1 ring-primary/20">
            <Icon className="h-8 w-8" strokeWidth={1.75} />
          </div>

          <h1 className="text-lg font-semibold tracking-tight text-foreground">{title}</h1>
          <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted-foreground">
            {description}
          </p>

          <div className="mt-5 inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-3 py-1 text-[11px] font-medium text-primary">
            <Sparkles className="h-3 w-3" />
            Coming soon
          </div>

          {hint && (
            <p className="mt-4 text-[11.5px] italic text-muted-foreground/80">{hint}</p>
          )}
        </div>
      </Card>

      <div className="mt-4 grid grid-cols-2 gap-3">
        {[0, 1, 2, 3].map((i) => (
          <Card
            key={i}
            className="h-24 animate-pulse border-dashed border-border/50 bg-muted/20"
          />
        ))}
      </div>
    </div>
  );
}
