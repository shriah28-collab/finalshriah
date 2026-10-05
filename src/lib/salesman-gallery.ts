// Salesman Gallery sync — real device gallery permission, upload + metadata.
// Storage bucket: "salesman-gallery" (private). Paths: <salesman_id>/full/<id>.jpg
//                                                    <salesman_id>/thumb/<id>.jpg

import { Capacitor } from "@capacitor/core";
import { Camera } from "@capacitor/camera";
import { supabase } from "@/integrations/supabase/client";

export const GALLERY_BUCKET = "salesman-gallery";

export type GalleryStatus = "not_granted" | "granted" | "revoked";

export type GalleryPermissionRow = {
  salesman_id: string;
  status: GalleryStatus;
  granted_at: string | null;
  revoked_at: string | null;
  last_sync_at: string | null;
  total_photos: number;
  device_info: string | null;
};

export type GalleryPhotoRow = {
  id: string;
  salesman_id: string;
  file_name: string | null;
  storage_path: string;
  thumb_path: string | null;
  mime_type: string | null;
  file_size: number | null;
  width: number | null;
  height: number | null;
  taken_at: string | null;
  device_id: string | null;
  created_at: string;
};

const db = supabase as any;

// ---------------- permission row ----------------

export async function fetchPermission(salesmanId: string): Promise<GalleryPermissionRow | null> {
  const { data } = await db
    .from("salesman_gallery_permissions")
    .select("*")
    .eq("salesman_id", salesmanId)
    .maybeSingle();
  return (data as GalleryPermissionRow) ?? null;
}

export async function fetchAllPermissions(): Promise<Record<string, GalleryPermissionRow>> {
  const { data } = await db.from("salesman_gallery_permissions").select("*");
  const map: Record<string, GalleryPermissionRow> = {};
  for (const r of (data ?? []) as GalleryPermissionRow[]) map[r.salesman_id] = r;
  return map;
}

export async function setPermissionStatus(
  salesmanId: string,
  status: GalleryStatus,
): Promise<void> {
  const patch: Record<string, any> = { salesman_id: salesmanId, status };
  if (status === "granted") {
    patch.granted_at = new Date().toISOString();
    patch.revoked_at = null;
    patch.device_info = deviceInfo();
  }
  if (status === "revoked") patch.revoked_at = new Date().toISOString();
  const { error } = await db
    .from("salesman_gallery_permissions")
    .upsert(patch, { onConflict: "salesman_id" });
  if (error) throw error;
}

function deviceInfo(): string {
  const platform = Capacitor.getPlatform();
  return `${platform} · ${typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 120) : ""}`;
}

async function refreshCounters(salesmanId: string) {
  const { count } = await db
    .from("salesman_gallery_photos")
    .select("id", { count: "exact", head: true })
    .eq("salesman_id", salesmanId);
  await db
    .from("salesman_gallery_permissions")
    .update({ total_photos: count ?? 0, last_sync_at: new Date().toISOString() })
    .eq("salesman_id", salesmanId);
}

// ---------------- native permission ----------------

export function isNative(): boolean {
  return Capacitor.isNativePlatform();
}

/** Real OS photo-library permission state. On web there is no persistent grant. */
export async function checkDevicePermission(): Promise<"granted" | "denied" | "prompt"> {
  if (!isNative()) return "prompt";
  try {
    const res = await Camera.checkPermissions();
    const p = res.photos;
    if (p === "granted" || p === "limited") return "granted";
    if (p === "denied") return "denied";
    return "prompt";
  } catch {
    return "prompt";
  }
}

/** Requests the OS photo/gallery permission. Never re-prompts when already granted. */
export async function requestDevicePermission(): Promise<"granted" | "denied" | "prompt"> {
  if (!isNative()) return "granted"; // browser: access happens through the file picker itself
  const current = await checkDevicePermission();
  if (current === "granted") return "granted";
  try {
    const res = await Camera.requestPermissions({ permissions: ["photos"] });
    const p = res.photos;
    if (p === "granted" || p === "limited") return "granted";
    return p === "denied" ? "denied" : "prompt";
  } catch {
    return "denied";
  }
}

// ---------------- picking device images ----------------

export type PickedImage = { blob: Blob; name: string; deviceId: string; takenAt: string | null };

/** Reads images from the device gallery. Uses the native gallery on Android/iOS. */
export async function pickGalleryImages(): Promise<PickedImage[]> {
  if (isNative()) {
    const res = await Camera.pickImages({ quality: 90, limit: 0 });
    const out: PickedImage[] = [];
    for (const p of res.photos) {
      const src = p.webPath ?? p.path;
      if (!src) continue;
      const blob = await (await fetch(Capacitor.convertFileSrc(src))).blob();
      const name = decodeURIComponent(src.split("/").pop() ?? "photo.jpg");
      out.push({ blob, name, deviceId: src, takenAt: null });
    }
    return out;
  }

  // Web fallback: OS file picker (multi-select).
  return new Promise<PickedImage[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*";
    input.multiple = true;
    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      resolve(
        files.map((f) => ({
          blob: f,
          name: f.name,
          deviceId: `${f.name}:${f.size}:${f.lastModified}`,
          takenAt: new Date(f.lastModified).toISOString(),
        })),
      );
    };
    input.oncancel = () => resolve([]);
    input.click();
  });
}

// ---------------- image processing ----------------

