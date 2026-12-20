# Price Compare rollout and verification

Based on finalshriah at f572702. This release adds a Supabase RPC and private Storage bucket. The frontend depends on both migrations.

## Release order

1. In a staging copy with the existing Price Compare tables, entry rules, Storage and pc_can_access, apply the two new migrations in this order.
   - `supabase/migrations/20261218140000_price_compare_atomic_save.sql`
   - `supabase/migrations/20261218140100_price_compare_private_memos.sql`
2. Deploy the matching client to staging. Confirm access with the normal viewer, editor and approval roles. Test the saving, file access and approval scenarios below before production rollout.
3. Apply the same migrations before releasing the client in production. A client rollback can leave both migrations installed. Keep the memo bucket private. Older clients cannot render the new private paths and may still upload to the old bucket.

## Data behavior

- Save Product uses one transaction for the product and its changed prices. Add Company Price and Edit Company Price use the same RPC. Invoice imports use a transaction per selected line so successful lines can remain saved. Each retry within the operation uses the same request UUID. A separate new form or a new scan starts a new operation. Receipts contain the user, request, product and creation date. They are not a uniqueness constraint on names or invoice numbers.
- A failed or blocked line stays in the draft. After approval, retry the remaining lines. The procedure runs as the caller under the existing RLS and approval triggers.
- Product and price saves now require a connection. The generic offline queue handles table writes and cannot replay the new RPC. Pending older writes should finish syncing before upgrade. New private uploads also require a connection.
- New attachments are stored under pc-memos with a 20 MiB limit and ten-minute signed links. Product images remain separate. Historical public URLs still work. Review legacy attachments separately, copy them to private storage, verify access and references, then plan retirement of any old public files. No legacy files are moved by these migrations.
- The list and quick view show historical lows. Detail and exports use the selected period and company. Latest means record date, creation time and then ID descending. Prices in pieces without a pack size stay in their original units and are excluded from carton comparisons.
- Non-Latin PDF labels use browser text shaping. Those labels render as images and require suitable system fonts. Latin labels and numeric prices remain text.

## Repeatable checks

- Run `node scripts/test-price-compare.mjs` for the in-memory PostgreSQL migration and transaction checks. The fixture uses minimal auth and Storage tables. It cannot verify the deployed policies.
- Run `node_modules/.bin/vitest run src/lib/price-compare/queries.test.ts` for the ordering, pagination, unit and patch checks.
- Run `npm run build` and `npm run build:dev` for the two bundles.
- Create Test with 12 pieces, sale 36 and same-day purchase prices 24, 30, then 18. Compare Latest, Sale, PDF and both spreadsheets. Change the name and confirm the old record metadata remains untouched. Repeat the export with a Bengali label.
- Simulate a second-line write failure, retry and verify one product and the correct number of prices. Check delayed invoice upload, error recovery, viewer actions, pending approval, historical lows, filters and a 201-product list. Validate new memo previews and old links as the intended roles on staging.
