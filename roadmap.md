# Roadmap

## Wholesale worksheet premium formatting
- [x] Inspected owned Customer Statements worksheet 897935945, retained complete Google grid/metadata and ERP snapshot baseline, selected filters and target configuration. Existing spreadsheet ID, all four worksheet identities and connection preserved.
- [x] Applied only navy/white headers, grey secondary information, pale green/red summary and activity indicators, consistent Arial/SAR/right-aligned amounts, centred dates/references, 56px activity rows, content-aware widths and subtle borders. Existing conditional predicates/ranges, native filter, 17 frozen rows, merges and hidden helper columns unchanged.
- [x] Actual Google before/after equality confirms every value/formula, effective financial result, validation, filter and merge unchanged; Shop and both helpers byte-identical, ERP snapshot/balances and entire sync configuration unchanged. Summary remains opening 0, paid 180, due 422, sales 602, received/available advance 100. 135 integration/accounting/mutation-boundary tests pass; derived Google-cell layout check has no clipping at desktop and retains horizontal mobile browsing; native Google client visual inspection is not claimed.
- [ ] Publish the user-approved formatting-only writer and verify live persistence; no synchronization logic, business records or filter selections will be changed for testing.

## Customer Statements ERP activity ledger redesign
- [x] Shared the actual ERP chronological calculation with Google presentation, retaining invoice paid + residual receipts and neutral allocation/reversal evidence. Migration 0095 enriches the private snapshot with created timestamps and ERP totals; no business records or accounting rules changed.
- [x] Redesigned worksheet 897935945 in place with eight ledger columns, keyed hidden activity slots, customer/date filters, opening/paid/current-due summary, cash/advance information and borders/alternating/red-green SAR formatting. Shop report/helper worksheets and spreadsheet timezone are byte-identical; Riyadh statement dates/presets do not change shared Google settings.
- [x] Real signed-in Azzouz and Aklas statements match every sale/payment/running balance: Azzouz opening 0, paid 180 (includes non-cash adjustment 80), sales 532, current due 352, available cash advance 100; Aklas due 70; All Customers due 422. Thirty live customer/date filter combinations pass; repeat delivery changes zero activity slots. 132 focused tests pass; desktop and 384px ERP statements verified with no overflow; latest build OK.
- [ ] Published automatic ledger acceptance — BLOCKED: publication requested twice, but real background jobs 546 and 547 still executed the previous conventional writer (successful provider requests, wrong layout). Restored and readback-verified the new 16-activity ledger after both checks; no pending test jobs, Shop sheets unchanged and no business mutations. Do not claim completion until a new published background delivery preserves the eight-column ledger and ERP balances. No temporary business transactions were created for this presentation-only task.

## Customer Statements conversion
- [x] Inspected live invoice/payment schema and balance RPC: no prior allocation workflow/history; non-cash expense adjustment SAR 80 is not advance money. Original six invoices SAR 602, invoice paid 0, cash advance 100, other credit 80, ERP current due 422; Azzouz due 352 and Aklas due 70.
- [x] Renamed owned worksheet 897935945 in place to Customer Statements; preserved spreadsheet/account, independent Shop worksheets, existing controls and queue identity. Keyed Google readback verified all six invoices and two credits, no duplicates; All Customers/customer/custom date/four presets reconciled and original controls restored. Exact Shop sheet/helper grid, formulas, formatting, controls, merges and named ranges compare byte-identical before/after.
- [x] Added approved locked/idempotent advance allocation/reversal RPCs, immutable history and Payment In/customer-statement controls; customer balance consumers deduct only receipt residuals. 115 focused tests pass, including 20 isolated allocation rules. Signed-in 384px UI allocated temporary receipt 30 then 20 to the same invoice; available 120→90→70 and invoice due 100→70→50, customer due unchanged at 80. Both allocations reversed; temporary invoices soft-deleted and all test receipts removed; original records byte-identical. ERP blocks deleting customers with ledger history, so labelled QA customer remains inactive with zero balance and retained audit.
- [x] Prior conversion deployment recovered: live baseline inspection on 21 November confirms transition jobs through 545 successful and the Customer Statements title accepted. The subsequent activity-ledger redesign has its own published-version blocker above; prior live payment CRUD acceptance remains limited below.
- [ ] Remaining live receipt edit/reversal/full-payment/invoice edit/delete/native filter/sort acceptance — BLOCKED: old published writer during test prevented Google event readback; corresponding accounting cases pass isolated tests, but full live acceptance remains incomplete. No new business records may be fabricated to fill missing historical allocations.

