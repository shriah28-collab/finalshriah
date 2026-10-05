# Roadmap — Delivery & Sales polish

- [x] Phase 1: top permission warnings, friendly DB error mapping, ⓘ info on every setting
- [x] Phase 2: Review Cart discount % field with max hint, combined-discount + subtotal DB check, clear totals
- [x] Phase 3: Free quantity per cart item (DB validation, paid-only totals, returns refund paid units only, invoice details)
- [x] Phase 4: Wholesale Expenses page + tables + ledger sync + activity log + dashboard net line
- [ ] Phase 5: Strict purchase-rate privacy — blocked on a dedicated pass: cost is read directly from shop_products/FIFO tables by ~37 screens; needs a cost-free read path and per-screen switch-over
- [ ] Free qty on printed/shared invoices — blocked: invoice print code is frozen (needs user unfreeze or new invoice module)
