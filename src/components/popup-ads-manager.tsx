import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, Check, Link2, Plus, Pencil, Trash2, ChevronUp, ChevronDown, Eye, EyeOff, Megaphone, MonitorPlay } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ProductImageUpload } from "@/components/product-image-upload";
import { useConfirm } from "@/hooks/use-confirm";
import { PopupAdCard, type PopupAd } from "@/components/store-popup-ad";

const sb = supabase as any;

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

export function PopupAdsManager() {
  const qc = useQueryClient();
  const confirm = useConfirm();
  const [editing, setEditing] = useState<Partial<PopupAd> | null>(null);
  const [preview, setPreview] = useState<Partial<PopupAd> | null>(null);
  const [initialJson, setInitialJson] = useState("");
  const [pickProduct, setPickProduct] = useState(false);
  const [productQ, setProductQ] = useState("");
  // The product picker is a second dialog on top of the editor; its open/close must never count as "closing the editor".
  const pickerAt = useRef(0);
  const pickerBusy = () => pickProduct || Date.now() - pickerAt.current < 700;
  const setPicker = (v: boolean) => { pickerAt.current = Date.now(); setPickProduct(v); };
  const openEditor = (a: Partial<PopupAd>) => {
    const v = { ...a, link_type: a.link_type ?? (a.button_link ? "url" : "none"), link_value: a.link_value ?? (a.button_link || null) } as Partial<PopupAd>;
    setEditing(v); setInitialJson(JSON.stringify(v));
  };
  const closeEditor = async () => {
    if (editing && JSON.stringify(editing) !== initialJson) {
      const ok = await confirm({ title: "Discard unsaved changes?", description: "Your changes to this popup ad will be lost.", confirmText: "Discard Changes" });
      if (!ok) return;
    }
    setEditing(null);
  };

  const products = useQuery({
    queryKey: ["popup-ads-products"], staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("shop_products_safe").select("id,name,image_url").eq("is_deleted", false).order("name");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string; image_url: string | null }[];
    },
  });
  const categories = useQuery({
    queryKey: ["popup-ads-cats"], staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await sb.from("shop_categories").select("id,name").order("sort_order");
      if (error) throw error;
      return (data ?? []) as { id: string; name: string }[];
    },
  });
  const linkLabel = (a: Partial<PopupAd>) => {
    const t = a.link_type ?? (a.button_link ? "url" : "none");
    if (t === "product") return "Product · " + (products.data?.find((p) => p.id === a.link_value)?.name ?? "—");
    if (t === "category") return "Category · " + (categories.data?.find((c) => c.id === a.link_value)?.name ?? "—");
    if (t === "url") return "Link · " + (a.link_value || a.button_link || "—");
    return "No link";
  };

  const list = useQuery({
    queryKey: ["popup-ads-admin"],
    queryFn: async (): Promise<PopupAd[]> => {
      const { data, error } = await sb.from("shop_popup_ads").select("*").order("sort_order").order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
  });
  const invalidate = () => { qc.invalidateQueries({ queryKey: ["popup-ads-admin"] }); qc.invalidateQueries({ queryKey: ["store-popup-ads"] }); };

  const save = useMutation({
    mutationFn: async (p: Partial<PopupAd>) => {
      if (!p.image_url && !p.title?.trim()) throw new Error("Add an image or a title");
      const lt = p.link_type ?? "none";
      const lv = lt === "none" ? null : (p.link_value?.trim() || null);
      if (lt === "product" && !lv) throw new Error("Choose a product");
      if (lt === "category" && !lv) throw new Error("Choose a category");
      if (lt === "url" && (!lv || !(/^https?:\/\//i.test(lv) || lv.startsWith("/")))) throw new Error("Enter a valid link starting with https:// or /");
      const payload = {
        title: p.title?.trim() || null, subtitle: p.subtitle?.trim() || null, image_url: p.image_url || null,
        button_text: p.button_text?.trim() || null, button_link: lt === "url" ? lv : null,
        link_type: lt, link_value: lv,
        is_active: p.is_active ?? true, sort_order: p.sort_order ?? 0, auto_minimize_seconds: p.auto_minimize_seconds ?? 5,
        updated_at: new Date().toISOString(),
      };
      const { error } = p.id ? await sb.from("shop_popup_ads").update(payload).eq("id", p.id) : await sb.from("shop_popup_ads").insert(payload);
      if (error) throw error;
    },
    onSuccess: () => { invalidate(); setEditing(null); setInitialJson(""); toast.success("Popup ad saved"); },
    onError: (e: any) => toast.error(e.message ?? "Save failed"),
  });
  const patch = useMutation({
    mutationFn: async ({ id, ...v }: { id: string } & Partial<PopupAd>) => {
      const { error } = await sb.from("shop_popup_ads").update(v).eq("id", id);
      if (error) throw error;
    },
    onSuccess: invalidate,
    onError: (e: any) => toast.error(e.message ?? "Failed"),
  });
  const del = useMutation({
    mutationFn: async (id: string) => { const { error } = await sb.from("shop_popup_ads").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { invalidate(); toast.success("Popup ad deleted"); },
  });

  const items = list.data ?? [];
  const nextOrder = items.length ? Math.max(...items.map((b) => b.sort_order)) + 1 : 0;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold">Popup Ads</h2>
          <p className="text-xs text-muted-foreground">Shown when a customer opens the website, then shrink to a small floating badge.</p>
        </div>
        <Button size="sm" className="shrink-0" onClick={() => openEditor({ is_active: true, sort_order: nextOrder, auto_minimize_seconds: 5, link_type: "none" })}>
          <Plus className="me-1 h-4 w-4" /> Add Popup
        </Button>
      </div>

      {list.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : items.length === 0 ? (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <Megaphone className="h-8 w-8 text-muted-foreground" />
          <p className="text-sm text-muted-foreground">No popup ads yet.</p>
        </Card>
      ) : (
        <div className="space-y-2">
          {items.map((a, idx) => (
            <Card key={a.id} className="flex items-center gap-3 overflow-hidden p-2">
              <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                {a.image_url ? <img src={a.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : <Megaphone className="h-5 w-5 text-muted-foreground" />}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <p className="truncate text-sm font-medium">{a.title || "Untitled popup"}</p>
                  {!a.is_active && <Badge variant="secondary" className="text-[10px]">Off</Badge>}
                  {a.is_active && idx === items.findIndex((x) => x.is_active) && <Badge className="text-[10px]">Showing</Badge>}
                </div>
                <p className="truncate text-[11px] text-muted-foreground">
                  Order {a.sort_order} · {linkLabel(a)} · {a.auto_minimize_seconds ? `Minimizes after ${a.auto_minimize_seconds}s` : "Stays open"}
                </p>
              </div>
              <div className="flex flex-col">
                <Button size="icon" variant="ghost" className="h-7 w-7" disabled={idx === 0} onClick={() => {
                  const p = items[idx - 1]; patch.mutate({ id: a.id, sort_order: p.sort_order }); patch.mutate({ id: p.id, sort_order: a.sort_order === p.sort_order ? a.sort_order + 1 : a.sort_order });
                }}><ChevronUp className="h-4 w-4" /></Button>
                <Button size="icon" variant="ghost" className="h-7 w-7" disabled={idx === items.length - 1} onClick={() => {
                  const n = items[idx + 1]; patch.mutate({ id: a.id, sort_order: n.sort_order === a.sort_order ? n.sort_order + 1 : n.sort_order }); patch.mutate({ id: n.id, sort_order: a.sort_order });
                }}><ChevronDown className="h-4 w-4" /></Button>
              </div>
              <Button size="icon" variant="ghost" onClick={() => setPreview(a)} aria-label="Preview"><MonitorPlay className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" onClick={() => patch.mutate({ id: a.id, is_active: !a.is_active })} aria-label="Toggle">
                {a.is_active ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
              </Button>
              <Button size="icon" variant="ghost" onClick={() => openEditor(a)} aria-label="Edit"><Pencil className="h-4 w-4" /></Button>
              <Button size="icon" variant="ghost" aria-label="Delete" onClick={async () => {
                if (await confirm({ title: "Delete popup ad?", description: "This cannot be undone." })) del.mutate(a.id);
              }}><Trash2 className="h-4 w-4 text-destructive" /></Button>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => { if (!o && !pickerBusy()) void closeEditor(); }}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg"
          onInteractOutside={(e) => { if (pickerBusy()) e.preventDefault(); }}
          onFocusOutside={(e) => { if (pickerBusy()) e.preventDefault(); }}>
          <DialogHeader><DialogTitle>{editing?.id ? "Edit Popup Ad" : "Add Popup Ad"}</DialogTitle></DialogHeader>
          {editing && (
            <div className="space-y-3">
              <Field label="Popup image">
                <ProductImageUpload value={editing.image_url ?? null} onChange={(url) => setEditing({ ...editing, image_url: url ?? null })} />
              </Field>
              <Field label="Title"><Input value={editing.title ?? ""} onChange={(e) => setEditing({ ...editing, title: e.target.value })} placeholder="e.g. Ramadan Offer" /></Field>
              <Field label="Subtitle / description (optional)"><Textarea rows={2} value={editing.subtitle ?? ""} onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })} /></Field>
              <Field label="Button text"><Input value={editing.button_text ?? ""} onChange={(e) => setEditing({ ...editing, button_text: e.target.value })} placeholder="Shop now" /></Field>
              <Field label="Link type">
                <div className="grid grid-cols-4 gap-1 rounded-xl bg-muted/50 p-1">
                  {([["product", "Product"], ["category", "Category"], ["url", "External"], ["none", "No Link"]] as const).map(([v, l]) => (
                    <button key={v} type="button" onClick={() => setEditing({ ...editing, link_type: v, link_value: null })}
                      className={`rounded-lg px-1 py-2 text-xs font-medium transition-colors ${(editing.link_type ?? "none") === v ? "bg-background text-foreground shadow-sm" : "text-muted-foreground"}`}>{l}</button>
                  ))}
                </div>
              </Field>
              {editing.link_type === "product" && (
                <Field label="Select product">
                  <Button type="button" variant="outline" className="h-10 w-full justify-between font-normal" onClick={() => { setProductQ(""); setPicker(true); }}>
                    <span className="truncate">{products.data?.find((p) => p.id === editing.link_value)?.name ?? "Choose product…"}</span>
                    <Search className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </Button>
                </Field>
              )}
              {editing.link_type === "category" && (
                <Field label="Select category">
                  <Select value={editing.link_value ?? ""} onValueChange={(v) => setEditing({ ...editing, link_value: v })}>
                    <SelectTrigger><SelectValue placeholder="Choose category…" /></SelectTrigger>
                    <SelectContent className="max-h-64">
                      {(categories.data ?? []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </Field>
              )}
              {editing.link_type === "url" && (
                <Field label="External URL">
                  <Input value={editing.link_value ?? ""} inputMode="url" onChange={(e) => setEditing({ ...editing, link_value: e.target.value })} placeholder="https://example.com" />
                  <span className="mt-1 flex items-center gap-1 text-[11px] text-muted-foreground"><Link2 className="h-3 w-3" />Outside links open in a new tab.</span>
                </Field>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Field label="Auto-minimize">
                  <Select value={String(editing.auto_minimize_seconds ?? 5)} onValueChange={(v) => setEditing({ ...editing, auto_minimize_seconds: Number(v) })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="3">After 3 seconds</SelectItem>
                      <SelectItem value="5">After 5 seconds</SelectItem>
                      <SelectItem value="0">Don't auto-minimize</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
                <Field label="Priority / order"><Input type="number" value={editing.sort_order ?? 0} onChange={(e) => setEditing({ ...editing, sort_order: Number(e.target.value) || 0 })} /></Field>
              </div>
              <label className="flex items-center justify-between rounded-lg border border-border/60 p-3">
                <span className="text-sm">Visible on website</span>
                <Switch checked={editing.is_active ?? true} onCheckedChange={(v) => setEditing({ ...editing, is_active: v })} />
              </label>
            </div>
          )}
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => editing && setPreview(editing)}><MonitorPlay className="me-1 h-4 w-4" />Preview</Button>
            <Button onClick={() => editing && save.mutate(editing)} disabled={save.isPending}>{save.isPending ? "Saving…" : "Save"}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={pickProduct} onOpenChange={setPicker}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Select Product</DialogTitle></DialogHeader>
          <div className="relative">
            <Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input autoFocus value={productQ} onChange={(e) => setProductQ(e.target.value)} placeholder="Search products…" className="ps-9" />
          </div>
          <div className="max-h-[50dvh] space-y-1 overflow-y-auto">
            {(products.data ?? []).filter((p) => p.name.toLowerCase().includes(productQ.trim().toLowerCase())).slice(0, 200).map((p) => (
              <button key={p.id} type="button" onClick={() => { if (editing) setEditing({ ...editing, link_value: p.id }); setPicker(false); }}
                className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-start hover:bg-muted">
                <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-lg bg-muted">
                  {p.image_url ? <img src={p.image_url} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
                </span>
                <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
                {editing?.link_value === p.id && <Check className="h-4 w-4 shrink-0 text-primary" />}
              </button>
            ))}
            {products.isLoading && <p className="p-3 text-sm text-muted-foreground">Loading…</p>}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!preview} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="max-w-sm overflow-hidden border-0 bg-transparent p-0 shadow-none">
          <DialogTitle className="sr-only">Popup preview</DialogTitle>
          {preview && <PopupAdCard ad={preview} onClose={() => setPreview(null)} onAction={() => setPreview(null)} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
