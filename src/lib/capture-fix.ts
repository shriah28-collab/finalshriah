// html2canvas finds the text baseline with a tiny <img> it adds to <body>. Tailwind makes every img
// "display:block", which breaks that measurement and draws text lower than it should be.
export async function withInlineProbeImg<T>(run: () => Promise<T>): Promise<T> {
  const style = document.createElement("style");
  style.textContent = 'body>div>img[width="1"][height="1"]{display:inline!important}';
  document.head.appendChild(style);
  try { return await run(); } finally { style.remove(); }
}
