// ZATCA server functions: finalize (hash chain + sign + clear/report) and EGS onboarding.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

async function admin() {
  return (await import("@/integrations/supabase/client.server")).supabaseAdmin as any;
}
async function assertAdmin(sb: any, userId: string) {
  for (const role of ["admin", "super_admin"]) {
    const { data } = await sb.rpc("has_role", { _user_id: userId, _role: role });
    if (data) return;
  }
  throw new Error("Only admins can manage the ZATCA connection.");
}
async function logEvent(db: any, invoice_id: string | null, event: string, status: string | null, detail: any, userId: string) {
  await db.from("zatca_events").insert({ invoice_id, event, status, detail, created_by: userId });
}

async function processOne(db: any, row: any, userId: string) {
  const srv = await import("./zatca.server");
  const [{ data: prev }, { data: egs }, { data: sec }] = await Promise.all([
    db.from("zatca_invoices").select("invoice_hash").lt("icv", row.icv).order("icv", { ascending: false }).limit(1).maybeSingle(),
    db.from("zatca_egs").select("*").eq("id", 1).maybeSingle(),
    db.from("zatca_egs_secrets").select("*").eq("id", 1).maybeSingle(),
  ]);
  let originalNumber: string | undefined;
  if (row.original_invoice_id) {
    const { data: o } = await db.from("zatca_invoices").select("invoice_number").eq("id", row.original_invoice_id).maybeSingle();
    originalNumber = o?.invoice_number;
  }
  const { data: st } = await db.from("invoice_settings").select("auto_submit").eq("id", 1).maybeSingle();
  const production = !!sec?.production_token;
  const token = production ? sec.production_token : null;
  const secret = production ? sec.production_secret : null;
  const certB64 = token ? srv.certFromToken(token) : null;

  if (!row.invoice_hash) {
    const p = srv.prepareDocument({ record: row, previousHash: prev?.invoice_hash ?? null, originalNumber, certB64, privHex: sec?.private_key_hex });
    const status = p.errors.length ? "failed" : production ? (row.invoice_type === "standard" ? "pending_clearance" : "pending_reporting") : "integration_not_configured";
    await db.from("zatca_invoices").update({
      invoice_hash: p.invoiceHash, previous_hash: p.pih, qr_tlv: p.qr, signed_xml: p.xml,
      zatca_status: status, validation: { errors: p.errors, signed: p.signed }, environment: egs?.environment,
    }).eq("id", row.id);
    await logEvent(db, row.id, "generated", status, { signed: p.signed, errors: p.errors }, userId);
    row = { ...row, invoice_hash: p.invoiceHash, signed_xml: p.xml, zatca_status: status };
  }
  if (!production || (!st?.auto_submit && !(row as any).__manual) || !["pending_clearance", "pending_reporting", "failed"].includes(row.zatca_status) || (row.validation?.errors?.length ?? 0) > 0) return row.zatca_status;

  const standard = row.invoice_type === "standard";
  const res = await srv.zatcaCall(egs.environment, standard ? "/invoices/clearance/single" : "/invoices/reporting/single",
    { invoiceHash: row.invoice_hash, uuid: row.uuid, invoice: srv.xmlB64(row.signed_xml) },
    { token: token!, secret: secret! }, { "Clearance-Status": standard ? "1" : "0" });
  const v = res.json?.validationResults;
  let status: string;
  if (res.status === 200) status = standard ? "cleared" : "reported";
  else if (res.status === 202) status = "warning";
  else if (res.status === 400) status = "rejected";
  else status = "failed";
  const upd: any = { zatca_status: status, zatca_response: res.json, submitted_at: new Date().toISOString() };
  if (standard && res.json?.clearedInvoice) upd.signed_xml = new TextDecoder().decode(Uint8Array.from(atob(res.json.clearedInvoice), (c) => c.charCodeAt(0)));
  await db.from("zatca_invoices").update(upd).eq("id", row.id);
  await logEvent(db, row.id, standard ? "clearance" : "reporting", status, { http: res.status, validation: v }, userId);
  return status;
}

export const finalizeZatcaDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid(), manual: z.boolean().optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { data: mine } = await context.supabase.from("zatca_invoices" as any).select("id,icv").eq("id", data.id).maybeSingle();
    if (!mine) throw new Error("Document not found");
    const db = await admin();
    // Keep the hash chain in ICV order: finish any earlier document first.
    const { data: pending } = await db.from("zatca_invoices").select("*").is("invoice_hash", null).lte("icv", (mine as any).icv).order("icv");
    for (const r of pending ?? []) await processOne(db, r, context.userId);
    const { data: row } = await db.from("zatca_invoices").select("*").eq("id", data.id).single();
    const status = await processOne(db, { ...row, __manual: data.manual === true }, context.userId);
    return { status };
  });

