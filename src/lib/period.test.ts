import { describe, it, expect } from 'vitest';
import type { CoachTrade } from './coachContext';
import { buckets, dailyNets, lastTradedBefore, periodCurve, periodOf, samePeriod, shiftPeriod, tradedPeriods, tradesIn } from './period';

let seq = 0;
const t = (date: string, pnl: number): CoachTrade => ({ id: `p${++seq}`, at: new Date(date), src: 'cfd', symbol: 'EURUSD', long: true, pnl, tags: [], mistakes: [], feelings: [] });
const rows = [t('2026-11-30T10:00:00', 20), t('2026-12-01T12:00:00', 100), t('2026-12-07T10:00:00', -40), t('2026-12-31T23:00:00', 10), t('2027-01-01T01:00:00', 5)];

describe('periods', () => {
  it('names weeks and months', () => {
    const w = periodOf('week', new Date(2026, 11, 9)), m = periodOf('month', new Date(2026, 11, 9));
    expect([w.key, w.label, w.days]).toEqual(['2026-12-07', 'Dec 7 – 13, 2026', 7]);
    expect([m.key, m.label, m.days]).toEqual(['2026-12', 'December 2026', 31]);
    expect(shiftPeriod(m, -1).key).toBe('2026-11');
    expect(shiftPeriod(w, 1).key).toBe('2026-12-14');
    expect(samePeriod(w, periodOf('week', new Date(2026, 11, 13, 23)))).toBe(true);
  });
  it('keeps trades inside the period, to the last second', () => {
    const m = periodOf('month', new Date(2026, 11, 9));
    expect(tradesIn(rows, m).map(x => x.pnl)).toEqual([100, -40, 10]);
    expect(tradedPeriods(rows, 'month').map(p => p.key)).toEqual(['2027-01', '2026-12', '2026-11']);
    expect(lastTradedBefore(rows, m)!.key).toBe('2026-11');
    expect(lastTradedBefore(rows, periodOf('month', new Date(2026, 10, 1)))).toBeNull();
  });
  it('splits a week into days and a month into its calendar weeks', () => {
    const w = buckets(rows, periodOf('week', new Date(2026, 11, 1)));
    expect(w.map(b => b.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(w.map(b => b.running)).toEqual([20, 120, 120, 120, 120, 120, 120]);
    const m = buckets(rows, periodOf('month', new Date(2026, 11, 9)));
    expect(m.map(b => b.label)).toEqual(['Dec 1 – 6', 'Dec 7 – 13', 'Dec 14 – 20', 'Dec 21 – 27', 'Dec 28 – 31']);
    expect(m.map(b => b.short)[4]).toBe('Week 5');
    expect(m.map(b => b.net)).toEqual([100, -40, 0, 0, 10]);
    expect(m[4].running).toBe(70);
  });
  it('gives one entry per day and a curve on a day axis', () => {
    const m = periodOf('month', new Date(2026, 11, 9));
    const d = dailyNets(rows, m);
    expect(d.length).toBe(31);
    expect([d[0].net, d[6].net, d[30].net]).toEqual([100, -40, 10]);
    expect(periodCurve(rows, periodOf('week', new Date(2026, 11, 7)))).toEqual([{ x: 0, y: 0 }, { x: 10 / 24, y: -40 }, { x: 7, y: -40 }]);
  });
});
