// Purchaser Management — Step 2 ledger. All writes go through SECURITY DEFINER RPCs that lock the ledger row,
// re-check permissions and balances, and write an audit record. Totals come only from pm_balance.
import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const sb = supabase as any;

export type TxStatus = "pending" | "confirmed" | "disputed" | "cancelled";
export type Balance = {
  opening: number; received: number; pending_received: number; purchases: number; cash_purchases: number; bank_purchases: number; due_purchases: number; ledger_status: string | null; purchase_count: number; returned: number;
  pending_return: number; has_dispute: boolean; official: number; available: number; ledger_id: string | null; overdue_date: string | null; today: string;
};
export type Transfer = { id: string; ledger_id: string; purchaser_user_id: string; manager_user_id: string; shop_id: string; business_date: string; amount_halalas: number; status: TxStatus; note: string | null; reference: string | null; dispute_reason: string | null; cancel_reason: string | null; created_by: string; created_at: string; responded_at: string | null; owner_type?: "purchaser" | "admin"; entry_method?: "manager_transfer" | "self_recorded"; received_source?: string | null; received_from_user?: string | null; verification_status?: string | null; verified_by?: string | null; verified_at?: string | null; verification_note?: string | null };
export type Purchase = { id: string; ledger_id: string; purchaser_user_id: string; shop_id: string; business_date: string; company_id: string; amount_halalas: number; invoice_number: string | null; invoice_path: string | null; notes: string | null; status: "valid" | "voided"; verification_status: "pending" | "verified" | "rejected" | "correction_requested"; verified_by: string | null; verified_at: string | null; verification_note: string | null; admin_override: boolean; payment_type?: "cash" | "bank" | "due"; bank_reference?: string | null; void_reason: string | null; created_by: string; created_at: string; updated_at: string; owner_type?: "purchaser" | "admin" };
export type CashReturn = { id: string; ledger_id: string; purchaser_user_id: string; manager_user_id: string; shop_id: string; business_date: string; amount_halalas: number; counted_halalas: number | null; status: TxStatus; note: string | null; reference: string | null; dispute_note: string | null; cancel_reason: string | null; replaces_return_id: string | null; created_by: string; created_at: string; reviewed_at: string | null; owner_type?: "purchaser" | "admin" };
export type CashRequest = { id: string; purchaser_user_id: string; manager_user_id: string; shop_id: string; business_date: string; amount_halalas: number; note: string | null; status: "open" | "fulfilled" | "declined" | "cancelled"; created_at: string };
export type AuditRow = { id: string; entity: string; entity_id: string; action: string; old_data: any; new_data: any; reason: string | null; actor: string | null; created_at: string };

export function useMe() {
  return useQuery<string | null>({
    queryKey: ["pm", "me"], staleTime: 300_000,
    queryFn: async () => (await supabase.auth.getUser()).data.user?.id ?? null,
  });
}

export function useBalance(purchaser?: string, shop?: string, date?: string) {
  return useQuery<Balance>({
    queryKey: ["pm", "ledger", "balance", purchaser, shop, date], enabled: !!purchaser && !!shop && !!date, refetchInterval: 15_000,
    queryFn: async () => {
      const { data, error } = await sb.rpc("pm_balance", { _purchaser: purchaser, _shop: shop, _date: date });
      if (error) throw error;
      const n = (k: string) => Number(data?.[k] ?? 0);
      return { opening: n("opening"), received: n("received"), pending_received: n("pending_received"), purchases: n("purchases"), cash_purchases: n("cash_purchases"), bank_purchases: n("bank_purchases"), due_purchases: n("due_purchases"), ledger_status: data?.ledger_status ?? null, purchase_count: n("purchase_count"),
        returned: n("returned"), pending_return: n("pending_return"), has_dispute: !!data?.has_dispute, official: n("official"), available: n("available"),
        ledger_id: data?.ledger_id ?? null, overdue_date: data?.overdue_date ?? null, today: data?.today };
    },
  });
}

export type EntryFilters = { date: string; shop?: string; purchaser?: string };

