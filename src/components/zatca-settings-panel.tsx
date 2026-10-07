// ZATCA connection (EGS onboarding) + business details. Admin only; secrets never reach the browser.
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { showActionError } from "@/lib/permission-warning";
import { zatcaEgsAction } from "@/lib/zatca/zatca.functions";
import { useConfirm } from "@/hooks/use-confirm";

const STATUS: Record<string, string> = {
  not_configured: "ZATCA integration not configured",
  csr_generated: "CSR generated — waiting for OTP",
  compliance_csid: "Compliance CSID received — run compliance checks",
  compliance_failed: "Compliance checks failed",
  compliance_passed: "Compliance checks passed — request Production CSID",
  active: "Connected (Production CSID active)",
};
const SELLER: [string, string][] = [
  ["legal_name", "Legal business name"], ["legal_name_ar", "Arabic name"], ["vat_number", "VAT number"], ["cr_number", "CR number"],
  ["building_no", "Building no. (4 digits)"], ["street", "Street"], ["district", "District"], ["city", "City"], ["postal_code", "Postal code (5 digits)"], ["country", "Country"],
];

export function ZatcaSettingsPanel({ hideSeller = false }: { hideSeller?: boolean } = {}) {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const act = useServerFn(zatcaEgsAction);
  const q = useQuery({
    queryKey: ["zatca-settings"],
    queryFn: async () => {
      const [e, s] = await Promise.all([
        (supabase as any).from("zatca_egs").select("*").eq("id", 1).maybeSingle(),
        (supabase as any).from("zatca_seller_profile").select("*").eq("id", 1).maybeSingle(),
      ]);
      return { egs: e.data, seller: s.data };
    },
  });
  const [seller, setSeller] = useState<Record<string, any> | null>(null);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  if (q.isLoading || !q.data?.egs) return <Loader2 className="h-5 w-5 animate-spin" />;
  const { egs } = q.data;
  const s = seller ?? q.data.seller ?? {};

  async function run(action: any, extra: any = {}) {
    if (action === "set_env" && extra.env === "production" && !(await confirm({ title: "Switch to ZATCA Production?", description: "Future eligible invoices and notes will be sent to the real ZATCA Production system and count legally. You'll need a new Production OTP and onboarding.", confirmText: "Switch to Production" }))) return;
    if (action === "revoke" && !(await confirm({ title: "Revoke the ZATCA connection?", description: "The key and certificates on this system are removed. New invoices won't be sent until you onboard again.", confirmText: "Revoke" }))) return;
    if (action === "generate_csr" && egs.onboarding_status !== "not_configured" && !(await confirm({ title: "Create a new key and CSR?", description: "The current connection stops working until you complete onboarding again with a new OTP.", confirmText: "Continue" }))) return;
    setBusy(action);
    try {
      const r: any = await act({ data: { action, ...extra } });
      if (action === "compliance_checks") toast[r.ok ? "success" : "error"](r.ok ? "All compliance checks passed" : "Some compliance checks failed");
      else if (action === "test") toast[r.ok ? "success" : "error"](r.ok ? "Connection works" : `Connection failed (${r.http})`);
      else toast.success("Done");
    } catch (e) { showActionError(e); } finally { setBusy(null); qc.invalidateQueries({ queryKey: ["zatca-settings"] }); }
  }
  async function saveSeller() {
    const { error } = await (supabase as any).from("zatca_seller_profile").update({ ...seller, updated_at: new Date().toISOString() }).eq("id", 1);
    if (error) return showActionError(error);
    toast.success("Business details saved"); setSeller(null); qc.invalidateQueries({ queryKey: ["zatca-settings"] });
  }
  const B = ({ a, children, extra, disabled }: any) => (
    <Button size="sm" variant="outline" disabled={!!busy || disabled} onClick={() => run(a, extra)}>{busy === a && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}{children}</Button>
  );
  const d = (v?: string | null) => (v ? new Date(v).toLocaleString() : "—");

  return (
    <div className="space-y-4">
      {!hideSeller && <section className="rounded-2xl border p-4">
        <h3 className="mb-2 font-semibold">Business / taxpayer information</h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {SELLER.map(([k, l]) => (
            <label key={k} className="text-xs text-muted-foreground">{l}
              <Input value={s[k] ?? ""} onChange={(e) => setSeller({ ...s, [k]: e.target.value })} />
            </label>
          ))}
        </div>
        {seller && <Button size="sm" className="mt-2" onClick={saveSeller}>Save business details</Button>}
      </section>}

      <section className="rounded-2xl border p-4">
        <h3 className="mb-1 font-semibold">ZATCA connection (EGS unit)</h3>
        <div className="mb-1 text-sm"><b>{STATUS[egs.onboarding_status] ?? egs.onboarding_status}</b></div>
        <div className="mb-3 inline-flex rounded-full bg-primary px-3 py-1 text-xs font-semibold uppercase text-primary-foreground">{egs.environment === "production" ? "Production — live" : egs.environment === "simulation" ? "Simulation (test)" : "Sandbox (test)"}</div>
        {egs.certificate_expires_at && new Date(egs.certificate_expires_at).getTime() - Date.now() < 30 * 86400000 && <div className="mb-2 text-xs text-destructive">The ZATCA certificate expires on {new Date(egs.certificate_expires_at).toLocaleDateString()}. Use Renew to onboard again.</div>}
        <div className="grid grid-cols-2 gap-1 text-xs">
          <span className="text-muted-foreground">Environment</span><span>{egs.environment}</span>
          <span className="text-muted-foreground">EGS unit</span><span>{egs.egs_name} · {egs.branch_name}</span>
          <span className="text-muted-foreground">CSR</span><span>{d(egs.csr_generated_at)}</span>
          <span className="text-muted-foreground">Compliance CSID</span><span>{d(egs.compliance_csid_at)}</span>
          <span className="text-muted-foreground">Production CSID</span><span>{d(egs.production_csid_at)}</span>
          <span className="text-muted-foreground">Certificate expires</span><span>{d(egs.certificate_expires_at)}</span>
          <span className="text-muted-foreground">Last test</span><span>{d(egs.last_test_at)}{egs.last_test_at ? (egs.last_test_ok ? " ✓" : " ✗") : ""}</span>
        </div>
        {egs.last_error && <div className="mt-2 text-xs text-destructive">{egs.last_error}</div>}

        <div className="mt-3 flex flex-wrap gap-2">
          {(["sandbox", "simulation", "production"] as const).map((e) => (
            <Button key={e} size="sm" variant={egs.environment === e ? "default" : "outline"} disabled={!!busy} onClick={() => run("set_env", { env: e })}>{e === "sandbox" ? "Sandbox" : e === "simulation" ? "Simulation" : "Production"}</Button>
          ))}
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <B a="generate_csr">1. Generate CSR</B>
          <Input className="h-9 w-28" inputMode="numeric" maxLength={6} placeholder="OTP" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))} />
          <B a="compliance_csid" extra={{ otp }} disabled={otp.length !== 6}>2. Compliance CSID</B>
          <B a="compliance_checks">3. Compliance checks</B>
          <B a="production_csid">4. Production CSID</B>
          <B a="test">Test connection</B>
          <B a="generate_csr">Renew</B>
          <B a="revoke">Revoke</B>
        </div>
        {Array.isArray(egs.compliance_checks) && (
          <div className="mt-3 space-y-1 text-xs">
            {egs.compliance_checks.map((c: any, i: number) => (
              <div key={i}>{c.type} {c.doc}: <b>{c.http === 200 || c.http === 202 ? "passed" : `failed (${c.http})`}</b>{c.errors?.length ? ` — ${c.errors.map((m: any) => m.message).join("; ")}` : ""}</div>
            ))}
          </div>
        )}
        <p className="mt-3 text-xs text-muted-foreground">Get the OTP from the FATOORA portal (fatoora.zatca.gov.sa → Onboard new solution unit). Renew creates a new key and CSR; you'll then need a new OTP. The private key is kept on the server and is never shown.</p>
      </section>
    </div>
  );
}
