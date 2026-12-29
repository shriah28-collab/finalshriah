/** Only public web addresses: no local names, private ranges or bare IPv6 literals. */
export function publicUrl(u: string): boolean {
  try {
    const x = new URL(u);
    if (x.protocol !== "https:" && x.protocol !== "http:") return false;
    const h = x.hostname.toLowerCase().replace(/\.$/, "");
    if (h === "localhost" || h.startsWith("[") || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return false;
    return !/^(0|10|127)\.|^169\.254\.|^192\.168\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(h);
  } catch { return false; }
}
