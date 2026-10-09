# Shop-wise Shared Ledger for Purchaser Management

## What you will get
- A new **Shop-wise Shared Ledger** section in Rules By AhsaN → Purchaser Management that lists every shop from the Shop page with one toggle: **Share Ledger With All Assigned Purchasers**. Only Admin (or users with a new "manage ledger mode" permission) can change it. All shops start as Separate.
- When a shop is Shared, every authorized purchaser of that shop works on one daily ledger: same Cash Received, Cash/Bank/Due purchases, Total Purchase, Cash Remaining, Recent Entries, verification and one Daily Closing.
- Each entry still shows who actually created it ("Created by Rahim / Karim").
- Users keep only the actions their roles allow; sharing gives visibility of that shop's ledger, never other shops or extra rights.
- Safe switch: turning Shared on/off takes effect from the next business day (or today if no entries exist yet today). The effective date is shown next to the toggle. Old ledgers and closings are never merged or split; new days start at SAR 0.00.

## How it works (technical)
- New table `purchaser_shop_ledger_modes` (shop_id, mode shared/separate, effective_from date, changed_by, history rows) + helper `pm_shop_mode(shop, date)`. Admin-only RPC `pm_set_shop_ledger_mode` decides the effective date by checking for existing open individual ledgers today.
- `purchaser_daily_ledgers` gains `ledger_mode` ('individual' | 'shared'); shared ledgers have a unique (shop_id, business_date) row where `owner_type='shop'`. Existing rows default to 'individual' — no data changes.
- The single ledger-resolve function used by all write RPCs (purchase v2, self receive, cash transfers, returns, verify, close/lock, reopen) routes to the shared ledger when the shop is in shared mode on that date. Existing row lock (`FOR UPDATE`) on the ledger row serializes concurrent spending so two purchasers can't spend the same cash; idempotency keys and audit stay as is. `created_by` / `purchaser_user_id` remain the real creator.
- `pm_balance`, `pm_ledger_status`, `pm_can_view_ledger` resolve to the shared ledger for shared shops; RLS visibility extended so assigned purchasers of that shop see its shared entries.
- Frontend: Daily Entries / Overview / Verification / Closing read balance by shop when the shop is shared (purchaser filter becomes "Created by"), "Shared Ledger" badge, creator name on each card, file names include shop + date. 15s refresh retained.
- Tests: unit tests for mode-effective-date rules; live run of the spec's Rahim/Karim scenario (5,000 received → 3,000 + 1,000 purchases → 1,000 remaining) with two test accounts where possible.

## Not changed
Separate-mode shops behave exactly as today; formulas, Admin own ledger, other modules untouched.
