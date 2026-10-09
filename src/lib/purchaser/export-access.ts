/** Shared file-action gates. Individual export never grants a bulk statement. Data remains RLS scoped. */
export function pmExportAccess(keys: Iterable<string>, admin = false, scope: "statement" | "entry" = "statement") {
  const granted = new Set(keys);
  const individual = scope === "entry" && granted.has("daily.view") && granted.has("daily.export_entry");
  const pdf = admin || individual || granted.has("history.export_pdf");
  const images = admin || individual || granted.has("history.export_images");
  return { pdf, images, share: admin || granted.has("history.share_statement") || (scope === "entry" && granted.has("daily.share_entry")), print: admin || granted.has("history.print"), any: pdf || images };
}