// Settings → Company Vault permissions: which roles can do what. Admins always have full access.
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { VAULT_CAPS, VAULT_ROLES, friendlyVaultError, useVaultPermissions } from "@/lib/vault";

export function VaultPermissionsPanel() {
  const { perms, isAdmin, loading } = useVaultPermissions();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  useEffect(() => { setDraft(perms); }, [JSON.stringify(perms)]); // eslint-disable-line react-hooks/exhaustive-deps

  if (loading) return <div className="h-40 animate-pulse rounded-[20px] bg-muted" />;
  const toggle = (cap: string, role: string) => setDraft((d) => {
    const cur = d[cap] ?? [];
    return { ...d, [cap]: cur.includes(role) ? cur.filter((r) => r !== role) : [...cur, role] };
  });
  async function save() {
    setSaving(true);
    try {
      await (supabase as any).rpc("ensure_app_settings");
      const { error } = await (supabase as any).from("app_settings").update({ vault_permissions: draft }).eq("id", 1);
      if (error) throw error;
      toast.success("Company Vault permissions saved");
      qc.invalidateQueries({ queryKey: ["vault-perms"] });
      qc.invalidateQueries({ queryKey: ["vault"] });
    } catch (e) { toast.error(friendlyVaultError(e)); } finally { setSaving(false); }
  }
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Admins always have full access. Tick the roles allowed for each action. A user with several roles gets every right any of their roles has.
        Users also need the "Company Vault" page turned on in Team &amp; Access.
      </p>
      {VAULT_CAPS.map((c) => (
        <div key={c.key} className="rounded-[18px] border border-border/60 bg-card p-3 shadow-sm">
          <p className="mb-2 text-sm font-semibold">{c.label}</p>
          <div className="flex flex-wrap gap-1.5">
            {VAULT_ROLES.map((r) => {
              const on = (draft[c.key] ?? []).includes(r);
              return (
                <button key={r} disabled={!isAdmin} onClick={() => toggle(c.key, r)}
                  className={cn("rounded-full border px-2.5 py-1 text-[11px] font-medium capitalize disabled:opacity-60", on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
                  {r.replace("_", " & ")}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      {isAdmin
        ? <Button className="h-12 w-full rounded-[18px]" onClick={save} disabled={saving}>{saving ? "Saving…" : "Save permissions"}</Button>
        : <p className="text-center text-xs text-muted-foreground">You are not allowed to change these settings.</p>}
    </div>
  );
}
