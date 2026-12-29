// Google Drive storage for database backups, using your own Google account (OAuth).
// Cloudflare secrets: GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GDRIVE_REFRESH_TOKEN.
// Scope used: drive.file — the app can only see files and folders it created itself.

export type DriveEnv = {
  GOOGLE_OAUTH_CLIENT_ID?: string;
  GOOGLE_OAUTH_CLIENT_SECRET?: string;
  GDRIVE_REFRESH_TOKEN?: string;
};
export type DriveFile = { id: string; name: string; size: number; createdTime: string; webViewLink?: string };

const FOLDER_NAME = "ShRiAh ERP Backups";
let cached: { token: string; exp: number } | null = null;

export const driveConfigured = (e: DriveEnv) => !!(e.GOOGLE_OAUTH_CLIENT_ID && e.GOOGLE_OAUTH_CLIENT_SECRET && e.GDRIVE_REFRESH_TOKEN);

async function token(e: DriveEnv): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  if (!driveConfigured(e)) throw new Error("Google Drive is not configured");
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: e.GOOGLE_OAUTH_CLIENT_ID!, client_secret: e.GOOGLE_OAUTH_CLIENT_SECRET!,
      refresh_token: e.GDRIVE_REFRESH_TOKEN!, grant_type: "refresh_token",
    }),
  });
  if (!res.ok) throw new Error(`Google sign-in failed (${res.status}). The refresh token may have expired.`);
  const j: any = await res.json();
  cached = { token: j.access_token as string, exp: Date.now() + Number(j.expires_in ?? 3000) * 1000 };
  return cached.token;
}

async function api(e: DriveEnv, url: string, init: RequestInit = {}): Promise<Response> {
  const t = await token(e);
  const res = await fetch(url, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${t}` } });
  if (res.status === 401) cached = null;
  return res;
}

/** Finds (or creates) the backup folder. Because of the drive.file scope only the app's own folder is visible. */
export async function ensureFolder(e: DriveEnv): Promise<string> {
  const q = encodeURIComponent(`name='${FOLDER_NAME}' and mimeType='application/vnd.google-apps.folder' and trashed=false`);
  const r = await api(e, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=files(id)&pageSize=1`);
  if (!r.ok) throw new Error(`Drive folder lookup failed (${r.status})`);
  const found = ((await r.json()) as { files?: { id: string }[] }).files?.[0]?.id;
  if (found) return found;
  const c = await api(e, "https://www.googleapis.com/drive/v3/files?fields=id", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: FOLDER_NAME, mimeType: "application/vnd.google-apps.folder" }),
  });
  if (!c.ok) throw new Error(`Drive folder create failed (${c.status})`);
  return ((await c.json()) as { id: string }).id;
}

export async function uploadFile(e: DriveEnv, folderId: string, name: string, bytes: ArrayBuffer): Promise<string> {
  // Resumable upload: Google's one-request "multipart" upload stops at 5 MB.
  const start = await api(e, "https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id", {
    method: "POST",
    headers: { "content-type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/gzip" },
    body: JSON.stringify({ name, parents: [folderId] }),
  });
  const session = start.headers.get("location");
  if (!start.ok || !session) throw new Error(`Drive upload failed (${start.status}): ${(await start.text()).slice(0, 200)}`);
  const r = await api(e, session, { method: "PUT", headers: { "content-type": "application/gzip" }, body: bytes });
  if (!r.ok) throw new Error(`Drive upload failed (${r.status}): ${(await r.text()).slice(0, 200)}`);
  return ((await r.json()) as { id: string }).id;
}

export async function listFiles(e: DriveEnv, folderId: string): Promise<DriveFile[]> {
  const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
  const out: DriveFile[] = [];
  let page = "";
  do {
    const r = await api(e, `https://www.googleapis.com/drive/v3/files?q=${q}&fields=nextPageToken,files(id,name,size,createdTime,webViewLink)&orderBy=createdTime desc&pageSize=200${page}`);
    if (!r.ok) throw new Error(`Drive list failed (${r.status})`);
    const j: any = await r.json();
    for (const f of j.files ?? []) out.push({ id: f.id, name: f.name, size: Number(f.size ?? 0), createdTime: f.createdTime, webViewLink: f.webViewLink });
    page = j.nextPageToken ? `&pageToken=${j.nextPageToken}` : "";
  } while (page && out.length < 1000);
  return out;
}

export async function downloadFile(e: DriveEnv, id: string): Promise<ArrayBuffer> {
  const r = await api(e, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`);
  if (!r.ok) throw new Error(`Drive download failed (${r.status})`);
  return r.arrayBuffer();
}

export async function deleteFile(e: DriveEnv, id: string): Promise<void> {
  const r = await api(e, `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!r.ok && r.status !== 404) throw new Error(`Drive delete failed (${r.status})`);
}

export async function folderLink(e: DriveEnv): Promise<string> {
  return `https://drive.google.com/drive/folders/${await ensureFolder(e)}`;
}

/**
 * Retention: keep every automatic backup of the last 3 days, then one per day up to 33 days old,
 * and the newest 10 manual / before-delete backups. Returns the files that should be deleted.
 */
export function backupsToDelete(files: DriveFile[], now = Date.now()): DriveFile[] {
  const auto = files.filter((f) => /^backup-/.test(f.name)).sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  const manual = files.filter((f) => /^(manual|before-delete)-/.test(f.name)).sort((a, b) => b.createdTime.localeCompare(a.createdTime));
  const drop: DriveFile[] = [];
  const seenDay = new Set<string>();
  for (const f of auto) {
    const age = (now - new Date(f.createdTime).getTime()) / 86400000;
    if (age <= 3) continue;
    if (age > 33) { drop.push(f); continue; }
    const day = f.createdTime.slice(0, 10);
    if (seenDay.has(day)) drop.push(f); else seenDay.add(day);
  }
  drop.push(...manual.slice(10));
  return drop;
}
