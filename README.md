# Final ShRiAh App

Create a modern mobile-friendly supermarket finance and warehouse management web app for "ShRiAh Group".

Tech Stack:

- Supabase backend

- Responsive mobile-first UI

- Dark and light mode

- Professional dashboard

- Clean Arabic/Bangla/English friendly fonts

Main Goal:

Track all cash flow between multiple shops, warehouse, bank, and personal cash.

The app must support:

- Cash In

- Cash Out

- Bank Withdraw

- Supervisor Payments

- Warehouse Purchase

- Expense Tracking

- Running Cash Balance

- Shop-wise Balance

- Attachment Upload

- Daily Summary

- Search & Filters

- Mobile Friendly Interface

Create these pages:

1. Dashboard

Show:

- Cash In Hand

- Total Bank Balance

- Total Expenses

- Warehouse Value

- Today's Transactions

- Recent Activity

- Shop Wise Summary Cards

2. Transactions Page

Features:

- Add Transaction Button

- Transaction Type Dropdown

- Shop Selection

- Amount

- Payment Method

- Notes

- Attachment Upload

- Date Picker

Transaction Types:

- Cash In

- Cash Out

- Bank Withdraw

- Purchase

- Expense

- Adjustment

3. Warehouse Page

Features:

- Product Name

- Quantity

- Purchase Price

- Total Value

- Warehouse Total Value Card

4. Reports Page

Features:

- Daily Report

- Monthly Report

- Shop-wise Report

- Expense Report

- Export to Excel/PDF

5. Settings Page

Features:

- Add Shops

- Currency Settings

- User Management

Design Style:

- Minimal

- Premium

- Smooth animations

- Soft shadows

- Rounded cards

- Professional ERP style

Important Calculations:

Cash In Hand =

Opening Cash

+ Cash In

+ Bank Withdraw

- Cash Out

- Purchases

- Expenses

Warehouse Value =

Sum of all warehouse stock values

Show all balances in SAR currency.

Add beautiful charts and analytics.

Use Supabase tables directly.

Make forms very simple and mobile friendly.

Add floating action button for quick transaction entry.

Create proper sidebar navigation for desktop and bottom navigation for mobile.

## Hosting

- **Live app**: https://shriah.shop (Cloudflare Worker `shriah-erp`, Supabase database). No Lovable dependency.
- Push to the `cloudflare-migration` branch → Cloudflare Workers Build deploys automatically. See `CLOUDFLARE_DEPLOY.md`.

## Development

```sh
git clone <this-repository-url>
cd <repository-name>
bun install
bun run dev
```
