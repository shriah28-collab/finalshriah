import type { PageGuide } from "./types";

const g = (route: string, title: string, overview: string, sections: PageGuide["sections"]): PageGuide => ({ route, title, overview, sections });
const simple = (route: string, title: string, overview: string, items: [string, string][]) =>
  g(route, title, overview, [{ title: "Features", entries: items.map(([name, text]) => ({ name, text })) }]);

export const ADMIN_GUIDES: PageGuide[] = [
  g("/rules-by-ahsan", "Rules By Ahsan", "Create login users and custom roles, then give each user roles with shop and cashier scope.", [
    { title: "Users", entries: [
      { name: "Create User", text: "Name, mobile, email, username, password (6+ characters), photo and active status." },
      { name: "Search", text: "Search users by name or contact." },
      { name: "User menu", text: "Edit User, Manage Access (roles, shop and cashier scope), View Effective Access and Enable/Disable.", path: "Rules By Ahsan → Users → User → ⋮" },
    ] },
    { title: "Roles", entries: [
      { name: "Create Role", text: "Name, description, active, and permission checkboxes per page with View Only / Full / Clear shortcuts and Copy from role." },
      { name: "Role menu", text: "Edit, Assigned Employees, Duplicate, Enable/Disable, Delete. Deleting removes the role from users but keeps their data.", path: "Rules By Ahsan → Roles → Role → ⋮" },
    ] },
    { title: "How access works", entries: [
      { name: "Multiple roles", text: "A user gets everything allowed by any of their active roles; each role keeps its own shop/cashier scope. Anything not granted is denied." },
      { name: "New assignments", text: "Start with no shops; set the scope from Manage Access." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only. Admin accounts can't be edited or disabled here." }] },
  ]),
  g("/team", "Team & Access", "The older user and page-access system, kept alongside Rules By Ahsan.", [
    { title: "Features", entries: [
      { name: "Create user", text: "Name, mobile, email, username and password." },
      { name: "User menu", text: "Edit (role and page access), Reset Password, Enable/Disable, Delete.", path: "Team & Access → User → ⋮" },
      { name: "Effective access", text: "Role defaults plus extra page grants. Admins always have full access." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only." }] },
  ]),
  g("/settings", "Settings", "Settings hub with expandable groups. Use the search box to find a setting.", [
    { title: "Groups", entries: [
      { name: "Team / Roles & Permissions", text: "Shortcuts to Salesman Management, Team & Access and Rules By Ahsan." },
      { name: "Delivery & Sales / Important Papers permissions", text: "Permission panels for those areas." },
      { name: "ZATCA E-Invoicing", text: "E-invoicing setup." },
      { name: "Stock Validation", text: "Block sales on low stock, or allow negative stock." },
      { name: "Backup / Recycle Bin / Activity", text: "Backup Center, restore deleted records and the Activity Log." },
      { name: "Notifications", text: "Push notifications and email recipients." },
      { name: "Expense Categories, Theme, Language", text: "Theme and language apply immediately." },
      { name: "Security / Logout", text: "Sign out." },
    ] },
  ]),
  g("/backup-center", "Backup Center", "Export and restore ERP data.", [
    { title: "Features", entries: [
      { name: "Full ERP Snapshot", text: "ZIP with Excel, per-table CSV, JSON and an attachment list." },
      { name: "Format & module exports", text: "Excel, CSV or JSON, for everything or for Finance, Warehouse, Shops, Users & Permissions, Reports or AI." },
      { name: "Attachment manifest", text: "A list of attachments only, not the files." },
      { name: "Restore", text: "From .xlsx, .zip or .json after validation and confirmation. May overwrite current data and cannot be undone; the page reloads after." },
      { name: "Auto-backup reminder", text: "Daily/Weekly/Monthly; a banner shows when a backup is overdue." },
      { name: "Clear history", text: "Clears the backup history list after confirming." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins only." }] },
  ]),
  g("/activity", "Activity Log", "History of create, edit, delete and restore actions across the app.", [
    { title: "Features", entries: [
      { name: "Filters", text: "Period, search, user and action type (All/Created/Edited/Deleted) with counts." },
      { name: "Entry details", text: "Tap an entry to see field-by-field before and after values." },
      { name: "Delete logs", text: "Delete one, selected or all logs. This removes log records only, never the original data." },
      { name: "Retention", text: "Keep 7, 15, 30 days or forever (set per device). Old logs are cleaned once a day." },
      { name: "Live updates", text: "New activity appears automatically." },
    ] },
  ]),
  simple("/push-test", "Push Test", "Admin tool to check push notifications on this device.", [
    ["Status checks", "Firebase, key format, notification permission, service worker and last push."],
    ["Request permission / Copy token", "Gets or copies this device's push token."],
    ["Send test", "Sends a test push to this device."],
    ["Hard reset", "Removes the token and clears push data on this device."],
  ]),
  simple("/help", "How To Use", "Written guide to each page and its calculations.", [
    ["Page guides", "Purpose, affecting entries, workflow and best practice for each page."],
    ["Calculation Logic", "Formulas with examples."],
  ]),
  g("/my-expenses", "My Wallet", "Your own employee wallet: deposits and expenses with your running balance.", [
    { title: "Features", entries: [
      { name: "New Expense / New Deposit", text: "Add an entry with amount, category, note and attachment." },
      { name: "Wallet Balance", text: "Verified deposits − expenses. Pending deposits are not counted yet." },
      { name: "Filters", text: "Today, This Week, This Month, Custom, All." },
      { name: "Edit / Delete", text: "Only your own entries, within 24 hours. Deleting does not affect company accounting." },
    ] },
  ]),
  g("/employees/expenses", "Employee Wallet (all)", "Every employee's wallet deposits and expenses, with deposit verification.", [
    { title: "Features", entries: [
      { name: "Verify deposit", text: "Marks a pending deposit as verified so it counts in the balance." },
      { name: "Filters", text: "Date presets, search, employee, shop, category and type.", path: "Employee Wallet → ⋮ → Filters" },
      { name: "Export & share", text: "Export PDF, Export Excel, Share Report and Print.", path: "Employee Wallet → ⋮" },
      { name: "Balances", text: "Per-employee balance uses all entries; period totals use the filter." },
    ] },
    { title: "Permissions", entries: [{ name: "Access", text: "Admins and managers. Only employees with a linked login appear." }] },
  ]),
  simple("/salesman-management/", "Salesman Management", "List of salesmen for admins.", [["Salesman list", "Tap a salesman to open their details."]]),
  g("/salesman-management/$salesmanId", "Salesman Details", "One salesman's activity in tabs.", [
    { title: "Features", entries: [
      { name: "Header menu", text: "Edit Profile, Reset Password, Enable/Disable, Delete.", path: "Salesman Details → ⋮" },
      { name: "Approvals", text: "Approve, Reject, Edit or Delete submitted entries.", path: "Salesman Details → Entry → ⋮" },
    ] },
  ]),
  simple("/salesman-management/stock-transfers/", "Stock Transfers", "Stock moved to salesmen.", [["Status tabs", "All, Draft, Pending, Completed, Rejected, Cancelled with counts."]]),
  simple("/salesman-management/stock-transfers/new", "New Stock Transfer", "Create a stock transfer to a salesman.", [["Transfer form", "Choose salesman and products, then save."]]),
  simple("/salesman-management/stock-transfers/$transferId", "Stock Transfer", "Details of one transfer.", [["Transfer details", "Items and status of this transfer."]]),
  simple("/salesman-management/notifications/compose", "Send Notification", "Send a message to salesmen.", [["Compose", "Write and send a notification."]]),
  simple("/salesman-management/notifications/templates/", "Notification Templates", "Reusable notification messages.", [["Templates", "Open a template to edit it."]]),
  simple("/salesman/", "Salesman Home", "Your sales, payments, expenses and deposits at a glance.", [["Dashboard", "Key figures and recent activity, refreshed every 30 seconds."]]),
  simple("/salesman/sales", "Sales", "Your sales invoices.", [["New Sale", "Create a sale invoice."], ["Search & status", "Search invoice, customer or mobile; filter Paid, Partial or Due."], ["Sale card", "Tap to open sale details."]]),
  simple("/salesman/customers", "Customers", "Your assigned customers.", [["Customer list", "Customers assigned to you. Delete is admin only."]]),
  simple("/salesman/stock", "Stock", "Your stock on hand, movements, requests and returns.", [["Stock", "Current stock and history."]]),
  simple("/salesman/collections", "Collections", "Collect payments against your sales.", [["Collect payment", "Record a payment from a customer."]]),
  simple("/salesman/cash-deposit", "Cash Deposit", "Deposit collected cash.", [["New deposit", "Record a deposit with an attachment."]]),
  simple("/salesman/expenses", "Expenses", "Your field expenses.", [["New expense", "Record an expense with a category."]]),
  simple("/salesman/target", "Target", "Progress against your sales target.", [["Target", "Admins can switch to any salesman."]]),
  simple("/salesman/performance", "Performance", "Your performance figures.", [["Leaderboard", "Shown to admins only."]]),
  simple("/salesman/pending-transfers", "Pending Transfers", "Stock transfers waiting for you.", [["Accept transfers", "Review incoming stock transfers."]]),
  simple("/salesman/warehouse-settlement", "Warehouse Settlement", "Settle cash and returned stock with the warehouse.", [["Settlement", "Deposits, stock returns and transfers."]]),
  simple("/salesman/notifications", "Notifications", "Messages sent to you.", [["Inbox", "Your notifications."]]),
  simple("/salesman/profile", "Settings", "Your profile.", [["Profile", "Edit your profile and photo."]]),
  simple("/salesman/wallet", "My Wallet", "Your own employee wallet.", [["Wallet", "Deposits, expenses and balance (verified deposits − expenses)."]]),
];
