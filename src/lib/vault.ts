import { useEntryRules } from "@/lib/entry-rules";
import { useRbaSelf } from "@/hooks/use-rba";
import { prepareUpload } from "@/lib/compress-upload";
// Company Vault — shared types, status maths, permissions and file helpers.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { riyadhToday } from "@/lib/riyadh-time";

export const VAULT_BUCKET = "company-vault";
const sb = supabase as any;

export const VAULT_CAPS = [
  { key: "view", label: "View Company Vault" },
  { key: "add_documents", label: "Add Documents" },
  { key: "edit_documents", label: "Edit / Renew Documents" },
  { key: "delete_documents", label: "Delete / Archive Documents" },
  { key: "download", label: "Download Documents" },
  { key: "share", label: "Share Documents" },
  { key: "view_transactions", label: "View Transactions" },
  { key: "add_transactions", label: "Add Transactions" },
  { key: "edit_transactions", label: "Edit / Delete Transactions" },
  { key: "manage_categories", label: "Manage Categories" },
  { key: "manage_folders", label: "Manage Shops" },
  { key: "view_sensitive", label: "View Sensitive Documents" },
] as const;
export type VaultCap = (typeof VAULT_CAPS)[number]["key"];

export const VAULT_ROLES = ["manager", "accountant", "purchaser", "verifier", "cashier", "deliveryman", "sales_delivery", "salesman", "staff", "viewer"];

export const REMINDER_OPTIONS = [90, 60, 30, 15, 7, 1];

export const ACTION_TYPES = [
  "Renew", "Pay Fee", "Submit Document", "Collect Original", "Contact Lawyer",
  "Contact Bank", "Update Information", "Replace Document", "Custom Action",
];

export const PAYMENT_METHODS = ["cash", "bank", "card", "cheque", "mobile", "other"];

export type VaultDoc = {
  id: string; name: string; category_id: string | null; folder_id: string | null; shop_id: string | null;
  doc_number: string | null; issued_by: string | null; issue_date: string | null;
  expiry_date: string | null; renewal_date: string | null; responsible_user_id: string | null;
  tags: string[]; notes: string | null; reminder_days: number[]; custom_reminders: string[];
  is_sensitive: boolean; allowed_roles: string[]; allowed_users: string[];
  renewal_fee_pending: boolean; is_archived: boolean; archived_at: string | null; archived_by: string | null;
  created_by: string | null; updated_by: string | null; created_at: string; updated_at: string;
  is_deleted: boolean; remind_time: string | null;
};
export type VaultFile = { path: string; name: string | null; mime: string | null };
export type VaultNoteField = { name: string; value: string };
export type VaultNote = {
  id: string; shop_id: string | null; title: string; body: string | null; pinned: boolean;
  remind_date: string | null; remind_days: number[]; remind_time: string; is_done: boolean;
  files: VaultFile[]; fields: VaultNoteField[]; created_by: string; created_at: string; updated_at: string;
};
export const dayLabel = (n: number) => (n === 0 ? "Same day" : n === 1 ? "1 day before" : `${n} days before`);
export type VaultVersion = {
  id: string; document_id: string; version_label: string | null; file_path: string | null;
  file_name: string | null; mime: string | null; issue_date: string | null; expiry_date: string | null;
  renewal_cost: number | null; notes: string | null; is_current: boolean; kind: string;
  created_by: string | null; created_at: string; extra_files?: VaultFile[];
};
export type VaultTxn = {
  id: string; title: string; txn_type: "payment" | "receipt"; category_id: string | null;
  amount: number; txn_date: string; party: string | null; payment_method: string;
  reference: string | null; shop_id: string | null; document_id: string | null; version_id: string | null; notes: string | null;
  receipt_path: string | null; receipt_mime: string | null; extra_files?: VaultFile[]; created_by: string | null;
  updated_by: string | null; created_at: string; updated_at: string;
};
export type VaultAction = {
  id: string; document_id: string; action_type: string; due_date: string | null;
  responsible_user_id: string | null; notes: string | null; is_done: boolean;
  done_at: string | null; done_by: string | null; created_by: string | null; created_at: string;
};
export type VaultCategory = { id: string; name: string; parent_id: string | null; kind: "document" | "transaction"; sort_order: number; is_active: boolean };
export type VaultFolder = { id: string; name: string; sort_order: number };

