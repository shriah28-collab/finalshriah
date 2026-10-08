import type { GuideDetails } from "./types";

/**
 * Deeper, code-verified explanations merged into guide entries by "route|entry name".
 * Keep to real behavior; mark limitations honestly.
 */
export const GUIDE_DETAILS: Record<string, GuideDetails> = {
  // ---------- Employee details ----------
  "/employees/$employeeId|Add transaction": {
    steps: ["Open the Transactions tab.", "Tap Add.", "Choose Money Given or Money Received.", "Enter amount, date, optional notes and attachment.", "Save."],
    data: "Creates one employee transaction. Money Given increases what the employee owes; Money Received reduces it.",
    result: "The entry appears at the top of the list and the Given / Received / Outstanding totals update.",
  },
  "/employees/$employeeId|Given / Received / Outstanding": {
    how: "Outstanding = total Money Given − total Money Received, over all dates.",
    special: "These three figures do not follow the list filter. The exported PDF statement does use the filtered totals.",
  },
  "/employees/$employeeId|Transaction details": {
    how: "Shows type, amount, date & time, reference, notes, creator and attachment.",
    data: "Edit changes the amount, type, date, notes or attachment, and the totals recalculate. Each change is kept in History.",
    warnings: "Delete moves the transaction to the Recycle Bin (it can be restored there). Edit and Delete are Admin-only.",
  },
  "/employees/$employeeId|Wallet Activity": {
    warnings: "Deleting a wallet entry from this list removes it permanently — wallet entries do not go to the Recycle Bin. Wallet entries never change company accounting.",
  },
  "/employees/$employeeId|Export Statement": {
    steps: ["Set the date and type filters you want.", "Open ⋮ → Export Statement.", "Choose where to share or save the PDF."],
    data: "Nothing is changed; a PDF is created on your device only.",
    conditions: "At least one transaction must match the filter, otherwise a message shows instead of a PDF.",
  },
  "/employees/$employeeId|Remove Employee": {
    warnings: "Asks for confirmation, then moves the employee to the Recycle Bin. Use Make Inactive if you only want to block login.",
  },
  "/employees/$employeeId|WhatsApp Transaction Share": {
    special: "The image is prepared in the background when the page opens, so the share screen opens right after the tap.",
    warnings: "Always the latest 10 transactions — it ignores the list filter.",
  },
  // ---------- Wholesale ----------
  "/store-admin|Invoice": {
    how: "Uses the default format saved in Invoice Settings. A4 and 80mm by AM take their amounts from the same calculation, so totals match.",
    special: "Opening an invoice never issues a new legal ZATCA document by itself.",
    result: "The invoice opens; Print uses your device's print window.",
  },
  "/store-admin|Share WhatsApp": {
    data: "Shares image files of the invoice in the default format. Long invoices become several images, in order, at full size.",
    special: "Some browsers need a second tap on Share if preparing the images took too long.",
  },
  "/store-admin|Delete sale": {
    data: "The sale is moved to the Recycle Bin and its stock is returned.",
    special: "An Undo button appears in the message for a few seconds. It can also be restored later from Sale → Recycle Bin.",
  },
  "/store-admin|Alert": {
    warnings: "Deleting a notification is permanent — it does not go to the Recycle Bin.",
  },
  "/store-admin|Product form": {
    conditions: "Product name and barcode must be unique; a duplicate takes you to the existing product instead.",
  },
  "/sales-return|Step 3 — Items & settlement": {
    data: "Returned quantities go back into stock. Adjust Customer Due lowers the customer's balance; Cash Refund records money paid back.",
    warnings: "Each returned line needs a reason, and quantity can't exceed what is still returnable.",
  },
  // ---------- Finance ----------
  "/low-stock|Edit stock": {
    warnings: "Writes the new stock number directly. No purchase, adjustment or history record is created, so the reason for the change is not kept.",
  },
  "/profit-summary|Salary accrual": {
    warnings: "Assumes a 30-day month and full attendance; actual attendance is not used.",
  },
  "/monthly-closing|Close Month": {
    data: "Saves the month's profit snapshot and locks the month; the Final Business Profit becomes next month's opening.",
    warnings: "Reopening needs the month password (e.g. May26).",
  },
  "/company-transactions|Edit / Delete": {
    special: "Deleting sends an audit email that includes the old values.",
  },
  // ---------- Admin ----------
  "/backup-center|Restore": {
    steps: ["Choose a backup file (.xlsx, .zip or .json).", "Review the validation result.", "Confirm the restore."],
    warnings: "May overwrite current data and cannot be undone. Make a fresh backup first.",
    result: "The app reloads with the restored data.",
  },
  "/rules-by-ahsan|Create Role": {
    steps: ["Open Roles → New Role.", "Name it and tick the permissions per page (or use View Only / Full / Copy from role).", "Save, then assign it to users from the Users tab."],
    special: "Role names have no special meaning — only the ticked permissions matter.",
  },
  "/rules-by-ahsan|Multiple roles": {
    how: "Permissions from all of a user's active roles are added together. Each role's shop and cashier scope applies only to that role's permissions.",
    warnings: "A role with no shop scope gives no shop access — it never turns into all shops.",
  },
  "/company-vault|Document menu": {
    warnings: "Delete moves the document to the Recycle Bin. Renew keeps the previous version in history.",
  },
  "/activity|Delete logs": {
    warnings: "Deleted log records cannot be restored; the original business data is not affected.",
  },
};