export function useLedgerEntries(f: EntryFilters, enabled = true) {
  return useQuery({
    queryKey: ["pm", "ledger", "entries", f.date, f.shop ?? "", f.purchaser ?? ""], enabled, refetchInterval: 15_000,
    queryFn: async () => {
      const q = (t: string) => {
        let x = sb.from(t).select("*").eq("business_date", f.date).order("created_at", { ascending: false }).limit(1000);
        if (f.shop) x = x.eq("shop_id", f.shop);
        if (f.purchaser) x = x.eq("purchaser_user_id", f.purchaser);
        return x;
      };
      const [t, p, r, rq] = await Promise.all([q("purchaser_cash_transfers"), q("purchaser_purchase_entries"), q("purchaser_cash_returns"), q("purchaser_cash_requests")]);
      for (const x of [t, p, r, rq]) if (x.error) throw x.error;
      return { transfers: (t.data ?? []) as Transfer[], purchases: (p.data ?? []) as Purchase[], returns: (r.data ?? []) as CashReturn[], requests: (rq.data ?? []) as CashRequest[] };
    },
  });
}

/** Open pending items addressed to me from any day (so nothing waits unseen). */
export function useMyInbox(me?: string | null) {
  return useQuery({
    queryKey: ["pm", "ledger", "inbox", me], enabled: !!me, refetchInterval: 15_000,
    queryFn: async () => {
      const [t, r, rq] = await Promise.all([
        sb.from("purchaser_cash_transfers").select("*").eq("purchaser_user_id", me).eq("status", "pending").order("created_at"),
        sb.from("purchaser_cash_returns").select("*").eq("manager_user_id", me).eq("status", "pending").order("created_at"),
        sb.from("purchaser_cash_requests").select("*").eq("manager_user_id", me).eq("status", "open").order("created_at"),
      ]);
      for (const x of [t, r, rq]) if (x.error) throw x.error;
      return { transfers: (t.data ?? []) as Transfer[], returns: (r.data ?? []) as CashReturn[], requests: (rq.data ?? []) as CashRequest[] };
    },
  });
}

export function useAudit(entityId?: string) {
  return useQuery<AuditRow[]>({
    queryKey: ["pm", "ledger", "audit", entityId], enabled: !!entityId,
    queryFn: async () => {
      const { data, error } = await sb.from("purchaser_transaction_audit_logs").select("*").eq("entity_id", entityId).order("created_at");
      if (error) throw error;
      return data ?? [];
    },
  });
}

export type Ledger = { id: string; purchaser_user_id: string; shop_id: string; business_date: string; status: "open" | "locked"; locked_by: string | null; locked_at: string | null; reopened_by: string | null; reopened_at: string | null; reopen_reason: string | null; lock_count: number; owner_type?: "purchaser" | "admin" };

export function useLedgers(f: { date?: string; shop?: string; purchaser?: string; status?: string }, enabled = true) {
  return useQuery<Ledger[]>({
    queryKey: ["pm", "ledger", "ledgers", f.date ?? "", f.shop ?? "", f.purchaser ?? "", f.status ?? ""], enabled, refetchInterval: 20_000,
    queryFn: async () => {
      let x = sb.from("purchaser_daily_ledgers").select("*").order("business_date", { ascending: false }).limit(300);
      if (f.date) x = x.eq("business_date", f.date);
      if (f.shop) x = x.eq("shop_id", f.shop);
      if (f.purchaser) x = x.eq("purchaser_user_id", f.purchaser);
      if (f.status) x = x.eq("status", f.status);
      const { data, error } = await x;
      if (error) throw error;
      return data ?? [];
    },
  });
}

export function useLedgerStatus(id?: string) {
  return useQuery<any>({
    queryKey: ["pm", "ledger", "status", id], enabled: !!id,
    queryFn: async () => { const { data, error } = await sb.rpc("pm_ledger_status", { _ledger: id }); if (error) throw error; return data; },
  });
}

export function useLedgerRpc() {
  const qc = useQueryClient();
  return async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await sb.rpc(fn, args);
    qc.invalidateQueries({ queryKey: ["pm", "ledger"] });
    if (error) throw error;
    return data;
  };
}

