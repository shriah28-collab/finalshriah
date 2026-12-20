import { describe, expect, it } from "vitest";
import { cleanTags, parseTagList, tagKey, tagLang } from "./tags";

describe("tagKey", () => {
  it("normalises case, spaces, Arabic harakat, tatweel and digits", () => {
    expect(tagKey("  Almarai   Banana ")).toBe("almarai banana");
    expect(tagKey("حَلِيب المَرَاعي")).toBe("حليب المراعي");
    expect(tagKey("المراعـي موز ١٢٥ مل")).toBe("المراعي موز 125 مل");
    expect(tagKey("আলমারাই ১২৫")).toBe("আলমারাই 125");
  });
});

describe("cleanTags", () => {
  const p = { name: "Almarai Banana Milk 125ml", brand: "Almarai", unit: "125ml", barcode: "6281100061502" };
  it("drops duplicates after normalising", () => {
    const out = cleanTags(["Almarai Banana", "almarai  banana", "ALMARAI BANANA"], p);
    expect(out.map((t) => t.key)).toEqual(["almarai banana"]);
  });
  it("never keeps invented long digit codes, keeps the real barcode", () => {
    const out = cleanTags(["9876543210", "6281100061502", "Almarai 125"], p).map((t) => t.tag);
    expect(out).toEqual(["6281100061502", "Almarai 125"]);
  });
  it("tags the script", () => {
    expect(tagLang("حليب")).toBe("ar");
    expect(tagLang("কলার দুধ")).toBe("bn");
    expect(tagLang("Almari Banana")).toBe("latin");
  });
  it("drops one-letter junk and empty strings", () => {
    expect(cleanTags(["a", "", "  ", "ok"], p).map((t) => t.tag)).toEqual(["ok"]);
  });
});

describe("parseTagList", () => {
  it("reads plain JSON and cut-off answers", () => {
    expect(parseTagList('{"tags":["a b","c"]}')).toEqual(["a b", "c"]);
    expect(parseTagList('{"tags":["a b","c d", "e')).toEqual(["a b", "c d"]);
  });
});
