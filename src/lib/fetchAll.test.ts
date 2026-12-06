import { describe, expect, it } from 'vitest';
import { fetchAllRows } from './fetchAll';

const source = (n: number) => {
  const rows = Array.from({ length: n }, (_, i) => i);
  const calls: [number, number][] = [];
  const page = async (from: number, to: number) => { calls.push([from, to]); return { data: rows.slice(from, to + 1), error: null }; };
  return { page, calls };
};

describe('fetchAllRows', () => {
  it('reads past the 1000 row page', async () => {
    const s = source(2350);
    const r = await fetchAllRows(s.page);
    expect(r.data).toHaveLength(2350);
    expect(r.data?.[2349]).toBe(2349);
    expect(s.calls).toEqual([[0, 999], [1000, 1999], [2000, 2999]]);
  });
  it('asks once more when the last page is exactly full, and once only for a short history', async () => {
    const full = source(1000);
    expect((await fetchAllRows(full.page)).data).toHaveLength(1000);
    expect(full.calls).toHaveLength(2);
    const short = source(12);
    expect((await fetchAllRows(short.page)).data).toHaveLength(12);
    expect(short.calls).toHaveLength(1);
  });
  it('returns the error and no partial list when a page fails', async () => {
    let n = 0;
    const r = await fetchAllRows(async () => (n++ ? { data: null, error: { message: 'down' } } : { data: Array(1000).fill(1), error: null }));
    expect(r).toEqual({ data: null, error: { message: 'down' } });
  });
  it('stops at the ceiling', async () => {
    const r = await fetchAllRows(async () => ({ data: Array(10).fill(1), error: null }), 10, 30);
    expect(r.data).toHaveLength(30);
  });
});
