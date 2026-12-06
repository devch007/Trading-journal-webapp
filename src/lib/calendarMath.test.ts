import { describe, it, expect } from 'vitest';
import { buildMonth, gridDays, dayKey, groupByDay, intensity, compactMoney } from './calendarMath';

const t = (y: number, m: number, d: number, h: number, pnl: number) => ({ at: new Date(y, m - 1, d, h, 0), pnl });

describe('gridDays', () => {
  it('starts on Monday and covers the month in whole weeks', () => {
    // December 2026 starts on a Tuesday and ends on a Thursday
    const days = gridDays(2026, 11);
    expect(days).toHaveLength(35);
    expect(dayKey(days[0])).toBe('2026-11-30');
    expect(days[0].getDay()).toBe(1);
    expect(dayKey(days[34])).toBe('2027-01-03');
  });
  it('handles a month that starts on Monday and one that starts on Sunday', () => {
    expect(dayKey(gridDays(2026, 5)[0])).toBe('2026-06-01'); // June 2026 starts on a Monday
    const nov = gridDays(2026, 10); // November 2026 starts on a Sunday
    expect(dayKey(nov[0])).toBe('2026-10-26');
    expect(nov).toHaveLength(42);
  });
  it('fits a 28 day February that starts on Monday in four weeks', () => {
    const feb = gridDays(2027, 1);
    expect(feb).toHaveLength(28);
    expect(dayKey(feb[0])).toBe('2027-02-01');
    expect(dayKey(feb[27])).toBe('2027-02-28');
  });
});

describe('buildMonth', () => {
  const rows = [
    t(2026, 12, 1, 15, 100), t(2026, 12, 1, 9, -40.5), // Tue: +59.50
    t(2026, 12, 3, 10, -200),                          // Thu: -200
    t(2026, 12, 7, 23, 50), t(2026, 12, 8, 0, -50),    // Mon night and Tue just after midnight stay apart
    t(2026, 12, 9, 10, 0),                             // flat day
    t(2026, 11, 30, 10, 999),                          // shown in the grid, not part of December
    t(2027, 1, 2, 10, -999),
  ];
  const g = buildMonth(2026, 11, rows, new Date(2026, 11, 3, 8));

  it('totals each day and sorts its trades by time', () => {
    const d1 = g.weeks[0].days[1];
    expect(d1.key).toBe('2026-12-01');
    expect(d1).toMatchObject({ net: 59.5, n: 2, wins: 1, losses: 1, inMonth: true, isToday: false });
    expect(d1.trades.map(x => x.pnl)).toEqual([-40.5, 100]);
    expect(g.weeks[1].days[0]).toMatchObject({ key: '2026-12-07', net: 50, n: 1 });
    expect(g.weeks[1].days[1]).toMatchObject({ key: '2026-12-08', net: -50, n: 1 });
  });
  it('marks today and days outside the month', () => {
    expect(g.weeks[0].days[3]).toMatchObject({ key: '2026-12-03', isToday: true });
    expect(g.weeks[0].days[0]).toMatchObject({ key: '2026-11-30', inMonth: false, net: 999 });
  });
  it('week totals leave out days from other months and add up to the month', () => {
    expect(g.weeks[0]).toMatchObject({ net: -140.5, n: 3, tradingDays: 2 });
    expect(g.weeks[1]).toMatchObject({ net: 0, n: 3, tradingDays: 3 });
    expect(g.weeks[4]).toMatchObject({ net: 0, n: 0, tradingDays: 0 });
    expect(g.weeks.reduce((a, w) => a + w.net, 0)).toBeCloseTo(g.summary.net, 2);
  });
  it('summarises the month', () => {
    const s = g.summary;
    expect(s).toMatchObject({ net: -140.5, trades: 6, tradingDays: 5, greenDays: 2, redDays: 2, flatDays: 1, maxAbs: 200 });
    expect(s.best?.key).toBe('2026-12-01');
    expect(s.worst?.key).toBe('2026-12-03');
    expect(s.avgPerDay).toBe(-28.1);
  });
  it('is empty and safe for a month with no trades', () => {
    const e = buildMonth(2026, 5, rows);
    expect(e.summary).toMatchObject({ net: 0, trades: 0, tradingDays: 0, best: null, worst: null, avgPerDay: 0, maxAbs: 0 });
    expect(e.weeks.every(w => w.days.length === 7)).toBe(true);
  });
  it('rolls a month index past December into the next year', () => {
    const j = buildMonth(2026, 12, rows);
    expect([j.year, j.month]).toEqual([2027, 0]);
    expect(j.summary.net).toBe(-999);
  });
  it('avoids floating point drift in totals', () => {
    const f = buildMonth(2026, 11, [t(2026, 12, 1, 9, 0.1), t(2026, 12, 1, 10, 0.2)]);
    expect(f.summary.net).toBe(0.3);
  });
});

describe('helpers', () => {
  it('skips rows with a bad date', () => {
    expect(groupByDay([{ at: new Date('nope'), pnl: 1 }, t(2026, 12, 1, 9, 1)]).size).toBe(1);
  });
  it('scales intensity to the biggest day', () => {
    expect(intensity(50, 200)).toBe(0.25);
    expect(intensity(-200, 200)).toBe(1);
    expect(intensity(0, 200)).toBe(0);
    expect(intensity(10, 0)).toBe(0);
  });
  it('writes compact money', () => {
    expect(compactMoney(85.4)).toBe('+$85');
    expect(compactMoney(-1234)).toBe('-$1.2k');
    expect(compactMoney(2000)).toBe('+$2k');
    expect(compactMoney(-14250)).toBe('-$14k');
    expect(compactMoney(999.7)).toBe('+$1k');
    expect(compactMoney(0)).toBe('$0');
  });
});
