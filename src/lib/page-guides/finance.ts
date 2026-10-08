import type { PageGuide } from "./types";

const g = (route: string, title: string, overview: string, sections: PageGuide["sections"]): PageGuide => ({ route, title, overview, sections });

export const FINANCE_GUIDES: PageGuide[] = [
  g("/shop", "Shop", "Daily ledger for each shop: record sales, purchases, expenses and withdrawals, then review and report.", [
    { title: "Main actions", entries: [
      { name: "New Entry", text: "Add a sale, purchase, expense or withdrawal for the selected shop. A draft is kept on this device until saved.", path: "Shop → New Entry" },
      { name: "Receipt scan", text: "Scan a receipt to fill the form. If the scanned total differs from the entered purchase amount, a mismatch warning shows.", path: "Shop → New Entry → Scan" },
    ] },
    { title: "Filters", entries: [
      { name: "Date range", text: "Today, Yesterday, Week, Month or Custom." },
      { name: "Shop & type", text: "Pick a shop (the last used shop is remembered) and filter by entry type." },
    ] },
    { title: "Calculations", entries: [
      { name: "Cash Position", text: "(Cash Sale + Bank Withdraw) − (Purchase + Expense)." },
      { name: "Expected Bank Balance", text: "Bank Sale − Bank Withdraw." },
    ] },
    { title: "Menu & entry actions", entries: [
      { name: "Page menu", text: "New Entry, Manage Shops, Cashiers, Categories, Import Sales, Generate Report, Export Excel, Export PDF and Share Report.", path: "Shop → ⋮" },
      { name: "Entry details", text: "Edit, Delete, Share as Image, View Scan and History.", path: "Shop → Entry → Entry details" },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Create, edit, delete, share and print follow your shop permissions and shop scope. Blocked actions show a warning." }] },
  ]),
  g("/dashboard", "Dashboard", "Read-only overview of cash, dues and expenses across shops, warehouse and company.", [
    { title: "Features", entries: [
      { name: "Date range", text: "Today, Week, Month, All or Custom." },
      { name: "Shop cards", text: "Tap a shop card to see its breakdown.", path: "Dashboard → Shop card" },
      { name: "Due receivable", text: "Opening dues plus wholesale due changes, minus opening advances (never below 0)." },
      { name: "Caching", text: "Figures are cached for about 5 minutes; use Refresh in the top bar for the latest." },
    ] },
  ]),
  g("/overview", "Overview", "Company-wide view of assets and liabilities, answering how much cash you should have now.", [
    { title: "Features", entries: [
      { name: "New entry", text: "Add manual income or cost entries, with category management." },
      { name: "Metric cards", text: "Tap a card to see the entries behind it.", path: "Overview → Metric card" },
      { name: "Negative shop positions", text: "Shops with negative cash position are shown as recoverable amounts." },
      { name: "Date range & Refresh", text: "Choose the period; Refresh reloads all figures." },
    ] },
  ]),
  g("/summary", "Summary", "Compares the cash the app expects with the cash actually in hand.", [
    { title: "Features", entries: [
      { name: "Cash holders", text: "Add who is holding cash and how much. These rows are kept on this device." },
      { name: "Cash In App", text: "Total investment (company opening + shop cash + company balance) minus wholesale value and employee outstanding." },
      { name: "Difference", text: "Cash In Hand − Cash In App." },
      { name: "Save Snapshot", text: "Saves today's comparison to history; snapshots can be deleted. Requires being signed in." },
    ] },
  ]),
  g("/finance-workflow", "Finance Workflow", "Two tabs: Cash & Purchases and Custody & Handovers.", [
    { title: "Cash & Purchases", entries: [
      { name: "Add Cash In / Add Purchase", text: "Record cash received and purchases (with receipt scan and attachments)." },
      { name: "Verify / Reject", text: "Verifiers approve or reject purchases, one by one or in a batch." },
      { name: "Lock day", text: "Locks the day; admins can override." },
      { name: "Remaining", text: "Cash In − Cash Spent. Warnings show for duplicates, entries over 50,000, purchases above cash in and unverified rows." },
    ] },
    { title: "Custody & Handovers", entries: [
      { name: "New Handover / Record Return", text: "Record cash passed between staff." },
      { name: "Accept / Reject", text: "Only the receiving person can accept or reject; senders can cancel their own pending handover." },
      { name: "Unaccounted cash", text: "Expected cash held minus cash held by people; flagged when above 0.5." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Add, verify and delete depend on your access. You can delete your own pending entries; admins can delete any." }] },
  ]),
  g("/company-transactions", "Company Transactions", "Head-office income and expense ledger with a monthly opening balance.", [
    { title: "Features", entries: [
      { name: "Add transaction", text: "Income or expense with category and attachment." },
      { name: "Period", text: "Daily, Weekly, Monthly or Custom." },
      { name: "Net", text: "Income − Expense." },
      { name: "Edit / Delete", text: "Row icons. Deleting sends an audit email with the old values." },
      { name: "Opening balance", text: "Admins can edit the month's opening balance.", path: "Company Transactions → Opening Balance → ✎" },
      { name: "Export PDF", text: "Exports the selected period." },
    ] },
  ]),
  g("/daily-closing", "Daily Closing", "End-of-day cash closing: opening cash, sales, withdrawals, purchases, expenses and distribution.", [
    { title: "Features", entries: [
      { name: "Save Closing", text: "Saves the day's closing. Difference = actual − expected." },
      { name: "Distribution", text: "Split cash across drawers. Warns if the total differs from the automatic amount or if opening cash differs from the suggestion — saving is still allowed." },
      { name: "Tomorrow's opening", text: "Suggested automatically from today's numbers." },
      { name: "Edit / Delete past closing", text: "Admins only." },
    ] },
  ]),
  g("/monthly-closing", "Monthly Closing", "Closes and locks a month, carrying Final Business Profit forward as next month's opening.", [
    { title: "Features", entries: [
      { name: "Close Month", text: "After confirming, locks the month." },
      { name: "Final Business Profit", text: "Sum of shop profits plus company net (company income − expense)." },
      { name: "Reopen", text: "Requires a password in Month+Year format, e.g. May26." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only." }] },
  ]),
  g("/monthly-snapshot", "Monthly Snapshot", "Archived financial picture of company, shops and wholesale for a past month.", [
    { title: "Features", entries: [
      { name: "Create snapshot", text: "One per month; blocked if it already exists." },
      { name: "Stock value", text: "Sum of stock × purchase price (negatives counted as 0)." },
      { name: "Print / Delete", text: "Delete is admin only." },
    ] },
  ]),
  g("/profit-summary", "Profit Summary", "Profit report for a chosen period, company-wide or per shop, including salary accrual.", [
    { title: "Features", entries: [
      { name: "Generate", text: "Builds and saves the report; saved reports can be opened, printed or deleted." },
      { name: "Salary accrual", text: "Monthly salary ÷ 30 × days in the period (assumes full attendance)." },
      { name: "Final Business Profit", text: "Shop net profits plus company net." },
    ] },
  ]),
  g("/low-stock", "Low Stock", "Products that are negative, zero or at/below their minimum stock.", [
    { title: "Features", entries: [
      { name: "Buckets", text: "All, Negative, Zero, Low (only for products with a minimum stock set)." },
      { name: "Search", text: "By product name." },
      { name: "Edit stock", text: "Sets the stock number directly. This does not create a purchase or adjustment record." },
      { name: "Value", text: "Stock × purchase price (or sale price if none)." },
    ] },
  ]),
  g("/reports", "Reports", "Shop and wholesale report builder with export and sharing.", [
    { title: "Features", entries: [
      { name: "Generate / Refresh Report", text: "Reports update only when you tap Generate; a hint shows when filters changed." },
      { name: "Quick ranges", text: "7 days, 30 days or custom." },
      { name: "Export", text: "CSV and PDF; WhatsApp share for entries." },
      { name: "Delete", text: "Admin only, from detail sheets." },
    ] },
  ]),
  g("/exports", "Exports", "Export center for shop, wholesale, company and employee reports.", [
    { title: "Features", entries: [
      { name: "Choose reports & formats", text: "PDF, Excel, CSV or ZIP; at least one of each must be selected." },
      { name: "Period", text: "All, Day, Month or Range." },
      { name: "Run Export", text: "Shows progress, then Open, Download or Share." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only; others are sent to their home page." }] },
  ]),
  g("/business-export", "Business Export", "One-tap business backups.", [
    { title: "Features", entries: [
      { name: "PDF summary / Excel data / Full ZIP backup", text: "Each asks to confirm, then downloads the file." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only." }] },
  ]),
  g("/ai-insights", "Ask AI", "Ask questions about the business in plain words, by typing or voice.", [
    { title: "Features", entries: [
      { name: "Ask", text: "Understands dates like 'this month', compares periods and can jump to a page or start an entry from a sentence." },
      { name: "Suggestions & history", text: "Quick suggestion chips, chat history and Clear history." },
      { name: "Share", text: "Share an answer as an image." },
    ] },
  ]),
  g("/stock-count/", "Stock Count", "Start and manage physical stock count sessions.", [
    { title: "Features", entries: [
      { name: "Start New Count", text: "Opens a counting session." },
      { name: "Session actions", text: "End, Discard, Re-apply adjustments, Print/Share summary and view details." },
    ] },
  ]),
  g("/stock-count/$sessionId", "Stock Count Session", "Count products, compare with expected stock and approve.", [
    { title: "Features", entries: [
      { name: "Scan / Search", text: "Scan barcodes or search; enter or increase quantities." },
      { name: "Filters", text: "All, Counted, Not counted, Difference, Positive, Negative, No difference." },
      { name: "Blind count", text: "When on, expected quantities are hidden while counting." },
      { name: "Approve", text: "Admins only. After approval the session is read-only." },
    ] },
  ]),
  g("/sales-return", "Sales Returns", "List of wholesale sales returns, with the New Sales Return wizard.", [
    { title: "Features", entries: [
      { name: "Filters", text: "Search, Today/Week/Month/All and settlement type (due reduction, cash, credit)." },
      { name: "Totals", text: "Total return value and quantity of the filtered list." },
      { name: "New Sales Return", text: "3 steps: customer → invoice → items, reasons and settlement. One invoice per return; the return invoice opens for sharing afterwards." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins, managers or users granted Sales Return access." }] },
  ]),
];
