// Rules By Ahsan — direct User → Permissions (Phase 1: Shop page only).
// Access logic always checks permission keys; anything not explicitly allowed is denied.

export const SHOP_VIEW_KEY = "shop.view";
export const SHOP_ACTIONS = ["view", "create", "edit", "delete", "share", "print"] as const;
export const ACTION_LABEL: Record<string, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete", share: "Share", print: "Print" };
export const SHOP_GROUPS = [
  { key: "sale", label: "Sale" },
  { key: "withdraw", label: "Withdraw" },
  { key: "purchase", label: "Purchase" },
  { key: "expense", label: "Expense" },
] as const;

export const ALL_SHOP_KEYS = [SHOP_VIEW_KEY, ...SHOP_GROUPS.flatMap((g) => SHOP_ACTIONS.map((a) => `shop.${g.key}.${a}`))];

export const hasAnyShopPerm = (keys: Set<string>) => [...keys].some((k) => k.startsWith("shop."));
