import type { PageGuide } from "./types";

export const EMPLOYEE_GUIDES: PageGuide[] = [
  {
    route: "/employees/",
    title: "Employees",
    overview: "Directory of employee records with their current outstanding balance. Opens each employee's Transactions and Wallet.",
    sections: [
      { title: "Main actions", entries: [
        { name: "+ Add", hint: "emp.add", path: "Employees → + Add" },
        { name: "Search Employees", hint: "emp.search", path: "Employees → Search box" },
        { name: "Filter", hint: "emp.filter", path: "Employees → Filter" },
      ] },
      { title: "Filters", entries: [
        { name: "Employee Status", hint: "emp.filter.status", path: "Employees → Filter → Employee status" },
        { name: "By Role", hint: "emp.filter.role", path: "Employees → Filter → Role" },
        { name: "By Shop", hint: "emp.filter.shop", path: "Employees → Filter → Shop" },
        { name: "Reset", hint: "emp.filter.reset", path: "Employees → Filter → Reset" },
      ] },
      { title: "Page menu (⋮)", entries: [
        { name: "Employee Overview", hint: "emp.menu.overview", path: "Employees → ⋮ → Employee Overview" },
        { name: "Overview period", hint: "emp.period", path: "Employees → ⋮ → Employee Overview → Period" },
        { name: "Total Employees / Active / Inactive", hint: "emp.total", path: "Employees → ⋮ → Employee Overview" },
        { name: "No Role count", hint: "emp.norole", path: "Employees → ⋮ → Employee Overview" },
        { name: "Export PDF", hint: "emp.menu.export", path: "Employees → ⋮ → Export PDF" },
        { name: "Employee Wallet (all)", hint: "emp.menu.wallet", path: "Employees → ⋮ → Employee Wallet" },
      ] },
      { title: "Employee card & quick actions", entries: [
        { name: "Employee card", hint: "emp.card", path: "Employees → Employee card" },
        { name: "Outstanding", hint: "emp.card.outstanding" },
        { name: "View Details", hint: "emp.card.view", path: "Employees → Employee card → ⋮ → View Details" },
        { name: "Edit Employee", hint: "emp.card.edit", path: "Employees → Employee card → ⋮ → Edit Employee" },
        { name: "Manage Roles & Access", hint: "emp.card.roles", path: "Employees → Employee card → ⋮ → Manage Roles & Access" },
        { name: "View Wallet", hint: "emp.card.wallet", path: "Employees → Employee card → ⋮ → View Wallet" },
        { name: "Make Inactive / Activate", hint: "emp.card.inactive", path: "Employees → Employee card → ⋮ → Make Inactive" },
      ] },
      { title: "Calculations", entries: [
        { name: "Outstanding", hint: "emp.outstanding" },
        { name: "Total Given / Received", hint: "emp.totalGiven" },
      ] },
    ],
  },
  {
    route: "/employees/$employeeId",
    title: "Employee Details",
    overview: "One employee's Money Given / Money Received ledger and their Employee Wallet, with statement sharing and management tools.",
    sections: [
      { title: "Header", entries: [
        { name: "WhatsApp Transaction Share", hint: "empd.whatsapp", path: "Employee Details → WhatsApp icon" },
        { name: "Employee menu", hint: "empd.menu", path: "Employee Details → ⋮" },
      ] },
      { title: "Transactions", entries: [
        { name: "Transactions tab", hint: "empd.tab.transactions" },
        { name: "Given / Received / Outstanding", hint: "empd.outstanding" },
        { name: "Date filter", hint: "empd.date", path: "Transactions → date picker" },
        { name: "Filter sheet", hint: "empd.filter", path: "Transactions → Filter" },
        { name: "Apply / Reset Filter", hint: "empd.f.apply", path: "Transactions → Filter → Apply Filter" },
        { name: "Add transaction", hint: "empd.add", path: "Transactions → Add" },
        { name: "Transaction details", hint: "empd.detail", path: "Transactions → Selected entry" },
      ] },
      { title: "Employee Wallet", entries: [
        { name: "Employee Wallet tab", hint: "empd.tab.wallet" },
        { name: "Wallet Balance", hint: "empd.w.balance" },
        { name: "Add Deposit", hint: "empd.w.addDeposit", path: "Employee Wallet → + Deposit" },
        { name: "Add Expense", hint: "empd.w.addExpense", path: "Employee Wallet → + Expense" },
        { name: "Wallet Activity", hint: "empd.w.activity", path: "Employee Wallet → Entry → ⋮ → Edit / Delete" },
      ] },
      { title: "Menu actions (⋮)", entries: [
        { name: "Employee Info", hint: "empd.info", path: "Employee Details → ⋮ → Employee Info" },
        { name: "Edit Employee", hint: "empd.edit", path: "Employee Details → ⋮ → Edit Employee" },
        { name: "Manage Roles & Access", hint: "empd.roles", path: "Employee Details → ⋮ → Manage Roles & Access" },
        { name: "Documents", hint: "empd.documents", path: "Employee Details → ⋮ → Documents" },
        { name: "Export Statement", hint: "empd.export", path: "Employee Details → ⋮ → Export Statement" },
        { name: "Activity Log", hint: "empd.activity", path: "Employee Details → ⋮ → Activity Log" },
        { name: "Reset Password", hint: "empd.reset", path: "Employee Details → ⋮ → Reset Password → Employee Info" },
        { name: "Make Inactive / Activate", hint: "empd.inactive", path: "Employee Details → ⋮ → Make Inactive" },
        { name: "Remove Employee", hint: "empd.remove", path: "Employee Details → ⋮ → Remove Employee" },
      ] },
    ],
  },
];
