/**
 * Supabase returns at most 1000 rows per request, so a plain `select()` silently drops rows on
 * large tables and every total built from it is too small. Wrap such reads:
 *
 *   const { data, error } = await fetchAllRows(() => supabase.from("shop_entries").select("*").eq("is_deleted", false));
 *
 * It pages through the whole result (1000 at a time, tie-broken by `id` so pages never overlap)
 * and returns the same `{ data, error }` shape, so the calling code does not change.
 */
export async function fetchAllRows<T = any>(build: () => any): Promise<{ data: T[] | null; error: any }> {
  const rows: T[] = [];
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await build().order("id").range(offset, offset + 999);
    if (error) return { data: null, error };
    rows.push(...((data ?? []) as T[]));
    if ((data ?? []).length < 1000) return { data: rows, error: null };
  }
}
