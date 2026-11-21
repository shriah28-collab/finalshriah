# Google Sheets transaction synchronization

- Database triggers capture committed CRUD for the explicit `gs_sync_sources` registry; app-side write interception is not used, so RPCs and accounting triggers are covered too.
- The ERP is authoritative. The queue stores identities and operations, not financial copies; delivery reads the latest source row, retains soft-delete fields, and physically removes missing rows from Google only.
- Full-ERP exports require existing administrator authority. Each administrator owns one encrypted Google connection and one exclusive spreadsheet target. Ordinary users cannot list export jobs, read connection ciphertext, or invoke privileged workers.
- Workers use managed authenticated HTTP callbacks, a two-minute exclusive target lease, atomic Google batches, and stable record IDs. Recoverable delivery errors back off; permanent errors require explicit retry and expired Google grants suspend delivery.
- Original module columns remain unchanged, including integer halalas, FIFO cost fields and free quantities. JSON line arrays and long payloads are losslessly preserved in continuation columns; separate line-item tables also have their own worksheets.
- Historical export uses 200-record keyset pages and regular deliveries use up to 50 event identities. Only worksheet IDs/header are read between batches; Google owns row positions and the worker re-resolves IDs after external edits or unknown write outcomes.
- Excluded sources are login credentials, access-control/configuration tables, notification tokens, private key stores and quarantined retired modules. The shared supplier directory remains included because Purchase Tax actively uses it.
- Future modules require registry entries and matching triggers; unsupported tables must never silently be claimed synchronized.
- A successful queue status means Google accepted the atomic batch. Official live Google/large-volume certification still requires consenting through Settings and publishing the new scheduled callback.
- Google Sheets has spreadsheet-size limits and rate quotas; no finite spreadsheet can hold unlimited ERP history. Quota or capacity failures remain visible instead of dropping records.
- `google-sheets-outbox.test.ts` runs migration functions against an isolated in-memory PostgreSQL fixture; it never connects to production or copies financial records.