## Wholesale Invoice Summary Google Sheets integration
- [x] Inspected actual shop_sales/pos_customers/pos_payments/profiles schema and invoice editor. User chose to keep Payment In customer-level and unallocated: summary takes stored invoice paid/due only, never receipt allocation or sale_partial summation. Existing ERP payment/business logic remains untouched.
- [x] Added one Wholesale Invoice Summary worksheet (897935945) with hidden in-sheet invoice-ID keyed slots/options/filter spill, twelve visible columns, Customer/date controls, six filtered SUBTOTAL Grand Totals, native filters/scalar-formula sorting and shared durable history/lease/retries. Initial five invoices delivered in successful job 513; Google readback verifies all amounts, Customer+exact date, four date presets, native row hiding/totals and native descending sort with invoice IDs intact. Shop report data/formulas/formatting/filters byte-identical to before.
- [x] Published and checked the real delivery callback (invalid ticket correctly returns 401, no longer 404). Labelled temporary invoice #1020 created through Wholesale UI, edited 38→40, paid amount edited 0→10→25→40 through the existing invoice editor, then soft-deleted as the authenticated administrator. Automatic live jobs 514–519 succeeded once each, readback always exactly one invoice ID with due 40→30→15→0 and Unpaid→Partial→Paid, then zero rows for the deleted test. No manual worker/Settings refresh used for these events. Original five invoices and payment rows byte-identical; product stock restored. Test retained soft-deleted/audited; no new customer Payment In receipts were created or allocated, as the user explicitly chose.
- [x] Existing Shop report remained byte-identical during all Wholesale deliveries; independent automatic Shop refresh job 520 succeeded and retained filters, data and totals. Published signed-in Settings exposes both reports; 384px phone checks no overflow. 79 focused/outbox/security/regression tests passed and latest preview build OK. Large-volume/quota certification and multiple-customer historical datasets remain untested; no alternative payment-allocation workflow was added.

## Approved Google worksheet cleanup
- [x] Deleted only the 34 approved unrelated worksheets from the existing spreadsheet. Exactly three worksheets remain: Shop Daily Report (sheet 506494587, only visible sheet), _Shop Daily Data fc001f97 and _Shop Daily Lists fc001f97 (both hidden). Spreadsheet ID and Google connection preserved; no ERP records or application functionality changed.
- [x] Google API before/after comparison confirms every retained worksheet's cell values, formulas, formatting, merges, validation, conditional rules, dimensions and retained named ranges are identical, with no formula errors. Synchronization remains enabled in report-only mode, reconnect_required=false; recent jobs 510–512 successful. A fresh post-cleanup ERP-change delivery was not induced because this request forbids ERP record/report mutations; prior live automatic delivery and all required dependencies remain intact.

## Google Sheets report filter panel
- [x] Inspected live worksheet sheet 506494587, merged controls and validations. Styling limited to A4:L7; anchors B5/E5/H5/B6/E6 and all shared column widths remain unchanged.
- [x] Applied REPORT FILTERS title, pale green panel, small bold uppercase labels, white bordered controls, 24px title/40px filter rows/12px table gap and dd mmm yyyy filter dates. Future report writes reuse the presentation-only request helper; no database, ERP or sync logic changes.
- [x] Real Google readback proves existing green header, timestamp row, transaction headers, A9 formula, merges, named ranges, control values and validation unchanged. Exact Shop + Cashier + 05 Oct 2026 filter returns original totals 10000,5000,4000,500,100,-600,0,0,0; repeated styling preserves results; original selections restored. All 22 report/queue/accounting regression tests passed.
- [ ] Publish filter formatting persistence — BLOCKED: current request did not ask to publish this new styling update. The existing Google sheet is styled and verified now; publishing the updated writer is needed to guarantee the new date format survives future background syncs.

