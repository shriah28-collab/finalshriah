import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { networkKey } from "@/lib/client-network";

export const erpPasswordLogin = createServerFn({ method: "POST" })
  .inputValidator((input) =>
    z.object({
      identifier: z.string().trim().min(1).max(255),
      password: z.string().min(1).max(128),
    }).parse(input),
  )
  .handler(async ({ data }) => {
    // 3 wrong passwords lock that account for 5 minutes on the network they came from, so others can't lock it out.
    const ip = networkKey(getRequest()?.headers.get("cf-connecting-ip"));
    const { data: lockedUntil, error: gateError } = await (supabaseAdmin as any).rpc("erp_login_gate", { _identifier: data.identifier, _ip: ip });
    if (gateError) throw new Error("Could not verify login");
    if (lockedUntil) return { ok: false as const, reason: "locked" as const, until: String(lockedUntil) };

    const { data: matches, error } = await (supabaseAdmin as any).rpc("verify_erp_login", {
      _identifier: data.identifier,
      _password: data.password,
    });

    if (error) throw new Error("Could not verify login");

    const match = Array.isArray(matches) ? matches[0] : null;
    if (!match?.email) {
      const { data: fail } = await (supabaseAdmin as any).rpc("erp_login_fail_ip", { _identifier: data.identifier, _ip: ip });
      if (fail?.locked_until) return { ok: false as const, reason: "locked" as const, until: String(fail.locked_until) };
      return { ok: false as const, triesLeft: typeof fail?.tries_left === "number" ? (fail.tries_left as number) : undefined };
    }

    // Inactive employees are archived: correct credentials still may not sign in.
    const { data: prof } = await (supabaseAdmin as any).from("profiles").select("id,is_disabled").ilike("email", match.email).maybeSingle();
    if (prof?.is_disabled) return { ok: false as const, reason: "inactive" as const };
    if (prof?.id) {
      const { data: emp } = await (supabaseAdmin as any).from("employees").select("status").eq("user_id", prof.id).maybeSingle();
      if (emp?.status === "inactive") return { ok: false as const, reason: "inactive" as const };
    }

    if (prof?.id) await (supabaseAdmin as any).rpc("erp_login_ok", { _user_id: prof.id, _ip: ip });

    const { data: link, error: linkError } = await supabaseAdmin.auth.admin.generateLink({
      type: "magiclink",
      email: match.email,
    });
    if (linkError) throw new Error("Could not start session");

    const properties = (link as any)?.properties ?? {};
    return {
      ok: true as const,
      email: match.email as string,
      token_hash: properties.hashed_token as string | undefined,
      otp: properties.email_otp as string | undefined,
    };
  });