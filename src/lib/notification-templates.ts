import { supabase } from "@/integrations/supabase/client";

export type NotificationTemplate = {
  id: string;
  name: string;
  category: string;
  notification_type: string;
  priority: "low" | "normal" | "high" | "critical";
  title: string;
  message: string;
  variables: string[];
  ack_required: boolean;
  is_active: boolean;
  is_builtin: boolean;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

/** Full catalog of variables the template UI advertises. */
export const KNOWN_VARIABLES = [
  "salesman_name",
  "employee_id",
  "warehouse_due",
  "cash_deposit",
  "stock_transfer_no",
  "transfer_value",
  "stock_return_value",
  "target",
  "achievement",
  "today_date",
  "company_name",
  "branch_name",
  "admin_name",
  "custom_message",
] as const;

export type VariableName = (typeof KNOWN_VARIABLES)[number] | string;

/** Extract `{{var_name}}` tokens from a template body. */
export function extractVariables(text: string): string[] {
  const set = new Set<string>();
  const re = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text || "")) !== null) set.add(m[1]);
  return [...set];
}

/** Replace `{{var}}` tokens using the given map. Missing → empty string. */
export function renderTemplate(text: string, values: Record<string, string | number | null | undefined>): string {
  return (text || "").replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, k) => {
    const v = values[k];
    return v == null ? "" : String(v);
  });
}

function fmtMoney(n: number | null | undefined): string {
  const x = Number(n ?? 0);
  return x.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Resolve variables for a given salesman. Best-effort DB lookups; any
 * unresolvable variable is returned as "" so the sent message stays clean.
 */
export async function resolveVariablesForSalesman(
  salesmanId: string,
  extras: {
    adminName?: string | null;
    customMessage?: string | null;
    companyName?: string | null;
    branchName?: string | null;
  } = {},
): Promise<Record<string, string>> {
  const today = new Date().toLocaleDateString();
  const values: Record<string, string> = {
    today_date: today,
    admin_name: extras.adminName ?? "",
    custom_message: extras.customMessage ?? "",
    company_name: extras.companyName ?? "",
    branch_name: extras.branchName ?? "",
    salesman_name: "",
    employee_id: "",
    warehouse_due: "0.00",
    cash_deposit: "0.00",
    stock_transfer_no: "",
    transfer_value: "0.00",
    stock_return_value: "0.00",
    target: "0.00",
    achievement: "0",
  };

  const [profileR, transfersR, depositsR, returnsR, targetsR] = await Promise.all([
    supabase.from("profiles").select("full_name,employee_id,username,email").eq("id", salesmanId).maybeSingle(),
    supabase
      .from("stock_transfers")
      .select("transfer_no,total_value,created_at,status")
      .eq("salesman_id", salesmanId)
      .order("created_at", { ascending: false }),
    supabase
      .from("salesman_cash_deposits")
      .select("amount,status,created_at")
      .eq("salesman_id", salesmanId),
    supabase
      .from("salesman_stock_returns")
      .select("total_value,status")
      .eq("salesman_id", salesmanId),
    supabase
      .from("salesman_targets")
      .select("target_amount,achieved_amount,month")
      .eq("salesman_id", salesmanId)
      .order("month", { ascending: false })
      .limit(1),
  ]);

  const p: any = profileR.data;
  if (p) {
    values.salesman_name = p.full_name || p.username || (p.email ? String(p.email).split("@")[0] : "");
    values.employee_id = p.employee_id ?? "";
  }

  const transfers = (transfersR.data ?? []) as any[];
  const acceptedTransfers = transfers.filter((t) => ["accepted", "completed", "pending", "sent"].includes(t.status));
  const transferValue = acceptedTransfers.reduce((s, t) => s + Number(t.total_value ?? 0), 0);
  values.transfer_value = fmtMoney(transferValue);
  if (transfers.length > 0) values.stock_transfer_no = transfers[0].transfer_no ?? "";

  const deposits = (depositsR.data ?? []) as any[];
  const approvedDeposits = deposits
    .filter((d) => d.status === "approved")
    .reduce((s, d) => s + Number(d.amount ?? 0), 0);
  values.cash_deposit = fmtMoney(approvedDeposits);

  const returns = (returnsR.data ?? []) as any[];
  const returnValue = returns
    .filter((r) => ["approved", "completed"].includes(r.status))
    .reduce((s, r) => s + Number(r.total_value ?? 0), 0);
  values.stock_return_value = fmtMoney(returnValue);

  values.warehouse_due = fmtMoney(transferValue - approvedDeposits - returnValue);

  const target = (targetsR.data ?? [])[0] as any;
  if (target) {
    values.target = fmtMoney(Number(target.target_amount ?? 0));
    const t = Number(target.target_amount ?? 0);
    const a = Number(target.achieved_amount ?? 0);
    values.achievement = t > 0 ? String(Math.round((a / t) * 100)) : "0";
  }

  return values;
}
