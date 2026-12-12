import { describe, expect, it } from 'vitest';
import { accountOptions, buildShots, dayOptions, fillSlots, filterShots, monthOptions, orderFiles, shotPrompt, withoutChart } from './screenshots';
import { parseCoachImage, withImage } from '../../api/lib/coachImage';

const cfd: any[] = [
  { id: '1', accountId: 'a', date: '2026-12-01T10:00:00Z', symbol: 'EURUSD', action: 'BUY', pnl: 120, createdAt: '2026-12-01T10:00:00Z' },
  { id: '2', accountId: 'a', date: '2026-12-02T10:00:00Z', symbol: 'XAUUSD', action: 'SELL', pnl: -40, createdAt: '2026-12-02T10:00:00Z' },
  { id: '3', accountId: 'b', date: '2026-12-03T10:00:00Z', symbol: 'GBPJPY', action: 'BUY', pnl: 10, createdAt: '2026-12-03T10:00:00Z' },
];
const fut: any[] = [
  { id: '1', accountId: 'fa', date: '2026-12-04T15:00:00Z', symbol: 'NQ', direction: 'SHORT', contracts: 2, entry: 21500, exit: 21480, pnl: 800, setup: 'FVG Retest', mistakes: ['FOMO Entry'], rMultiple: 2 },
];
const d = { cfd, fut, cfdAccounts: [{ id: 'a', name: 'FTMO' }, { id: 'b', name: 'Personal' }] as any, futAccounts: [{ id: 'fa', name: 'Apex' }] as any };
const shots = buildShots(d, { cfd: new Set(['1', '2']), fut: new Set(['1']) });

describe('screenshots', () => {
  it('keeps only trades with a chart, newest first', () => {
    expect(shots.map(s => s.id)).toEqual(['f-1', 'c-2', 'c-1']);
    expect(shots[0]).toMatchObject({ rawId: '1', accountId: 'fa', account: 'Apex', src: 'futures' });
  });

  it('lists the accounts that have charts, per market', () => {
    expect(accountOptions(shots, 'all').map(o => [o.value, o.label, o.n])).toEqual([['cfd:a', 'FTMO · CFD', 2], ['futures:fa', 'Apex · Futures', 1]]);
    expect(accountOptions(shots, 'futures')).toEqual([{ value: 'futures:fa', label: 'Apex', n: 1 }]);
    expect(filterShots(shots, { market: 'all', account: 'cfd:a', outcome: 'all' }).map(s => s.id)).toEqual(['c-2', 'c-1']);
  });

  it('filters by market and result', () => {
    expect(filterShots(shots, { market: 'cfd', account: 'all', outcome: 'loss' }).map(s => s.id)).toEqual(['c-2']);
    expect(filterShots(shots, { market: 'futures', account: 'all', outcome: 'win' }).map(s => s.id)).toEqual(['f-1']);
  });

  it('lists months with charts and filters by one', () => {
    const older = buildShots({ ...d, cfd: [...cfd, { id: '9', accountId: 'a', date: '2026-11-20T10:00:00Z', symbol: 'EURUSD', action: 'BUY', pnl: 5, createdAt: '2026-11-20T10:00:00Z' }] }, { cfd: new Set(['1', '9']), fut: new Set(['1']) });
    expect(monthOptions(older, 'all')).toEqual([{ value: '2026-12', label: 'December 2026', n: 2 }, { value: '2026-11', label: 'November 2026', n: 1 }]);
    expect(monthOptions(older, 'futures').map(m => m.value)).toEqual(['2026-12']);
    expect(filterShots(older, { market: 'all', account: 'all', outcome: 'all', month: '2026-11' }).map(s => s.id)).toEqual(['c-9']);
  });

  it('finds the trades with no chart, oldest first, by day', () => {
    const none = withoutChart(d, { cfd: new Set(['1']), fut: new Set() });
    expect(none.map(s => s.id)).toEqual(['c-2', 'c-3', 'f-1']);
    expect(none[0].addedAt).toBe(Date.parse('2026-12-02T10:00:00Z'));
    expect(dayOptions(none.filter(s => s.src === 'cfd')).map(o => [o.value, o.n])).toEqual([['2026-12-03', 1], ['2026-12-02', 1]]);
  });

  it('places dropped pictures on the empty trades in the order they were taken', () => {
    const files = [{ name: 'shot 10.png', lastModified: 5 }, { name: 'shot 2.png', lastModified: 5 }, { name: 'first.png', lastModified: 1 }];
    expect(orderFiles(files).map(f => f.name)).toEqual(['first.png', 'shot 2.png', 'shot 10.png']);
    expect(fillSlots(['a', 'b', 'c'], new Set(['b']), 2)).toEqual({ ids: ['a', 'c'], left: 0 });
    expect(fillSlots(['a', 'b'], new Set(['a']), 3)).toEqual({ ids: ['b'], left: 2 });
  });

  it('tells the coach about the trade, and when there is no picture', () => {
    const p = shotPrompt(shots[0], true);
    expect(p).toContain('Futures NQ'); expect(p).toContain('+$800'); expect(p).toContain('FOMO Entry'); expect(p).toContain('attached to their first message');
    expect(shotPrompt(shots[0], false)).toContain('you cannot see the chart');
  });
});

describe('coach picture', () => {
  const b64 = 'A'.repeat(80);
  it('accepts a picture data URL and nothing else', () => {
    expect(parseCoachImage(`data:image/jpg;base64,${b64}`)).toEqual({ media_type: 'image/jpeg', data: b64 });
    expect(parseCoachImage(`data:image/png;base64,${b64}`)?.media_type).toBe('image/png');
    expect(parseCoachImage('https://example.com/a.png')).toBeNull();
    expect(parseCoachImage(`data:text/html;base64,${b64}`)).toBeNull();
    expect(parseCoachImage(`data:image/png;base64,${b64}"onload="x`)).toBeNull();
    expect(parseCoachImage({})).toBeNull();
  });

  it('puts the picture in front of the first question only', () => {
    const turns = [{ role: 'user' as const, content: 'Review this' }, { role: 'assistant' as const, content: 'ok' }, { role: 'user' as const, content: 'and the stop?' }];
    const out = withImage(turns, parseCoachImage(`data:image/png;base64,${b64}`));
    expect(Array.isArray(out[0].content) && (out[0].content as any[]).map(p => p.type)).toEqual(['image', 'text']);
    expect(out[2].content).toBe('and the stop?');
    expect(withImage(turns, null)).toBe(turns);
  });
});