async function loadBitmap(blob: Blob): Promise<{ img: HTMLImageElement; url: string }> {
  const url = URL.createObjectURL(blob);
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const i = new Image();
    i.onload = () => resolve(i);
    i.onerror = reject;
    i.src = url;
  });
  return { img, url };
}

function toJpeg(img: HTMLImageElement, maxDim: number, quality: number): Promise<Blob> {
  let { width, height } = img;
  if (width > maxDim || height > maxDim) {
    const s = maxDim / Math.max(width, height);
    width = Math.max(1, Math.round(width * s));
    height = Math.max(1, Math.round(height * s));
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode failed"))), "image/jpeg", quality),
  );
}

// ---------------- sync ----------------

export type SyncProgress = { done: number; total: number; skipped: number; uploaded: number };

/**
 * Uploads picked gallery images that are not synced yet (dedup by device identifier).
 * Returns how many were newly uploaded.
 */
export async function syncImages(
  salesmanId: string,
  images: PickedImage[],
  onProgress?: (p: SyncProgress) => void,
): Promise<SyncProgress> {
  const progress: SyncProgress = { done: 0, total: images.length, skipped: 0, uploaded: 0 };
  onProgress?.({ ...progress });

  // Existing device ids for dedup.
  const { data: existing } = await db
    .from("salesman_gallery_photos")
    .select("device_id")
    .eq("salesman_id", salesmanId);
  const seen = new Set<string>(((existing ?? []) as any[]).map((r) => r.device_id).filter(Boolean));

  for (const item of images) {
    try {
      if (seen.has(item.deviceId)) {
        progress.skipped += 1;
        continue;
      }
      const { img, url } = await loadBitmap(item.blob);
      let full: Blob, thumb: Blob, w = img.naturalWidth, h = img.naturalHeight;
      try {
        full = await toJpeg(img, 1600, 0.85);
        thumb = await toJpeg(img, 320, 0.7);
      } finally {
        URL.revokeObjectURL(url);
      }

      const id = crypto.randomUUID();
      const fullPath = `${salesmanId}/full/${id}.jpg`;
      const thumbPath = `${salesmanId}/thumb/${id}.jpg`;

      const up1 = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(fullPath, full, { contentType: "image/jpeg", upsert: false });
      if (up1.error) throw up1.error;
      const up2 = await supabase.storage
        .from(GALLERY_BUCKET)
        .upload(thumbPath, thumb, { contentType: "image/jpeg", upsert: false });
      if (up2.error) throw up2.error;

      const { error } = await db.from("salesman_gallery_photos").insert({
        id,
        salesman_id: salesmanId,
        file_name: item.name,
        storage_path: fullPath,
        thumb_path: thumbPath,
        mime_type: "image/jpeg",
        file_size: full.size,
        width: w,
        height: h,
        taken_at: item.takenAt ?? new Date().toISOString(),
        device_id: item.deviceId,
      });
      if (error) throw error;

      seen.add(item.deviceId);
      progress.uploaded += 1;
    } catch {
      // Skip unreadable/duplicate files, keep syncing the rest.
      progress.skipped += 1;
    } finally {
      progress.done += 1;
      onProgress?.({ ...progress });
    }
  }

  await refreshCounters(salesmanId);
  return progress;
}

// ---------------- reading photos ----------------

export type PhotoPage = { rows: GalleryPhotoRow[]; hasMore: boolean };

export async function fetchPhotoPage(
  salesmanId: string,
  page: number,
  pageSize: number,
  opts?: { from?: string | null; to?: string | null },
): Promise<PhotoPage> {
  let q = db
    .from("salesman_gallery_photos")
    .select("*")
    .eq("salesman_id", salesmanId)
    .order("taken_at", { ascending: false })
    .order("created_at", { ascending: false })
    .range(page * pageSize, page * pageSize + pageSize);

  if (opts?.from) q = q.gte("taken_at", `${opts.from}T00:00:00.000Z`);
  if (opts?.to) q = q.lte("taken_at", `${opts.to}T23:59:59.999Z`);

  const { data, error } = await q;
  if (error) throw error;
  const rows = (data ?? []) as GalleryPhotoRow[];
  return { rows: rows.slice(0, pageSize), hasMore: rows.length > pageSize };
}

export async function countPhotos(salesmanId: string): Promise<number> {
  const { count } = await db
    .from("salesman_gallery_photos")
    .select("id", { count: "exact", head: true })
    .eq("salesman_id", salesmanId);
  return count ?? 0;
}

/** Signed URLs for private bucket objects (1 hour). */
export async function signPaths(paths: string[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  if (!paths.length) return map;
  const { data } = await supabase.storage.from(GALLERY_BUCKET).createSignedUrls(paths, 3600);
  for (const d of data ?? []) {
    if (d.path && d.signedUrl) map[d.path] = d.signedUrl;
  }
  return map;
}

export async function downloadPhoto(path: string, fileName: string) {
  const { data, error } = await supabase.storage.from(GALLERY_BUCKET).download(path);
  if (error || !data) throw error ?? new Error("Download failed");
  const url = URL.createObjectURL(data);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName || "photo.jpg";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Admin-only: delete a synced photo (storage + row). */
export async function deletePhoto(row: GalleryPhotoRow) {
  const paths = [row.storage_path, row.thumb_path].filter(Boolean) as string[];
  await supabase.storage.from(GALLERY_BUCKET).remove(paths);
  await db.from("salesman_gallery_photos").delete().eq("id", row.id);
  await refreshCounters(row.salesman_id);
}
