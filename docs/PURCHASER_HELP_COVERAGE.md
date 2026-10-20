# Purchaser Management help coverage

Documentation-only additions. No financial writes, query changes, permission changes, migrations, calculations or workflow changes are part of this task.

## Shared sources

- `src/lib/purchaser/feature-help.ts` is merged into the existing FeatureHint registry.
- `src/lib/page-guides/purchaser.ts` references the same IDs for the header Feature Guide.
- Context-specific icons sit beside existing labels/actions; conditional icons stay inside the existing authorization conditions.

## Inspected and covered surfaces

| Surface | Coverage |
| --- | --- |
| Purchaser page | Title, main shop, three tabs, authorized setup access |
| Daily entries | Six-row financial summary, date controls, shared ledger, search, filters, reset/apply, recent entries, new entry, inbox |
| Entry cards/details | Purchase/receipt/return/request identity and amount, status, saved fields, locks, attachment, history, sharing, conditional correction/confirmation/dispute/cancellation |
| Purchase form | Owner, shop, date, active company search, amount, available cash, Cash/Bank/Due, reference, invoice/image/PDF/camera, optional fields, save/cancel |
| Money Received form | Recipient, shop/date, source-specific required fields, amount, reference/notes, cash preview and immediate accounting versus pending verification |
| Cash dialogs | Existing transfer/request/return/correction/reason forms, contextual fields and submissions |
| Verification | Counts/progress, search/filter/share, status, select-all/clear/bulk, individual verify/reject/correction, ledger closing summaries/history/reopen |
| Final Verification | Separate shop/date review, eligibility, evidence limits/camera/gallery/preview/replace/remove, confirmation, saved status and evidence/reopen |
| Purchase Reports | Independent shop filter, Daily/Weekly/Monthly/Custom period, three report tabs, totals/counts, drill-down, historical cash, PDF/Excel exports |
| Companies/setup | Company search/duplicates/details/edit/status, responsibility assignments and shop/verifier settings; actions retain existing permission visibility |

## Behavior sources verified

- Daily list/search/share: `daily-entries.tsx`, `ledger-api.ts`, `reports.ts` and export-access helper. Queries load at most 1,000 newest records per type; daily statement excludes requests and uses 22 rows per PNG image.
- Money: `money.ts`, payment/backdate and shared-ledger migrations. Available cash subtracts pending/disputed returns from official cash; Bank/Due never deduct cash.
- Review: `verification.tsx`, `day-final-verification.tsx`, shop/day verification and self-verification migrations. Verification tab self-review remains subject to permission, scope and eligibility; older Daily Entries receipt-detail controls have distinct ownership/override conditions.
- Closing: `0055_allow_purchaser_closing_with_remaining_cash.sql`. Nonzero remaining is stored historically, never carried forward; Final Verification does not itself close/lock the cash ledger.
- Reports: `closed-report-data.ts`, `history-records.tsx`, `purchase-report-export.ts`. Current locked ledger + matching closing version + valid verified purchase; Saturday–Friday weeks; unique purchase IDs.
- Company forms: actual popup and legacy setup directory are documented separately.

## Conditional and platform limits

- Hidden Admin controls are not added to the general Page Guide. Inline help on such actions appears only with the existing authorized action.
- Device camera/share behavior depends on browser support; no automatic WhatsApp recipient or delivery is promised.
- Upload help was source-checked without uploading evidence or creating financial records.
- The header may show No Shop Access for an account whose existing read access still yields rows. Help does not repair or bypass that existing access configuration.

## Validation

- Existing closing, closed-report, export, company and role-registry tests: 42 passed.
- Authenticated desktop/mobile preview: real 20 October entries displayed; Cash Remaining help opened and dismissed without changing amounts.
- Authenticated nested-window checks: mobile filter help dismissed outside while preserving the filter window; Purchase Amount and Received From help opened above New Entry without submission.
- Keyboard checks: help focuses Got it, Escape closes it; the Purchaser header Feature Guide opens successfully.
- Existing 20 October report remained SAR 2,000 (Almarai SAR 1,000 + Harafain SAR 1,000). No financial/evidence/verification writes were submitted. Verification was viewed on the selected Aklas shop with its existing empty state; no claim of exercising a verify action is made.
- Current preview validation reported build OK with no browser page errors.