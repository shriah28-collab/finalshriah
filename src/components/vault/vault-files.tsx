// Company Vault — several photos / PDFs per entry: picker, upload and viewer.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Camera, Images, X, FileText, Loader2 } from "lucide-react";
import { friendlyVaultError, isImageMime, uploadVaultFile, vaultSignedUrl, type VaultFile, type VaultVersion } from "@/lib/vault";

export const MAX_VAULT_FILES = 20;
/** Either a file already stored, or one just picked on the phone. */
export type PickItem = VaultFile | File;

export const versionFiles = (v?: VaultVersion): VaultFile[] =>
  v?.file_path ? [{ path: v.file_path, name: v.file_name, mime: v.mime }, ...(v.extra_files ?? [])] : [];

async function fromHeic(f: File) {
  if (!/\.hei[cf]$/i.test(f.name) && !/hei[cf]/i.test(f.type)) return f;
  const { heicTo } = await import("heic-to");
  const blob = await heicTo({ blob: f, type: "image/jpeg", quality: 0.85 });
  return new File([blob], f.name.replace(/\.hei[cf]$/i, "") + ".jpg", { type: "image/jpeg" });
}

/** Uploads the new files in `items` one by one and returns the full stored list in the same order. */
export async function uploadAll(items: PickItem[], prefix: string): Promise<VaultFile[]> {
  const out: VaultFile[] = [];
  for (const it of items) out.push(it instanceof File ? await uploadVaultFile(await fromHeic(it), prefix) : it);
  return out;
}

function useUrl(path?: string) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let on = true; setUrl(null);
    if (path) vaultSignedUrl(path).then((u) => on && setUrl(u)).catch(() => {});
    return () => { on = false; };
  }, [path]);
  return url;
}

function Thumb({ item, onOpen, onRemove }: { item: PickItem; onOpen?: (url: string) => void; onRemove?: () => void }) {
  const stored = item instanceof File ? undefined : item;
  const signed = useUrl(stored?.path);
  const [local, setLocal] = useState<string | null>(null);
  useEffect(() => {
    if (!(item instanceof File) || !item.type.startsWith("image/")) return;
    const u = URL.createObjectURL(item); setLocal(u);
    return () => URL.revokeObjectURL(u);
  }, [item]);
  const name = item.name ?? "File";
  const image = item instanceof File ? !!local : isImageMime(item.mime, item.path);
  const url = local ?? signed;
  return (
    <span className="relative inline-block h-20 w-20 overflow-hidden rounded-xl bg-muted">
      <button type="button" className="grid h-full w-full place-items-center" onClick={() => url && onOpen?.(url)} aria-label={name}>
        {image ? (url ? <img src={url} alt={name} className="h-full w-full object-cover" /> : <Loader2 className="h-4 w-4 animate-spin" />)
          : <span className="grid place-items-center gap-1 px-1 text-[10px] text-muted-foreground"><FileText className="h-6 w-6" /><span className="w-16 truncate">{name}</span></span>}
      </button>
      {onRemove && <button type="button" onClick={onRemove} aria-label="Remove" className="absolute right-0.5 top-0.5 grid h-7 w-7 place-items-center rounded-full bg-black/70 text-white"><X className="h-3.5 w-3.5" /></button>}
    </span>
  );
}

export function FilePicker({ items, onChange }: { items: PickItem[]; onChange: (v: PickItem[]) => void }) {
  const add = (list: FileList | null) => {
    const next = [...items, ...Array.from(list ?? [])];
    if (next.length > MAX_VAULT_FILES) toast.error("Up to 20 files");
    onChange(next.slice(0, MAX_VAULT_FILES));
  };
  const box = "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl border-2 border-dashed border-border text-sm font-semibold hover:bg-muted/40";
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <label className={box}><Camera className="h-4 w-4" />Camera
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>
        <label className={box}><Images className="h-4 w-4" />Gallery / PDF
          <input type="file" multiple accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx" className="hidden" onChange={(e) => { add(e.target.files); e.target.value = ""; }} /></label>
      </div>
      {items.length > 0 && <div className="flex flex-wrap gap-2">{items.map((it, i) => <Thumb key={it instanceof File ? `${it.name}-${it.size}-${i}` : it.path} item={it} onRemove={() => onChange(items.filter((_, j) => j !== i))} />)}</div>}
    </div>
  );
}

/** Read-only thumbnails; tapping opens the file. */
export function FileStrip({ files }: { files: VaultFile[] }) {
  const [big, setBig] = useState<string | null>(null);
  if (!files.length) return <div className="rounded-2xl bg-muted/50 p-5 text-center text-sm text-muted-foreground">No file attached</div>;
  const open = (f: VaultFile, url: string) => {
    if (isImageMime(f.mime, f.path)) return setBig(url);
    try { window.open(url, "_blank", "noreferrer"); } catch (e) { toast.error(friendlyVaultError(e)); }
  };
  return (
    <>
      <div className="flex flex-wrap gap-2">{files.map((f) => <Thumb key={f.path} item={f} onOpen={(u) => open(f, u)} />)}</div>
      {big && (
        <button type="button" onClick={() => setBig(null)} aria-label="Close" className="fixed inset-0 z-[70] grid place-items-center overflow-auto bg-black/90 p-3">
          <img src={big} alt="" className="max-h-full max-w-full object-contain" />
        </button>
      )}
    </>
  );
}
