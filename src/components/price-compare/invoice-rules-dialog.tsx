// Price Compare → "Invoice Rules": teach the app each supplier's invoice layout once.
// Flow: pick a company → photo of one of its invoices → AI drafts a plain-English
// instruction sheet (columns, discount/VAT behaviour, final-price formula) → you
// review/edit → save. Every later import of that company's invoice applies the rule.
import React, { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BookOpenText, Camera, Loader2, Save, Sparkles, Trash2, Plus, ScrollText, X, ChevronLeft, Search, Check,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CompanyPickList, companyShort } from "@/components/price-compare/company-pick-list";
import { nativeScan, nativeScannerAvailable } from "@/lib/native-doc-scan";
import { useCompanies } from "@/lib/purchase-tax/suppliers";
import { aiDraftInvoiceRules, aiScanInvoiceItems, type InvoiceItemsResult, type InvoiceRuleDraft } from "@/lib/ai.functions";
import { uploadAttachmentFile } from "@/lib/image-upload";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";
import {
  loadInvoiceRules, saveInvoiceRule, deleteInvoiceRule, type InvoiceImportRule, type InvoiceFingerprint,
  listNameAliases, deleteNameAlias, importAccuracy,
} from "@/lib/price-compare/queries";

type Props = {
  open: boolean;
  onOpenChange: (o: boolean) => void;
};

type Stage = "list" | "teach";

/** Canvas → JPEG data URL, longest side ≤ max (same limits as the memo scanner). */
function canvasToDataUrl(c: HTMLCanvasElement, max = 1400, q = 0.8): string {
  const s = Math.min(1, max / Math.max(c.width, c.height));
  if (s === 1) return c.toDataURL("image/jpeg", q);
  const o = document.createElement("canvas"); o.width = Math.round(c.width * s); o.height = Math.round(c.height * s);
  o.getContext("2d")!.drawImage(c, 0, 0, o.width, o.height);
  return o.toDataURL("image/jpeg", q);
}

