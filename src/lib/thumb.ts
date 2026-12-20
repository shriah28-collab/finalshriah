import type { SyntheticEvent } from "react";

const OWN_STORAGE = "https://zxhdnvvwzaxjeopcpxqx.supabase.co/storage/v1/object/public/";

/** Small copy of a product photo via Cloudflare Images (only on shriah.shop, only our own storage). */
export function thumbUrl(url: string | null | undefined, width = 128): string {
  if (!url) return "";
  if (typeof location === "undefined" || !/(^|\.)shriah\.shop$/.test(location.hostname)) return url;
  if (!url.startsWith(OWN_STORAGE)) return url;
  return `/cdn-cgi/image/width=${width},quality=75,fit=scale-down,format=auto/${url}`;
}

/** If the small copy fails, show the original photo. */
export function thumbFallback(original: string | null | undefined) {
  return (e: SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (original && img.src !== original && !img.dataset.fallback) {
      img.dataset.fallback = "1";
      img.src = original;
    }
  };
}
