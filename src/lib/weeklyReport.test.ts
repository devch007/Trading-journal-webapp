import { describe, it, expect } from 'vitest';
import { overall, type CoachTrade } from './coachContext';
import { compareWeeks, dayRows, isSameWeek, lastTradedWeek, notesKey, shiftWeek, topTrades, tradesInWeek, weekEnd, weekKey, weekLabel, weekStart, weekHeadline, weekTakeaways, tradedWeeks, weekCurve, compareHeadline, compareChanges } from './weeklyReport';

let seq = 0;
const t = (date: string, pnl: number, extra: Partial<CoachTrade> = {}): CoachTrade =>
  ({ id: `t${++seq}`, at: new Date(date), src: 'futures', symbol: 'MNQ', long: true, pnl, tags: [], mistakes: [], feelings: [], ...extra });

// Week of Mon Nov 30 to Sun Dec 6, 2026, and the week before it
const rows = [
  t('2026-11-23T10:00:00', 100), t('2026-11-24T10:00:00', -50),
  t('2026-11-29T23:59:00', 10),                                   // Sunday night, still the earlier week
  t('2026-11-30T00:00:00', 200),                                  // first minute of Monday
  t('2026-12-02T09:30:00', -80), t('2026-12-02T14:00:00', 40),
  t('2026-12-06T23:30:00', -20),                                  // Sunday night, still this week
  t('2026-12-07T00:05:00', 999),                                  // next Monday
];
const wk = weekStart(new Date('2026-12-03T12:00:00'));

describe('week boundaries', () => {
  it('starts on Monday and ends on Sunday', () => {
    expect(weekKey(wk)).toBe('2026-11-30');
    expect(wk.getDay()).toBe(1);
    expect(wk.getHours()).toBe(0);
    expect(weekEnd(wk).getDay()).toBe(0);
    expect(weekKey(weekEnd(wk))).toBe('2026-11-30');
  });
  it('puts a Sunday in the week that began the Monday before', () => {
    expect(weekKey(new Date('2026-12-06T18:00:00'))).toBe('2026-11-30');
    expect(weekKey(new Date('2026-12-07T00:00:00'))).toBe('2026-12-07');
    expect(isSameWeek(new Date('2026-11-30T00:00:00'), new Date('2026-12-06T23:59:59'))).toBe(true);
    expect(isSameWeek(new Date('2026-12-06T23:59:59'), new Date('2026-12-07T00:00:00'))).toBe(false);
  });
  it('moves by whole weeks', () => {
    expect(weekKey(shiftWeek(wk, -1))).toBe('2026-11-23');
    expect(weekKey(shiftWeek(wk, 1))).toBe('2026-12-07');
    expect(weekKey(shiftWeek(new Date('2026-12-03T15:00:00'), 5))).toBe('2027-01-04');
  });
  it('labels the range', () => {
    expect(weekLabel(wk)).toBe('Nov 30 – Dec 6, 2026');
    expect(weekLabel(new Date('2026-12-09T00:00:00'))).toBe('Dec 7 – 13, 2026');
    expect(weekLabel(new Date('2026-12-30T00:00:00'))).toBe('Dec 28, 2026 – Jan 3, 2027');
  });
  it('keeps only the trades inside the week', () => {
    expect(tradesInWeek(rows, wk).map(x => x.pnl)).toEqual([200, -80, 40, -20]);
    expect(tradesInWeek(rows, shiftWeek(wk, -1)).map(x => x.pnl)).toEqual([100, -50, 10]);
    expect(tradesInWeek(rows, shiftWeek(wk, 3))).toEqual([]);
  });
});

