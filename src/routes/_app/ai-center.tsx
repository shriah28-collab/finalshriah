import { createFileRoute, redirect } from "@tanstack/react-router";

// ShRiAh AI is now one page (/ai-insights). Old links to the AI Center still work.
export const Route = createFileRoute("/_app/ai-center")({
  beforeLoad: () => { throw redirect({ to: "/ai-insights", search: { tab: "guide" } as any, replace: true }); },
});
