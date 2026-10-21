# Purchase Tax Management — Full Parity with Purchaser Management

## Goal
Make Purchase Tax Management (PTM) a functional and visual counterpart of Purchaser Management (PM), tab by tab, using PTM's own data (`pt_*` tables). Only differences: the extra VAT fields in the purchase form and the existing Tax Ledger tab (untouched). The original Purchaser Management page, its tables and its RPCs stay completely unchanged.

## Why staged
PM's backend is ~2,400 lines of SQL across 24 migrations (ledgers, transfers, returns, verification, closing, shared ledger, reports). Cloning it blindly in one shot risks breaking a working module. Each stage below is independently shippable and tested; PTM keeps working between stages.

## Stage 1 — Ledger core + Daily Entries parity (this stage first)
**Database (new migration, additive only):**
- `pt_daily_ledgers` (shop + business_date, open/locked, lock/reopen audit fields) — one ledger per shop+date (PTM is Admin-only today, so the ledger is shop-scoped; purchaser identity rides on entries).
- `pt_ledger_closings` (versioned closing snapshots: final cash, totals, verification snapshot) — mirrors `purchaser_ledger_closings`.
- RPCs (SECURITY DEFINER, admin-gated via existing `pt_is_admin()`): `pt_balance(shop, date)`, `pt_ledger_status`, `pt_close_day` (locks ledger, preserves nonzero remaining cash in the snapshot — same rule as PM, no carry-forward), `pt_reopen_day` (admin, required reason, keeps history).
- `pt_entries` gains `ledger_id` (nullable) linking rows to their shop+date ledger; existing rows backfilled. Verified entries stay locked against edits; locked-day entries can't be added/edited/voided (same as PM).
- Void support: `status` gains `voided` won't change existing values; void = `is_deleted`-style soft state with reason + audit (reuse `pt_audit`).

**UI — Daily Entries tab rewritten to match PM's Daily Entries:**
- Same six-row Financial Summary (already matches) fed by `pt_balance` so Cash Remaining is the authoritative ledger figure.
- Entry cards get PM's full action set: details dialog, Edit (unverified, unlocked), Delete/Void with required reason, Share individual entry, status/verification badges, audit history view.
- Daily Closing card at the bottom of the day: status (Open / Ready to Close / Verified & Locked / Reopened), close action with summary, Admin Reopen with required reason — same copy and rules as PM (closing allowed with Cash Remaining > 0; recorded in history, never carried forward).
- Entry create/edit blocked on locked days, with the same friendly messages.

## Stage 2 — Verification parity
- `pt_day_verifications` (one final verification per shop+date, required evidence image in a private bucket, reopen keeps history) + `pt_final_verify_day` / progress RPCs.
- Verification tab rebuilt on PM's Verification layout: pending/verified sections, one-click Verify, Reject with mandatory note, Select All / bulk verify, progress bar, Final Verification with photo evidence, verification history.
- Self-verification allowed (same rule as PM), audit records it.

## Stage 3 — Purchase Reports parity
- Reports tab (added between Companies and Tax Ledger) cloned from PM's Purchase Reports: closed-only data, Company-wise / Shop-wise / Daily Closing views, Daily/Weekly/Monthly/Custom periods (weeks start Saturday), drill-down details, PDF + Excel export, sharing — computed from `pt_ledger_closings` + valid verified `pt_entries` only.

## Stage 4 — Remaining PM features
- Money Returned workflow, shared-ledger mode toggle per shop, shop verifier assignments — only if you want them in PTM (PM features tied to multi-purchaser teams; PTM is Admin-only today, so some may not apply). Companies tab already reuses PM's CompaniesPanel — no work needed there.

## Guarantees throughout
- No changes to PM tables, RPCs, or the PM page.
- No changes to Tax Ledger tab, VAT calculations, or existing `pt_entries` data.
- Every stage: typecheck + existing pt tests + browser check with real data before reporting done.

## Technical notes
- New tables get GRANT + RLS (admin-only via `pt_is_admin()`) in the same migration.
- All money stays integer halalas; VAT math stays in the existing `pt_entries_compute` trigger.
- New UI reuses PM components (`QuickDates`, `PickSelect`, `CompaniesPanel`, report/PDF helpers) wherever props allow; pt-specific copies only where data shapes differ.
