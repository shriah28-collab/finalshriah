import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { ShieldAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export type EntryRules = {
  types: { sale: boolean; purchase: boolean; expense: boolean; withdraw: boolean };
  edit_days: number | null;
  delete_days: number | null;
  own_only: boolean;
  max_amount: number | null;
  delete_reason: boolean;
  lock_after_closing: boolean;
  work_from: string | null;
  work_to: string | null;
  view_cash: boolean;
  can_view_reports: boolean;
  can_export: boolean;
  view_days: number | null;
  negative_cash: "off" | "warn";
  idle_logout_min: number | null;
  require_pin: boolean;
};

export const DEFAULT_ENTRY_RULES: EntryRules = {
  types: { sale: true, purchase: true, expense: true, withdraw: true },
  edit_days: null, delete_days: null, own_only: false, max_amount: null,
  delete_reason: false, lock_after_closing: false, work_from: null, work_to: null,
  view_cash: true, can_view_reports: true, can_export: true, view_days: null,
  negative_cash: "off", idle_logout_min: null, require_pin: false,
};

/** The signed-in user's rules. Admins get no limits. While loading, nothing is hidden. */
export function useEntryRules() {
  const q = useQuery({
    queryKey: ["entry-rules-me"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("er_my_rules");
      if (error) throw error;
      return data as Partial<EntryRules> & { admin?: boolean };
    },
  });
  const raw = q.data;
  const isAdminUser = !!raw?.admin;
  const rules: EntryRules = isAdminUser || !raw ? DEFAULT_ENTRY_RULES : { ...DEFAULT_ENTRY_RULES, ...raw, types: { ...DEFAULT_ENTRY_RULES.types, ...(raw.types ?? {}) } };
  return { rules, isAdminUser, loading: q.isLoading };
}

type Parsed =
  | { kind: "blocked"; message: string }
  | { kind: "approval"; action: "create" | "edit" | "delete"; entryId: string | null; entryType: string | null; amount: number | null; message: string };

/** Understands the messages raised by the database Entry Rules trigger. */
export function parseEntryRuleError(err: unknown): Parsed | null {
  const msg = String((err as any)?.message ?? err ?? "");
  const a = msg.match(/ER_NEEDS_APPROVAL\|([a-z]+)\|([^|]*)\|([^|]*)\|([^|]*)\|(.+)$/s);
  if (a) return { kind: "approval", action: a[1] as any, entryId: a[2] || null, entryType: a[3] || null, amount: a[4] ? Number(a[4]) : null, message: a[5].trim() };
  const b = msg.match(/ER_BLOCKED:\s*(.+)$/s);
  if (b) return { kind: "blocked", message: b[1].trim() };
  return null;
}

/** Shows the right message for an Entry Rules error. Returns true when it was one. */
export function handleEntryRuleError(err: unknown): boolean {
  const p = parseEntryRuleError(err);
  if (!p) return false;
  if (p.kind === "blocked") {
    toast.warning("Not allowed", { id: "er-blocked", description: p.message, icon: <ShieldAlert className="h-5 w-5" />, position: "top-center", duration: 6000, closeButton: true });
    return true;
  }
  toast.warning("Admin approval needed", {
    id: "er-approval",
    description: p.message,
    icon: <ShieldAlert className="h-5 w-5" />,
    position: "top-center",
    duration: 12000,
    closeButton: true,
    action: {
      label: "Ask admin",
      onClick: async () => {
        const { error } = await (supabase as any).rpc("er_request_approval", {
          _action: p.action, _entry: p.entryId, _type: p.entryType, _amount: p.amount, _reason: p.message,
        });
        if (error) toast.error(error.message);
        else toast.success("Request sent. After the admin approves, do the same action again.");
      },
    },
  });
  return true;
}