## Shop report borders and automatic incremental synchronization
- [x] Existing spreadsheet and report sheet 506494587 preserved. Real Google readback confirms 1px borders on all four cell edges, two idempotent conditional rules for stripes/Grand Total, and red negative-number formatting. Filter cells unchanged; repeated snapshot writes change zero grouped rows.
- [x] Incremental stable helper slots clear removed/duplicate groups and write only changed groups. Database enqueue wakes a fixed authenticated event callback through one-use hashed 30-second tickets; owner-scoped claims retain leases/history and existing exponential-backoff minute callback. A separate bounded retry schedule was rejected by platform tools; no extra recurring schedule was added.
- [x] Approved labelled temporary live transactions created together, edited, then soft-deleted: jobs 505/506/507 successful, automatic delivery 34/63/57 seconds through the existing published minute callback, without Settings/manual refresh. Same group POS totals 30→40→removed, Bank 12→14→removed; filtered totals restored to 5999,2999,2000,1000,100,-100,0,0,0. All original entries unchanged; both temporary entries soft-deleted with traceable history.
- [x] 66 focused/queue/accounting/security regression tests pass; build OK; signed-in desktop/mobile Google Settings visible with no phone overflow; invalid local event callback rejects 401. Ticket expiry/replay denial, rapid enqueue coalescing and exclusive claims tested in isolated PostgreSQL.
- [ ] Published immediate event callback verification — BLOCKED: publication requested twice, including after commit 80d93ab, but https://finalshriah.lovable.app/api/public/jobs/shop-report-event still returned 404 at final live check. Tickets remain unconsumed; current successful live CRUD tests establish automatic minute-backed delivery, NOT immediate event delivery or published incremental code. Recheck after the queued deployment becomes available; no real-time completion claim.

## Focused Google Sheets Shop Daily Report — 21 November 2026
- [x] Reused connected account/master spreadsheet and authoritative Shop summary; added report-only queue scope without clearing other sync settings/history. Target now report_only=true; historical source claiming is excluded. No unrelated source exports invoked in this request.
- [x] Created Shop Daily Report with twelve business fields, professional formatting, native ID-qualified shop/cashier dropdowns, date controls/presets, grouped rows and bottom filtered totals; hidden owned data/list sheets preserve independent controls. Existing-report duplication-before-initialization implemented (there was no existing report to replace in the live test).
- [x] Real Google write/readback and all-shop/each-individual-shop/cashier/exact-date/Today/Yesterday/This Month/Last Month comparisons pass: 6 ERP entries → 4 unique grouped rows; nine totals = 11000,5500,4400,550,100,-650,6000,2000,1000. Exact 5 Oct totals = 10000,5000,4000,500,100,-600,4000,2000,1000. Refresh preserves selected date controls; defaults restored to All Shops/All Cashiers/Custom Date with blank dates. Jobs #499/#500 successful only after readback.
- [x] 56 focused/report/ERP regression tests passed; isolated PostgreSQL covers new-shop/change capture, coalesced create/edit/delete events, in-flight safety, retry history/no-duplication and access denial. Desktop/mobile Settings verified, 384×714 no overflow, build OK. No live ERP transaction/shop mutations performed, so live CRUD delivery and bilingual directory mutation tests are not claimed.
- [x] Automatic live create/edit/soft-delete delivery verified on 21 November without Settings/manual invocation (jobs 505–507); see immediate-event deployment blocker above. Large-volume delivery and a real existing-report replacement/backup recovery remain unverified.

## Cashiers Google Sheets schema repair — 21 November 2026
- [x] Verified cashiers.name exists; shared gs_read_records incorrectly selects profiles.name instead of profiles.full_name. All 107 registered source/key/column definitions match the live schema; other shared name lookups are valid.
- [x] Migration 0090 corrects gs_read_records creator lookup from SELECT name FROM public.profiles to SELECT full_name; corrected schema fixture and added Cashiers/full-107-source nonempty enrichment tests. All 42 focused tests pass; build OK.
- [x] Signed-in Settings retried original Cashiers job #1: authorized worker HTTP 200, processed=1, successful on attempt 6. Google API readback verified Anwer, shop/creator IDs, creation time, deletion flag and enriched shop/creator names with exactly one matching row. Destination, source record and first-failure history preserved. No full historical export invoked; other 106 sources verified against schema and isolated PostgreSQL, not delivered to Google as part of this repair.

