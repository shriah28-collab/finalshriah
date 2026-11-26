import { BrandLogo } from "@/components/brand-logo";

/** Shown for the split second the app is getting ready: just the logo, no text. */
export function AppSplash() {
  return (
    <div role="status" aria-label="Loading" className="flex min-h-screen items-center justify-center bg-background">
      <BrandLogo variant="emblem" className="h-24 w-auto animate-pulse opacity-90" />
    </div>
  );
}
