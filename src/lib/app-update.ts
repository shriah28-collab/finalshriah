// In-app update for the Android app: new signed APKs are published as GitHub Releases "apk-v<versionCode>".
import { Capacitor, registerPlugin } from "@capacitor/core";

type AppUpdateApi = {
  info(): Promise<{ versionCode: number; versionName: string }>;
  canInstall(): Promise<{ ok: boolean }>;
  openInstallSetting(): Promise<void>;
  install(o: { url: string }): Promise<void>;
  addListener(ev: "progress", fn: (e: { pct: number; bytes: number }) => void): Promise<{ remove: () => void }>;
};
const AppUpdate = registerPlugin<AppUpdateApi>("AppUpdate");
const REPO = "shriah28-collab/finalshriah";

export function inAppUpdateAvailable(): boolean {
  try { return Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("AppUpdate"); } catch { return false; }
}

export type UpdateCheck = { current: { code: number; name: string }; latest: { code: number; name: string; url: string; notes: string; size: number } | null; hasUpdate: boolean };

/** The release body is the merge commit message: drop the Git lines so staff see only what changed. */
export function releaseNotes(body: string): string {
  return body.split(/\r?\n/).filter((l) => !/^(Merge (pull request|branch)\b|Task #\d+ from App Automation|Co-Authored-By:)/i.test(l.trim())).join("\n").trim();
}

export async function checkForUpdate(): Promise<UpdateCheck> {
  const me = await AppUpdate.info();
  const r = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=10`, { headers: { Accept: "application/vnd.github+json" } });
  if (!r.ok) throw new Error(`Could not check (${r.status})`);
  const list: any[] = await r.json();
  let latest: UpdateCheck["latest"] = null;
  for (const rel of list) {
    const m = /^apk-v(\d+)$/.exec(rel.tag_name ?? "");
    const asset = (rel.assets ?? []).find((a: any) => /\.apk$/i.test(a.name));
    if (!m || !asset || rel.draft) continue;
    const code = Number(m[1]);
    if (!latest || code > latest.code) latest = { code, name: String(rel.name ?? "").replace(/^ShRiAh ERP\s*/i, "") || `build ${code}`, url: asset.browser_download_url, notes: releaseNotes(rel.body ?? ""), size: asset.size ?? 0 };
  }
  return { current: { code: Number(me.versionCode), name: me.versionName }, latest, hasUpdate: !!latest && latest.code > Number(me.versionCode) };
}

export async function canInstallUpdates() { return (await AppUpdate.canInstall()).ok; }
export async function openInstallPermission() { await AppUpdate.openInstallSetting(); }

/** Downloads inside the app, then Android's own installer opens. */
export async function downloadAndInstall(url: string, onProgress: (pct: number) => void) {
  const sub = await AppUpdate.addListener("progress", (e) => onProgress(e.pct));
  try { await AppUpdate.install({ url }); } finally { sub.remove(); }
}
