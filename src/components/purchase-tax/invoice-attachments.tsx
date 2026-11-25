import { useEffect, useRef, useState } from "react";
import { SwipeClosePanel } from "@/components/swipe-close-panel";
import { prepareUpload } from "@/lib/compress-upload";
import { useQuery } from "@tanstack/react-query";
import { Camera, ImageIcon, Loader2, X } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";

export const PT_ATT_BUCKET = "pt-invoice-attachments";
const MAX = 10 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
const sb = supabase as any;

export type PendingImage = { id: string; file: File; url: string };

export function validateImage(f: File): string | null {
  if (!TYPES.includes(f.type)) return `${f.name}: only JPG, PNG or WebP images are allowed`;
  if (f.size > MAX) return `${f.name}: image must be 10 MB or smaller`;
  return null;
}

/** Compact Camera / Gallery picker; files stay in the form until the purchase is saved. */
export function AttachmentPicker({ items, onChange, disabled }: { items: PendingImage[]; onChange: (v: PendingImage[]) => void; disabled?: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const gal = useRef<HTMLInputElement>(null);
  const [view, setView] = useState("");
  const add = (list: FileList | null) => {
    if (!list) return;
    const next = [...items];
    for (const f of Array.from(list)) {
      const e = validateImage(f);
      if (e) { toast.error(e); continue; }
      if (next.some((x) => x.file.name === f.name && x.file.size === f.size && x.file.lastModified === f.lastModified)) continue;
      next.push({ id: crypto.randomUUID(), file: f, url: URL.createObjectURL(f) });
    }
    onChange(next);
  };
  return (
    <section className="space-y-1.5" aria-label="Attachments">
      <h3 className="text-xs font-semibold">Attachments{items.length > 0 && <span className="ml-1 text-muted-foreground">({items.length})</span>}</h3>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" className="h-10" disabled={disabled} onClick={() => cam.current?.click()}><Camera className="h-4 w-4" />Camera</Button>
        <Button type="button" variant="outline" className="h-10" disabled={disabled} onClick={() => gal.current?.click()}><ImageIcon className="h-4 w-4" />Gallery</Button>
      </div>
      <input ref={cam} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      <input ref={gal} type="file" accept="image/jpeg,image/png,image/webp" multiple className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} />
      {items.length > 0 && <div className="flex gap-2 overflow-x-auto pb-1">
        {items.map((it) => (
          <div key={it.id} className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border bg-muted">
            <button type="button" className="h-full w-full" onClick={() => setView(it.url)} aria-label={`Preview ${it.file.name}`}><img src={it.url} alt={it.file.name} className="h-full w-full object-contain" /></button>
            {!disabled && <button type="button" aria-label={`Remove ${it.file.name}`} className="absolute right-0.5 top-0.5 grid h-5 w-5 place-items-center rounded-full bg-background/90 text-foreground shadow" onClick={() => { URL.revokeObjectURL(it.url); onChange(items.filter((x) => x.id !== it.id)); }}><X className="h-3 w-3" /></button>}
          </div>
        ))}
      </div>}
      {view && <Viewer src={view} onClose={() => setView("")} />}
    </section>
  );
}

function Viewer({ src, onClose }: { src: string; onClose: () => void }) {
  return <SwipeClosePanel onClose={onClose} className="fixed inset-0 z-[100] flex items-center justify-center bg-background/95 p-4" onClick={onClose}><img src={src} alt="Attachment" className="max-h-full max-w-full rounded-xl object-contain" /></SwipeClosePanel>;
}

/** Uploads after the entry exists; on any failure removes what was uploaded and reports it. */
export async function uploadAttachments(entryId: string, items: PendingImage[], onProgress?: (done: number) => void) {
  const done: string[] = [];
  try {
    for (const [i, it] of items.entries()) {
      const upF = await prepareUpload(it.file);
      const ext = (upF.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "");
      const path = `${entryId}/${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(PT_ATT_BUCKET).upload(path, upF, { contentType: upF.type, upsert: false });
      if (error) throw error;
      done.push(path);
      const { error: e2 } = await sb.from("pt_entry_attachments").insert({ entry_id: entryId, path, file_name: it.file.name, content_type: it.file.type, size_bytes: it.file.size });
      if (e2) throw e2;
      onProgress?.(i + 1);
    }
  } catch (e: any) {
    if (done.length) {
      await sb.from("pt_entry_attachments").delete().in("path", done);
      await supabase.storage.from(PT_ATT_BUCKET).remove(done);
    }
    throw new Error(`Purchase saved, but attachments could not be uploaded: ${e?.message ?? e}`);
  }
}

/** Saved attachments in Purchase details: thumbnails via short-lived signed URLs. */
export function SavedAttachments({ entryId }: { entryId: string }) {
  const [view, setView] = useState("");
  const { data = [], isLoading } = useQuery({
    queryKey: ["pt", "attachments", entryId],
    queryFn: async () => {
      const { data, error } = await sb.from("pt_entry_attachments").select("id,path,file_name").eq("entry_id", entryId).order("created_at");
      if (error) throw error;
      if (!data?.length) return [];
      const { data: urls } = await supabase.storage.from(PT_ATT_BUCKET).createSignedUrls(data.map((d: any) => d.path), 600);
      return data.map((d: any, i: number) => ({ ...d, url: urls?.[i]?.signedUrl ?? "" }));
    },
  });
  useEffect(() => () => setView(""), []);
  if (isLoading) return <Loader2 className="h-3.5 w-3.5 animate-spin" />;
  if (!data.length) return <>None</>;
  return (
    <span className="flex flex-wrap justify-end gap-1.5">
      {data.map((a: any) => <button key={a.id} type="button" onClick={() => setView(a.url)} className="h-12 w-12 overflow-hidden rounded-md border bg-muted" aria-label={`View ${a.file_name ?? "attachment"}`}><img src={a.url} alt={a.file_name ?? "Attachment"} className="h-full w-full object-contain" /></button>)}
      {view && <Viewer src={view} onClose={() => setView("")} />}
    </span>
  );
}
