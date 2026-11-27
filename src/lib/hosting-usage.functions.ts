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

    type CF = { connected: boolean; today: number; month: number; errors: number | null; subrequests: number | null; cpuP50: number | null; cpuP99: number | null; neurons: number | null; error?: string };
    let cloudflare: CF = { connected: false, today: 0, month: 0, errors: null, subrequests: null, cpuP50: null, cpuP99: null, neurons: null };
    const token = process.env.CLOUDFLARE_API_TOKEN, account = process.env.CLOUDFLARE_ACCOUNT_ID;
    if (token && account) {
      const gql = async (query: string, variables: Record<string, unknown>) => {
        const res = await fetch("https://api.cloudflare.com/client/v4/graphql", {
          method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify({ query, variables }),
        });
        const j: any = await res.json();
        if (j.errors?.length) throw new Error(j.errors[0].message);
        return j.data?.viewer?.accounts?.[0] ?? {};
      };
      const now = new Date();
      const day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
      const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
      const vars = { acc: account, a: day, b: month, c: now.toISOString() };
      cloudflare = { ...cloudflare, connected: true };
      try {
        const acc = await gql(`query($acc:String!,$a:Time!,$b:Time!,$c:Time!){viewer{accounts(filter:{accountTag:$acc}){
          day:workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$a,datetime_leq:$c,scriptName:"shriah-erp"}){sum{requests errors subrequests}}
          month:workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$b,datetime_leq:$c,scriptName:"shriah-erp"}){sum{requests}}}}}`, vars);
        cloudflare.today = Number(acc?.day?.[0]?.sum?.requests ?? 0);
        cloudflare.month = Number(acc?.month?.[0]?.sum?.requests ?? 0);
        cloudflare.errors = Number(acc?.day?.[0]?.sum?.errors ?? 0);
        cloudflare.subrequests = Number(acc?.day?.[0]?.sum?.subrequests ?? 0);
      } catch (e: any) { cloudflare.error = String(e?.message ?? e).slice(0, 120); }
      // Extra numbers: each is optional, a failure here never hides the request count.
      try {
        const acc = await gql(`query($acc:String!,$a:Time!,$c:Time!){viewer{accounts(filter:{accountTag:$acc}){
          x:workersInvocationsAdaptive(limit:1,filter:{datetime_geq:$a,datetime_leq:$c,scriptName:"shriah-erp"}){quantiles{cpuTimeP50 cpuTimeP99}}}}}`, vars);
        const qn = acc?.x?.[0]?.quantiles;
        if (qn) { cloudflare.cpuP50 = Number(qn.cpuTimeP50 ?? 0) / 1000; cloudflare.cpuP99 = Number(qn.cpuTimeP99 ?? 0) / 1000; }
      } catch { /* leave empty */ }
      try {
        const acc = await gql(`query($acc:String!,$a:Time!,$c:Time!){viewer{accounts(filter:{accountTag:$acc}){
          ai:aiInferenceAdaptiveGroups(limit:1,filter:{datetime_geq:$a,datetime_leq:$c}){sum{totalNeurons}}}}}`, vars);
        cloudflare.neurons = Number(acc?.ai?.[0]?.sum?.totalNeurons ?? 0);
      } catch { /* leave empty */ }
    }
    return { supabase, cloudflare };
  });