export function InvoiceRulesDialog({ open, onOpenChange }: Props) {
  const draft = useServerFn(aiDraftInvoiceRules);
  const scan = useServerFn(aiScanInvoiceItems);
  const qc = useQueryClient();
  const companiesQ = useCompanies(open);
  const companies = (companiesQ.data as any[]) ?? [];

  const rulesQ = useQuery({
    queryKey: ["pc-invoice-rules"],
    enabled: open,
    queryFn: () => loadInvoiceRules(),
  });
  const rules = rulesQ.data;
  const accQ = useQuery({ queryKey: ["pc-import-accuracy"], enabled: open, queryFn: () => importAccuracy(30) });

  const [stage, setStage] = useState<Stage>("list");
  const [busy, setBusy] = useState(false);
  const [teachCompany, setTeachCompany] = useState<string>("");
  const [teachText, setTeachText] = useState("");
  const [teachPhoto, setTeachPhoto] = useState<File | null>(null);
  const [teachPhotoUrl, setTeachPhotoUrl] = useState<string | null>(null);
  const [teachBusy, setTeachBusy] = useState(false);
  const [ruleQ, setRuleQ] = useState("");
  const [coSheet, setCoSheet] = useState(false);
  const [teachFp, setTeachFp] = useState<InvoiceFingerprint | null>(null);
  /** Result of reading the sample with the current rules text. */
  const [test, setTest] = useState<{ text: string; r: InvoiceItemsResult } | null>(null);
  const [testBusy, setTestBusy] = useState(false);

  useEffect(() => {
    if (open) { setStage("list"); setTeachCompany(""); setTeachText(""); setTeachPhoto(null); setTeachPhotoUrl(null); }
  }, [open]);

  const coName = (id: string) => companyShort(companies.find((c: any) => c.id === id) as any) || id;

  function openTeach(companyId?: string) {
    const existing = companyId ? rules?.get(companyId) : undefined;
    setTeachCompany(companyId ?? "");
    setTeachText(existing?.instructions ?? "");
    setTeachFp(existing?.fingerprint ?? null);
    setTeachPhoto(null);
    setTeachPhotoUrl(null);
    setTest(null);
    setStage("teach");
  }

  /** Company changed inside the teach screen: load its saved rule (if any), keep a new photo. */
  function openTeachKeep(id: string) {
    const existing = rules?.get(id);
    setTeachCompany(id);
    if (existing) { setTeachText(existing.instructions); setTeachFp(existing.fingerprint ?? null); }
    setTest(null);
  }

  /** The sample photo: a new one picked now, or the saved sample of this rule. */
  async function sampleFile(): Promise<File | null> {
    if (teachPhoto) return teachPhoto;
    const url = rules?.get(teachCompany)?.sample_url;
    if (!url) return null;
    try {
      const b = await (await fetch(url)).blob();
      return new File([b], "sample.jpg", { type: b.type || "image/jpeg" });
    } catch { return null; }
  }
  async function sampleDataUrl(): Promise<string | null> {
    const f = await sampleFile();
    if (!f) return null;
    return canvasToDataUrl(await fileToCanvas(await toJpegIfHeic(f), 4000));
  }

  /** Read the sample WITH the current rules text — the owner checks the prices before saving. */
  async function runTest() {
    if (!teachCompany) { toast.error("Pick the company first."); return; }
    if (!teachText.trim()) { toast.error("Write or draft the rules first."); return; }
    setTestBusy(true);
    try {
      const image = await sampleDataUrl();
      if (!image) { toast.error("Add a photo of a sample invoice to test with."); return; }
      const c = companies.find((x: any) => x.id === teachCompany) as any;
      const r: InvoiceItemsResult = await scan({ data: { image, companies: [], company: { k: c.id, n: c.name, a: c.arabic_name || undefined, v: c.vat_number || undefined, rule: teachText.trim() } } });
      setTest({ text: teachText.trim(), r });
    } catch (e: any) {
      toast.error(e?.message ?? "Test failed");
    } finally { setTestBusy(false); }
  }

  async function runDraft() {
    if (!teachPhoto) { toast.error("Add a photo of one of this company's invoices first."); return; }
    if (!teachCompany) { toast.error("Pick the company whose invoices look like this."); return; }
    setTeachBusy(true);
    try {
      const jpeg = await toJpegIfHeic(teachPhoto);
      const photo = await fileToCanvas(jpeg, 4000);
      const r: InvoiceRuleDraft = await draft({
        data: { image: canvasToDataUrl(photo), company: coName(teachCompany) },
      });
      setTeachText(r.text || "(no answer)");
      setTeachFp(r.fingerprint);
      setTest(null);
      toast.success(`Draft ready (${r.by}) — read it, fix what's wrong, then save.`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not read the sample invoice");
    } finally { setTeachBusy(false); }
  }

  async function saveTeach() {
    if (!teachText.trim()) { toast.error("The rules text is empty."); return; }
    if (!test || test.text !== teachText.trim()) { toast.error("Press “Test on sample” first and check the prices."); return; }
    setBusy(true);
    try {
      // Keep the sample picture with the rule (attachment bucket, same as import memos).
      let sampleUrl: string | null = rules?.get(teachCompany)?.sample_url ?? null;
      if (teachPhoto) {
        try { sampleUrl = await uploadAttachmentFile(await toJpegIfHeic(teachPhoto)); } catch { /* sample is optional */ }
      }
      // Fingerprint: from the AI draft; columns/VAT from the test read fill any gaps.
      const fp: InvoiceFingerprint = {
        vat_number: teachFp?.vat_number ?? test.r.vat_number ?? null,
        seller_name: teachFp?.seller_name ?? test.r.company_text ?? null,
        columns: teachFp?.columns?.length ? teachFp.columns : (test.r.columns ?? []),
      };
      await saveInvoiceRule(teachCompany, { instructions: teachText.trim(), sample_url: sampleUrl, fingerprint: fp });
      qc.invalidateQueries({ queryKey: ["pc-invoice-rules"] });
      toast.success(`Rules saved for ${coName(teachCompany)}`);
      setStage("list");
    } catch (e: any) {
      toast.error(e?.message ?? "Could not save the rule");
    } finally { setBusy(false); }
  }

  async function removeRule(r: InvoiceImportRule) {
    try {
      await deleteInvoiceRule(r.company_id);
      qc.invalidateQueries({ queryKey: ["pc-invoice-rules"] });
      toast.success(`Rules removed for ${coName(r.company_id)}`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not remove the rule");
    }
  }

  const rulesList = [...(rules?.values() ?? [])];

  const ruledSet = new Set(rules ? [...rules.keys()] : []);
  const teachCo = (companies as any[]).find((c: any) => c.id === teachCompany) ?? null;
  const shownRules = rulesList.filter((r) => !ruleQ.trim() || coName(r.company_id).toLowerCase().includes(ruleQ.trim().toLowerCase()));
  const tested = !!test && test.text === teachText.trim();

  async function pickSample() {
    if (nativeScannerAvailable()) {
      try {
        const pages = await nativeScan(1);
        if (!pages.length) return;
        const blob: Blob = await new Promise((ok) => pages[0].toBlob((b) => ok(b!), "image/jpeg", 0.85));
        const f = new File([blob], `sample-${Date.now()}.jpg`, { type: "image/jpeg" });
        setTeachPhoto(f); setTeachPhotoUrl(URL.createObjectURL(f)); setTest(null);
        return;
      } catch { /* fall back to file picker */ }
    }
    document.getElementById("pc-rules-photo")?.click();
  }

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg h-[92dvh] sm:h-[85dvh] p-0 flex flex-col gap-0 overflow-hidden bg-background" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader className="px-4 pt-4 pb-3 text-left">
            <div className="flex items-center gap-3 pr-8">
              {stage === "teach"
                ? <button type="button" aria-label="Back" onClick={() => setStage("list")} className="h-9 w-9 shrink-0 rounded-xl bg-muted grid place-items-center"><ChevronLeft className="h-5 w-5" /></button>
                : <div className="h-9 w-9 shrink-0 rounded-xl bg-primary/10 text-primary grid place-items-center"><BookOpenText className="h-4.5 w-4.5" /></div>}
              <div className="min-w-0">
                <DialogTitle className="text-lg font-bold tracking-tight leading-tight">
                  {stage === "teach" ? `Teach: ${teachCo ? companyShort(teachCo) : "a company"}` : "Invoice Rules"}
                </DialogTitle>
                <p className="text-[11.5px] text-muted-foreground">{stage === "teach" ? "4 short steps" : "How AI reads each company"}</p>
              </div>
            </div>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 pb-24 space-y-2.5">
            {stage === "list" && (
              <>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input value={ruleQ} onChange={(e) => setRuleQ(e.target.value)} placeholder="Search company" className="h-11 rounded-2xl pl-9 bg-card" />
                </div>
                {rulesQ.isLoading && <div className="flex items-center gap-2 text-xs text-muted-foreground py-3"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading rules…</div>}
                {rulesQ.isError && <div className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">Could not load rules: {(rulesQ.error as any)?.message}</div>}
                {!rulesQ.isLoading && !rulesQ.isError && rulesList.length === 0 && (
                  <div className="rounded-3xl border-2 border-dashed p-8 text-center space-y-2">
                    <ScrollText className="h-7 w-7 mx-auto opacity-40" />
                    <div className="text-sm font-semibold">No rules yet</div>
                    <div className="text-[11px] text-muted-foreground">Teach a company once — its invoices are then read the same way every time.</div>
                  </div>
                )}
                {shownRules.map((r) => {
                  const a = accQ.data?.get(r.company_id);
                  const pct = a && a.total ? Math.round(((a.total - a.fixed) / a.total) * 100) : null;
                  const weak = !!a && a.total >= 10 && pct !== null && pct < 85;
                  const col = weak ? "#ef4444" : "#14b8a6";
                  return (
                    <div key={r.id} className={cn("rounded-3xl border bg-card p-3 space-y-2.5 shadow-sm", weak && "border-destructive/40")}>
                      <div className="flex items-center gap-3">
                        <div className="h-12 w-12 shrink-0 rounded-full grid place-items-center" style={{ background: pct === null ? "var(--muted)" : `conic-gradient(${col} 0 ${pct}%, color-mix(in oklab, ${col} 15%, transparent) 0)` }}>
                          <div className={cn("h-9 w-9 rounded-full bg-card grid place-items-center text-[11px] font-extrabold", weak && "text-destructive")}>{pct === null ? "—" : `${pct}%`}</div>
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-sm font-bold">{coName(r.company_id)}</div>
                          <div className="text-[11px] text-muted-foreground">Updated {new Date(r.updated_at ?? Date.now()).toLocaleDateString("en-GB", { timeZone: "Asia/Riyadh", day: "numeric", month: "short" })}</div>
                        </div>
                        <Button type="button" size="sm" variant="secondary" onClick={() => openTeach(r.company_id)} className="h-9 rounded-xl">Edit</Button>
                        <Button type="button" size="sm" variant="ghost" className="h-9 w-9 text-destructive" aria-label="Remove rule" onClick={() => void removeRule(r)}><Trash2 className="h-4 w-4" /></Button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {r.sample_url && <a href={r.sample_url} target="_blank" rel="noreferrer" className="rounded-full bg-muted px-2.5 py-1 text-[10.5px] font-semibold">📄 Sample</a>}
                        {weak && <span className="rounded-full bg-destructive/10 px-2.5 py-1 text-[10.5px] font-bold text-destructive">Rule needs fixing</span>}
                        <span className="rounded-full bg-muted px-2.5 py-1 text-[10.5px] font-semibold">{a && a.total ? `${a.total} lines · ${a.fixed} fixed (30 d)` : "No imports yet"}</span>
                      </div>
                      <AliasList companyId={r.company_id} />
                    </div>
                  );
                })}
              </>
            )}

            {stage === "teach" && (
              <div className="space-y-2.5">
                <Step n={1} done={!!teachCo} title="Company" right={<button type="button" onClick={() => setCoSheet(true)} className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{teachCo ? "Change" : "Pick"}</button>}>
                  {teachCo
                    ? <div className="text-[11.5px] text-muted-foreground">{companyShort(teachCo)} · {teachCo.legal_name || teachCo.name}{teachCo.vat_number ? ` · VAT ${teachCo.vat_number}` : ""}</div>
                    : <div className="text-[11.5px] text-muted-foreground">Which supplier is this rule for?</div>}
                </Step>

                <Step n={2} done={!!(teachPhoto || rules?.get(teachCompany)?.sample_url)} title="Sample invoice"
                  right={<button type="button" onClick={() => void pickSample()} className="rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">{teachPhoto || rules?.get(teachCompany)?.sample_url ? "Change" : "Scan"}</button>}>
                  {(teachPhotoUrl || rules?.get(teachCompany)?.sample_url)
                    ? <a href={teachPhotoUrl || rules!.get(teachCompany)!.sample_url!} target="_blank" rel="noreferrer" className="flex items-center gap-2.5">
                        <img src={teachPhotoUrl || rules!.get(teachCompany)!.sample_url!} alt="" className="h-14 w-11 rounded-lg object-cover border" />
                        <span className="text-[11.5px] text-muted-foreground">{teachPhoto ? "New sample" : "Saved sample"} · tap to view</span>
                      </a>
                    : <div className="text-[11.5px] text-muted-foreground">Scan one invoice of this company.</div>}
                  <input id="pc-rules-photo" type="file" accept="image/*" className="hidden"
                    onChange={(e) => { const f = e.target.files?.[0] ?? null; setTeachPhoto(f); setTeachPhotoUrl(f ? URL.createObjectURL(f) : null); setTest(null); e.target.value = ""; }} />
                </Step>

                <Step n={3} done={!!teachText.trim()} title="Rules"
                  right={<button type="button" onClick={() => void runDraft()} disabled={teachBusy} className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                    {teachBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}{teachBusy ? "Reading…" : "Draft with AI"}</button>}>
                  <textarea value={teachText} onChange={(e) => setTeachText(e.target.value)} rows={9}
                    placeholder={teachBusy ? "Reading the sample invoice…" : "Press “Draft with AI”, or write the rules yourself (Bengali is fine)."}
                    className="w-full rounded-xl bg-muted/50 p-3 text-[12.5px] leading-relaxed resize-y outline-none focus:ring-2 focus:ring-primary/40" />
                  {teachFp && (teachFp.vat_number || teachFp.columns.length > 0) && (
                    <div className="text-[10.5px] text-muted-foreground">Layout check: {teachFp.vat_number ? `VAT ${teachFp.vat_number} · ` : ""}{teachFp.columns.join(" · ")}</div>
                  )}
                </Step>

                <Step n={4} done={tested} title="Test on sample"
                  right={tested
                    ? <span className={cn("rounded-full px-2.5 py-1 text-[10.5px] font-bold", test!.r.totals_match === false ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>{test!.r.totals_match === false ? "✗ doesn't add up" : "✓ adds up"}</span>
                    : <span className="rounded-full bg-muted px-2.5 py-1 text-[10.5px] font-semibold text-muted-foreground">{test ? "rules changed" : "not tested"}</span>}>
                  {test ? (
                    <div className={cn("divide-y rounded-xl border", !tested && "opacity-60")}>
                      {test.r.items.slice(0, 6).map((it, i) => (
                        <div key={i} className="flex items-center gap-2 px-2.5 py-1.5 text-[11.5px]">
                          <span className="flex-1 truncate">{it.name}</span>
                          <span className="text-muted-foreground">×{it.qty ?? "?"}</span>
                          <b className="tabular-nums">{it.unit_price != null ? it.unit_price.toFixed(2) : "—"}</b>
                        </div>
                      ))}
                      {test.r.items.length > 6 && <div className="px-2.5 py-1.5 text-[10.5px] text-muted-foreground">+{test.r.items.length - 6} more lines</div>}
                    </div>
                  ) : <div className="text-[11.5px] text-muted-foreground">AI reads the sample with these rules — check the prices against the paper.</div>}
                </Step>
              </div>
            )}
          </div>

          {/* Bottom actions */}
          <div className="absolute inset-x-0 bottom-0 border-t bg-background/95 backdrop-blur p-3 flex gap-2">
            {stage === "list" ? (
              <Button className="h-12 w-full rounded-2xl gap-2 font-bold shadow-lg shadow-primary/25" onClick={() => openTeach("")}><Plus className="h-4 w-4" /> Teach a company</Button>
            ) : (
              <>
                <Button variant="secondary" className="h-12 flex-1 rounded-2xl gap-2 font-bold" onClick={() => void runTest()} disabled={testBusy || teachBusy || !teachText.trim()}>
                  {testBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{testBusy ? "Testing…" : tested ? "Test again" : "Test on sample"}
                </Button>
                <Button className="h-12 flex-1 rounded-2xl gap-2 font-bold" onClick={() => void saveTeach()} disabled={busy || teachBusy || !tested}>
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save rules
                </Button>
              </>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={coSheet} onOpenChange={setCoSheet}>
        <DialogContent className="max-w-md p-4 pt-8 gap-3" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogTitle className="text-base font-bold">Which company?</DialogTitle>
          <CompanyPickList companies={companies as any[]} value={teachCompany} ruled={ruledSet}
            onChange={(id) => { openTeachKeep(id); setCoSheet(false); }} />
        </DialogContent>
      </Dialog>
    </>
  );
}

/** One numbered step card in the teach screen (kept outside the dialog so inputs keep focus). */
function Step({ n, done, title, right, children }: { n: number; done: boolean; title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
  <div className="flex gap-2.5">
    <div className={cn("mt-1 h-6 w-6 shrink-0 rounded-full grid place-items-center text-[11px] font-extrabold", done ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")}>
      {done ? <Check className="h-3.5 w-3.5" /> : n}
    </div>
    <div className="min-w-0 flex-1 rounded-2xl border bg-card p-3 space-y-2">
      <div className="flex items-center gap-2"><div className="text-[13px] font-bold">{title}</div><div className="ml-auto">{right}</div></div>
      {children}
    </div>
  </div>
  );
}

/** Remembered "invoice name → product" links of one company; wrong ones can be removed. */
function AliasList({ companyId }: { companyId: string }) {
  const [openList, setOpenList] = useState(false);
  const q = useQuery({ queryKey: ["pc-aliases", companyId], enabled: openList, queryFn: () => listNameAliases(companyId) });
  return (
    <div>
      <button type="button" className="text-[11px] font-semibold text-primary underline underline-offset-2" onClick={() => setOpenList((v) => !v)}>
        {openList ? "Hide name links" : "Name links (invoice name → product)"}
      </button>
      {openList && (
        <div className="mt-1.5 rounded-lg border divide-y bg-background">
          {q.isLoading && <div className="p-2 text-[11px] text-muted-foreground">Loading…</div>}
          {!q.isLoading && !q.data?.length && <div className="p-2 text-[11px] text-muted-foreground">No links yet — they are saved when you use “link to existing” during an import.</div>}
          {q.data?.map((a) => (
            <div key={a.id} className="flex items-center gap-2 px-2 py-1.5 text-[11px]">
              <span className="min-w-0 flex-1 truncate">{a.invoice_name.toUpperCase()} <span className="text-muted-foreground">→</span> <b>{a.product_name ?? "?"}</b></span>
              <button type="button" aria-label="Remove link" className="shrink-0 text-destructive"
                onClick={async () => { try { await deleteNameAlias(a.id); q.refetch(); toast.success("Link removed"); } catch (e: any) { toast.error(e?.message ?? "Could not remove"); } }}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
