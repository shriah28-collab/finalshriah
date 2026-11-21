# Google Sheets Shop report
- Shop report presentation reuses `summarizeShopDay` over a single trusted snapshot; this prevents alternate accounting formulas.
- Report-only mode uses the existing target, encrypted connection, outbox, lease, callback and retry pipeline; unrelated queue history/configuration remains retained but is not delivered in this scope.
- Developer metadata identifies owned report/helper sheets; duplicate an existing report before initialization, and routine writes never touch filter cells.
- Trusted grouped snapshots are diffed into stable helper-row slots; only changed/removed groups are written atomically, and Google readback gates successful delivery.
- Shop queue enqueue wakes a fixed public callback with a hashed, one-use 30-second database capability; owner-scoped claims and existing retry callbacks prevent browser-dependent delivery.