## Google Sheets connection repair — 21 November 2026
- [x] Gateway logs confirm invalid GET sheets.googleapis.com/oauth2/v2/userinfo returned HTTP 400; Sheets requests now use /v4/spreadsheets, JSON errors and only the full spreadsheets scope (creation/link selection needs no Drive scope).
- [x] Genuine signed-in Google test created spreadsheet 1HevKurzeMIuXHUgcaorQbMI5GKslnJJEpwfRdc8iHGw, wrote four literal cells, read back the unique marker and removed the isolated test worksheet. All six provider responses were HTTP 200. Existing connection retained; destination remains unset, enabled=false, initial_requested=false and no export jobs started.
- [x] Focused request/outbox tests and desktop connected UI verified; reauthorization replaces the encrypted handle and preserves destination while suspending workers until verification. Fresh interactive Google consent and Cloud-console configuration inspection were not performed; successful calls establish that the current credential and API are usable. Publishing is not part of this request.

## Google Sheets ERP synchronization
- [x] Audited live schema and actual frontend/RPC transaction writers; 107 active transaction, master, line-item and operational sources have committed-CRUD outbox triggers. Existing business/accounting rules untouched; shared suppliers included, retired modules/credentials/access settings excluded.
- [x] Linked offline-enabled per-user Google client; administrator-only consent, owner-bound callback challenge, encrypted handles, reconnect/disconnect, spreadsheet link/ID selection or creation, per-source historical keyset export and current-record payment/name enrichment.
- [x] Managed once-per-minute callback, exclusive target leases, atomic Google row batches, stable-ID create/update/delete, retry/backoff/Retry-After and reconnect suspension; paginated owner-only sync history with filters, failure retry, pause/resume and progress.
- [x] Isolated PostgreSQL migration tests exercise CRUD for all 107 sources, historical batching, duplicate prevention, role denials, worker lease isolation and failure preservation. Signed-in desktop/fresh 384px Settings and filters pass without overflow/runtime errors; unsigned callback rejected 401, managed-authorized local worker returns real idle state. Production business records were not modified.
- [ ] Full 107-source delivery/readback, fresh interactive OAuth and large-volume/provider quota certification — BLOCKED: no approved full-export test or large-volume fixture. Existing app-user Google authorization passed actual creation/write/readback on 21 November; no historical ERP export was started. Published callback requires publishing the updated application.

## Selected security access findings — 21 November 2026
- [x] Replaced only the 30 selected blanket table policies and two private-file read policies. Read adapter reuses dynamic permission union and legacy grants/defaults; parent records gate financial history/files, owners and recipients gate private attachments, stock markers require own actor, Vault updates validate resulting rows, retired policies default-deny. Both affected buckets remain private; no business data or calculations changed.
- [x] Live policy query finds no selected tautological clauses; re-scan contains none of the 32 selected findings. Administrator reads of actual settings/customer/inventory/Vault/legal rows pass; temporary unprivileged account receives no selected records or private listings, forged audit insertion denied to both accounts. Existing retired grants remain revoked, Settings browser loads without runtime errors. Other findings untouched; full scoped-role/file matrix and advanced penetration testing remain unverified.

## Module deletion readiness investigation
- [x] Identified constant UI/server lock, no persisted recovery certification and no deletion executor. Added administrator-only live whitelisted counts, inbound reference counts, constraints, business triggers and schema fingerprints per module and combined scope. External referenced rows are reported as conflicts; shared shops remain protected.
- [x] Preserved Settings layout; exact per-module and combined blockers, backup/test evidence, record counts, dependencies and Refresh Verification. No stale verification authorizes deletion; no client assertion can certify recovery.
- [x] 30 safety/settings tests passed; signed-in single Price Compare, Price Compare + Purchase Tax and six-module combined read-only reviews passed. Shared shops excluded, all-eligible/deletion disabled, current build OK and no browser runtime errors. No production business records modified.
- [ ] Trusted isolated recovery evidence ingestion, secure password/rate-limit/atomic deletion executor and real single/multi/all-eligible deletion tests — BLOCKED: user confirmed on 21 Nov 2026 that no isolated full export restore or separate storage recovery verification has been completed. No module is claimed ready and no actual deletion was tested. Export/restore instructions are shown in Settings.

