import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, X, ClipboardCheck, Building2, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useUserAccess } from "@/hooks/use-user-access";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/approvals")({
  head: () => ({ meta: [{ title: "Review — Shriah ERP" }, { name: "description", content: "Everything waiting for admin approval." }] }),
  component: ApprovalsPage,
});

const sb = supabase as any;
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Asia/Riyadh", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const ACTION: Record<string, string> = { create: "add", edit: "edit", delete: "delete", reopen: "reopen" };

type Item = {
  key: string; source: "supplier" | "permission"; id: string; title: string; detail: string; who: string; at: string;
  status: string; extra?: string[]; reason?: string; action?: string; changes?: Record<string, { old: any; new: any }>;
};

const FIELD: Record<string, string> = { name: "Name", code: "Short name", phone: "Phone", vat_number: "VAT number", cr_number: "CR number", legal_name: "Legal name", arabic_name: "Arabic name", supplier_type: "Type", vat_status: "VAT status", mobile_number: "Mobile", whatsapp_number: "WhatsApp", full_address: "Address", is_active: "Status", verification_status: "Verification", verification_notes: "Verification notes", contact_person: "Contact person" };
const label = (k: string) => FIELD[k] ?? k.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
// Values the database works out by itself — hidden so the admin only sees what the user really changed.
const DERIVED = new Set(["net_halalas", "vat_halalas", "paid_halalas", "original_due_halalas", "outstanding_due_halalas", "payment_status", "entered_halalas", "status", "verified_by", "verified_at"]);
const show = (k: string, v: any) => k.endsWith("_halalas") && v != null ? "SAR " + (Number(v) / 100).toFixed(2) : k === "is_active" ? (v ? "Active" : "Inactive") : v === null || v === undefined || v === "" ? "empty" : String(v);

/** Old value struck through in red, new value in green. */
function Changes({ changes }: { changes: Record<string, { old: any; new: any }> }) {
  const entries = Object.entries(changes).filter(([k]) => !DERIVED.has(k));
  return (
    <div className="mt-1.5 space-y-1">
      {entries.map(([k, v]) => (
        <div key={k} className="flex flex-wrap items-baseline gap-x-2 text-xs">
          <span className="font-semibold">{label(k)}:</span>
          <span className="text-destructive line-through decoration-2">{show(k, v.old)}</span>
          <span className="text-muted-foreground">→</span>
          <span className="font-semibold text-emerald-600">{show(k, v.new)}</span>
        </div>
      ))}
    </div>
  );
}

