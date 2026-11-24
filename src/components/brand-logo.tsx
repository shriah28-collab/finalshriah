import type { ReactNode } from "react";

/** ShRiAh Group logo (transparent PNGs in /public/brand). `fallback` is kept only for call-site compatibility. */
export function BrandLogo({ variant, className }: { variant: "full" | "emblem"; className?: string; fallback?: ReactNode }) {
  return <img src={`/brand/${variant}.png`} alt="ShRiAh Group" draggable={false} className={className} />;
}
