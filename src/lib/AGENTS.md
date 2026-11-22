# Google Sheets Shop report
- Shop report presentation reuses `summarizeShopDay` over a single trusted snapshot; this prevents alternate accounting formulas.
- Report-only mode uses the existing target, encrypted connection, outbox, lease, callback and retry pipeline; unrelated queue history/configuration remains retained but is not delivered in this scope.
- Developer metadata identifies owned report/helper sheets; duplicate an existing report before initialization, and routine writes never touch filter cells.
- Filter-panel styling is limited to A4:L7; preserve value anchors B5/E5/H5/B6/E6, existing merges/validation and shared column widths so sheet formulas and the transaction table remain unchanged.
- Trusted grouped snapshots are diffed into stable helper-row slots; only changed/removed groups are written atomically, and Google readback gates successful delivery.
- Shop queue enqueue wakes a fixed public callback with a hashed, one-use 30-second database capability; owner-scoped claims and existing retry callbacks prevent browser-dependent delivery.

# Google Sheets Wholesale summary
- Customer Statements retains the Wholesale worksheet ID/metadata and queue identity; the shared customer-statement-ledger calculates chronological balances for both ERP UI and Google, with stored invoice paid plus residual receipts and neutral allocation audit activities — prevents alternate accounting, guessed history and double counting.
- Wholesale capture/claims share the existing Google connection, target lease, history, capability callback and retry worker; Shop queue and worksheets remain independently owned — prevents duplicate integrations and cross-report writes.
- Visible scalar INDEX formulas read a hidden customer/date-filtered newest-first spill; ERP summary totals remain all-date while filtered activity totals are separate — date filters never reset running balances or mislabel period sums as current due.
- Wholesale worksheet styling uses a format-only request helper that preserves values, formulas, conditional predicates, validation, native filters, merges and hidden sources — allows presentation updates without changing accounting or synchronization.

# Google Sheets Wholesale inventory
- Inventory uses the existing consolidated `shop_products.stock` and Wholesale stock-report valuation (`stock * purchase_price`), not profit/COGS calculations; hidden stable product-ID slots, read-only search, independent ownership and the shared durable lease/callback prevent duplicates and sibling-sheet writes. FIFO layers currently contain no rows; do not invent an average or substitute a different stock valuation without an explicit rule change.