## Global Settings V2
- [x] Inspect preferences, notifications, recovery, recycle/audit, offline and live foreign-key dependencies; full Cloud recovery is platform-managed with storage files excluded.
- [x] Nine-section navigation, compact mobile selector, database-persisted global presentation defaults and owner-scoped appearance/notification/offline preferences; global display name, permitted landing fallback, language, sidebar and shared table density integrated without accounting changes.
- [x] Reuse order notification history/read controls and recipient editor; secure email tests and audit delivery around authenticated trusted events, claim each event/recipient once, fix native token field/errors and remove token prefixes from diagnostics. Trigger-written operation audit with names/search/module/result/UTC-date filters; real session/database/device/email evidence and explicit unavailable diagnostics.
- [x] Repair JSON envelope validation and fail exports on missing source reads; block best-effort restore and generic purge; remove page-visit retention deletion. Paginate recycle reads with user-scoped keys; protected module-count preview performs no deletion.
- [x] Generate preview-guarded offline worker for public non-sensitive offline workspace/assets only; preserve Firebase Messaging, scope cleanup, no private data or financial write queue. Published behavior remains unverified.
- [x] 131 tests passed. Signed-in general save/reload/restoration, dark preview/save/reload/light restoration, unsaved-section warning, actual health checks, trusted audit, non-mutating recycle, locked Price Compare count preview and uploaded JSON record preview verified. Signed-out email/audit send both rejected 401. Fresh 384×714 layout has no overflow; no runtime errors. No business records deleted/restored; test preference values restored.
- [ ] Full restore, password-confirmed deletion/rate-limit execution and recoverability certification — BLOCKED: no verified full backup or isolated realistic test environment. Execution is locked; private rate-limit storage prepared, but password verification/deletion endpoints are deliberately not exposed or claimed implemented.
- [ ] Offline cached business reads/queued edits/sync-conflict certification — BLOCKED: no safely approved non-financial editable workflow or isolated published test environment. Only public offline workspace/assets are supported; no transaction synchronization is claimed.
- [ ] Expanded security/backup/system notification subscriptions, global format propagation to remaining pages, cross-user denial matrix and physical push delivery — BLOCKED: missing trusted event coverage, isolated multi-account verification/device evidence. Current UI explicitly identifies unconnected notification categories; formatting applies to Settings/audit presentation only.

## Module-specific Settings cleanup
- [x] Remove all six central entries, their editor imports, stock-setting implementations and outdated Settings guide references; reuse existing editors once in their modules.
- [x] Module-local sheets: Wholesale More → Delivery & Sales permissions / Stock Validation; Company Vault shield; Salesman Management settings icon; Employee Wallet More → Expense Categories. ZATCA remains Invoice Settings → ZATCA / FATOORA. Directory no longer auto-skips the stock-request settings with one salesman.
- [x] Signed-in six module controls and six central search exclusions verified; mobile Settings/Stock Validation have no horizontal overflow; no runtime errors; 126 regression tests passed; latest build OK. Existing policies read live, no backend/data mutations or service removals. Saved-value mutation/second-account denial and official ZATCA certification remain untested; detailed completion report records limits.

## Settings Page complete audit (no implementation)
- [x] Inventory Settings categories, linked configuration pages, conditional controls, dialogs and dynamic permission catalog; delivered detailed report.
- [x] Trace persistence, active consumers and critical dependencies; read live policies/functions/token schema; distinguish source-only from live evidence.
- [x] Signed-in main Settings desktop/mobile, embedded panels, all invoice sections/website tabs, search/refresh and actual in-memory backup parser inspected without saved-setting mutations.
- [x] Deliver Settings_Audit_2026-11-01.md with classifications, dependencies, priorities and proposed navigation; no application/schema/business/access changes.
- [ ] Full saved-setting/delivery/security/recovery certification and any implementation — BLOCKED: awaiting user's approval for controlled mutation tests/fixes; official ZATCA environment and physical devices needed for those checks.

## Tax Ledger filter popups and Last Month
- Latest uploaded specification: keep five presets on one swipeable row, Supplier/Shop/Purchaser on a separate three-column row, retain custom dates, and leave the lower Search/Group/Export/Share row unchanged.
- [x] Replace only selection interfaces with mobile sheets/desktop popovers, searchable identity options and valid calendars; lower action row unchanged.
- [x] Add whole-previous-calendar-month preset, one swipeable preset row and three-column supplier/shop/purchaser row; independent selections and custom dates retained.
- [x] 113 regression tests pass; 12 date rules also pass in UTC+14 and America/Los_Angeles. Authenticated 384×714 and desktop checks confirm no search autofocus, selected options, central shop secondary names, calendar navigation/date selection, no overflow, presets, retained selections, search/grouping and filtered export. October Almarai/Aklas PDF includes exactly two rows: net SAR 3,478.26 + VAT 521.74 = 4,000.00. No runtime errors; build OK. Physical-phone keyboard behavior is not independently verified.

