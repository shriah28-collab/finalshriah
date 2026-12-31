/**
 * The Android app's WebView has no navigator.share and cannot download files, so every "Share" button fell back to a
 * download that never happened. The app already has a native plugin (WaShare) that attaches one file to WhatsApp:
 * expose it as navigator.share / canShare, so all existing share code works in the app without changes.
 * Browsers are untouched.
 */
export type AppShareData = ShareData & {
  /** WhatsApp number (digits) to open directly; ignored by browsers. */
  phone?: string;
  /** Open the Android app chooser instead of WhatsApp (APK 1.8+; older APKs still open WhatsApp). */
  chooser?: boolean;
};

const toBase64 = (file: Blob) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
  r.onerror = () => reject(r.error);
  r.readAsDataURL(file);
});

export function installNativeShare() {
  if (typeof window === "undefined" || typeof navigator === "undefined") return;
  const cap = (window as any).Capacitor;
  const plugin = cap?.Plugins?.WaShare;
  if (!cap?.isNativePlatform?.() || !plugin?.share || typeof navigator.share === "function") return;

  // The plugin sends one file at a time.
  const canShare = (d?: AppShareData) => (d?.files?.length ?? 0) <= 1;
  const share = async (d: AppShareData = {}) => {
    const file = d.files?.[0];
    const text = d.text ?? d.title ?? "";
    if (!canShare(d)) throw new Error("Only one file can be shared at a time");
    if (!file) {
      window.open(`https://wa.me/?text=${encodeURIComponent([text, d.url].filter(Boolean).join("\n"))}`, "_blank");
      return;
    }
    await plugin.share({ data: await toBase64(file), fileName: file.name, mime: file.type || "application/octet-stream", text, phone: d.phone ?? "", chooser: d.chooser ?? false });
  };
  try {
    Object.defineProperty(navigator, "canShare", { value: canShare, configurable: true });
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
  } catch { /* keep the old fallback */ }
}
