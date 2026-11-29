// Tutorial videos shown by <TutorialButton id="…" />. `src` is a file in /public/tutorials or a YouTube link; null = not recorded yet.
export const TUTORIALS: Record<string, { title: string; src: string | null }> = {
  price_compare: { title: "Price Compare — how to use", src: "/tutorials/price-compare.mp4" },
  purchase_tax: { title: "Purchase Tax Management — how to use", src: "/tutorials/purchase-tax.mp4" },
};