const MAX_BYTES = 8 * 1024 * 1024;
export const PM_PAY_LABEL: Record<string, string> = { cash: "Cash Purchase", bank: "Bank Purchase", due: "Due Purchase" };
const OK_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "application/pdf"];
export async function uploadInvoice(me: string, file: File): Promise<string> {
  if (!OK_TYPES.includes(file.type)) throw new Error("Invoice attachment must be JPG, PNG, WEBP, HEIC or PDF.");
  if (file.size > MAX_BYTES) throw new Error("Invoice attachment must be 8 MB or smaller.");
  const ext = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const path = `${me}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("purchaser-invoices").upload(path, file, { contentType: file.type, upsert: false });
  if (error) throw error;
  return path;
}

export async function invoiceUrl(path: string) {
  const { data, error } = await supabase.storage.from("purchaser-invoices").createSignedUrl(path, 600);
  if (error) throw error;
  return data.signedUrl;
}

export function friendlyLedgerError(e: any): string {
  let m = String(e?.message ?? e ?? "Something went wrong");
  m = m.replace(/(-?\d+) halalas/g, (_, h) => `SAR ${(Number(h) / 100).toLocaleString("en-SA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`);
  if (/permission denied|row-level security/i.test(m)) return m.includes(":") ? `You are not allowed to do this (${m.split(":").pop()!.trim()}).` : "You are not allowed to do this.";
  return m;
}

export const STATUS_LABEL: Record<string, string> = {
  pending: "Pending Confirmation", confirmed: "Confirmed", disputed: "Disputed", cancelled: "Cancelled",
  valid: "Valid", voided: "Voided", open: "Open", fulfilled: "Fulfilled", declined: "Declined",
};
export const VERIFY_LABEL: Record<string, string> = { pending: "Pending Verification", verified: "Verified", rejected: "Rejected", correction_requested: "Correction Requested" };

export function useLedgerStatuses(ids: string[]) {
  return useQueries({ queries: ids.map((id) => ({
    queryKey: ["pm", "ledger", "status", id], refetchInterval: 15_000,
    queryFn: async () => { const { data, error } = await sb.rpc("pm_ledger_status", { _ledger: id }); if (error) throw error; return data as any; },
  })) });
}

export type Closing = { id: string; ledger_id: string; version: number; purchaser_user_id: string; owner_type: string; shop_id: string; business_date: string; final_balance_halalas: number; totals: any; verification_snapshot: any; note: string | null; closed_by: string; closed_at: string };
export function useClosings(ledgerId?: string) {
  return useQuery<Closing[]>({
    queryKey: ["pm", "ledger", "closings", ledgerId ?? "all"],
    queryFn: async () => {
      let x = sb.from("purchaser_ledger_closings").select("*").order("closed_at", { ascending: false }).limit(300);
      if (ledgerId) x = x.eq("ledger_id", ledgerId);
      const { data, error } = await x; if (error) throw error; return data ?? [];
    },
  });
}

/** One consistent closing status for a ledger. */
export function ledgerStatus(l: Ledger, st: any, today: string): { key: string; label: string; tone: "ok" | "warn" | "bad" | "muted" } {
  if (l.status === "locked") return { key: "locked", label: "Verified & Locked", tone: "ok" };
  if (st) {
    const blocked = Number(st.official) !== 0 || Number(st.open_transfers) > 0 || Number(st.open_returns) > 0;
    if (Number(st.rejected) > 0) return { key: "correction", label: "Correction Required", tone: "bad" };
    if (l.business_date < today && (blocked || Number(st.unverified) > 0)) return { key: "overdue", label: "Overdue — Closing Required", tone: "bad" };
    if (Number(st.unverified) > 0) return { key: "pending", label: "Pending Verification", tone: "warn" };
    if (!blocked) return { key: "ready", label: l.reopened_at ? "Reopened · Ready to Close" : "Ready to Close", tone: "ok" };
  }
  if (l.reopened_at) return { key: "reopened", label: "Reopened", tone: "warn" };
  return { key: "open", label: "Open", tone: "muted" };
}
