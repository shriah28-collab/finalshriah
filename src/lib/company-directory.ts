// One list of companies (Purchase Tax Management → Companies) for every company picker in the app.
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type DirCompany = { id: string; code: string | null; name: string; arabic_name: string | null; is_active: boolean; legal_name?: string | null; vat_number?: string | null };

export const COMPANY_DIR_KEY = ["company-directory"] as const;

export async function loadCompanyDirectory(): Promise<DirCompany[]> {
  const { data, error } = await (supabase as any).rpc("company_directory", { _q: null, _field: null });
  if (error) throw new Error(error.message);
  return (data ?? []) as DirCompany[];
}

export async function searchCompanies(q: string, field?: "code" | "name" | "arabic_name"): Promise<DirCompany[]> {
  const { data, error } = await (supabase as any).rpc("company_directory", { _q: q.replace(/[%_]/g, ""), _field: field ?? null });
  if (error) throw new Error(error.message);
  return (data ?? []) as DirCompany[];
}

export function useCompanyDirectory(enabled = true) {
  return useQuery({ queryKey: COMPANY_DIR_KEY, queryFn: loadCompanyDirectory, enabled, staleTime: 60_000 });
}

const norm = (s?: string | null) => (s ?? "").trim().toLowerCase();

/** Finds the company a free-text name belongs to (matches English name, short name or Arabic name). */
export function findCompany(list: DirCompany[] | undefined, name?: string | null): DirCompany | undefined {
  const n = norm(name);
  if (!n || !list) return undefined;
  return list.find((c) => norm(c.name) === n || norm(c.code) === n || norm(c.arabic_name) === n);
}

/** Short Name on top, English full name below. Falls back to the text itself. */
export function companyLines(c: DirCompany | undefined, fallback?: string | null): { top: string; sub: string } {
  if (!c) return { top: fallback?.trim() || "—", sub: "" };
  const top = c.code?.trim() || c.name;
  return { top, sub: top === c.name ? "" : c.name };
}

/** One search rule for every company picker: Short Name, English name, legal English name, Arabic name or VAT number. */
export function companyMatches(
  c: { code?: string | null; name?: string | null; legal_name?: string | null; arabic_name?: string | null; vat_number?: string | null },
  q: string,
): boolean {
  const n = q.trim().toLowerCase();
  if (!n) return true;
  const ns = n.replace(/\s+/g, "");
  return [c.code, c.name, c.legal_name, c.arabic_name].some((x) => (x ?? "").toLowerCase().includes(n))
    || (!!ns && (c.vat_number ?? "").replace(/\s+/g, "").includes(ns));
}