function ApprovalsPage() {
  const access = useUserAccess();
  const qc = useQueryClient();
  const [tab, setTab] = useState<"pending" | "history">("pending");
  const [busy, setBusy] = useState<string | null>(null);

  const { data = [], isLoading, isError, error } = useQuery<Item[]>({
    queryKey: ["review", "queue", tab], enabled: access.isAdmin, refetchInterval: 20000,
    queryFn: async () => {
      const pend = tab === "pending";
      const [r, a, p] = await Promise.all([
        (pend ? sb.from("review_requests").select("*").eq("status", "pending").order("created_at", { ascending: false })
              : sb.from("review_requests").select("*").neq("status", "pending").order("decided_at", { ascending: false }).limit(30)),
        (pend ? sb.from("entry_approvals").select("*").eq("status", "pending").order("created_at", { ascending: false })
              : sb.from("entry_approvals").select("*").neq("status", "pending").order("decided_at", { ascending: false }).limit(30)),
        sb.from("profiles").select("id,full_name,username,email"),
      ]);
      if (r.error) throw r.error;
      if (a.error) throw a.error;
      const names = new Map<string, string>(((p.data ?? []) as any[]).map((x) => [x.id, x.full_name || x.username || String(x.email ?? "").split("@")[0] || String(x.id).slice(0, 8)]));
      const refs = ((r.data ?? []) as any[]).filter((x) => x.kind === "supplier").map((x) => x.ref_id);
      const sup = new Map<string, any>();
      if (refs.length) {
        const { data: cs } = await sb.from("purchaser_companies").select("id,name,vat_number,phone,mobile_number,city,supplier_type").in("id", refs);
        for (const c of cs ?? []) sup.set(c.id, c);
      }
      // Name of the entry a permission request is about
      const reqs = ((a.data ?? []) as any[]).filter((x) => x.entry_id);
      const ids = (t: string) => reqs.filter((x) => x.entry_type === t).map((x) => x.entry_id);
      const label = new Map<string, string>();
      const [pp, pr, pe, vd, pd] = await Promise.all([
        ids("price_compare").length ? sb.from("price_compare_products").select("id,name").in("id", ids("price_compare")) : { data: [] },
        ids("price_compare").length ? sb.from("price_compare_records").select("id,supplier_name,market_name,record_date,price_compare_products(name)").in("id", ids("price_compare")) : { data: [] },
        ids("purchase_tax").length ? sb.from("pt_entries").select("id,invoice_no,entry_date,gross_halalas").in("id", ids("purchase_tax")) : { data: [] },
        ids("company_vault").length ? sb.from("vault_documents").select("id,name").in("id", ids("company_vault")) : { data: [] },
        ids("purchase_tax_day").length ? sb.from("pt_daily_ledgers").select("id,business_date,shops(name)").in("id", ids("purchase_tax_day")) : { data: [] },
      ]);
      for (const x of pp.data ?? []) label.set(x.id, `Product ${x.name}`);
      for (const x of pr.data ?? []) label.set(x.id, `Price record ${x.price_compare_products?.name ?? ""} ${[x.supplier_name, x.market_name].filter(Boolean).join(" / ")} ${x.record_date ?? ""}`.trim());
      for (const x of pe.data ?? []) label.set(x.id, `Invoice ${x.invoice_no ?? "—"} · ${x.entry_date}${x.gross_halalas != null ? " · SAR " + (x.gross_halalas / 100).toFixed(2) : ""}`);
      for (const x of vd.data ?? []) label.set(x.id, `Document ${x.name}`);
      for (const x of pd.data ?? []) label.set(x.id, `${(x as any).shops?.name ?? "Shop"} · ${x.business_date}`);
      const out: Item[] = [];
      for (const x of (r.data ?? []) as any[]) {
        const c = sup.get(x.ref_id);
        out.push({
          key: "s" + x.id, source: "supplier", id: x.id, title: x.title, detail: x.detail ?? "", who: names.get(x.requested_by) ?? "—",
          at: pend ? x.created_at : x.decided_at ?? x.created_at, status: x.status,
          reason: x.reason ?? undefined, action: x.action ?? undefined, changes: x.changes ?? undefined,
          extra: c ? [c.vat_number && `VAT ${c.vat_number}`, c.mobile_number || c.phone, c.city, c.supplier_type].filter(Boolean) : [],
        });
      }
      for (const x of (a.data ?? []) as any[]) {
        if (!pend && x.status === "used") x.status = "approved";
        out.push({
          key: "p" + x.id, source: "permission", id: x.id,
          title: x.action === "reopen" ? "Request to reopen a closed day · Purchase Tax" : `Permission to ${ACTION[x.action] ?? x.action}${x.entry_type ? " · " + String(x.entry_type).replace(/_/g, " ") : ""}`,
          detail: [label.get(x.entry_id), x.reason, x.amount != null ? `Amount ${x.amount}` : ""].filter(Boolean).join(" · "),
          who: names.get(x.requested_by) ?? "—", at: pend ? x.created_at : x.decided_at ?? x.created_at, status: x.status,
          reason: x.reason ?? undefined, changes: x.changes ?? undefined, action: x.action ?? undefined,
        });
      }
      return out.sort((m, n) => +new Date(n.at) - +new Date(m.at));
    },
  });

  const refresh = () => {
    for (const k of [["review"], ["pt", "companies"], ["entry-approvals"]]) qc.invalidateQueries({ queryKey: k });
  };
  const decide = async (it: Item, ok: boolean) => {
    setBusy(it.key);
    const { error } = it.source === "supplier"
      ? await sb.rpc("review_decide_supplier", { _req: it.id, _approve: ok, _note: null })
      : await sb.rpc("er_decide_approval", { _id: it.id, _approve: ok, _hours: 24 });
    setBusy(null);
    if (error) return toast.error(String(error.message ?? error));
    toast.success(ok ? "Approved" : "Rejected");
    refresh();
  };

  if (!access.isAdmin) return <div className="p-6 text-sm text-muted-foreground">Only admin can open Review.</div>;

  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4 pb-24">
      <div className="flex items-center gap-2"><ClipboardCheck className="h-6 w-6 text-primary" /><p className="text-xl font-bold text-foreground">Review</p></div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1">
        {(["pending", "history"] as const).map((t) => (
          <button key={t} type="button" onClick={() => setTab(t)} className={cn("h-10 rounded-lg text-sm font-semibold", tab === t ? "bg-card shadow-sm" : "text-muted-foreground")}>{t === "pending" ? "Waiting" : "History"}</button>
        ))}
      </div>
      {isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : isError ? <p className="rounded-2xl border border-destructive/40 bg-card p-4 text-sm text-destructive">Could not load: {String((error as any)?.message ?? error)}</p> : data.length === 0 ? (
        <p className="rounded-2xl border border-border/60 bg-card p-6 text-center text-sm text-muted-foreground">{tab === "pending" ? "Nothing is waiting for review." : "No history yet."}</p>
      ) : (
        <div className="space-y-2">
          {data.map((it) => (
            <div key={it.key} className="space-y-2 rounded-2xl border border-border/60 bg-card p-3">
              <div className="flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">{it.source === "supplier" ? <Building2 className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}</div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{it.title}</p>
                  <p className="text-xs text-muted-foreground">{it.who} · {when(it.at)}</p>
                  {it.detail && <p className="mt-0.5 text-xs text-muted-foreground">{it.detail}</p>}
                  {it.reason && <p className="mt-1 rounded-lg bg-muted px-2 py-1 text-xs"><span className="font-semibold">Reason:</span> {it.reason}</p>}
                  {it.changes && <Changes changes={it.changes} />}
                  {!it.changes && !!it.extra?.length && <p className="mt-0.5 text-xs text-muted-foreground">{it.extra.join(" · ")}</p>}
                </div>
                {tab === "history" && <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", it.status === "approved" ? "bg-emerald-500/10 text-emerald-600" : "bg-destructive/10 text-destructive")}>{it.status === "approved" ? "Approved" : "Rejected"}</span>}
              </div>
              {tab === "pending" && (
                <div className="grid grid-cols-2 gap-2">
                  <Button className="h-11 rounded-xl" disabled={busy === it.key} onClick={() => decide(it, true)}><Check className="mr-1 h-4 w-4" />{it.action === "reopen" ? "Approve & reopen" : "Approve"}</Button>
                  <Button variant="outline" className="h-11 rounded-xl" disabled={busy === it.key} onClick={() => decide(it, false)}><X className="mr-1 h-4 w-4" />{it.action === "edit" || it.action === "delete" ? "Reject & undo" : "Reject"}</Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
