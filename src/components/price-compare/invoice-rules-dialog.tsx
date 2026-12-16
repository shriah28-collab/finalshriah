// Price Compare → "Invoice Rules": teach the app each supplier's invoice layout once.
// Flow: pick a company → photo of one of its invoices → AI drafts a plain-English
// instruction sheet (columns, discount/VAT behaviour, final-price formula) → you
// review/edit → save. Every later import of that company's invoice applies the rule.
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  BookOpenText, Camera, Loader2, Save, Sparkles, Trash2, Plus, ScrollText, X,
} from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CompanyPickList, companyShort } from "@/components/price-compare/company-pick-list";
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

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-lg h-[85dvh] p-0 flex flex-col gap-0 overflow-hidden" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader className="px-5 py-4 border-b bg-gradient-to-b from-muted/40 to-transparent">
            <DialogTitle className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <BookOpenText className="h-4.5 w-4.5 text-primary" /> Invoice Rules
            </DialogTitle>
            <p className="text-xs text-muted-foreground mt-0.5">
              Teach each supplier's invoice layout once — later imports of that company follow its rules instead of guessing.
            </p>
          </DialogHeader>

          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 bg-muted/20">
            {stage === "list" && (
              <>
                <div className="space-y-2">
                  {rulesQ.isLoading && (
                    <div className="flex items-center gap-2 text-xs text-muted-foreground py-3">
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading rules…
                    </div>
                  )}
                  {rulesQ.isError && (
                    <div className="rounded-xl bg-destructive/10 p-3 text-xs text-destructive">Could not load rules: {(rulesQ.error as any)?.message}</div>
                  )}
                  {!rulesQ.isLoading && !rulesQ.isError && rulesList.length === 0 && (
                    <div className="rounded-2xl border-2 border-dashed p-6 text-center space-y-2">
                      <ScrollText className="h-6 w-6 mx-auto opacity-40" />
                      <div className="text-sm font-semibold">No rules yet</div>
                      <div className="text-[11px] text-muted-foreground">
                        Teach one: add a photo of a supplier's invoice and confirm how its numbers work.
                      </div>
                    </div>
                  )}
                  {rulesList.map((r) => (
                    <div key={r.id} className="rounded-2xl border bg-card p-3 space-y-2">
                      <div className="flex items-center gap-2">
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-bold truncate">{coName(r.company_id)}</div>
                          {r.sample_url && (
                            <a href={r.sample_url} target="_blank" rel="noreferrer" className="text-[11px] text-muted-foreground underline">
                              sample invoice picture
                            </a>
                          )}
                        </div>
                        {r.sample_url && (
                          <a href={r.sample_url} target="_blank" rel="noreferrer" aria-label="Open sample">
                            <img src={r.sample_url} alt="" className="h-10 w-10 rounded-lg object-cover border" />
                          </a>
                        )}
                        <Button type="button" size="sm" variant="outline" onClick={() => openTeach(r.company_id)} className="h-8 rounded-lg">
                          Edit
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="h-8 w-8 text-destructive" aria-label="Remove rule" onClick={() => void removeRule(r)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="max-h-24 overflow-y-auto rounded-lg bg-muted/60 p-2 text-[11px] leading-relaxed whitespace-pre-wrap">{r.instructions}</div>
                      {(() => {
                        const a = accQ.data?.get(r.company_id);
                        if (!a || !a.total) return <div className="text-[11px] text-muted-foreground">No imports in the last 30 days</div>;
                        const pct = Math.round(((a.total - a.fixed) / a.total) * 100);
                        const weak = a.total >= 10 && pct < 85;
                        return (
                          <div className={cn("rounded-lg px-2 py-1 text-[11px] font-semibold", weak ? "bg-destructive/10 text-destructive" : "bg-emerald-500/10 text-emerald-700 dark:text-emerald-400")}>
                            Accuracy {pct}% · {a.fixed} of {a.total} lines fixed by hand (30 days){weak ? " — rule needs fixing" : ""}
                          </div>
                        );
                      })()}
                      <AliasList companyId={r.company_id} />
                    </div>
                  ))}
                </div>

                <Button type="button" variant="outline" className="w-full h-11 rounded-xl gap-2"
                  onClick={() => openTeach("")}>
                  <Plus className="h-4 w-4" /> Teach a new company
                </Button>
              </>
            )}

            {stage === "teach" && (
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="ghost" onClick={() => setStage("list")} className="h-8 rounded-lg gap-1">
                    <X className="h-3.5 w-3.5" /> Back
                  </Button>
                  <span className="text-xs text-muted-foreground">Teach rules</span>
                </div>

                {/* Which company */}
                <div>
                  <Label className="text-[11px]">Supplier company</Label>
                  <div className="mt-1"><CompanyPickList companies={companies as any[]} value={teachCompany} onChange={setTeachCompany}
                    ruled={new Set(rules ? [...rules.keys()] : [])} /></div>
                </div>

                {/* Sample photo */}
                <div>
                  <Label className="text-[11px]">A photo of one of its invoices</Label>
                  <div className="mt-1 flex items-center gap-2">
                    {teachPhoto && teachPhotoUrl ? (
                      <>
                        <img src={teachPhotoUrl} alt="" className="h-14 w-14 rounded-lg object-cover border" />
                        <div className="flex-1 text-[11px] text-muted-foreground truncate">{teachPhoto.name}</div>
                        <Button type="button" size="sm" variant="ghost" className="h-8 rounded-lg" onClick={() => { setTeachPhoto(null); setTeachPhotoUrl(null); }}>Remove</Button>
                      </>
                    ) : (
                      <Button type="button" size="sm" variant="outline" className="h-9 rounded-lg gap-1.5" onClick={() => document.getElementById("pc-rules-photo")?.click()}>
                        <Camera className="h-3.5 w-3.5" /> Add photo
                      </Button>
                    )}
                    <input id="pc-rules-photo" type="file" accept="image/*" className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0] ?? null;
                        setTeachPhoto(f);
                        setTeachPhotoUrl(f ? URL.createObjectURL(f) : null);
                        e.target.value = "";
                      }} />
                  </div>
                </div>

                <Button type="button" className="w-full h-11 rounded-xl gap-2" onClick={() => void runDraft()} disabled={teachBusy}>
                  {teachBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                  {teachBusy ? "Reading the sample…" : "Draft rules with AI"}
                </Button>

                <div>
                  <Label className="text-[11px]">The rules (Bengali — edit freely; this exact text is used for every later scan)</Label>
                  <textarea
                    value={teachText}
                    onChange={(e) => setTeachText(e.target.value)}
                    rows={12}
                    placeholder={teachBusy ? "Reading the sample invoice…" : "Press “Draft rules with AI”, or write the rules yourself."}
                    className="mt-1 w-full rounded-xl border bg-card p-3 text-xs leading-relaxed resize-y"
                  />
                </div>

                {teachFp && (teachFp.vat_number || teachFp.columns.length > 0) && (
                  <div className="rounded-xl border bg-card p-2.5 text-[11px] text-muted-foreground space-y-0.5">
                    <div className="font-semibold text-foreground">Layout check (saved with the rules)</div>
                    {teachFp.vat_number && <div>VAT: <b className="text-foreground">{teachFp.vat_number}</b></div>}
                    {teachFp.columns.length > 0 && <div>Columns: {teachFp.columns.join(" · ")}</div>}
                  </div>
                )}

                <Button type="button" variant="outline" className="w-full h-11 rounded-xl gap-2" onClick={() => void runTest()} disabled={testBusy || teachBusy || !teachText.trim()}>
                  {testBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ScrollText className="h-4 w-4" />}
                  {testBusy ? "Testing…" : "Test on sample"}
                </Button>

                {test && (
                  <div className={cn("rounded-xl border p-2.5 space-y-1.5", test.text === teachText.trim() ? "bg-card" : "bg-muted/40 opacity-70")}>
                    <div className="text-[11px] font-semibold">
                      Check these prices against the paper{test.text !== teachText.trim() && " — rules changed, test again"}
                    </div>
                    <div className={cn("text-[11px] font-semibold", test.r.totals_match === false ? "text-destructive" : "text-emerald-600")}>
                      {test.r.totals_match === false ? "✗ lines don't add up to the invoice total" : test.r.total_after_tax != null ? `✓ lines match the total SAR ${test.r.total_after_tax.toFixed(2)}` : "total not printed — check by hand"}
                    </div>
                    <div className="divide-y rounded-lg border bg-background">
                      {test.r.items.slice(0, 6).map((it, i) => (
                        <div key={i} className="flex items-center gap-2 px-2 py-1.5 text-[11px]">
                          <span className="flex-1 truncate">{it.name}</span>
                          <span className="text-muted-foreground">×{it.qty ?? "?"}</span>
                          <b className="tabular-nums">{it.unit_price != null ? it.unit_price.toFixed(2) : "—"}</b>
                        </div>
                      ))}
                    </div>
                    {test.r.items.length > 6 && <div className="text-[10.5px] text-muted-foreground">+{test.r.items.length - 6} more lines</div>}
                  </div>
                )}

                <div className="flex gap-2 pt-1">
                  <Button variant="outline" className="flex-1 h-11 rounded-xl" onClick={() => setStage("list")} disabled={busy}>Cancel</Button>
                  <Button className="flex-1 h-11 rounded-xl gap-2" onClick={() => void saveTeach()} disabled={busy || teachBusy || !test || test.text !== teachText.trim()}>
                    {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Save rules
                  </Button>
                </div>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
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
