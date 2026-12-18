// Client-side image compression + upload to Supabase storage.
// Compresses to max 1280px JPEG (~85% quality) to keep website fast.

import { supabase } from "@/integrations/supabase/client";
import { prepareUpload } from "@/lib/compress-upload";

const BUCKET = "shop-product-images";
const MAX_DIM = 1280;
const QUALITY = 0.85;

export async function compressImage(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });

    let { width, height } = img;
    if (width > MAX_DIM || height > MAX_DIM) {
      const scale = MAX_DIM / Math.max(width, height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => b ? resolve(b) : reject(new Error("Compression failed")), "image/jpeg", QUALITY),
    );
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function uploadProductImage(file: File): Promise<string> {
  const compressed = await compressImage(file);
  const ext = "jpg";
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, compressed, {
    contentType: "image/jpeg",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}

/** Upload an image or PDF as-is (used by Price Compare memo attachments). */
export async function uploadAttachmentFile(original: File): Promise<string> {
  const file = original.type.startsWith("image/") ? original : await prepareUpload(original);
  const isImage = file.type.startsWith("image/");
  if (isImage) return uploadProductImage(file);
  const extMatch = /\.([a-zA-Z0-9]+)$/.exec(file.name);
  const ext = (extMatch?.[1] || "pdf").toLowerCase();
  const path = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || "application/pdf",
    cacheControl: "31536000",
    upsert: false,
  });
  if (error) throw error;
  const { data } = supabase.storage.from(BUCKET).getPublicUrl(path);
  return data.publicUrl;
}


/**
 * Product photo with the background removed and a white square background
 * (Cloudflare Images "segment=foreground" on shriah.shop). Returns the new public URL.
 */
export async function cleanProductImage(url: string): Promise<string> {
  const base = typeof location !== "undefined" && /(^|\.)shriah\.shop$/.test(location.hostname) ? "" : "https://shriah.shop";
  const t = `${base}/cdn-cgi/image/segment=foreground,background=white,fit=pad,width=1000,height=1000,quality=88,format=jpeg/${url}`;
  const r = await fetch(t);
  if (!r.ok || !(r.headers.get("content-type") ?? "").startsWith("image/")) throw new Error(`Clean failed (${r.status})`);
  const blob = await r.blob();
  const path = `clean-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
