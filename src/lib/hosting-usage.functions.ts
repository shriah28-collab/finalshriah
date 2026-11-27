import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/** Hosting usage for the Find Image page: Supabase size now, Cloudflare Worker requests when an API token is saved. */
export const getHostingUsage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const admin = supabaseAdmin as any;
    const { data: roles } = await admin.from("user_roles").select("role").eq("user_id", context.userId);
    if (!(roles ?? []).some((r: any) => r.role === "admin" || r.role === "super_admin")) throw new Error("Administrator access required");

    const { data, error } = await admin.rpc("settings_storage_report");
    if (error) throw new Error(error.message);
    const rep = data as { db_bytes: number; buckets: { bytes: number; files: number }[] };
    const supabase = { dbBytes: Number(rep.db_bytes ?? 0), fileBytes: (rep.buckets ?? []).reduce((s, b) => s + Number(b.bytes ?? 0), 0) };

    let cloudflare: { connected: boolean; today: number; month: number; error?: string } = { connected: false, today: 0, month: 0 };
    const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (token && account) {
      try {
        const now = new Date();
        const dayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
        const q = `query($acc:String!,$a:Time!,$b:Time!,$c:Time!){viewer{accounts(filter:{accountTag:$acc}){
          day:workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$a,datetime_leq:$c,scriptName:"shriah-erp"}){sum{requests}}
          month:workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$b,datetime_leq:$c,scriptName:"shriah-erp"}){sum{requests}}}}}`;
        const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
          body: JSON.stringify({ query: q, variables: { acc: account, a: dayStart.toISOString(), b: monthStart.toISOString(), c: now.toISOString() } }),
        });
        const j: any = await res.json();
        if (j.errors?.length) throw new Error(j.errors[0].message);
        const acc = j.data?.viewer?.accounts?.[0];
        cloudflare = { connected: true, today: Number(acc?.day?.[0]?.sum?.requests ?? 0), month: Number(acc?.month?.[0]?.sum?.requests ?? 0) };
      } catch (e: any) { cloudflare = { connected: true, today: 0, month: 0, error: String(e?.message ?? e).slice(0, 120) }; }
    }
    return { supabase, cloudflare };
  });
