import type { PageGuide } from "./types";

const PERM = "Each tab and menu item follows your Rules By AhsaN permissions. Users still on the old access system keep their current access.";

export const WHOLESALE_GUIDES: PageGuide[] = [
  {
    route: "/store-admin",
    title: "Wholesale",
    overview: "The main wholesale hub: dashboard, sales, purchases, customers, payments, orders, wholesale expenses and website tools.",
    sections: [
      { title: "Tabs", entries: [
        { name: "Dashboard", text: "Shows wholesale figures and recent activity. Sales & Delivery users see a lighter dashboard without cost figures.", path: "Wholesale → Dashboard" },
        { name: "Sale", text: "Lists completed sales, with a Recycle Bin sub-tab. Includes New Sale and New Sales Return buttons and total-sale / returns cards.", path: "Wholesale → Sale" },
        { name: "Purchase", text: "Lists purchases. Hidden for users who are not allowed to see purchase rates.", path: "Wholesale → Purchase" },
        { name: "Customer", text: "Customer list with due amounts and VIP/Blocked tags. Tap a customer for Payment In, Statement and New Sale.", path: "Wholesale → Customer → Customer card" },
        { name: "Payment", text: "Quick Payment In plus the customer list, to record money received from customers.", path: "Wholesale → Payment" },
        { name: "Order", text: "Website orders, filterable by status (pending, backorder, confirmed, preparing, delivered, cancelled).", path: "Wholesale → Order" },
        { name: "W. Expense", text: "Wholesale expenses, kept separate from shop expenses. They are added to cash/bank balances and reports automatically.", path: "Wholesale → W. Expense" },
        { name: "Website", text: "Website Banners, Website Ads, Popup Ads and Notifications for the customer website.", path: "Wholesale → Website" },
      ] },
      { title: "Sales & invoices", entries: [
        { name: "Sale details", text: "Tap a sale to open its details with Edit, Invoice and Share WhatsApp.", path: "Wholesale → Sale → Selected sale" },
        { name: "Invoice", text: "Opens the invoice in the default format saved in Invoice Settings (A4 or 80mm by AM), with no format prompt. Printing uses your device's normal print window.", path: "Wholesale → Sale → Selected sale → Invoice" },
        { name: "Share WhatsApp", text: "Creates invoice image(s) in the default format (all pages, in order) and opens the device share screen. Without a saved customer number you pick the recipient. Where sharing isn't supported, the images are saved and WhatsApp opens.", path: "Wholesale → Sale → Selected sale → Share WhatsApp" },
        { name: "Delete sale", text: "Moves the sale to the Recycle Bin and returns its stock. An Undo option appears briefly.", path: "Wholesale → Sale → Sale row → Delete" },
        { name: "New Sales Return", text: "Opens the Sales Return page and its 3-step wizard.", path: "Wholesale → Sale → New Sales Return" },
      ] },
      { title: "Orders", entries: [
        { name: "Order menu", text: "View Details, Change Status, Share WhatsApp and Delete (Delete is Admin only).", path: "Wholesale → Order → Order card → ⋮" },
        { name: "Convert to sale", text: "From the order details, converts the website order into a sale.", path: "Wholesale → Order → Order card → View Details → Convert" },
      ] },
      { title: "More menu (⋮)", entries: [
        { name: "Category", text: "Manage product categories, sort order and smart homepage sections (Recommended, Best Seller, New Arrival, Offer).", path: "Wholesale → ⋮ → Category" },
        { name: "Customer Ledger", text: "Customer account statements.", path: "Wholesale → ⋮ → Customer Ledger" },
        { name: "Alert", text: "Customer website notifications (offer, stock, new product, important). Can be active and pinned as a banner. Deleting a notification is permanent.", path: "Wholesale → ⋮ → Alert" },
        { name: "Banner Ads / Website Banners / Website Settings / Invoice Settings", text: "Open the matching settings pages.", path: "Wholesale → ⋮" },
        { name: "Suppliers", text: "Manage supplier records.", path: "Wholesale → ⋮ → Suppliers" },
        { name: "Stock Count", text: "Opens physical stock count sessions.", path: "Wholesale → ⋮ → Stock Count" },
        { name: "Import / Export Wholesale Report", text: "Import data from Vyapar, or export a wholesale report.", path: "Wholesale → ⋮" },
        { name: "Customize Tabs", text: "Change the order and colours of the Wholesale tabs.", path: "Wholesale → ⋮ → Customize Tabs" },
      ] },
      { title: "Products", entries: [
        { name: "Product list", text: "Search by name, barcode or SKU; filter In stock / Low / Zero / Negative. Loads 30 at a time as you scroll.", path: "Wholesale → ⋮ → Products" },
        { name: "Product form", text: "Name (with Bangla/Arabic), barcode scanner, VAT-inclusive sale price, purchase price, other-company price (shown struck-through to customers), tax, stock, minimum stock, categories and website visibility. Duplicate names or barcodes are blocked.", path: "Wholesale → Products → New product" },
        { name: "Bulk actions", text: "Long-press or Select to bulk-move products to the Recycle Bin. Import, Export and Print Product List are in the product ⋮ menu.", path: "Wholesale → Products → ⋮" },
      ] },
      { title: "Permissions", entries: [{ name: "Access", text: PERM }] },
    ],
  },
  {
    route: "/sales-return",
    title: "Sales Return",
    overview: "Records goods returned by a customer against one earlier sale, using a 3-step wizard.",
    sections: [
      { title: "Wizard", entries: [
        { name: "Step 1 — Customer", text: "Choose the customer; their current due is shown." },
        { name: "Step 2 — Invoice", text: "Choose the sale to return against. Fully returned invoices are hidden; partly returned ones are marked." },
        { name: "Step 3 — Items & settlement", text: "Enter return quantity per line (up to sold minus already returned) with a reason for each. Choose Adjust Customer Due or Cash Refund. Return Value, Old Balance and New Balance update live." },
      ] },
      { title: "After saving", entries: [
        { name: "Return invoice", text: "Stock and customer balances refresh, and the return invoice opens for sharing." },
      ] },
      { title: "Limits & permissions", entries: [
        { name: "One invoice per return", text: "Lines from different invoices can't be mixed in one return." },
        { name: "Permission", text: "Requires the sales-return permission; without it a warning shows and the wizard closes." },
      ] },
    ],
  },
  {
    route: "/invoice-settings",
    title: "Invoice Settings",
    overview: "Shared settings for A4 invoices and 80mm by AM: business details, numbering, VAT, columns, footer, default format and ZATCA.",
    sections: [
      { title: "Sections", entries: [
        { name: "Business Information", text: "Legal name, 15-digit VAT number, CR number and address (with format checks). Used on both A4 and 80mm by AM." },
        { name: "Footer & Terms / Customer Balance / Invoice Columns", text: "Control what both invoice layouts show. Previous customer balance is information only and never changes tax totals." },
        { name: "Invoice Numbering", text: "Prefixes (must differ) with a live preview. Changes only affect future documents and ask for confirmation." },
        { name: "Default format", text: "Chooses whether the Invoice and Share WhatsApp buttons use A4 or 80mm by AM." },
        { name: "Credit & Debit Notes / ZATCA / Automation", text: "Note reasons, FATOORA onboarding and automation options." },
        { name: "Validation & Readiness", text: "Automatic checklist: business info, VAT, numbering, note reasons, ZATCA connection and certificate expiry." },
        { name: "Test & Preview", text: "Builds sample A4 and 80mm invoices to view or print." },
        { name: "Settings History", text: "Record of saved changes." },
      ] },
      { title: "Saving", entries: [
        { name: "Save", text: "Saves to the shared settings. Invalid values block saving. If saving fails your edits stay so you can retry. Leaving with unsaved edits asks first." },
        { name: "Issued invoices", text: "Already-issued legal invoices keep their original amounts and data." },
      ] },
      { title: "Permissions", entries: [{ name: "Access", text: "Admins, or users granted Invoice Settings access." }] },
    ],
  },
  {
    route: "/website-settings",
    title: "Website Settings",
    overview: "Controls the customer website: text and branding, products, orders, homepage, banners, popups and more.",
    sections: [
      { title: "Tabs", entries: [
        { name: "Branding & Text", text: "Company name, header title/subtitle, hero text, announcement ticker (one line under the header, hidden when empty), contact and footer text — shown on the customer site after saving." },
        { name: "Products", text: "Show or hide out-of-stock items, stock quantity, prices, discount prices, featured-only; backorder / pre-order rules." },
        { name: "Orders", text: "Order WhatsApp number and message, minimum/maximum order amount, online orders and order notes. Guest checkout is off." },
        { name: "Banners / Popup Ads", text: "Manage homepage banners and popup ads (priority, active, link, auto-minimize). Only the highest-priority active popup shows." },
        { name: "Homepage, Pricing, Contact, Delivery, Maintenance, Theme, Footer, Advanced", text: "Further display options for the customer site." },
      ] },
      { title: "Tools", entries: [
        { name: "Preview", text: "Opens the customer website in a new tab." },
        { name: "Export / Import settings", text: "Download settings as a file, or load a file — you still need to tap Save." },
      ] },
      { title: "Permissions", entries: [{ name: "Access", text: "Admins only." }] },
    ],
  },
  {
    route: "/website-banners",
    title: "Website Banners",
    overview: "Manage the sliding banners on the customer website homepage.",
    sections: [{ title: "Features", entries: [{ name: "Banners", text: "Add banners with an image, set order and active status. Also available in Website Settings → Banners." }] }],
  },
  {
    route: "/banner-ads",
    title: "Banner Ads",
    overview: "Promotional banners for the customer website and the order-success page.",
    sections: [{ title: "Features", entries: [{ name: "Banner ads", text: "Add ads with an image, placement and active status." }] }],
  },
  {
    route: "/price-compare",
    title: "Price Compare",
    overview: "A separate tool for tracking purchase prices by supplier over time. It does not change shop or wholesale data.",
    sections: [
      { title: "Main features", entries: [
        { name: "Product list", text: "Search products and filter by category; barcode scanner for quick lookup." },
        { name: "Price history", text: "Each product's price records with date (Today/Week/Month/All/Custom) and supplier filters. Shows latest, lowest and highest price and change from the previous price." },
        { name: "Add product / Add price record", text: "Create products and record a supplier's price." },
      ] },
      { title: "Menu actions", entries: [
        { name: "Export & share", text: "Export Excel, Export PDF and Share via WhatsApp.", path: "Price Compare → ⋮" },
        { name: "Delete", text: "Delete a record or product after confirming." },
      ] },
      { title: "Permissions", entries: [{ name: "Access", text: "Needs permission to view purchase rates. Create, Edit and Delete each need their own permission." }] },
    ],
  },
  {
    route: "/company-vault",
    title: "Important Papers",
    overview: "Store company documents, track expiry and renewals, and log related payments.",
    sections: [
      { title: "Tabs", entries: [
        { name: "Filter tabs", text: "All Papers, Expiring Soon (90 days or less), Expired, Needs Attention, Shops (with shop picker), Transactions, Favorites, No Expiry and Archived — each with a count." },
      ] },
      { title: "Search & filter", entries: [
        { name: "Search", text: "Searches name, document number, category, shop, issuer, responsible person, tags, notes and year." },
        { name: "Filter & sort", text: "Status, category, shop, responsible person, expiry and added dates; sort by urgency, expiry, added, updated or name." },
      ] },
      { title: "Actions", entries: [
        { name: "+ Add", text: "Floating button with Add Document and Add Transaction tabs." },
        { name: "Document menu", text: "Preview, Download, Share, Edit, Renew (keeps version history), Replace attachment, Add Transaction, Archive and Delete (to Recycle Bin).", path: "Important Papers → Document → ⋮" },
        { name: "View Full Details", text: "Tap a document for its header, preview, quick actions and folding detail sections.", path: "Important Papers → Document card" },
        { name: "Share", text: "Shares the file through the device share screen. Cancelling is not an error; fallbacks are Download or a one-hour secure link." },
        { name: "Bulk", text: "Select several documents to download or share together." },
        { name: "Manage categories", text: "Admin-managed categories and tags." },
      ] },
      { title: "Permissions", entries: [{ name: "Access", text: "View, details, transactions, download, share, edit, replace attachment, add transactions, delete and categories are separate permissions, with All Shops / Selected Shops / No Shop Documents scope." }] },
    ],
  },
];
