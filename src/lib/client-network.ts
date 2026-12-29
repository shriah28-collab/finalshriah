/** Network key for the login lock. IPv6 is grouped by /64, the block one home or phone is given. */
export function networkKey(ip: string | null | undefined): string {
  const v = (ip ?? "").trim().toLowerCase();
  if (!v) return "unknown";
  if (!v.includes(":") || v.includes(".")) return v;
  const [head, tail] = v.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const full = tail === undefined ? h : [...h, ...Array(Math.max(0, 8 - h.length - t.length)).fill("0"), ...t];
  return `${full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "")).join(":")}::/64`;
}
