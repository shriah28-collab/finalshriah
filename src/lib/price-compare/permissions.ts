import { useUserAccess } from "@/hooks/use-user-access";
import { useEntryRules } from "@/lib/entry-rules";

export function usePricePermissions() {
  const access = useUserAccess();
  const { rules, isAdminUser, loading } = useEntryRules();
  const policy = rules.modules.price_compare;
  const allowed = (value?: boolean) => !loading && (isAdminUser || value !== false);
  return {
    isAdmin: access.isAdmin,
    canCreate: access.can("price_compare.create") && allowed(policy.can_add),
    canEdit: access.can("price_compare.edit") && allowed(policy.can_edit),
    canDel: access.can("price_compare.delete") && allowed(policy.can_delete),
  };
}
