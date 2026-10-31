// jsPDF 4 shapes complex scripts natively (fontkit layout engine): Arabic text must be
// passed as raw logical-order strings — pre-reshaping or manual bidi reversal breaks it.
// Wrapping happens first (splitTextToSize / autoTable linebreak), and each rendered line
// is shaped by jsPDF itself, which keeps RTL line order and connected letters correct.
const ARABIC_RE = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;

/** True when the string contains Arabic characters (used for right-alignment decisions only). */
export const hasArabic = (value: string) => ARABIC_RE.test(value);
