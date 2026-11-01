// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - tanstackStart, viteReact, tailwindcss, tsConfigPaths, cloudflare (build-only),
//     componentTagger (dev-only), VITE_* env injection, @ path alias, React/TanStack dedupe,
//     error logger plugins, and sandbox detection (port/host/strictPort).
// You can pass additional config via defineConfig({ vite: { ... } }) if needed.
import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { VitePWA } from 'vite-plugin-pwa';

// Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
// @cloudflare/vite-plugin builds from this — wrangler.jsonc main alone is insufficient.
export default defineConfig({
  vite: { plugins: [VitePWA({
    strategies: 'generateSW', filename: 'sw.js', scope: '/offline/',
    registerType: 'autoUpdate', injectRegister: null, manifest: false,
    devOptions: { enabled: false },
    workbox: {
      cacheId: 'shriah-offline', cleanupOutdatedCaches: true,
      globPatterns: ['assets/*.{js,css,woff2}'], maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      additionalManifestEntries: [{ url: '/offline/', revision: 'offline-v1' }],
      navigateFallback: '/offline/', navigateFallbackAllowlist: [/^\/offline\/?$/], navigateFallbackDenylist: [/^\/~oauth/, /^\/api\//],
      runtimeCaching: [
        { urlPattern: ({ request, url }) => request.mode === 'navigate' && url.pathname.startsWith('/offline/') && !url.pathname.startsWith('/~oauth'), handler: 'NetworkFirst', options: { cacheName: 'shriah-offline-pages', networkTimeoutSeconds: 4, expiration: { maxEntries: 1, maxAgeSeconds: 7 * 86400 } } },
        { urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/[^/]+-[a-zA-Z0-9_-]+\.(js|css|woff2)$/.test(url.pathname), handler: 'CacheFirst', options: { cacheName: 'shriah-offline-assets', expiration: { maxEntries: 200, maxAgeSeconds: 30 * 86400 } } },
      ],
    },
  })] },
  tanstackStart: {
    server: { entry: "server" },
  },
});
