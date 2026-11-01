import { useEffect, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { DndContext, KeyboardSensor, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowLeft, ArrowUp, Download, Eye, GripVertical, Loader2, Save, Share2, Star, Trash2, Pencil, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { showActionError } from "@/lib/permission-warning";
import { fetchSharedInvoiceSettings } from "@/lib/invoice-shared-settings";
import { fetchShops } from "@/lib/shops";
import { missingShopInformation, type ReportShop } from "@/lib/purchase-tax/shop-report-information";
import { buildLedgerStatementPdf, type LedgerPdfInput } from "@/lib/purchase-tax/ledger-statement-pdf";
import { approximateMeasure, planLedgerTable, type FitPlan } from "@/lib/purchase-tax/smart-fit";
import { COLUMNS, DEFAULT_COLUMNS, DEFAULT_TEMPLATE_NAME, SECTIONS, SHOP_FIELDS, defaultReportConfig, initialReportTemplate, normalizeReportConfig, validateReportConfig, type ColumnId, type ReportConfig } from "@/lib/purchase-tax/report-config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { ReportPreview } from "./report-preview";

type Template = { id: string; name: string; configuration: unknown; is_default: boolean };
const selectClass = "h-10 w-full rounded-md border border-input bg-background px-2 text-sm";
function ColumnOrder({ id, index, total, move }: { id: ColumnId; index: number; total: number; move: (from: number, to: number) => void }) {
  const { attributes, listeners, setNodeRef, transform, transition } = useSortable({ id });
  const name = COLUMNS.find(c => c[0] === id)?.[1] ?? id;
  return <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className="flex items-center gap-2 border-b border-border py-1.5">
    <Button variant="ghost" size="icon" className="h-11 w-11 shrink-0 touch-none" aria-label={`Drag ${name}`} {...attributes} {...listeners}><GripVertical className="h-4 w-4" /></Button>
    <span className="min-w-0 flex-1 text-sm">{name}</span>
    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Move ${name} up`} disabled={index === 0} onClick={() => move(index, index - 1)}><ArrowUp className="h-4 w-4" /></Button>
    <Button variant="ghost" size="icon" className="h-9 w-9 shrink-0" aria-label={`Move ${name} down`} disabled={index === total - 1} onClick={() => move(index, index + 1)}><ArrowDown className="h-4 w-4" /></Button>
  </div>;
}
export function ReportBuilder({ input, onClose }: { input: LedgerPdfInput; onClose: () => void }) {
  const { user } = useAuth();
  const [config, setConfig] = useState(defaultReportConfig), [section, setSection] = useState("language");
  const [templates, setTemplates] = useState<Template[]>([]), [selected, setSelected] = useState("");
  const [templateName, setTemplateName] = useState(DEFAULT_TEMPLATE_NAME), [templateBusy, setTemplateBusy] = useState(false), [loadingTemplates, setLoadingTemplates] = useState(true);
  const [busy, setBusy] = useState(false), [result, setResult] = useState<{ blob: Blob; name: string; plan: FitPlan } | null>(null), [preview, setPreview] = useState(false);
  const [reportShops, setReportShops] = useState<ReportShop[] | null>(null);
  useEffect(() => {
    let alive = true;
    setReportShops(null);
    fetchShops({ includeArchived: true }).then(shops => { if (alive) setReportShops(shops); }).catch(showActionError);
    return () => { alive = false; };
  }, [input.shopId]);
  const missing = useMemo(() => {
    if (!reportShops) return [];
    const ids = input.shopId ? [input.shopId] : config.grouping === "shop" ? [...new Set(input.rows.map(r => r.shop_id))] : [];
    return ids.flatMap(id => {
      const shop = reportShops.find(s => s.id === id);
      const fields = missingShopInformation(shop, config.shopInformation, config.language);
      return fields.length ? [`${shop?.display_name || shop?.name || input.rows.find(r => r.shop_id === id)?.shop_name || input.shop}: ${fields.join(", ")}`] : [];
    });
  }, [reportShops, input, config.shopInformation, config.grouping, config.language]);
  const shopWarnings = missing.length > 0 && <div role="status" className="space-y-1 border-l-2 border-border pl-3 text-xs text-muted-foreground"><p>Missing shop information — omitted from the PDF:</p>{missing.map(message => <p key={message}>{message}</p>)}<Link to="/shop-management" className="font-medium text-primary underline">Shop Management</Link></div>;
  // Live fit estimate so column changes show orientation/overflow feedback before generating.
  const estimate = useMemo(() => config.sections.includes("details") && config.columns.length ? planLedgerTable(config.columns, input.rows, config, approximateMeasure) : null, [config, input.rows]);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 8 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const change = (patch: Partial<ReportConfig>) => { setConfig(c => ({ ...c, ...patch })); setResult(null); };
  const refresh = async () => {
    if (!user) return [];
    const { data, error } = await supabase.from("pt_report_templates").select("id,name,configuration,is_default").eq("user_id", user.id).order("created_at");
    if (error) throw error; setTemplates(data ?? []); return data ?? [];
  };
  useEffect(() => {
    let alive = true;
    if (!user) { setLoadingTemplates(false); return; }
    supabase.from("pt_report_templates").select("id,name,configuration,is_default").eq("user_id", user.id).order("created_at").then(({ data, error }) => {
      if (!alive) return; setLoadingTemplates(false);
      if (error) { showActionError(error); return; }
      setTemplates(data ?? []); const initial = initialReportTemplate(data ?? []);
      setConfig(initial.config); setSelected(initial.selected); setTemplateName(initial.name);
    });
    return () => { alive = false; };
  }, [user?.id]);
  const templateAction = async (action: "save" | "update" | "rename" | "delete" | "default") => {
    if (!user || templateBusy) return;
    const name = templateName.trim();
    if (["save", "rename", "update"].includes(action) && !name) { toast.error("Enter a template name."); return; }
    if (action !== "save" && !selected) return;
    setTemplateBusy(true);
    try {
      if (action === "save") { const { data, error } = await supabase.from("pt_report_templates").insert({ name, user_id: user.id, configuration: JSON.parse(JSON.stringify(config)) }).select("id").single(); if (error) throw error; setSelected(data.id); }
      else if (action === "default") { const { error } = await supabase.rpc("pt_set_default_report_template", { template_id: selected }); if (error) throw error; }
      else if (action === "delete") { const { error } = await supabase.from("pt_report_templates").delete().eq("id", selected).eq("user_id", user.id); if (error) throw error; setSelected(""); setTemplateName(""); }
      else { const { error } = await supabase.from("pt_report_templates").update(action === "rename" ? { name } : { name, configuration: JSON.parse(JSON.stringify(config)) }).eq("id", selected).eq("user_id", user.id); if (error) throw error; }
      await refresh(); toast.success(action === "delete" ? "Template deleted" : "Template saved");
    } catch (e) { showActionError(e); } finally { setTemplateBusy(false); }
  };
  const generate = async (showPreview: boolean) => {
    if (busy) return;
    const error = validateReportConfig(config); if (error) { toast.error(error); return; }
    setBusy(true);
    try { const [{ seller }, shops] = await Promise.all([fetchSharedInvoiceSettings(), fetchShops({ includeArchived: true })]); setReportShops(shops); const pdf = await buildLedgerStatementPdf({ ...input, seller, shops }, config); setResult({ blob: pdf.blob, name: pdf.name, plan: pdf.plan }); setPreview(showPreview); if (!showPreview) setSection("preview"); }
    catch (e) { showActionError(e); } finally { setBusy(false); }
  };
  const download = () => { if (!result) return; const url = URL.createObjectURL(result.blob); const a = document.createElement("a"); a.href = url; a.download = result.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 30000); };
  const share = async () => { if (!result) return; const file = new File([result.blob], result.name, { type: "application/pdf" }); if (navigator.canShare?.({ files: [file] })) { try { await navigator.share({ files: [file], title: "Tax Ledger Statement" }); } catch (e) { if ((e as DOMException).name !== "AbortError") showActionError(e); } } else { download(); toast.info("Sharing isn't supported on this device — the PDF was downloaded instead."); } };
  const move = (from: number, to: number) => change({ columns: arrayMove(config.columns, from, to) });
  const restoreDefault = () => { change(defaultReportConfig()); setSelected(""); setTemplateName(DEFAULT_TEMPLATE_NAME); setPreview(false); };
  const choice = <K extends keyof ReportConfig>(key: K, name: string, options: [string, string][]) => <label className="grid gap-1.5 text-xs font-medium">{name}<select aria-label={name} className={selectClass} value={String(config[key])} onChange={e => change({ [key]: e.target.value })}>{options.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>;
  const part = (id: string, title: string, children: React.ReactNode) => <AccordionItem value={id}><AccordionTrigger>{title}</AccordionTrigger><AccordionContent>{children}</AccordionContent></AccordionItem>;
  return <Dialog open onOpenChange={o => !o && onClose()}><DialogContent className="flex h-[min(90dvh,900px)] max-h-[100dvh] w-full max-w-3xl flex-col gap-0 overflow-hidden rounded-none p-0 pt-0 sm:w-[calc(100vw-2rem)] sm:rounded-xl">
    <DialogHeader className="shrink-0 border-b border-border p-5 pr-16"><DialogTitle>{preview ? "PDF Preview" : "Customize Tax Ledger PDF"}</DialogTitle><DialogDescription>{input.from} — {input.to} · {input.rows.length} verified purchases</DialogDescription>{!preview && <Button variant="ghost" size="sm" className="w-fit" disabled={busy || loadingTemplates || templateBusy} onClick={restoreDefault}><RotateCcw className="h-4 w-4" />Restore Default</Button>}</DialogHeader>
    {preview && result ? <div className="flex min-h-0 flex-1 flex-col gap-3 p-3"><div className="flex flex-wrap items-center gap-2"><Button variant="ghost" className="w-fit" onClick={() => setPreview(false)}><ArrowLeft className="h-4 w-4" />Report settings</Button>{result.plan.warning && <p role="status" className="text-xs text-amber-600">{result.plan.warning}</p>}</div>{shopWarnings}<ReportPreview key={result.name + result.blob.size} blob={result.blob} /></div> : <div className="min-h-0 flex-1 overflow-y-auto px-5">
      <Accordion type="single" collapsible value={section} onValueChange={setSection}>
        {part("language", "Report Language", choice("language", "Language", [["en", "English"], ["ar", "Arabic"], ["bi", "English + Arabic (Bilingual)"]]))}
        {part("shop-information", "Shop Information Settings", <div className="space-y-3"><div className="grid gap-2 sm:grid-cols-2">{SHOP_FIELDS.map(([key, name]) => <label key={key} className="flex min-h-9 items-center gap-2 text-sm"><Checkbox aria-label={`Show ${name}`} checked={config.shopInformation[key]} onCheckedChange={checked => change({ shopInformation: { ...config.shopInformation, [key]: checked === true } })} />Show {name}</label>)}</div>{shopWarnings}</div>)}
        {part("layout", "Report Layout", <div className="grid grid-cols-2 gap-3">{choice("pageSize", "Page Size", [["a4", "A4"], ["a3", "A3"]])}{choice("orientation", "Orientation", [["auto", "Auto"], ["portrait", "Portrait"], ["landscape", "Landscape"]])}{choice("spacing", "Spacing", [["compact", "Compact"], ["standard", "Standard"]])}{choice("fontSize", "Font Size", [["small", "Small"], ["medium", "Medium"], ["large", "Large"]])}</div>)}
        {part("columns", `Select Columns · ${config.columns.length}`, <div className="space-y-4"><div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" onClick={() => change({ columns: COLUMNS.map(c => c[0]) })}>Select All</Button><Button size="sm" variant="outline" onClick={() => change({ columns: [] })}>Clear All</Button><Button size="sm" variant="outline" onClick={() => change({ columns: [...DEFAULT_COLUMNS] })}>Default Columns</Button></div>{[...new Set(COLUMNS.map(c => c[3]))].map(group => <fieldset key={group} className="space-y-2"><legend className="mb-2 text-xs font-semibold text-muted-foreground">{group}</legend><div className="grid gap-2 sm:grid-cols-2">{COLUMNS.filter(c => c[3] === group).map(c => <label key={c[0]} className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={config.columns.includes(c[0])} onCheckedChange={checked => change({ columns: checked ? [...config.columns, c[0]] : config.columns.filter(id => id !== c[0]) })} />{c[1]}</label>)}</div></fieldset>)}<p className="text-xs text-muted-foreground">VAT adjustments, returns and credit notes: not separately tracked.</p></div>)}
        {part("order", "Column Arrangement", <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={({ active, over }) => { if (over && active.id !== over.id) move(config.columns.indexOf(active.id as ColumnId), config.columns.indexOf(over.id as ColumnId)); }}><SortableContext items={config.columns} strategy={verticalListSortingStrategy}>{config.columns.map((id, index) => <ColumnOrder key={id} id={id} index={index} total={config.columns.length} move={move} />)}</SortableContext></DndContext>)}
        {part("grouping", "Grouping & Sorting", <div className="grid gap-3 sm:grid-cols-2">{choice("grouping", "Grouping", [["none", "No Grouping"], ["supplier", "Supplier Wise"], ["date", "Date Wise"], ["shop", "Shop Wise"], ["treatment", "VAT Treatment Wise"], ["purchaser", "Purchaser Wise"]])}{choice("sorting", "Sorting", [["newest", "Newest First"], ["oldest", "Oldest First"], ["supplierAsc", "Supplier A–Z"], ["supplierDesc", "Supplier Z–A"], ["gross", "Highest Purchase Amount"], ["vat", "Highest VAT Amount"]])}</div>)}
        {part("sections", "Additional Report Sections", <div className="grid gap-2 sm:grid-cols-2">{SECTIONS.map(s => <label key={s[0]} className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={config.sections.includes(s[0])} onCheckedChange={v => change({ sections: v ? [...config.sections, s[0]] : config.sections.filter(id => id !== s[0]) })} />{s[1]}</label>)}<label className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={config.subtotals} onCheckedChange={v => change({ subtotals: v === true })} />Show Group Subtotals</label><label className="flex min-h-9 items-center gap-2 text-sm"><Checkbox checked={config.transactionCount} onCheckedChange={v => change({ transactionCount: v === true })} />Show Transaction Count</label></div>)}
        {part("preview", "Report Preview", <div className="space-y-3">{shopWarnings}<p className="text-sm text-muted-foreground">{estimate ? `${estimate.pageSize.toUpperCase()} ${estimate.orientation} · ${estimate.layout === "multiline" ? "multi-line layout" : `${estimate.fontSize}pt table`} · ` : `${config.pageSize.toUpperCase()} · `}{config.columns.length} columns · {input.rows.length} purchases</p>{estimate?.warning && <div className="space-y-2 rounded-md border border-amber-300 bg-amber-50 p-2 dark:border-amber-700 dark:bg-amber-950/40"><p role="status" className="text-xs text-amber-700 dark:text-amber-400">{estimate.warning}</p>{config.pageSize === "a4" && <Button size="sm" variant="outline" onClick={() => change({ pageSize: "a3", orientation: "landscape" })}>Switch to A3 Landscape</Button>}</div>}<Button variant="outline" disabled={busy || loadingTemplates} onClick={() => result ? setPreview(true) : void generate(true)}><Eye className="h-4 w-4" />Preview PDF</Button>{result && <p className="text-sm text-primary">PDF ready</p>}</div>)}
        {part("templates", "Saved Templates", <div className="space-y-3"><label className="grid gap-1 text-xs font-medium">Template<select aria-label="Saved Template" className={selectClass} value={selected} disabled={loadingTemplates || templateBusy} onChange={e => { setSelected(e.target.value); const t = templates.find(t => t.id === e.target.value); if (t) { change(normalizeReportConfig(t.configuration)); setTemplateName(t.name); } else setTemplateName(""); }}><option value="">Custom report</option>{templates.map(t => <option key={t.id} value={t.id}>{t.name}{t.is_default ? " (Default)" : ""}</option>)}</select></label><Input aria-label="Template Name" placeholder="Template name" maxLength={100} value={templateName} onChange={e => setTemplateName(e.target.value)} /><div className="flex flex-wrap gap-2"><Button size="sm" disabled={templateBusy} onClick={() => void templateAction("save")}><Save className="h-4 w-4" />Save as Template</Button>{selected && <><Button size="sm" variant="outline" disabled={templateBusy} onClick={() => void templateAction("update")}>Update</Button><Button size="icon" variant="outline" aria-label="Rename Template" title="Rename Template" disabled={templateBusy} onClick={() => void templateAction("rename")}><Pencil className="h-4 w-4" /></Button><Button size="icon" variant="outline" aria-label="Set Default Template" title="Set Default Template" disabled={templateBusy} onClick={() => void templateAction("default")}><Star className="h-4 w-4" /></Button><Button size="icon" variant="outline" aria-label="Delete Template" title="Delete Template" disabled={templateBusy} onClick={() => void templateAction("delete")}><Trash2 className="h-4 w-4" /></Button></>}</div></div>)}
      </Accordion>
    </div>}
    <div className="flex shrink-0 flex-wrap gap-2 border-t border-border bg-background p-3 sm:px-5">
      {result ? <><Button className="min-w-0 flex-1" onClick={download}><Download className="h-4 w-4" />Download PDF</Button><Button variant="outline" aria-label="Share PDF" title="Share PDF" onClick={() => void share()}><Share2 className="h-4 w-4" /></Button>{!preview && <Button variant="outline" aria-label="Preview PDF" onClick={() => setPreview(true)}><Eye className="h-4 w-4" /></Button>}</> : <><Button className="min-w-0 flex-1" variant="outline" disabled={busy || loadingTemplates} onClick={() => void generate(true)}><Eye className="h-4 w-4" />Preview PDF</Button><Button className="min-w-0 flex-1" disabled={busy || loadingTemplates} onClick={() => void generate(false)}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Generate PDF</Button></>}
    </div>
  </DialogContent></Dialog>;
}