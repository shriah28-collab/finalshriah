/** Shared file-action gates. Data remains RLS scoped.
 * statement = History tab (history.* keys) · daily = Daily Entries main export (daily_export.* keys) · entry = one entry only. */
export function pmExportAccess(keys: Iterable<string>, admin = false, scope: "statement" | "entry" | "daily" = "statement") {
  const g = new Set(keys);
  const individual = scope === "entry" && g.has("daily.view") && g.has("daily.export_entry");
  const daily = scope === "daily" && g.has("daily.view");
  const pdf = admin || individual || (daily ? g.has("daily_export.export_pdf") : g.has("history.export_pdf") && scope === "statement" || scope === "entry" && (g.has("history.export_pdf") || g.has("daily_export.export_pdf")));
  const images = admin || individual || (daily ? g.has("daily_export.export_images") : g.has("history.export_images") && scope === "statement" || scope === "entry" && (g.has("history.export_images") || g.has("daily_export.export_images")));
  const share = admin || (scope === "statement" && g.has("history.share_statement")) || (daily && g.has("daily_export.share_statement")) || (scope === "entry" && g.has("daily.share_entry"));
  return { pdf, images, share, print: admin || (scope !== "daily" && g.has("history.print")), any: pdf || images };
}
