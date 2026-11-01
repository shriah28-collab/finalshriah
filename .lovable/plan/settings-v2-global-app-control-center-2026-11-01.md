# Settings V2 — Global App Control Center

## Objective and boundaries
Upgrade the existing Settings experience across all nine requested areas, reusing working features and preserving saved records, financial calculations, existing permissions, and module-local settings.

No production records will be restored, purged or deleted during development or testing. Unsafe operations remain unavailable until their safeguards and recovery tests pass; unavailable capabilities are explicitly identified rather than simulated.

## Findings that shape this upgrade
- Settings already has search, notifications, backup/export, Recycle Bin and Activity entry points. Reuse these instead of creating parallel systems.
- Appearance controls currently call a locked, no-op theme provider. Restore genuine customization with per-user persistence.
- Existing exports cover only some application tables and attachment references. Failed reads can be replaced with empty data; restore can skip failed writes and still report success. These are not verified full backups.
- Recycle Bin and Activity can invoke destructive retention operations on page visits. Remove implicit cleanup from viewing these pages before integrating them into Settings V2.
- Financial mirrors, inventory triggers, employee dependencies, shared supplier/shop records, immutable ZATCA documents and quarantined historical modules make generic table deletion or restoration unsafe.
- Firebase messaging already owns a service worker; its reset currently clears unrelated workers and caches. Preserve push delivery while introducing offline support.

## 1. Navigation and presentation
Use the requested five groups: Application, Notifications, Data Management, Security & Monitoring, and Connectivity. Provide searchable category navigation, a focused detail area on desktop, and compact navigation on mobile. Reuse existing controls, icons and design tokens, with distinct but restrained destructive-action styling.

Keep existing account/access and directory links reachable without returning the six module-specific settings to Global Settings. Add loading, error, permission-denied, saved and unsaved states; protect drafts when navigating or closing a form.

## 2. General Settings
Persist presentation-only global defaults through the existing singleton settings owner: display name, supported language, timezone, date/time/number formats, display currency and default permitted landing page. Provide Save and Reset to Default with readback verification.

Apply defaults through shared presentation helpers and the existing language/login systems. Explicit user landing-page settings and permissions retain precedence. Display timezone/currency must never change business dates, exchange amounts, stored money, accounting or invoice legal snapshots. Preserve existing Riyadh and Daily Report Dhaka business-date rules.

## 3. Appearance & Display
Persist preferences per signed-in user, separately from global business settings: Light/Dark/System, Compact/Comfortable, sidebar state, supported table density/page size, readable font sizes and reduced motion. Restore functional theme setters, show live preview, and apply through shared layout/table primitives. Respect device reduced-motion settings and retain mobile layout constraints.

Only claim table preferences apply to pages actually integrated and tested; do not replace module-specific table behavior or financial logic.

## 4. Notification Center
Integrate existing push, order notifications, recipients and delivery logs. Add persisted channel/event preferences, read/unread state, categories, Mark All as Read and clear-own-history actions without deleting security or delivery audit history.

Connect supported events to trusted operations, use stable event identifiers to prevent duplicates, and enforce recipient permissions. Secure existing email test delivery, fix token-field/error handling, and remove token/credential diagnostics from logs. Distinguish browser permission, configured provider, registration and confirmed delivery; do not label a channel working merely because a secret exists.

## 5. Backup & Restore — supported recovery boundaries
Retain convenience exports with exact coverage, explicit omissions, reliable errors, metadata, integrity validation and accurate history. Repair the JSON envelope/parser mismatch. Remove misleading “Full ERP Snapshot” and best-effort “Restore complete” claims.

**Full database recovery stays in Lovable Cloud's supported backup/export interface.** Cloud provides daily database snapshots, roughly 14 days of retention, and in-place snapshot restoration; it does not offer an app-callable backup inventory/restore API or configurable full-backup scheduling. Do not invent those controls or display unobserved snapshot status. Storage files are not included and must be downloaded separately through Cloud Storage; do not build privileged storage-copy or full-dump code.

In-app scheduling/retention for full backups will therefore be shown as platform-managed, not a functional custom scheduler. Legacy upload validation can preview a file's contents, but applying arbitrary multi-module restores remains blocked until an isolated recovery test proves integrity, trigger behavior and authorized scope. Preserve current data first; explain that a platform restore loses changes after the snapshot and reverts schema as well as data.

## 6. Recycle Bin
Reuse the soft-deletion registry and trusted restore boundary. Replace truncated totals with paginated, user-scoped reads and exact supported counts; expose module/search/deleter/deletion-time filters and clear recoverability labels.

