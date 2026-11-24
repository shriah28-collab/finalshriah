import { useEffect, useState, type ReactNode } from "react";

const KEY = "erp:logo-preview";

/** Preview switch: open any page with ?logo=1 to see the new logo on this device, ?logo=0 to switch it off. */
export function useLogoPreview(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("logo");
      if (q === "1") localStorage.setItem(KEY, "1");
      if (q === "0") localStorage.removeItem(KEY);
      setOn(localStorage.getItem(KEY) === "1");
    } catch { /* storage blocked */ }
  }, []);
  return on;
}

export function BrandLogo({ variant, className, fallback }: { variant: "full" | "emblem"; className?: string; fallback: ReactNode }) {
  const on = useLogoPreview();
  if (!on) return <>{fallback}</>;
  return <img src={`/brand/${variant}.png`} alt="ShRiAh Group" draggable={false} className={className} />;
}