// ---------- dates & status ----------
export function todayISO() {
  return riyadhToday();
}
export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  const t = new Date(todayISO() + "T00:00:00Z").getTime();
  const d = new Date(date.slice(0, 10) + "T00:00:00Z").getTime();
  return Math.round((d - t) / 86400000);
}
export type VaultStatus = "valid" | "expiring" | "expired" | "no_expiry" | "archived";
export function docStatus(d: Pick<VaultDoc, "expiry_date" | "is_archived">): VaultStatus {
  if (d.is_archived) return "archived";
  const n = daysUntil(d.expiry_date);
  if (n === null) return "no_expiry";
  if (n < 0) return "expired";
  if (n <= 30) return "expiring";
  return "valid";
}
export function statusText(d: Pick<VaultDoc, "expiry_date" | "is_archived">): string {
  const s = docStatus(d);
  const n = daysUntil(d.expiry_date);
  if (s === "archived") return "Archived";
  if (s === "no_expiry") return "No Expiry";
  if (n === 0) return "Expires Today";
  if (n! < 0) return `Expired ${-n!} Day${n === -1 ? "" : "s"} Ago`;
  if (s === "expiring") return `Expires in ${n} Day${n === 1 ? "" : "s"}`;
  return "Valid";
}
export function remainingText(date: string | null): string {
  const n = daysUntil(date);
  if (n === null) return "No expiry";
  if (n < 0) return `${-n} days overdue`;
  if (n === 0) return "Due today";
  return `${n} days remaining`;
}
export const STATUS_STYLE: Record<VaultStatus, string> = {
  valid: "bg-success/10 text-success border-success/25",
  expiring: "bg-warning/15 text-warning-foreground dark:text-warning border-warning/40",
  expired: "bg-destructive/10 text-destructive border-destructive/30",
  no_expiry: "bg-muted text-muted-foreground border-border",
  archived: "bg-muted text-muted-foreground border-border",
};

/** All reminder dates (from days-before-expiry plus custom dates), ascending. */
export function reminderDates(d: VaultDoc): string[] {
  const out = new Set<string>();
  if (d.expiry_date) {
    for (const n of d.reminder_days ?? []) {
      const x = new Date(d.expiry_date + "T00:00:00Z");
      x.setUTCDate(x.getUTCDate() - n);
      out.add(x.toISOString().slice(0, 10));
    }
  }
  for (const c of d.custom_reminders ?? []) out.add(c);
  return [...out].sort();
}
export function nextReminder(d: VaultDoc): string | null {
  const t = todayISO();
  return reminderDates(d).find((x) => x >= t) ?? null;
}
export function fmtDate(d: string | null | undefined) {
  if (!d) return "—";
  const x = new Date(d.length <= 10 ? d + "T00:00:00" : d);
  return x.toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" });
}

// ---------- needs attention ----------
export type AttentionItem = { key: string; doc: VaultDoc; problem: string; days: number | null; action: "renew" | "update" | "action" | "edit" | "pay"; actionId?: string; responsible: string | null };
export function attentionItems(docs: VaultDoc[], actions: VaultAction[], versions: VaultVersion[]): AttentionItem[] {
  const out: AttentionItem[] = [];
  const hasFile = new Set(versions.filter((v) => v.file_path).map((v) => v.document_id));
  const t = todayISO();
  for (const d of docs) {
    if (d.is_archived) continue;
    const n = daysUntil(d.expiry_date);
    if (n !== null && n < 0) out.push({ key: d.id + "exp", doc: d, problem: `Expired ${-n} days ago`, days: n, action: "update", responsible: d.responsible_user_id });
    else if (n !== null && n <= 30) out.push({ key: d.id + "soon", doc: d, problem: n === 0 ? "Expires today" : `Expires in ${n} days`, days: n, action: "renew", responsible: d.responsible_user_id });
    else {
      const r = nextReminder(d);
      if (r && r <= t) out.push({ key: d.id + "rem", doc: d, problem: "Reminder: renewal required soon", days: n, action: "renew", responsible: d.responsible_user_id });
    }
    if (d.renewal_fee_pending) out.push({ key: d.id + "fee", doc: d, problem: "Renewal fee pending", days: n, action: "pay", responsible: d.responsible_user_id });
    const missing: string[] = [];
    if (!hasFile.has(d.id)) missing.push("file");
    if (!d.doc_number) missing.push("document number");
    if (!d.category_id) missing.push("category");
    if (missing.length) out.push({ key: d.id + "miss", doc: d, problem: `Missing ${missing.join(", ")}`, days: null, action: "edit", responsible: d.responsible_user_id });
  }
  const byId = new Map(docs.map((d) => [d.id, d]));
  for (const a of actions) {
    if (a.is_done) continue;
    const d = byId.get(a.document_id);
    if (!d || d.is_archived) continue;
    const n = daysUntil(a.due_date);
    if (n === null || n <= 14) {
      out.push({
        key: "a" + a.id, doc: d, actionId: a.id,
        problem: `${a.action_type}${n === null ? " pending" : n < 0 ? ` — overdue ${-n} days` : n === 0 ? " — due today" : ` — due in ${n} days`}`,
        days: n, action: "action", responsible: a.responsible_user_id ?? d.responsible_user_id,
      });
    }
  }
  return out.sort((a, b) => (a.days ?? 9999) - (b.days ?? 9999));
}

