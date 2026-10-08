import { FeatureHint } from "@/components/feature-hint";
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SARAmount } from "@/components/sar-amount";
import { supabase } from "@/integrations/supabase/client";
import { useSignedAttachmentUrl } from "@/lib/attachment-url";
import type { Data, U } from "@/components/rba/rba-access";
import { cn } from "@/lib/utils";

/** A stable display reference derived from the existing ID, not a new numbering system. */
export const employeeReference = (id: string) => `EMP-${id.slice(0, 8).toUpperCase()}`;
export function employeeScope(user: U | undefined, data: Data | undefined, fallback?: string | null) {
  if (!user || !data) return fallback || "Shop scope not assigned";
  const active = user.assigns.filter(a => a.status === "active" && data.roles.some(r => r.id === a.roleId && r.status === "active"));
  if (active.some(a => a.scope === "all_view")) return "All Shops";
  const ids = [...new Set(active.filter(a => a.scope === "specific").flatMap(a => a.shopIds))];
  if (ids.length) return `${data.shops.find(s => s.id === ids[0])?.name ?? "Shop"}${ids.length > 1 ? ` +${ids.length - 1}` : ""}`;
  return "Shop scope not assigned";
}
export function EmployeeStatusPill({ active }: { active: boolean }) {
  return <Badge variant="outline" className={cn("rounded-full border-transparent px-2 py-0.5 text-[11px] font-medium", active ? "bg-success/10 text-success" : "bg-muted text-muted-foreground")}>{active ? "Active" : "Inactive"}</Badge>;
}
export function ProfileField({ label, children }: { label: string; children?: ReactNode }) {
  return <div className="min-w-0 space-y-1"><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words text-sm font-medium">{children || "—"}</dd></div>;
}
export function EmployeeMoneyStrip({ items }: { items: { label: string; value: number; tone?: string; hint?: string }[] }) {
  return <div className="grid grid-cols-3 divide-x divide-border/60 rounded-2xl border border-border/60 bg-card py-4">
    {items.map(i => <div key={i.label} className="min-w-0 px-3 sm:px-5"><p className="mb-2 flex items-center gap-1 text-[11px] text-muted-foreground">{i.label}{i.hint && <FeatureHint id={i.hint} />}</p><SARAmount value={i.value} size="sm" whole className={cn("max-w-full flex-wrap text-base sm:text-lg", i.tone)} /></div>)}
  </div>;
}
export function EmployeeDocumentRow({ url, title, subtitle }: { url: string; title: string; subtitle?: string }) {
  const signed = useSignedAttachmentUrl(url);
  return <Button variant="ghost" disabled={!signed} onClick={() => { if (signed) window.open(signed, "_blank", "noopener,noreferrer"); }} className="h-auto min-h-16 w-full justify-start gap-3 rounded-2xl border border-border/60 bg-card p-4 text-left">
    <FileText className="h-5 w-5 shrink-0 text-primary" /><span className="min-w-0 flex-1"><span className="block truncate text-sm font-medium">{title}</span><span className="block truncate text-xs text-muted-foreground">{subtitle || "Attachment"}</span></span><ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
  </Button>;
}
export function EmployeeActivity({ employeeId, userId, entryIds }: { employeeId: string; userId?: string | null; entryIds: string[] }) {
  const q = useQuery({
    queryKey: ["employee-activity", employeeId, userId, entryIds],
    queryFn: async () => {
      const db = supabase as any;
      const ids = [employeeId, ...entryIds];
      const history = await db.from("entity_history").select("id,entity_type,entity_id,action,changed_at,changed_by,changes").in("entity_id", ids).in("entity_type", ["employees", "employee_login", "employee_entries"]).order("changed_at", { ascending: false });
      if (history.error) throw history.error;
      const audit = userId ? await db.from("rba_audit_logs").select("id,action_type,created_at,actor_user_id,new_value,old_value").eq("target_user_id", userId).order("created_at", { ascending: false }) : { data: [] };
      if (audit.error) throw audit.error;
      const actors = [...new Set([...(history.data ?? []).map((h: any) => h.changed_by), ...(audit.data ?? []).map((a: any) => a.actor_user_id)].filter(Boolean))];
      const profiles = actors.length ? await db.from("profiles").select("id,full_name").in("id", actors) : { data: [] };
      const names = new Map((profiles.data ?? []).map((p: any) => [p.id, p.full_name]));
      const rows = (history.data ?? []).map((h: any) => ({ id: `h-${h.id}`, title: typeof h.changes?.event === "string" ? h.changes.event : h.action === "soft_delete" ? "Moved to Recycle Bin" : h.action === "restore" ? "Restored" : "Employee record updated", date: h.changed_at, actor: names.get(h.changed_by) || "System", detail: h.entity_type === "employee_entries" ? "Transaction" : "Employee profile" }));
      for (const a of audit.data ?? []) {
        // Login actions already appear in the employee history; keep role/scope events here.
        if (a.new_value?.employee_id === employeeId) continue;
        rows.push({ id: `a-${a.id}`, title: String(a.action_type).replaceAll("_", " "), date: a.created_at, actor: names.get(a.actor_user_id) || "System", detail: a.new_value?.role_name || a.old_value?.role_name || "Role & access" });
      }
      return rows.sort((a: any,b: any) => String(b.date).localeCompare(String(a.date)));
    },
  });
  if (q.isLoading) return <p className="py-6 text-sm text-muted-foreground">Loading activity…</p>;
  if (q.isError) return <p className="py-6 text-sm text-muted-foreground">Activity is unavailable for this account.</p>;
  if (!q.data?.length) return <p className="py-6 text-sm text-muted-foreground">No recorded activity yet.</p>;
  return <ol className="ml-2 space-y-6 border-l border-border pl-5">{q.data.map((r: any) => <li key={r.id} className="relative"><span className="absolute -left-[25px] top-1.5 h-2 w-2 rounded-full bg-primary" /><p className="text-sm font-semibold capitalize">{r.title}</p><p className="mt-1 text-xs text-muted-foreground">{r.detail}</p><p className="mt-1 text-xs text-muted-foreground">By {r.actor} · {new Date(r.date).toLocaleString()}</p></li>)}</ol>;
}
