# Deploying ShRiAh ERP on Cloudflare Workers

The app has no Lovable dependency any more (Dec 2026): own Vite config, packages from the public npm
registry (`bun.lock`), no Lovable login broker, no Lovable AI/connector gateways.

## Cloudflare Workers Builds settings
- Connect the GitHub repo `shriah28-collab/finalshriah`
- Production branch: `cloudflare-migration`
- Build command: `bun run build`
- Deploy command: `npx wrangler deploy`
- Worker name: `shriah-erp` (matches `wrangler.jsonc`)

## Variables
The two plain-text values below now live in `wrangler.jsonc` (`vars`), because deploys from Git remove
plain variables that were added by hand in the dashboard. Only the secrets are set in the dashboard.
Plain text (already in wrangler.jsonc):
- `SUPABASE_URL` = https://zxhdnvvwzaxjeopcpxqx.supabase.co
- `SUPABASE_PUBLISHABLE_KEY` = the publishable key from Supabase (same value as in `.env`)

Secrets (type "Secret"; never commit these):
- `SUPABASE_SERVICE_ROLE_KEY` - Supabase dashboard -> Project Settings -> API Keys -> secret key
- `LOVABLE_CRON_SECRET` - any long random string; used by the scheduled job endpoints
- `FIREBASE_SERVICE_ACCOUNT_JSON` - only for push notifications (optional for first launch)

Note: `LOVABLE_CRON_SECRET` is only an old name for the cron secret; it does not talk to Lovable.
Renaming it needs the same rename in the Cloudflare dashboard at the same time.

## After the first successful deploy
1. Sign up the first user in the app (the first account becomes `admin` automatically).
2. Run `11_make_owner_super_admin.sql` (edit the email inside first).
3. Update `capacitor.config.ts` `server.url` and `src/components/legal/legal-page.tsx` to the new site address,
   then rebuild the Android app.
