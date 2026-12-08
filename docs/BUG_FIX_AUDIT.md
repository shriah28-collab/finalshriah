# Bug fix audit — phase 1
Base: cloudflare-migration (e12079ef6f9d7945b52f67aecdbed937166cce3b). No production deployment.

- BUG-01/02: bind offline entries to original JWT subject for local isolation; replay checks current subject before each request. Legacy ownerless entries are preserved, hidden from other accounts, never replayed automatically. HTTP 409 remains failed for manual reconciliation (including legitimate duplicate conflicts). Server RLS remains authoritative.
- BUG-10: Daily Report uses existing Riyadh date helper.
- BUG-26: reject malformed comma grouping in payment input.
- BUG-27: fail before month-close write if source reads report an error.
- BUG-30: propagate wholesale source read errors; UI error presentation remains to be addressed.
- BUG-14/17: temporarily reject bulk file deletion and skipping safety backup before any mutation; attachment-scoped deletion needs a separate verified implementation.

Remaining: atomic closing/carry-forward, safe restore and attachment backup, authentication hardening, cache policy, pagination, financial report consistency, Android and UI improvements. Do not merge/deploy until full project tests, staging database and Android checks are complete. No live data migration or edits were performed. Offline queue tests added; isolated Node tests passed. Full Vitest/build unavailable in this environment.
