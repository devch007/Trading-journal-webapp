/**
 * Reads every row of a query, a page at a time.
 * The database hands back at most 1000 rows per request, so a single request silently cuts a long history short.
 * `page` runs the query for one range; it must have a stable order (end the ordering with a unique column).
 */
export async function fetchAllRows<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  size = 1000,
  most = 100_000,
): Promise<{ data: T[] | null; error: { message: string } | null }> {
  const all: T[] = [];
  for (let from = 0; from < most; from += size) {
    const { data, error } = await page(from, from + size - 1);
    if (error) return { data: null, error };
    const rows = data || [];
    all.push(...rows);
    if (rows.length < size) break;
  }
  return { data: all, error: null };
}
