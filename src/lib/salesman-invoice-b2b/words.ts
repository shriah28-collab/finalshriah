// English + Arabic amount-in-words for SAR (Salesman B2B invoice only).

const EN_ONES = ["","One","Two","Three","Four","Five","Six","Seven","Eight","Nine",
  "Ten","Eleven","Twelve","Thirteen","Fourteen","Fifteen","Sixteen","Seventeen","Eighteen","Nineteen"];
const EN_TENS = ["","","Twenty","Thirty","Forty","Fifty","Sixty","Seventy","Eighty","Ninety"];

function enBelow1000(n: number): string {
  if (n === 0) return "";
  if (n < 20) return EN_ONES[n];
  if (n < 100) return `${EN_TENS[Math.floor(n/10)]}${n%10 ? " " + EN_ONES[n%10] : ""}`;
  return `${EN_ONES[Math.floor(n/100)]} Hundred${n%100 ? " " + enBelow1000(n%100) : ""}`;
}
function enInt(n: number): string {
  if (n === 0) return "Zero";
  const units = ["","Thousand","Million","Billion"];
  let out = "", i = 0;
  while (n > 0 && i < units.length) {
    const c = n % 1000;
    if (c) out = `${enBelow1000(c)}${units[i] ? " " + units[i] : ""}${out ? " " + out : ""}`;
    n = Math.floor(n / 1000); i++;
  }
  return out.trim();
}
export function amountInWordsEnSAR(amount: number): string {
  const v = Math.max(0, Number(amount) || 0);
  const r = Math.floor(v);
  const h = Math.round((v - r) * 100);
  return `${enInt(r)} Saudi Riyal${r === 1 ? "" : "s"}${h ? ` and ${enInt(h)} Halalas` : ""} Only`;
}

// Arabic — simplified positional converter.
const AR_ONES = ["","واحد","اثنان","ثلاثة","أربعة","خمسة","ستة","سبعة","ثمانية","تسعة",
  "عشرة","أحد عشر","اثنا عشر","ثلاثة عشر","أربعة عشر","خمسة عشر","ستة عشر","سبعة عشر","ثمانية عشر","تسعة عشر"];
const AR_TENS = ["","","عشرون","ثلاثون","أربعون","خمسون","ستون","سبعون","ثمانون","تسعون"];
const AR_HUND = ["","مائة","مائتان","ثلاثمائة","أربعمائة","خمسمائة","ستمائة","سبعمائة","ثمانمائة","تسعمائة"];

function arBelow1000(n: number): string {
  if (n === 0) return "";
  const parts: string[] = [];
  const h = Math.floor(n/100); const rest = n%100;
  if (h) parts.push(AR_HUND[h]);
  if (rest) {
    if (rest < 20) parts.push(AR_ONES[rest]);
    else {
      const t = Math.floor(rest/10), o = rest%10;
      if (o) parts.push(`${AR_ONES[o]} و${AR_TENS[t]}`);
      else parts.push(AR_TENS[t]);
    }
  }
  return parts.join(" و");
}
function arInt(n: number): string {
  if (n === 0) return "صفر";
  const chunks: [number, string][] = [
    [1_000_000_000, "مليار"],
    [1_000_000, "مليون"],
    [1_000, "ألف"],
  ];
  const out: string[] = [];
  for (const [d, label] of chunks) {
    const q = Math.floor(n / d);
    if (q) { out.push(`${arBelow1000(q)} ${label}`); n -= q * d; }
  }
  if (n) out.push(arBelow1000(n));
  return out.join(" و");
}
export function amountInWordsArSAR(amount: number): string {
  const v = Math.max(0, Number(amount) || 0);
  const r = Math.floor(v);
  const h = Math.round((v - r) * 100);
  const main = `${arInt(r)} ريال سعودي`;
  return h ? `${main} و ${arInt(h)} هللة فقط لا غير` : `${main} فقط لا غير`;
}
