// Standalone Vite config (no Lovable wrapper). Builds the TanStack Start app for Cloudflare Workers.
import { defineConfig } from "vite";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsConfigPaths from "vite-tsconfig-paths";
import { cloudflare } from "@cloudflare/vite-plugin";
import { VitePWA } from "vite-plugin-pwa";

const rootDir = path.dirname(fileURLToPath(import.meta.url));

// TanStack Start's bundled server entry is redirected to src/server.ts (our SSR error wrapper).
export default defineConfig(({ command }) => ({
  plugins: [
    tsConfigPaths(),
    // Lists every built JS/CSS file so the offline worker can download all pages' code in advance.
    {
      name: "asset-manifest",
      apply: "build",
      generateBundle(this: any, _options: unknown, bundle: Record<string, unknown>) {
        if (this.environment && this.environment.name !== "client") return;
        const files = Object.keys(bundle).filter((f) => /^assets\/.+\.(js|css|woff2)$/.test(f)).map((f) => "/" + f);
        if (!files.length) return;
        this.emitFile({ type: "asset", fileName: "asset-manifest.json", source: JSON.stringify({ files }) });
      },
    },
    // Cloudflare Workers build output (only needed when building, not for the local dev server).
    ...(command === "build" ? [cloudflare({ viteEnvironment: { name: "ssr" } })] : []),
    tanstackStart({
      server: { entry: "server" },
    }),
    viteReact(),
    tailwindcss(),
    VitePWA({
      strategies: "generateSW",
      filename: "sw.js",
      scope: "/offline/",
      registerType: "autoUpdate",
      injectRegister: null,
      manifest: false,
      devOptions: { enabled: false },
      workbox: {
        cacheId: "shriah-offline",
        cleanupOutdatedCaches: true,
        globPatterns: ["assets/*.{js,css,woff2}"],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        additionalManifestEntries: [{ url: "/offline/", revision: "offline-v1" }],
        // Navigation is handled only by NetworkFirst below, never precache-first.
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request, url }) =>
              request.mode === "navigate" &&
              url.pathname.startsWith("/offline/") &&
              !url.pathname.startsWith("/~oauth"),
            handler: "NetworkFirst",
            options: {
              cacheName: "shriah-offline-pages",
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 1, maxAgeSeconds: 7 * 86400 },
            },
          },
          {
            urlPattern: ({ url, sameOrigin }) =>
              sameOrigin && /\/assets\/[^/]+-[a-zA-Z0-9_-]+\.(js|css|woff2)$/.test(url.pathname),
            handler: "CacheFirst",
            options: {
              cacheName: "shriah-offline-assets",
              expiration: { maxEntries: 200, maxAgeSeconds: 30 * 86400 },
            },
          },
        ],
      },
    }),
  ],
  resolve: {
    alias: { "@": path.resolve(rootDir, "src") },
    dedupe: [
      "react",
      "react-dom",
      "@tanstack/react-router",
      "@tanstack/react-query",
      "@tanstack/react-start",
    ],
  },
}));