Check module permissions and related records before restore. Route permanent purge through the same protected data-management service as Delete All Data. Remove page-visit purges and prevent automatic deletion of financial, legal, audit, vault or quarantined history. Retention settings must have explicit permitted scope and cannot silently activate deletion.

## 7. Activity & Audit Log
Reuse existing entity history and module audit sources in a centralized filtered view. Add trusted audit events for settings, backup/export, restoration, permission-sensitive actions and deletion attempts/results, with user, module, time, status and sanitized details.

Record login/logout only when attributable to a server-validated session; label the event accurately rather than treating a browser message as authentication proof. Keep ordinary users unable to write or delete audit records; do not expose passwords, tokens or credential-bearing payloads. Viewing logs must never trigger retention cleanup.

## 8. System Health
Add authenticated diagnostics for actual database reads, authentication validation, permitted storage metadata, notification configuration/delivery results, recorded export/recovery operations and offline state. Display Healthy/Warning/Critical/Unavailable, last checked time and Refresh.

Only expose authorized diagnostic detail; a successful request establishes that request's health, not a guarantee about the entire service. Backup snapshot inventory, background jobs or provider health without a supported diagnostic source remain Unavailable. Do not introduce recurring polling jobs merely to populate cards.

## 9. Offline Mode
Use the PWA workflow: generated app worker with guarded production-only registration, NetworkFirst navigation, same-origin hashed asset caching, OAuth exclusions and a kill switch. Never register the app-shell worker in development or Lovable preview. Preserve Firebase Messaging and scope cleanup to owned caches.

Begin with offline shell and explicitly supported read-only pages; sensitive financial pages remain online-only unless a secure, user-scoped cache and permission-revalidation strategy is proven. Do not cache authenticated HTTP responses indiscriminately. Show network/cache status, storage use, last sync, pending count and genuine errors.

Allow offline editing only for a verified safe non-financial workflow with durable operation IDs, deduplication, conflict detection and current server authorization. Do not add offline transaction creation to financial modules merely to satisfy a queue demonstration. Clear user-owned local data on sign-out/account change, and block stale client data after revocation/deletion. Offline behavior is tested against a published isolated test app, not promised in the editor preview.

## 10. Delete All Data
Discover actual active application modules from the existing page catalog and map each to an explicit reviewed deletion scope. Derive authorized counts and dependencies server-side; never accept arbitrary table names or SQL from the browser. Show selectable eligible modules, exact affected records, dependent modules, exclusively owned files, permanent effect and verified recovery evidence.

Protect auth infrastructure, administrator accounts, roles, configuration, audit/security history, immutable legal records and quarantined modules. Block scope combinations that would affect unrelated financial mirrors, shared records or relationships. Unsupported modules remain visible with a concrete reason they cannot be purged safely.

Use the requested confirmation title and current-admin-account-password label. Require backend admin authorization, fresh current-account password verification for each operation, durable failed-attempt rate limiting, an expiring one-use preview bound to scope/version/counts, and explicit final confirmation. Never store or log passwords or issue a replacement login session in the browser.

Perform supported database deletion atomically with protected audit/result records. Track storage cleanup separately with retryable status: database success plus file failure is not complete success. Invalidate affected caches and offline generations; show confirmed counts, duration and failures. Do not expose execution until realistic isolated tests and verified recovery pass.

## Technical approach
- Reuse current role helpers and RBA scope checks; no role-name-based dynamic logic or second permission system.
- Add only necessary additive preference/operation metadata after reviewing existing owners; all new tables use grants, RLS and narrow policies.
- Keep privileged operations in authenticated TanStack server functions, authorize first, and import privileged clients only inside verified handlers.
- Use database transactions/functions for atomic dependency-aware operations and validation; record structural decisions in AGENTS.md.
- Separate presentation defaults from monetary/accounting fields and preserve shared invoice, shop, FIFO and Purchase Tax boundaries.

## Delivery and verification
1. Implement functional preferences/navigation, notification hardening, safe export validation and non-destructive recycle/audit/health integration.
2. Implement controlled offline capabilities and scoped destructive-operation safeguards, leaving execution unavailable wherever recovery or relationship safety is unproven.
3. Run concrete regression tests for defaults, permissions, scope exclusions, deduplication, conflicts, pagination, password-attempt limits, preview expiry and partial failures.
4. Verify signed-in save/reload/readback, navigation, notification states and diagnostics on desktop/mobile; use isolated fixtures for destructive operations, never production rows.
5. Report each area's implemented, platform-managed, blocked or unverified status. Full restoration/deletion and offline-sync certification require an isolated realistic test environment and verified recovery evidence; physical push delivery additionally requires a device check.