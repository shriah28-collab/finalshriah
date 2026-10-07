// Rules By Ahsan — permission registry (Phase 1).
// Access logic always checks permission keys, never role names.
// To add a feature later: add a module here and seed its keys in rba_permissions.
import type { PageKey } from "@/lib/page-access";

export type RbaModule = { key: string; label: string; pageKey: PageKey; actions: string[] };

export const ACTION_LABEL: Record<string, string> = { view: "View", create: "Create", edit: "Edit", delete: "Delete" };

export const RBA_MODULES: RbaModule[] = [
  { key: "price_compare", label: "Price Compare", pageKey: "price-compare", actions: ["view", "create", "edit", "delete"] },
  { key: "my_wallet", label: "My Wallet", pageKey: "my-expenses", actions: ["view"] },
];

/** Pages opened by a set of granted keys (module.view). */
export function pagesFromKeys(keys: Set<string>): PageKey[] {
  return RBA_MODULES.filter((m) => keys.has(`${m.key}.view`)).map((m) => m.pageKey);
}
