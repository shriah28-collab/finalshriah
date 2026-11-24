import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

type P = { id: string; full_name: string | null; username: string | null; email: string | null };

/** Resolve a user id (created_by) to a display name. One cached profile list shared by every detail popup. */
export function useEnteredBy(userId: string | null | undefined): string | null {
  const { data } = useQuery<Map<string, string>>({
    queryKey: ["profile-names"],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data } = await supabase.from("profiles").select("id,full_name,username,email");
      const m = new Map<string, string>();
      for (const p of ((data ?? []) as P[])) m.set(p.id, p.full_name || p.username || p.email || "User");
      return m;
    },
  });
  if (!userId) return null;
  return data?.get(userId) ?? null;
}
