# Roadmap — Delivery & Sales polish

## Daily Report date and tabs
- [x] Fix calendar selection and exact-date reads; preserve access and existing totals
- [x] Add four tabs and compact nine-row shop reports, with three Coming Soon placeholders
- [x] Test historical dates, shop filtering and tab persistence on desktop and mobile — signed-in 5/7 October amounts reconciled row-by-row (Total Sale SAR 19,500/SAR 1,950); calendar checked at 384px; five tests passed
- [x] Activate Wholesale (Sale/Purchase/Expense accordions), Employee (Given/Receivable grouped per employee) and Company (Income/Expense grouped by category) tabs — verified signed-in against real records: 8 Oct Given SAR 14,700 / Receivable SAR 11,700, 7 Oct Sale SAR 114 (3 invoices), 5 Oct Sale SAR 380 + Expense SAR 100; Shop tab unchanged

## Purchase Management documentation
- [x] Inspect visible and conditional controls against current component, API, permission and ledger behavior; separate review and closing rules
- [x] Add shared Feature Hints and a source-linked page guide across daily entries, forms, verification, closing, reports, companies and setup
- [x] Audit coverage; 42 regression tests passed; authenticated desktop/mobile help, nested filters/forms, outside dismissal, keyboard focus and real SAR 2,000 report checked without financial writes

## Daily Closing cash independence
- [x] Remove only the zero-remaining closing restriction and preserve closing snapshots and date-isolated cash
- [x] Verify real Azzouz 20 October closing with SAR 3,000 remaining, reports and PDF/Excel: real UI closing saved version 1, eligible purchases SAR 2,000, both downloaded files reconciled
- [x] Test next-day zero cash, explicit new receipt, shared balance and reopen/version safeguards: authenticated zero balance read; isolated rollback-only SAR 2,000 receipt/reopen/reclose tests; both purchaser accounts read SAR 3,000 on 20 Oct; no test entries persisted

## Purchase Reports missing 20 October
- [x] Trace actual purchases, final verification and daily closing records without mutating financial data: Azzouz 20 Oct has verified SAR 2,000 purchases, Final Verified revision 2, open ledger and no closing; SAR 3,000 remains unreturned
- [x] Improve paginated retrieval, current closing-version recognition, refresh and accurate error/empty states without including open days
- [x] Verify real closed-day totals and PDF/Excel on screen — Azzouz 20 October closed through the UI under the authorized nonzero-cash rule, SAR 2,000 purchases and SAR 3,000 saved historical remaining; exports verified

## Admin New Entry simplification
- [x] Replace duplicate mode toggles with one Admin Entry for selector in Purchase and Money Received, preserving owner/shop/save rules
- [ ] Check signed-in selector switching and compact layout without creating financial entries — blocked: requester has no matching login account; requires Admin sign-in in preview

## Daily Entries compaction and Export repair
- [x] Compact summary, dates, search and entries; remove Daily Entries company section; prevent Add overlap
- [x] Repair shared export permission resolution and file actions without changing ledger logic
- [x] Test non-admin individual PDF/PNG downloads, search-filtered entry selection and date changes; inspect 320/360/390/430px, tablet and desktop; 13 permission tests pass

## Employee UI refinement
- [x] Refine directory, headcount strip, hidden filters and quick actions
- [x] Organize profile, transactions, wallet, access, documents and activity into tabs
- [x] Verify phone/desktop layout and preserved employee actions

- [x] Phase 1: top permission warnings, friendly DB error mapping, ⓘ info on every setting
- [x] Phase 2: Review Cart discount % field with max hint, combined-discount + subtotal DB check, clear totals
- [x] Phase 3: Free quantity per cart item (DB validation, paid-only totals, returns refund paid units only, invoice details)
- [x] Phase 4: Wholesale Expenses page + tables + ledger sync + activity log + dashboard net line
- [x] Phase 5: purchase-rate privacy (safe product view, cost-table RLS, sale cost stripping, Price Compare/Purchases locked)
- [x] Free qty on Invoice V2 + AM80 (print, image, PDF, share)

## Verification one-click simplify
- [x] One-click Verify (no note/confirmation) for individual, bulk and Money Received; Reject keeps mandatory note; dead dialog-based components removed
- [x] Tested as Purchase 2 (Purchaser + Verifier): self-verified both Azzouz 10 Oct entries in one click, no dialog, success toast, verified_by/audit recorded; Reject empty-note block confirmed in UI code and server

## Purchase Tax Management (staged)
- [x] Stage 1: page, six tabs, VAT purchase + Cash Received entries, six summary cards, separate cash, verify/reject, VAT rate setting, duplicate invoice block, audit log (Admin only)
- [x] Tax Ledger tab (company-wise input VAT, filters, PDF/share); PM-mirrored Daily Entries UI
- [x] Parity Stage 1: pt_daily_ledgers + pt_ledger_closings, pt_balance/pt_close_day/pt_reopen_day, lock guards, Daily Closing card, entry Edit/Delete/Share/Audit, authoritative Cash Remaining (browser-tested: close/lock/reopen cycle)
- [x] Parity Stage 2: Verification parity — pt_day_verifications, one-click verify, reason-required reject, bulk verify (purchases only), progress, Final Verification with private evidence photo + reopen history, pt_list_shops, lock restrictions (browser-tested full cycle)
- [ ] Parity Stage 3: Purchase Reports tab — closed-only Company/Shop/Daily Closing reports, PDF/Excel export
- [ ] Parity Stage 4 (optional): Money Returned, shared-ledger modes, shop verifiers
- [ ] Later: invoice attachments, QR reading, returns/credit notes, VAT reports by tax period, Rules By Ahsan permissions