describe('day rows', () => {
  it('gives seven days from Monday with counts, wins, net and a running total', () => {
    const d = dayRows(rows, wk);
    expect(d.map(x => x.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(d.map(x => x.n)).toEqual([1, 0, 2, 0, 0, 0, 1]);
    expect(d.map(x => x.wins)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(d.map(x => x.net)).toEqual([200, 0, -40, 0, 0, 0, -20]);
    expect(d.map(x => x.running)).toEqual([200, 200, 160, 160, 160, 160, 140]);
    expect(d[6].running).toBe(overall(tradesInWeek(rows, wk)).net);
  });
  it('is all zeros for an empty week', () => {
    const d = dayRows([], wk);
    expect(d).toHaveLength(7);
    expect(d.every(x => x.n === 0 && x.net === 0 && x.running === 0)).toBe(true);
  });
});

describe('week over week', () => {
  const cur = overall(tradesInWeek(rows, wk)), prev = overall(tradesInWeek(rows, shiftWeek(wk, -1)));
  it('reports the change and whether it helps', () => {
    const c = compareWeeks(cur, prev);
    expect(c.net).toEqual({ diff: 80, verdict: 'better' });           // 140 vs 60
    expect(c.n).toEqual({ diff: 1, verdict: 'neutral' });             // more trades is neither good nor bad
    expect(c.wr!.diff).toBeCloseTo(50 - 200 / 3);
    expect(c.wr!.verdict).toBe('worse');
    expect(c.pf!.diff).toBeCloseTo(240 / 100 - 110 / 50);
    expect(c.avgWin).toEqual({ diff: 65, verdict: 'better' });        // 120 vs 55
    expect(c.avgLoss).toEqual({ diff: 0, verdict: 'same' });          // 50 vs 50
  });
  it('counts a bigger average loss as worse', () => {
    const big = overall([t('2026-12-01T10:00:00', 100), t('2026-12-01T11:00:00', -90)]);
    expect(compareWeeks(big, prev).avgLoss).toEqual({ diff: 40, verdict: 'worse' });
    expect(compareWeeks(prev, big).avgLoss).toEqual({ diff: -40, verdict: 'better' });
  });
  it('has nothing to compare when either week is empty', () => {
    const empty = overall([]);
    expect(Object.values(compareWeeks(cur, empty)).every(v => v === null)).toBe(true);
    expect(Object.values(compareWeeks(empty, prev)).every(v => v === null)).toBe(true);
  });
  it('skips the metrics a week cannot support', () => {
    const onlyWins = overall([t('2026-12-01T10:00:00', 100), t('2026-12-01T11:00:00', 30)]);
    const c = compareWeeks(onlyWins, prev);
    expect(c.pf).toBeNull();
    expect(c.avgLoss).toBeNull();
    expect(c.avgWin).not.toBeNull();
    expect(c.net).not.toBeNull();
  });
});

describe('best and worst trades', () => {
  it('ranks winners and losers separately', () => {
    const { best, worst } = topTrades(tradesInWeek(rows, wk));
    expect(best.map(x => x.pnl)).toEqual([200, 40]);
    expect(worst.map(x => x.pnl)).toEqual([-80, -20]);
  });
  it('caps each list and does not reorder the input', () => {
    const many = [5, 1, 4, 2, 3, -1, -5, -3, -2, 0].map((p, i) => t(`2026-12-01T1${i}:00:00`, p));
    const before = many.map(x => x.pnl);
    const { best, worst } = topTrades(many);
    expect(best.map(x => x.pnl)).toEqual([5, 4, 3]);
    expect(worst.map(x => x.pnl)).toEqual([-5, -3, -2]);
    expect(many.map(x => x.pnl)).toEqual(before);
  });
});

describe('helpers', () => {
  it('finds the latest earlier week with a trade', () => {
    expect(weekKey(lastTradedWeek(rows, shiftWeek(wk, 4))!)).toBe('2026-12-07');
    expect(weekKey(lastTradedWeek(rows, wk)!)).toBe('2026-11-23');
    expect(lastTradedWeek(rows, shiftWeek(wk, -1))).toBeNull();
  });
  it('keys notes by user and week', () => {
    expect(notesKey('u1', new Date('2026-12-05T10:00:00'))).toBe('tradex_report_notes_u1_2026-11-30');
    expect(notesKey(null, wk)).toBe('tradex_report_notes_anon_2026-11-30');
  });
});

describe('weekTakeaways', () => {
  const mon = new Date(2026, 11, 7);
  const rows = [
    t('2026-12-07T10:00:00', 300, { symbol: 'EURUSD' }), t('2026-12-07T11:00:00', 200, { symbol: 'EURUSD' }),
    t('2026-12-08T10:00:00', -100, { symbol: 'XAUUSD' }), t('2026-12-08T11:00:00', -100, { symbol: 'XAUUSD' }),
    t('2026-12-09T10:00:00', 100, { symbol: 'EURUSD' }),
  ];
  const ids = (l: { id: string; tone: string }[]) => l.map(x => `${x.id}:${x.tone}`);

  it('sums the week up in one line', () => {
    expect(weekHeadline(rows, mon)).toBe('A winning week: +$400 from 5 trades over 3 days, with 3 won and 2 lost.');
    expect(weekHeadline([], mon)).toBe('No trades were logged this week.');
  });
  it('says only what the numbers back', () => {
    const out = weekTakeaways(rows, mon, [t('2026-12-01T10:00:00', 100)]);
    expect(ids(out)).toEqual(['vs-last:good', 'breakeven:good', 'payoff:good', 'best-day:good', 'worst-day:warn', 'best-market:good', 'worst-market:warn']);
    expect(out[0].text).toBe('Better than last week by $300 (+$100 then, +$400 now).');
    expect(out.find(x => x.id === 'worst-market')!.text).toBe('XAUUSD cost the most: -$200 from 2 trades, 0% won.');
  });
  it('flags a loss that undoes several wins, and stays quiet on an empty week', () => {
    const out = weekTakeaways([t('2026-12-07T10:00:00', 50), t('2026-12-07T11:00:00', 50), t('2026-12-08T10:00:00', -300)], mon);
    expect(ids(out)).toContain('big-loss:warn');
    expect(ids(out)).toContain('payoff:warn');
    expect(weekTakeaways([], mon)).toEqual([]);
  });
});

describe('comparing weeks', () => {
  const mon = new Date(2026, 11, 7);
  const rows = [t('2026-12-07T12:00:00', 100), t('2026-12-09T00:00:00', -40), t('2026-11-30T10:00:00', 20)];
  it('lists traded weeks, newest first', () => {
    expect(tradedWeeks(rows).map(weekKey)).toEqual(['2026-12-07', '2026-11-30']);
  });
  it('draws a running total on a Monday-to-Sunday axis', () => {
    expect(weekCurve(rows, mon)).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 100 }, { x: 2, y: 60 }, { x: 7, y: 60 }]);
    expect(weekCurve(rows, mon, new Date(2026, 11, 10))).toEqual([{ x: 0, y: 0 }, { x: 0.5, y: 100 }, { x: 2, y: 60 }, { x: 3, y: 60 }]);
    expect(weekCurve([], mon)).toEqual([{ x: 0, y: 0 }, { x: 7, y: 0 }]);
  });
  it('says who is ahead', () => {
    const a = tradesInWeek(rows, mon), b = tradesInWeek(rows, shiftWeek(mon, -1));
    expect(compareHeadline(a, b, 'Nov 30 – Dec 6')).toBe('Ahead of Nov 30 – Dec 6 by $40.');
    expect(compareHeadline(b, a, 'last week')).toBe('Behind last week by $40.');
    expect(compareHeadline([], [], 'x')).toBe('Neither week has any trades.');
  });
});

describe('compareChanges', () => {
  const a = [t('2026-12-07T10:00:00', -300, { symbol: 'XAUUSD' }), t('2026-12-07T11:00:00', -200, { symbol: 'XAUUSD' }), t('2026-12-08T10:00:00', -100, { symbol: 'XAUUSD' }), t('2026-12-08T11:00:00', 150, { symbol: 'EURUSD' })];
  const b = [t('2026-11-30T10:00:00', 100, { symbol: 'XAUUSD' }), t('2026-12-01T10:00:00', 50, { symbol: 'EURUSD' }), t('2026-12-01T11:00:00', -40, { symbol: 'EURUSD' })];
  it('puts the biggest money change first and stays within the limit', () => {
    const out = compareChanges(a, b);
    expect(out.length).toBeLessThanOrEqual(3);
    expect(out[0]).toEqual({ id: 'down-XAUUSD', tone: 'warn', text: 'XAUUSD went from +$100 to -$600 (3 trades, up from 1).' });
    expect(out.map(x => x.id)).toContain('loss-size');
  });
  it('says nothing when one side has no trades', () => {
    expect(compareChanges(a, [])).toEqual([]);
    expect(compareChanges([], b)).toEqual([]);
  });
});
