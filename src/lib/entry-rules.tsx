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
  modules: ModuleRules;
};

export type ModuleRules = {
  price_compare: { delete_reason: boolean; delete_needs_approval: boolean; edit_needs_approval: boolean; can_add: boolean; can_edit: boolean; can_delete: boolean };
  purchase_tax: { edit_days: number | null; delete_days: number | null; max_amount: number | null; can_report: boolean; can_export: boolean; can_cash_in: boolean; needs_verify: boolean; sup_view: boolean; sup_add: boolean; sup_edit: boolean; sup_delete: boolean; sup_needs_approval: boolean };
  company_vault: { delete_reason: boolean; delete_needs_approval: boolean; visible_categories: string[] | null; shop_scope: "all" | "own"; can_add: boolean; can_edit: boolean; can_delete: boolean };
};

export const DEFAULT_MODULE_RULES: ModuleRules = {
  price_compare: { delete_reason: false, delete_needs_approval: true, edit_needs_approval: true, can_add: true, can_edit: true, can_delete: true },
  purchase_tax: { edit_days: null, delete_days: null, max_amount: null, can_report: true, can_export: true, can_cash_in: true, needs_verify: true, sup_view: false, sup_add: false, sup_edit: false, sup_delete: false, sup_needs_approval: false },
  company_vault: { delete_reason: false, delete_needs_approval: false, visible_categories: null, shop_scope: "all", can_add: true, can_edit: true, can_delete: true },
};

export const DEFAULT_ENTRY_RULES: EntryRules = {
  types: { sale: true, purchase: true, expense: true, withdraw: true },
  edit_days: null, delete_days: null, own_only: false, max_amount: null,
  delete_reason: false, lock_after_closing: false, work_from: null, work_to: null,
  view_cash: true, can_view_reports: true, can_export: true, view_days: null,
  negative_cash: "off", idle_logout_min: null, require_pin: false,
  modules: DEFAULT_MODULE_RULES,
};

/** The signed-in user's rules. Admins get no limits. While loading, nothing is hidden. */
export function useEntryRules() {
  const q = useQuery({
    queryKey: ["entry-rules-me"],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc("er_my_rules");
      if (error) throw error;
      return data as Partial<EntryRules> & { admin?: boolean; admin_cash_in?: boolean };
    },
  });
  const raw = q.data;
  const isAdminUser = !!raw?.admin;
  // Admins: no limits, except the Purchase Tax "Cash Received entry" switch (default rule) also applies to them.
  const rules: EntryRules = !raw ? DEFAULT_ENTRY_RULES : isAdminUser ? (raw.admin_cash_in === false
    ? { ...DEFAULT_ENTRY_RULES, modules: { ...DEFAULT_MODULE_RULES, purchase_tax: { ...DEFAULT_MODULE_RULES.purchase_tax, can_cash_in: false } } }
    : DEFAULT_ENTRY_RULES) : {
    ...DEFAULT_ENTRY_RULES, ...raw,
    types: { ...DEFAULT_ENTRY_RULES.types, ...(raw.types ?? {}) },
    modules: {
      price_compare: { ...DEFAULT_MODULE_RULES.price_compare, ...(raw.modules?.price_compare ?? {}) },
      purchase_tax: { ...DEFAULT_MODULE_RULES.purchase_tax, ...(raw.modules?.purchase_tax ?? {}) },
      company_vault: { ...DEFAULT_MODULE_RULES.company_vault, ...(raw.modules?.company_vault ?? {}) },
    },
  };
  return { rules, isAdminUser, loading: q.isLoading };
}

type Parsed =
  | { kind: "blocked"; message: string }
  | { kind: "approval"; action: "create" | "edit" | "delete"; entryId: string | null; entryType: string | null; amount: number | null; message: string; changes: Record<string, { old: unknown; new: unknown }> | null };

/** Understands the messages raised by the database Entry Rules trigger. */
export function parseEntryRuleError(err: unknown): Parsed | null {
  const msg = String((err as any)?.message ?? err ?? "");
  const a = msg.match(/ER_NEEDS_APPROVAL\|([a-z]+)\|([^|]*)\|([^|]*)\|([^|]*)\|(.+)$/s);
  if (a) {
    const [text, ch] = a[5].split("@@CH@@");
    let changes: Record<string, { old: unknown; new: unknown }> | null = null;
    try { changes = ch ? JSON.parse(ch) : null; } catch { changes = null; }
    return { kind: "approval", action: a[1] as any, entryId: a[2] || null, entryType: a[3] || null, amount: a[4] ? Number(a[4]) : null, message: text.trim(), changes };
  }
  const b = msg.match(/ER_BLOCKED:\s*(.+)$/s);
  if (b) return { kind: "blocked", message: b[1].trim() };
  return null;
}

/** Shows the right message for an Entry Rules error. Returns true when it was one. */
export function handleEntryRuleError(err: unknown, retry?: () => Promise<unknown> | unknown): boolean {
  const p = parseEntryRuleError(err);
  if (!p) return false;
  if (p.kind === "blocked") {
    toast.warning("Not allowed", { id: "er-blocked", description: p.message, icon: <ShieldAlert className="h-5 w-5" />, position: "top-center", duration: 6000, closeButton: true });
    return true;
  }
  // The request goes to the admin straight away (Review page + push alert); no button to press.
  void (async () => {
    const { error } = await (supabase as any).rpc("er_request_approval", {
      _action: p.action, _entry: p.entryId, _type: p.entryType, _amount: p.amount, _reason: p.message, _changes: p.changes,
    });
    if (error) toast.error(error.message);
    else {
      toast.warning("Sent to admin for approval", {
        id: "er-approval", description: retry ? p.message + ". It will be saved automatically once approved (keep the app open)." : p.message + ". After the admin approves, do the same action again.",
        icon: <ShieldAlert className="h-5 w-5" />, position: "top-center", duration: 9000, closeButton: true,
      });
      if (retry) watchApproval(p.entryId, p.action, retry);
    }
  })();
  return true;
}

/** Waits (up to 30 min) for the admin to approve, then repeats the user's own action once. */
function watchApproval(entryId: string | null, action: string, retry: () => Promise<unknown> | unknown) {
  const since = Date.now() - 60_000;
  let n = 0;
  const t = window.setInterval(async () => {
    if (++n > 360) { window.clearInterval(t); return; }
    let q = (supabase as any).from("entry_approvals").select("id,status,created_at").eq("action", action).eq("status", "approved").order("created_at", { ascending: false }).limit(1);
    q = entryId ? q.eq("entry_id", entryId) : q;
    const { data } = await q;
    const row = data?.[0];
    if (!row || new Date(row.created_at).getTime() < since) return;
    window.clearInterval(t);
    try { await retry(); } catch { /* the retry shows its own error */ }
  }, 5000);
}

/** Asks for a delete reason when the admin's rule requires it. Throws when the user cancels. */
export async function requireDeleteReason(table: string, rowId: string, module: "price_compare" | "company_vault"): Promise<void> {
  const { data } = await (supabase as any).rpc("er_my_rules");
  if (!data || data.admin || !data.modules?.[module]?.delete_reason) return;
  const reason = (window.prompt("Why are you deleting this?") ?? "").trim();
  if (reason.length < 3) throw new Error("Delete cancelled: a reason is required");
  const { error } = await (supabase as any).rpc("er_log_delete_reason", { _table: table, _row: rowId, _reason: reason });
  if (error) throw error;
}
