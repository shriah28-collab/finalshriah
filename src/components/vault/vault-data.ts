import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { VaultCategory, VaultDoc, VaultNote, VaultTxn, VaultVersion } from "@/lib/vault";

const sb = supabase as any;

export function useVaultData(enabled: boolean) {
  const docs = useQuery<VaultDoc[]>({
    queryKey: ["vault", "docs"], enabled,
    queryFn: async () => {
      const { data, error } = await sb.from("vault_documents").select("*").eq("is_deleted", false).order("updated_at", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });
  const versions = useQuery<VaultVersion[]>({
    queryKey: ["vault", "versions"], enabled,
    queryFn: async () => {
      const { data, error } = await sb.from("vault_document_versions").select("*").order("created_at", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });
  const txns = useQuery<VaultTxn[]>({
    queryKey: ["vault", "txns"], enabled,
    queryFn: async () => {
      const { data, error } = await sb.from("vault_transactions").select("*").eq("is_deleted", false).order("txn_date", { ascending: false });
      if (error) return []; return data ?? [];
    },
  });
  const notes = useQuery<VaultNote[]>({
    queryKey: ["vault", "notes"], enabled,
    queryFn: async () => {
      const { data, error } = await sb.from("vault_notes").select("*").eq("is_deleted", false).order("created_at", { ascending: false });
      if (error) throw error; return data ?? [];
    },
  });
  const categories = useQuery<VaultCategory[]>({
    queryKey: ["vault", "cats"], enabled,
    queryFn: async () => {
      const { data } = await sb.from("vault_categories").select("*").order("sort_order").order("name");
      return data ?? [];
    },
  });
  const shops = useQuery<{ id: string; name: string; status: string | null }[]>({
    queryKey: ["vault", "shops"], enabled, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await sb.from("shops").select("id,name,status").eq("is_deleted", false).order("name");
      return data ?? [];
    },
  });
  const users = useQuery<{ id: string; name: string }[]>({
    queryKey: ["vault", "users"], enabled, staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id,full_name,username,email");
      return (data ?? []).map((p: any) => ({ id: p.id, name: p.full_name || p.username || (p.email ?? "").split("@")[0] || p.id.slice(0, 6) }));
    },
  });
  return {
    loading: docs.isLoading,
    error: docs.error,
    docs: docs.data ?? [], versions: versions.data ?? [], txns: txns.data ?? [], notes: notes.data ?? [],
    categories: categories.data ?? [], shops: shops.data ?? [],
    users: users.data ?? [],
  };
}
export type VaultData = ReturnType<typeof useVaultData>;

export function useVaultRefresh() {
  const qc = useQueryClient();
  return () => { qc.invalidateQueries({ queryKey: ["vault"] }); qc.invalidateQueries({ queryKey: ["trash"] }); };
}
