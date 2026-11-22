# Deploying ShRiAh ERP on Cloudflare Workers (without Lovable)

This branch removes the Lovable build wrapper and points the app at its own Supabase project.
`main` is untouched, so the Lovable-hosted app keeps working until this branch is verified.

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

## Features that still depend on Lovable services (not working until replaced)
These read `LOVABLE_API_KEY` or call `connector-gateway.lovable.dev` / `ai.gateway.lovable.dev`:
- Slip scan and invoice scan (`src/lib/slip-scan.functions.ts`, `src/lib/ai-scan.functions.ts`)
- Purchase tax translation (`src/lib/purchase-tax/translate.functions.ts`)
- Order / audit emails via Gmail (`src/routes/api/public/send-order-email.ts`, `send-audit-email.ts`)
- Google Sheets sync (`src/lib/google-sheets-sync*.ts`, `gs_dispatch_*` database functions, cron job)

The rest of the app does not need them. Each of the above fails with a clear error message when used.

## After the first successful deploy
1. Sign up the first user in the app (the first account becomes `admin` automatically).
2. Run `11_make_owner_super_admin.sql` (edit the email inside first).
3. Update `capacitor.config.ts` `server.url` and `src/components/legal/legal-page.tsx` to the new site address,
   then rebuild the Android app.