## Dynamic Shop Information in Tax Ledger PDF
- [x] Add independent visibility settings and template-compatible defaults.
- [x] Read selected/grouped shop identities from Centralized Shop Management; omit missing fields and warn in preview.
- [x] 78 Purchase Tax tests pass (12 new shop rules). Authenticated Aklas preview/download matches saved VAT/CR/mobile/address; VAT-off download omits only shop VAT, template reload retains toggles, missing legal-name warning links to Shop Management, Arabic and bilingual shop-group PDF visually verified. Net 6,869.57 + VAT 1,030.43 = SAR 7,900.00 unchanged. Build OK; temporary QA templates removed. Multi-shop isolation covered by fixtures (real verified rows currently all belong to Aklas).

## Tax Ledger PDF Smart Auto-Fit columns
- [x] Replace horizontal column bands with measured proportional widths: nowrap identifiers/amounts, wrapping text, short PDF header labels, 10→9→8pt fonts, compact padding when tight.
- [x] Auto orientation picks portrait/landscape by measured fit (manual choice never overridden); A3 Landscape recommendation with one-click switch; compact multi-line transaction layout when even A3 cannot fit legibly; live overflow warning in the builder; preview renders the exact generated PDF.
- [x] 101 tests pass (11 new smart-fit rules). Real-data checks: default 8 columns fit one A4 landscape table at 10pt; all 26 columns trigger the A3 warning and multi-line fallback; A3 switch produces a true A3 landscape PDF; totals reconcile SAR 6,869.57 + 1,030.43 = 7,900.00; group subtotals, page numbers and Arabic render correctly. Build OK.

## Saudi Purchase VAT Ledger default PDF
- [x] Set named built-in English A4 landscape supplier-wise oldest-first defaults; explicitly saved user defaults still take precedence.
- [x] Add full Restore Default, four financial cards, business/shop/period metadata, right-aligned amounts, treatment/reconciliation and footer; no ledger screen, data or accounting changes.
- [x] 53 tests pass. Authenticated real-data English preview/download reconciles SAR 3,478.26 net + SAR 521.74 VAT = SAR 4,000.00 gross across two pages; supplier subtotal matches, Arabic/bilingual previews export, Restore Default preserves available templates, share fallback produces identical bytes; latest build OK.
- [ ] Exact visual match to demo — BLOCKED: referenced Saudi Purchase VAT Ledger Demo PDF/image is not attached or available; existing styling retained against written requirements.

## Dynamic Purchase Tax PDF report builder
- [x] Add presentation-only report configuration, supported columns/order, grouping/sorting and translated sections.
- [x] Add customization panel, exact PDF preview, download/share and private per-user templates.
- [x] 47 tests pass; authenticated English/Arabic/bilingual exports and preview reconcile two purchases: SAR 3,478.26 net + SAR 521.74 VAT = SAR 4,000.00. Template save/rename/default/update/load/delete, all columns/sections, A3 shop grouping and share download fallback verified; QA templates removed. At 384px no horizontal overflow. PDF skill visual checks corrected orphan footer pages, cramped Arabic headings and PDF.js compatibility. Latest build OK.
- [ ] Physical-device native file sharing — BLOCKED: no physical device available; download fallback verified.

## Purchase Tax Ledger statement PDF
- [x] Replace only statement rendering with readable bilingual A4 summary, supplier register, treatment and eligibility reconciliation; preserve active rows and filters.
- [x] 29 tests passed; real October export reconciles SAR 3,478.26 net + SAR 521.74 VAT = SAR 4,000.00 gross, SAR 3,000 cash / SAR 500 bank / SAR 500 outstanding. PDF skill visual checks corrected unnecessary extra pages; 1/2/10/55 fixtures include long identifiers and shaped Arabic. Latest preview check passed.
- [x] Arabic rendering fix: removed manual arabic-reshaper/bidi-js pre-shaping (double-processed text); jsPDF 4.2.1 + Amiri shapes raw logical Arabic natively. `hasArabic` kept for right-alignment only. 66 tests pass; authenticated English/Arabic/bilingual exports visually verified page-by-page — connected glyphs, correct RTL, bilingual headers, totals reconcile SAR 6,869.57 + 1,030.43 = 7,900.00.
- [x] Restricted cost reads and quarantined proof reads; user approved active/unexpired notices and authorized invoice-related access. All five findings marked fixed; wholesale stock-check finding left active for separate review as requested.
- [ ] Physical Android PDF preview/native sharing — BLOCKED: no physical device available. Browser-generated PDF/export verified; device sharing uses existing flow.

