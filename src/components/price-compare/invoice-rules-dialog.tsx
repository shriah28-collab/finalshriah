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
import { useCompanies } from "@/lib/purchase-tax/suppliers";
import { aiDraftInvoiceRules } from "@/lib/ai.functions";
import { uploadAttachmentFile } from "@/lib/image-upload";
import { fileToCanvas, toJpegIfHeic } from "@/lib/scan-proto/engine";
import {
  loadInvoiceRules, saveInvoiceRule, deleteInvoiceRule, type InvoiceImportRule,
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
  const qc = useQueryClient();
  const companiesQ = useCompanies(open);
  const companies = (companiesQ.data as any[]) ?? [];

  const rulesQ = useQuery({
    queryKey: ["pc-invoice-rules"],
    enabled: open,
    queryFn: () => loadInvoiceRules(),
  });
  const rules = rulesQ.data;

  const [stage, setStage] = useState<Stage>("list");
  const [busy, setBusy] = useState(false);
  const [teachCompany, setTeachCompany] = useState<string>("");
  const [teachText, setTeachText] = useState("");
  const [teachPhoto, setTeachPhoto] = useState<File | null>(null);
  const [teachPhotoUrl, setTeachPhotoUrl] = useState<string | null>(null);
  const [teachBusy, setTeachBusy] = useState(false);

  useEffect(() => {
    if (open) { setStage("list"); setTeachCompany(""); setTeachText(""); setTeachPhoto(null); setTeachPhotoUrl(null); }
  }, [open]);

  const coName = (id: string) => (companies.find((c: any) => c.id === id) as any)?.name ?? id;

  function openTeach(companyId?: string) {
    setTeachCompany(companyId ?? "");
    setTeachText("");
    setTeachPhoto(null);
    setStage("teach");
  }

  async function runDraft() {
    if (!teachPhoto) { toast.error("Add a photo of one of this company's invoices first."); return; }
    if (!teachCompany) { toast.error("Pick the company whose invoices look like this."); return; }
    setTeachBusy(true);
    try {
      const jpeg = await toJpegIfHeic(teachPhoto);
      const photo = await fileToCanvas(jpeg, 4000);
      const r: { text: string; by: "claude" | "free" } = await draft({
        data: { image: canvasToDataUrl(photo), company: coName(teachCompany) },
      });
      setTeachText(r.text || "(no answer)");
      toast.success(`Draft ready (${r.by}) — read it, fix what's wrong, then save.`);
    } catch (e: any) {
      toast.error(e?.message ?? "Could not read the sample invoice");
    } finally { setTeachBusy(false); }
  }

  async function saveTeach() {
    if (!teachText.trim()) { toast.error("The rules text is empty."); return; }
    setBusy(true);
    try {
      // Keep the sample picture with the rule (attachment bucket, same as import memos).
      let sampleUrl: string | null = rules?.get(teachCompany)?.sample_url ?? null;
      if (teachPhoto) {
        try { sampleUrl = await uploadAttachmentFile(await toJpegIfHeic(teachPhoto)); } catch { /* sample is optional */ }
      }
      await saveInvoiceRule(teachCompany, { instructions: teachText.trim(), sample_url: sampleUrl });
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
                        <Button type="button" size="sm" variant="outline" onClick={() => { openTeach(r.company_id); setTeachText(r.instructions); }} className="h-8 rounded-lg">
                          Edit
                        </Button>
                        <Button type="button" size="sm" variant="ghost" className="h-8 w-8 text-destructive" aria-label="Remove rule" onClick={() => void removeRule(r)}>
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                      <div className="max-h-24 overflow-y-auto rounded-lg bg-muted/60 p-2 text-[11px] leading-relaxed whitespace-pre-wrap">{r.instructions}</div>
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
                  <select
                    value={teachCompany}
                    onChange={(e) => setTeachCompany(e.target.value)}
                    className="mt-1 h-10 w-full rounded-lg border bg-card px-2 text-sm">
                    <option value="">— pick a company —</option>
                    {companies.map((c: any) => (
                      <option key={c.id} value={c.id}>{c.name}{c.arabic_name ? ` / ${c.arabic_name}` : ""}</option>
                    ))}
                  </select>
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
                  <Label className="text-[11px]">The rules (edit freely — this exact text is applied to every later scan)</Label>
                  <textarea
                    value={teachText}
                    onChange={(e) => setTeachText(e.target.value)}
                    rows={9}
                    placeholder={teachBusy ? "Reading the sample invoice…" : "Press “Draft rules with AI”, or write the rules yourself."}
                    className="mt-1 w-full rounded-xl border bg-card p-3 text-xs leading-relaxed resize-y"
                  />
                </div>

                <div className="flex gap-2 pt-1">
                  <Button variant="outline" className="flex-1 h-11 rounded-xl" onClick={() => setStage("list")} disabled={busy}>Cancel</Button>
                  <Button className="flex-1 h-11 rounded-xl gap-2" onClick={() => void saveTeach()} disabled={busy || teachBusy}>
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
