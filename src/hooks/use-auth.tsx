import { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { clearBoot } from "@/lib/boot-cache";

type Ctx = {
  user: User | null;
  session: Session | null;
  loading: boolean;
  signOut: () => Promise<void>;
};

const AuthCtx = createContext<Ctx>({ user: null, session: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      setSession(s);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setLoading(false);
    });
    return () => subscription.unsubscribe();
  }, []);

  // Inactive employees are archived: end any session still open on this device.
  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid) return;
    const check = async () => {
      const { data } = await (supabase as any).from("employees").select("status").eq("user_id", uid).maybeSingle();
      if (data?.status === "inactive") {
        await supabase.auth.signOut();
        if (typeof window !== "undefined") window.alert("Your employee account is inactive. Please contact an administrator.");
      }
    };
    void check();
    const t = setInterval(check, 60_000);
    return () => clearInterval(t);
  }, [uid]);

  return (
    <AuthCtx.Provider
      value={{
        user: session?.user ?? null,
        session,
        loading,
        signOut: async () => {
          if (typeof window !== 'undefined' && session?.user.id) {
            try { localStorage.removeItem(`erp_order_notifications_v1:${session.user.id}`); } catch {}
          }
          clearBoot(session?.user.id);
          void import('@/lib/offline-cache').then((m) => m.clearQueryCache()).catch(() => {});
          await supabase.auth.signOut();
        },
      }}
    >
      {children}
    </AuthCtx.Provider>
  );
}

export const useAuth = () => useContext(AuthCtx);
