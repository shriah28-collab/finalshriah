/** Only web addresses may be opened from data typed by users (blocks javascript:, data: …). */
export function isHttpUrl(url: string | null | undefined): boolean {
  return /^https?:\/\//i.test((url ?? "").trim());
}
