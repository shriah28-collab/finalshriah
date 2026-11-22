import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";

type Row = {
  id: string; actor_user_id: string | null; target_user_id: string | null; role_name: string | null;
  action_type: string; old_value: any; new_value: any; created_at: string;
};

const LABEL: Record<string, string> = {
  role_assigned: "Role given",
  role_removed: "Role removed",
  role_changed: "Role access changed",
  role_created: "Role created",
  role_deleted: "Role deleted",
  role_updated: "Role renamed / status changed",
  role_permissions_added: "Role permissions added",
  role_permissions_removed: "Role permissions removed",
  level_granted: "Account level granted",
  level_removed: "Account level removed",
};
const TONE: Record<string, string> = {
  role_removed: "text-destructive", role_deleted: "text-destructive", role_permissions_removed: "text-destructive", level_removed: "text-destructive",
};

function detail(r: Row): string {
  const n = r.new_value ?? {}; const o = r.old_value ?? {};
  switch (r.action_type) {
    case "role_assigned":
    case "role_changed": {
      const scope = n.all_shops ? "all shops" : n.shop_scope === "hide" ? "no shops" : n.shop_scope === "all_view" ? "all shops (view)" : "selected shops";
      return `${r.role_name ?? "Role"} · ${scope}${n.status && n.status !== "active" ? ` · ${n.status}` : ""}`;
    }
    case "role_removed": return r.role_name ?? "";
    case "role_permissions_added": return `${r.role_name} · +${n.count} permission${n.count === 1 ? "" : "s"}`;
    case "role_permissions_removed": return `${r.role_name} · −${o.count} permission${o.count === 1 ? "" : "s"}`;
    case "role_updated": return `${o.name ?? ""}${o.name !== n.name ? ` → ${n.name}` : ""}${o.status !== n.status ? ` (${o.status} → ${n.status})` : ""}`;
    case "level_granted": return String(n.level ?? "").replace("_", " ");
    case "level_removed": return String(o.level ?? "").replace("_", " ");
    default: return r.role_name ?? "";
  }
}

export function AuditLogTab() {
  const [search, setSearch] = useState("");
  const q = useQuery({
    queryKey: ["rba-audit-log"],
    queryFn: async () => {
      const db = supabase as any;
      const { data, error } = await db.from("rba_audit_logs").select("id,actor_user_id,target_user_id,role_name,action_type,old_value,new_value,created_at")
        .order("created_at", { ascending: false }).limit(300);
      if (error) throw error;
      const rows = (data ?? []) as Row[];
      const ids = [...new Set(rows.flatMap((r) => [r.actor_user_id, r.target_user_id]).filter(Boolean))] as string[];
      const names = new Map<string, string>();
      if (ids.length) {
        const p = await db.from("profiles").select("id,full_name").in("id", ids);
        for (const x of p.data ?? []) names.set(x.id, x.full_name);
      }
      return { rows, names };
    },
  });
  const list = useMemo(() => {
    const s = search.trim().toLowerCase();
    const names = q.data?.names ?? new Map<string, string>();
    return (q.data?.rows ?? []).filter((r) => !s || [LABEL[r.action_type], detail(r), names.get(r.actor_user_id ?? ""), names.get(r.target_user_id ?? "")].join(" ").toLowerCase().includes(s));
  }, [q.data, search]);

  if (q.isLoading) return <p className="py-8 text-center text-sm text-muted-foreground">Loading…</p>;
  if (q.isError) return <p className="py-8 text-center text-sm text-destructive">Could not load the activity log.</p>;
  const names = q.data!.names;
  return (
    <div className="space-y-3">
      <Input placeholder="Search by person, role or action…" value={search} onChange={(e) => setSearch(e.target.value)} />
      {!list.length ? <p className="py-8 text-center text-sm text-muted-foreground">No changes recorded yet. Role and access changes from now on appear here.</p> : (
        <ol className="space-y-2">
          {list.map((r) => (
            <li key={r.id} className="rounded-2xl border border-border/60 bg-card p-3">
              <div className="flex items-start justify-between gap-2">
                <p className={`text-sm font-semibold ${TONE[r.action_type] ?? ""}`}>{LABEL[r.action_type] ?? r.action_type.replaceAll("_", " ")}</p>
                <Badge variant="outline" className="shrink-0 text-[10px]">{new Date(r.created_at).toLocaleString()}</Badge>
              </div>
              {r.target_user_id && <p className="mt-0.5 text-xs">For <span className="font-medium">{names.get(r.target_user_id) ?? "Unknown user"}</span></p>}
              <p className="mt-0.5 text-xs text-muted-foreground">{detail(r)}</p>
              <p className="mt-0.5 text-[11px] text-muted-foreground">By {r.actor_user_id ? names.get(r.actor_user_id) ?? "Unknown" : "System / Super Admin"}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