## Finance Workflow and Purchaser Management decommissioning
- [x] Audit dependencies; user confirmed removal of the existing Purchaser Management page, including Daily Entries/Verification/Purchase Reports.
- [x] Remove four routes, exclusive module code, navigation, permission editor controls, settings endpoint, help and search integrations. Extract Purchase Tax utilities; preserve shared supplier identities.
- [x] Quarantine retired tables, RPCs and purchaser storage against application access; retain historical records/schema/files. No scheduled HTTP jobs exist. Fix three listed access findings.
- [x] 48 regression tests pass; authenticated Purchase Tax loads all five suppliers and opens Add Supplier; role editor excludes both modules; four retired URLs show 404; no page errors. Latest application check passed.
- [ ] Permanent database/function/trigger/permission-row/storage cleanup — BLOCKED: user has no backup. Export via More → Database → Manage → Settings → Export data, save affected storage files separately, then verify recoverability before deletion.

## Purchase Tax split payments
- [x] Add compatible payment storage and cash-only accounting checks; no historical backfill or VAT changes.
- [x] Compact payment controls, optional bank-reference metadata, reload/edit/details and existing daily/share export compatibility and help. Tax Ledger and Verification layouts unchanged.
- [x] 44 tests pass. Seven actual saved combinations reconcile; bank-only UI save/edit/readback, server overpayment/negative rejection, verification without second deduction, verified-edit guard, closing snapshot, legacy mapping and 384px scrolling tested. Temporary transactions removed. Bank is the existing PT tender ledger, not a separate bank-account system.

## Supplier form improvements
- [x] New-only Registered VAT default, required indicator and existing conditional validation.
- [x] Compact translation buttons with unchanged direction and safeguards.
- [x] Single-open sections with preserved values and validation navigation.
- [x] 19 supplier tests pass; real save/edit readback, both live translations, five single-open sections, retained values, hidden-error focus and mobile/desktop screenshots verified; test supplier removed. Build OK. Physical phone keyboard behavior remains untested.

## Purchase Tax Management — Redesign Add Company (supplier form) — DONE
Spec: /mnt/user-uploads/Purchase_Tax_Management_-_Redesign_Add_Company_pasted.md
Note: no reference screenshot was uploaded — followed the described style (white rounded cards, vertical fields, inline Translate buttons, green primary button).

- [x] 1. Migration 0062: supplier tax fields on purchaser_companies + pt_company_documents + private bucket pt-company-documents (10MB) with admin-only policies
- [x] 2. Translate server function (EN↔AR) via Lovable AI gateway (openai/gpt-6-astra, Responses API), unavailable-message fallback
- [x] 3. SupplierFormDialog: Business Information / Address / Contact / Tax Documents / Verification, validation, duplicate detection, Save / Save & Add Another / Cancel, unsaved-changes confirm, edit mode
- [x] 4. Import (CSV/XLSX preview, auto mapping, validation, duplicate skip) + Export XLSX
- [x] 5. Wired into PT Companies tab only via CompaniesPanel extension props (PM unchanged); top buttons Import/Export, Export, Add Supplier
- [x] 6. Purchase form shows supplier type/VAT status/VAT no. from master record (UI preserved, no calc changes)
- [x] 7. Feature hints pt.s.* + pt.f.supplierinfo
- [x] 8. 9 validation tests pass; browser-verified create/edit/Arabic/translate (Almarai→المراعي)/duplicates/upload/import; mobile 384px no overflow; build OK; test data cleaned up

## Central Shop Management V2
- [x] Extended shops table with profile fields, auto shop codes, status (active/inactive/archived); private shop-logos bucket with admin-write policies.
- [x] Shop Management page under Settings with stats, search/filter, add/edit form, duplicate warnings, archive/restore; archived shops excluded from employee/user/RBA/cashier assignment pickers, kept in reports.
- [x] 61 tests pass; browser-verified create, duplicate warning, detail view, archive. Test shop removed.
