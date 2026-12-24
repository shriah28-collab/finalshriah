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

// Password reset by email is turned off (Admin sets passwords). Supabase can still send such a link,
// and it would sign the person in, so drop its tokens before the Supabase client reads them.
if (typeof window !== "undefined" && window.location.hash.includes("type=recovery")) {
  window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
}

const AuthCtx = createContext<Ctx>({ user: null, session: null, loading: true, signOut: async () => {} });

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    let authEventSeen = false;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_e, s) => {
      if (!active) return;
      authEventSeen = true;
      setSession(s);
      setLoading(false);
    });
    supabase.auth.getSession().then(({ data }) => {
      if (!active || authEventSeen) return;
      setSession(data.session);
      setLoading(false);
    }).catch(() => { if (active && !authEventSeen) setLoading(false); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  // Inactive employees are archived: end any session still open on this device.
  const uid = session?.user?.id;
  useEffect(() => {
    if (!uid) return;
    let active = true;
    const check = async () => {
      const { data } = await (supabase as any).from("employees").select("status").eq("user_id", uid).maybeSingle();
      if (active && data?.status === "inactive") {
        await supabase.auth.signOut();
        if (typeof window !== "undefined") window.alert("Your employee account is inactive. Please contact an administrator.");
      }
    };
    void check();
    const t = setInterval(check, 60_000);
    return () => { active = false; clearInterval(t); };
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
