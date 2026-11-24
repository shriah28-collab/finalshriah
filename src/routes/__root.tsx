import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { isChunkLoadError, reloadOnceForNewVersion } from "@/lib/chunk-reload";

import appCss from "../styles.css?url";
import { ThemeProvider } from "@/components/theme-provider";
import { I18nProvider } from "@/lib/i18n";
import { AuthProvider } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { Toaster } from "@/components/ui/sonner";
import { FeatureHintHost } from "@/components/feature-hint";
import { ConfirmProvider } from "@/hooks/use-confirm";
import { InvoiceHostsBridge } from "@/components/invoice-hosts-bridge";
import { GlobalPreferencesProvider } from '@/components/global-preferences-provider';

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold">404</h1>
        <p className="mt-2 text-sm text-muted-foreground">Page not found.</p>
        <a href="/" className="mt-6 inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground">Go home</a>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  const stale = isChunkLoadError(error);
  // Old tab after a new deploy: load the new version automatically instead of showing an error.
  useEffect(() => { if (stale) reloadOnceForNewVersion(); }, [stale]);
  if (stale) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md text-center">
          <h1 className="text-xl font-semibold">Updating to the latest version…</h1>
          <button
            onClick={() => window.location.reload()}
            className="mt-6 inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
          >
            Reload
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold">Something went wrong</h1>
        <p className="mt-2 text-sm text-muted-foreground">{error.message}</p>
        <button
          onClick={() => { router.invalidate(); reset(); }}
          className="mt-6 inline-flex items-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground"
        >
          Try again
        </button>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { name: "theme-color", content: "#0b0b10" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "black-translucent" },
      { name: "apple-mobile-web-app-title", content: "ShRiAh ERP" },
      { name: "mobile-web-app-capable", content: "yes" },
      { title: "ShRiAh Group — Finance & Warehouse" },
      { name: "description", content: "Track cash flow across shops, warehouse and bank for ShRiAh Group." },
      { property: "og:title", content: "ShRiAh Group — Finance & Warehouse" },
      { name: "twitter:title", content: "ShRiAh Group — Finance & Warehouse" },
      { property: "og:description", content: "Track cash flow across shops, warehouse and bank for ShRiAh Group." },
      { name: "twitter:description", content: "Track cash flow across shops, warehouse and bank for ShRiAh Group." },
      { name: "twitter:card", content: "summary_large_image" },
      { property: "og:type", content: "website" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "manifest", href: "/manifest.json" },
      { rel: "apple-touch-icon", href: "/favicon.ico" },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&family=Manrope:wght@500;600;700;800&family=Plus+Jakarta+Sans:wght@500;600;700;800&family=Roboto:wght@400;500;700;900&family=Noto+Sans:wght@400;500;700;900&family=Noto+Sans+Arabic:wght@400;500;700;900&family=Noto+Naskh+Arabic:wght@400;500;700&family=Cairo:wght@400;500;700;900&family=Tajawal:wght@400;500;700;900&family=IBM+Plex+Sans+Arabic:wght@400;500;700&family=Noto+Sans+Bengali:wght@400;500;700&display=swap",
      },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ({ error, reset }) => (
    <ErrorComponent error={error instanceof Error ? error : new Error(String(error))} reset={reset} />
  ),
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <head><HeadContent /></head>
      <body className="min-h-screen bg-background text-foreground antialiased">
        {children}
        <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `try{var q=new URLSearchParams(location.search).get("logo");if(q==="1")localStorage.setItem("erp:logo-preview","1");if(q==="0")localStorage.removeItem("erp:logo-preview")}catch(e){}` }} />
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const router = useRouter();

  useEffect(() => {
    const onPreloadError = (e: Event) => { if (reloadOnceForNewVersion()) e.preventDefault(); };
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => window.removeEventListener("vite:preloadError", onPreloadError);
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "INITIAL_SESSION" || event === "TOKEN_REFRESHED") {
        
        return;
      }

      if (event === "SIGNED_OUT") {
        queryClient.clear();
      } else {
        
        queryClient.invalidateQueries({ refetchType: event === "SIGNED_IN" ? "all" : "inactive" });
      }
      router.invalidate();
    });
    return () => subscription.unsubscribe();
  }, [router, queryClient]);

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <GlobalPreferencesProvider>
          <ThemeProvider>
            <I18nProvider>
            <ConfirmProvider>
              <Outlet />
              <InvoiceHostsBridge />
              <Toaster richColors position="top-right" />
              <FeatureHintHost />
            </ConfirmProvider>
            </I18nProvider>
          </ThemeProvider>
        </GlobalPreferencesProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
