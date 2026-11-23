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
  g("/settings", "Settings", "Global preferences, notifications, protected data management, diagnostics and offline availability.", [
    { title: "Groups", entries: [
      { name: "Team / Roles & Permissions", text: "Shortcuts to Shop Management and Rules By Ahsan." },
      { name: "Backup / Recycle Bin / Activity", text: "Backup Center, restore deleted records and the Activity Log." },
      { name: "Notifications", text: "Push notifications and email recipients." },
      { name: "Security / Logout", text: "Sign out." },
    ] },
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
];
