# Fix "sd-perms" realtime crash

## Cause
`useSalesDeliverySettings` opens a channel named `sd-perms` on every mount. Several screens use the hook at the same time (sale dialog, payment, customer, returns). Supabase gives back the same, already-subscribed channel for a repeated name, so the second `.on('postgres_changes')` crashes the app. No other channel in the code is named `sd-perms`.

## Fix (only `src/hooks/use-sales-delivery-permissions.tsx`)
- Replace the per-component subscription with one shared, reference-counted subscription at module level:
  - first user creates the channel, registers the `app_settings` UPDATE listener, then subscribes;
  - later users only increment a counter;
  - when the last user unmounts, `supabase.removeChannel` and reset.
- Listener invalidates the permissions query, so all screens still update live.
- Safe with React Strict Mode double-mounts and re-renders.

No change to permission logic, database, or other channels. Verify by opening the sale screen and dialogs in the preview with no realtime error in the console.