// ---------- permissions ----------
const VAULT_RBA: Record<string, string> = {
  view: "view", view_details: "documents.view_details", add_documents: "documents.create", edit_documents: "documents.edit",
  delete_documents: "documents.delete", download: "documents.download", share: "documents.share",
  upload_attachment: "attachment.upload", replace_attachment: "attachment.replace",
  view_transactions: "transactions_view", add_transactions: "transactions_create", transactions_edit: "transactions_edit",
  edit_transactions: "transactions_edit", manage_categories: "categories_manage", manage_folders: "folders_manage",
};
/** Extra checks that only Rules By Ahsan splits out; old system falls back to its broader capability. */
const LEGACY_FALLBACK: Record<string, VaultCap> = { view_details: "view", upload_attachment: "add_documents", replace_attachment: "edit_documents" };
const OWNABLE = new Set(["edit_documents", "delete_documents"]);
export type VaultCheck = VaultCap | "view_details" | "upload_attachment" | "replace_attachment";
/** Mirrors the database rba_vault_key() mapping. */
export const vaultRbaKey = (cap: string) => `important_papers.${VAULT_RBA[cap] ?? cap}`;
type DocLike = Pick<VaultDoc, "shop_id" | "created_by">;
export function useVaultPermissions() {
  const { user } = useAuth();
  const q = useQuery({
    queryKey: ["vault-perms", user?.id],
    enabled: !!user,
    staleTime: 60_000,
    queryFn: async () => {
      const [{ data: roles }, { data: s }] = await Promise.all([
        supabase.from("user_roles").select("role").eq("user_id", user!.id),
        sb.from("app_settings").select("vault_permissions").eq("id", 1).maybeSingle(),
      ]);
      return { roles: (roles ?? []).map((r: any) => String(r.role)), perms: (s?.vault_permissions ?? {}) as Record<string, string[]> };
    },
  });
  const roles = q.data?.roles ?? [];
  const isAdmin = roles.includes("admin") || roles.includes("super_admin");
  const rba = useRbaSelf().data;
  const { rules: er, isAdminUser: erAdmin } = useEntryRules();
  const vr = er.modules.company_vault;
  /** Entry Rules switches (Add / Edit / Delete) hide the matching buttons for non-admins. */
  const erBlocks = (cap: string) => {
    if (erAdmin) return false;
    if (["add_documents", "add_transactions", "upload_attachment"].includes(cap)) return vr.can_add === false;
    if (["edit_documents", "edit_transactions", "transactions_edit", "replace_attachment"].includes(cap)) return vr.can_edit === false;
    if (cap === "delete_documents" || cap === "delete_transactions") return vr.can_delete === false;
    return false;
  };
  /** `doc` given → also checks that document's shop scope and own/all rules (Rules By Ahsan users). */
  const can = (cap: VaultCheck | "delete_transactions", doc?: DocLike | null) => {
    if (isAdmin) return true;
    if (erBlocks(cap)) return false;
    if (cap === "delete_transactions") cap = "edit_transactions";
    if (!rba?.enabled) {
      const c = LEGACY_FALLBACK[cap] ?? (cap as VaultCap);
      return roles.some((r) => (q.data?.perms[c] ?? []).includes(r));
    }
    const key = vaultRbaKey(cap);
    const own = OWNABLE.has(cap);
    const fileAlt = cap === "add_documents" ? vaultRbaKey("upload_attachment") : null;
    return rba.assignments.some((a) => {
      const has = a.keys.has(key) || (!!fileAlt && !doc && a.keys.has(fileAlt))
        || (own && a.keys.has(key + "_own") && (!doc || (!!user && doc.created_by === user.id)));
      if (!has) return false;
      if (!doc || !doc.shop_id) return true;
      return a.scope === "all_view" || (a.scope === "specific" && a.shopIds.includes(doc.shop_id));
    });
  };
  return { loading: q.isLoading, isAdmin, can, roles, perms: q.data?.perms ?? {} };
}

// ---------- files ----------
export async function uploadVaultFile(original: File, prefix: string): Promise<{ path: string; name: string; mime: string }> {
  const file = await prepareUpload(original);
  const ext = (/\.([a-z0-9]+)$/i.exec(file.name)?.[1] ?? "bin").toLowerCase();
  const path = `${prefix}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(VAULT_BUCKET).upload(path, file, { contentType: file.type || undefined, upsert: false });
  if (error) throw error;
  return { path, name: file.name, mime: file.type || "application/octet-stream" };
}
export async function vaultSignedUrl(path: string, download?: string | boolean) {
  const { data, error } = await supabase.storage.from(VAULT_BUCKET).createSignedUrl(path, 3600, download ? { download: typeof download === "string" ? download : true } : undefined);
  if (error) throw error;
  return data.signedUrl;
}
export const isImageMime = (m?: string | null, p?: string | null) => (m ?? "").startsWith("image/") || /\.(png|jpe?g|webp|gif)$/i.test(p ?? "");
export const isPdfMime = (m?: string | null, p?: string | null) => (m ?? "").includes("pdf") || /\.pdf$/i.test(p ?? "");

export async function logVaultEvent(docId: string, action: "download" | "share" | "preview", info: Record<string, unknown> = {}) {
  const { error } = await sb.rpc("vault_log_event", { _doc: docId, _action: action, _info: info });
  if (error) throw error;
}

export function friendlyVaultError(e: any): string {
  const m = String(e?.message ?? e ?? "");
  if (/row-level security|permission denied|not allowed/i.test(m)) return m.match(/You are not allowed[^.]*/)?.[0] ?? "You do not have permission to do this.";
  return m || "Something went wrong";
}