const egsInput = z.object({
  action: z.enum(["set_env", "generate_csr", "compliance_csid", "compliance_checks", "production_csid", "test", "revoke"]),
  env: z.enum(["sandbox", "simulation", "production"]).optional(),
  otp: z.string().regex(/^\d{6}$/).optional(),
  egs_name: z.string().max(60).optional(),
  branch_name: z.string().max(60).optional(),
});

export const zatcaEgsAction = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => egsInput.parse(d))
  .handler(async ({ data, context }) => {
    await assertAdmin(context.supabase, context.userId);
    const db = await admin();
    const srv = await import("./zatca.server");
    const { data: egs } = await db.from("zatca_egs").select("*").eq("id", 1).single();
    const { data: sec } = await db.from("zatca_egs_secrets").select("*").eq("id", 1).maybeSingle();
    const { data: seller } = await db.from("zatca_seller_profile").select("*").eq("id", 1).single();
    const now = new Date().toISOString();
    const setEgs = (v: any) => db.from("zatca_egs").update({ ...v, updated_at: now }).eq("id", 1);
    const fail = async (msg: string, extra: any = {}) => { await setEgs({ last_error: msg, ...extra }); await logEvent(db, null, `egs_${data.action}`, "failed", { msg }, context.userId); throw new Error(msg); };

    switch (data.action) {
      case "set_env": {
        if (sec?.compliance_token || sec?.production_token) return fail("Revoke the current connection before switching environment.");
        await setEgs({ environment: data.env, egs_name: data.egs_name ?? egs.egs_name, branch_name: data.branch_name ?? egs.branch_name, last_error: null });
        break;
      }
      case "generate_csr": {
        const addr = [seller.building_no, seller.street, seller.district, seller.city].filter(Boolean).join(" ");
        if (!seller.vat_number || !addr) return fail("Fill in your business VAT number and address first.");
        const kp = srv.newKeyPair();
        const csr = srv.buildCsr({ privHex: kp.privHex, spki: kp.spki, env: egs.environment, egsName: egs.egs_name, serial: egs.egs_serial, vat: seller.vat_number, org: seller.legal_name, branch: egs.branch_name, address: addr, industry: egs.industry, types: egs.invoice_types });
        await db.from("zatca_egs_secrets").upsert({ id: 1, private_key_hex: kp.privHex, csr_b64: csr, compliance_token: null, compliance_secret: null, compliance_request_id: null, production_token: null, production_secret: null, updated_at: now });
        await setEgs({ onboarding_status: "csr_generated", csr_generated_at: now, compliance_csid_at: null, production_csid_at: null, compliance_checks: null, last_error: null });
        break;
      }
      case "compliance_csid": {
        if (!sec?.csr_b64) return fail("Generate the CSR first.");
        if (!data.otp) return fail("Enter the 6-digit OTP from the FATOORA portal.");
        const r = await srv.zatcaCall(egs.environment, "/compliance", { csr: sec.csr_b64 }, undefined, { OTP: data.otp });
        if (!r.ok) return fail(`ZATCA refused the request (${r.status}): ${JSON.stringify(r.json?.errors ?? r.json).slice(0, 300)}`);
        await db.from("zatca_egs_secrets").update({ compliance_token: r.json.binarySecurityToken, compliance_secret: r.json.secret, compliance_request_id: String(r.json.requestID), updated_at: now }).eq("id", 1);
        await setEgs({ onboarding_status: "compliance_csid", compliance_csid_at: now, last_error: null });
        break;
      }
      case "compliance_checks": {
        if (!sec?.compliance_token) return fail("Request the Compliance CSID first.");
        const cert = srv.certFromToken(sec.compliance_token);
        const buyer = { name: "Compliance Test Buyer", vat_number: "300000000000003", street: "Test Street", building_no: "1234", district: "Test District", city: "Riyadh", postal_code: "12345", country: "SA" };
        const line = { no: 1, name: "Test item", unit: "PCE", qty: 1, free_qty: 0, unit_price_excl: 10000, net: 10000, vat_category: "S", vat_rate: 15, vat: 1500, total: 11500 };
        const totals = { line_net: 10000, discount: 0, taxable: 10000, vat: 1500, total: 11500, paid: 11500, due: 0 };
        const results: any[] = []; let pih: string | null = null; let icv = 1;
        for (const type of ["standard", "simplified"] as const) for (const doc of ["invoice", "credit", "debit"] as const) {
          const rec: any = { uuid: crypto.randomUUID(), icv: icv++, invoice_number: `TEST-${type}-${doc}`, invoice_type: type, doc_type: doc, issued_at: now, supply_date: now.slice(0, 10), payment_means: "cash", seller, buyer, lines: [line], totals, note_reason: doc === "invoice" ? null : "Compliance test" };
          const p = srv.prepareDocument({ record: rec, previousHash: pih, originalNumber: doc === "invoice" ? undefined : "TEST-1", certB64: cert, privHex: sec.private_key_hex });
          pih = p.invoiceHash;
          const r = await srv.zatcaCall(egs.environment, "/compliance/invoices", { invoiceHash: p.invoiceHash, uuid: rec.uuid, invoice: srv.xmlB64(p.xml) }, { token: sec.compliance_token, secret: sec.compliance_secret });
          results.push({ type, doc, http: r.status, status: r.json?.validationResults?.status ?? null, errors: r.json?.validationResults?.errorMessages ?? [] });
        }
        const ok = results.every((x) => x.http === 200 || x.http === 202);
        await setEgs({ compliance_checks: results, onboarding_status: ok ? "compliance_passed" : "compliance_failed", last_error: ok ? null : "Some compliance checks failed" });
        await logEvent(db, null, "egs_compliance_checks", ok ? "passed" : "failed", results, context.userId);
        return { ok, results };
      }
      case "production_csid": {
        if (egs.onboarding_status !== "compliance_passed") return fail("All compliance checks must pass first.");
        const r = await srv.zatcaCall(egs.environment, "/production/csids", { compliance_request_id: sec.compliance_request_id }, { token: sec.compliance_token, secret: sec.compliance_secret });
        if (!r.ok) return fail(`ZATCA refused the request (${r.status}): ${JSON.stringify(r.json?.errors ?? r.json).slice(0, 300)}`);
        await db.from("zatca_egs_secrets").update({ production_token: r.json.binarySecurityToken, production_secret: r.json.secret, updated_at: now }).eq("id", 1);
        let expires: string | null = null;
        try { const { readCert } = await import("./asn1"); const c = readCert(Uint8Array.from(atob(srv.certFromToken(r.json.binarySecurityToken)), (ch) => ch.charCodeAt(0))); expires = c.notAfter; } catch {}
        await setEgs({ onboarding_status: "active", production_csid_at: now, certificate_expires_at: expires ? toIso(expires) : null, last_error: null });
        break;
      }
      case "test": {
        if (!sec?.production_token && !sec?.compliance_token) return fail("Not connected yet.");
        const r = await srv.zatcaCall(egs.environment, "/compliance/invoices", { invoiceHash: "", uuid: crypto.randomUUID(), invoice: "" }, { token: sec.production_token ?? sec.compliance_token, secret: sec.production_secret ?? sec.compliance_secret });
        const ok = r.status !== 401 && r.status < 500;
        await setEgs({ last_test_at: now, last_test_ok: ok, last_error: ok ? null : `Connection test failed (${r.status})` });
        return { ok, http: r.status };
      }
      case "revoke": {
        await db.from("zatca_egs_secrets").update({ private_key_hex: null, csr_b64: null, compliance_token: null, compliance_secret: null, compliance_request_id: null, production_token: null, production_secret: null, updated_at: now }).eq("id", 1);
        await setEgs({ onboarding_status: "not_configured", csr_generated_at: null, compliance_csid_at: null, production_csid_at: null, compliance_checks: null, certificate_expires_at: null, last_error: null });
        break;
      }
    }
    await logEvent(db, null, `egs_${data.action}`, "ok", { env: data.env ?? egs.environment }, context.userId);
    return { ok: true };
  });

function toIso(t: string) {
  // UTCTime YYMMDDHHMMSSZ or GeneralizedTime YYYYMMDDHHMMSSZ
  const s = t.length === 13 ? (Number(t.slice(0, 2)) < 50 ? "20" : "19") + t : t;
  return `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6, 8)}T${s.slice(8, 10)}:${s.slice(10, 12)}:${s.slice(12, 14)}Z`;
}
