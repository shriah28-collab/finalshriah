# Rules By Ahsan — Dynamic Roles, Permissions & Scope

The old Roles & Permission system stays as it is. Rules By Ahsan is switched on for each user separately: if a user has at least one active Rules By Ahsan role, Rules By Ahsan controls them. Admins and Super Admins always keep full access, so nobody can get locked out.

## What you will see (Settings → Rules By Ahsan)

**Users tab**
- One card per user showing their name, phone or email, status, role badges, and chips for their shops and cashiers.
- Search box.
- **+ Create User**: full name, phone, email, username, password, optional photo, and status. Accounts are created securely on the server, using the same login setup as today.
- Each card has a menu with: Edit User, Manage Access, View Effective Access, and Disable/Enable.
- **Manage Access** opens a panel listing the user's role assignments. For each one you can:
  - Add a role in three steps: choose a role, choose its scope, then save.
  - Edit a role's scope or remove the role.
  - Scope means which shops the role applies to (specific shops or all shops) and which cashiers the user may work as.
  - You are only asked for a scope when the role includes Shop permissions.
- **Effective Access** shows the combined result of all the user's roles: roles, shops, cashiers, and a clear tick or cross for each feature and action.

**Roles tab**
- Role cards showing the name, description, icon, Active/Disabled, and number of users.
- Actions: Create, Edit, Duplicate, Disable, Delete.
- Before a role is deleted, you see its name and how many users have it, and must confirm. Deleting a role never deletes users or business data.
- **Role builder**:
  - Name, description, and icon.
  - Each page is a folding section: first "View page", then each feature with only the actions that make sense for it.
  - Shortcut buttons for each feature: View Only, Full Access, Clear.
  - Shortcut buttons for the whole role: Select All, Clear All, Copy from role.
  - The Save button stays visible as you scroll.

## Permission list (pages that exist today)
- **Price Compare:** view, create, edit, delete, export.
- **My Wallet:** view.
- **Shop:** view the page; Sale, Withdraw, Purchase and Expense each have:
  - view, create, share, print
  - view / edit / delete — own entries, assigned cashiers' entries, or all shop entries
- **Wholesale:** view the page.
  - Sale, Purchase and Sale Return: view, create, edit, delete, print, share.
  - Customers, Suppliers, Products: view, create, edit, delete.
  - Invoice: print, share.
  - Reports: view, export, view cost, view profit.
- **Important Papers:** view, create, edit, delete, share, download, upload, renew, archive, plus view sensitive data.
- **Reports, Settings** and other real pages: view page.
- The permission list is stored in the database, so new permissions can be added later without rebuilding the system.

## How access is checked
- If a permission is not ticked, it is not allowed.
- A user's permissions are the combination of all their active roles.
- A shop permission only counts inside that role's shops and for that role's cashiers. Shops and cashiers from one role never carry over to another role's permissions.
- Disabled roles are kept, along with who has them, but their permissions are ignored.
- **Shop entries are checked in the database itself:**
  - Creating an entry needs Create, plus a shop and cashier allowed by the same role.
  - Viewing, editing and deleting check whether the entry is the user's own, belongs to one of their cashiers, or is any entry in the shop.
  - Tricks like changing the request or calling the database directly are rejected.
- **Price Compare, Important Papers and Wholesale** sales, purchases and returns: the database also blocks create, edit and delete for these users. Other actions (share, print, export) are hidden on screen.
- Opening a page without permission shows "You don't have permission to access this page." A blocked action shows "You don't have permission to perform this action."

## Not changing
No sale, purchase, withdraw, expense, wallet, invoice or stock calculations change. No business data is changed or deleted.

## Technical details
- New migration adds:
  - `rba_permissions`: the permission list, loaded from the code registry.
  - Roles get `description`, `icon` and `status` fields.
  - `rba_user_roles` gets `status` and `all_shops` fields.
  - `rba_role_shop_scope` and `rba_role_cashier_scope`, both linked to `rba_user_roles`.
- Existing deprecated tables are reused and their deprecated notes removed.
- `rba_user_permissions` and the per-user switch from last time are retired (marked as no longer used, nothing dropped).
- Database checks:
  - `rba_controlled(uid)`: true when the user is not an admin and has an active assignment.
  - `rba_has(key)`: union of the user's permissions across roles.
  - `rba_has_scoped(key, shop, cashier)`: per assignment, checks the role is active, the permission is granted, and the shop and cashier are inside that assignment's scope.
  - `shop_entries` checks reading via a policy and create/edit/delete via a trigger that uses `created_by` and `cashier_id`.
  - Matching triggers are added for Price Compare, vault documents and wholesale sales, purchases and returns. Users not controlled by Rules By Ahsan pass straight through.
- Frontend:
  - `src/lib/rba/registry.ts`: the tree of pages, features and actions.
  - `use-rba`: returns permission keys plus scoped assignments.
  - `useUserAccess` gains `can` and `canShop(key, shopId, cashierId)` and derives page access from `*.view` permissions.
  - Shop, Price Compare, Wholesale and Vault screens hide actions using these checks. The Shop entry dialog only lists allowed cashiers.
- Server functions handle creating and updating users and enabling or disabling them. These check `rba_can_manage` and refuse to touch admin accounts.
