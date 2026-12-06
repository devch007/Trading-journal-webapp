import { describe, it, expect } from 'vitest';
import { buildCoachContext, findInsights, normalize, overall } from './coachContext';

const fut = (id: string, date: string, pnl: number, extra: any = {}) => ({
  id, userId: 'u', date, symbol: 'MNQ', direction: 'LONG', contracts: 1, entry: 100, exit: 101, tickSize: 0.25, tickValue: 0.5,
  ticks: 4, points: 1, grossPnl: pnl, fees: 1, pnl, isPositive: pnl > 0, ...extra,
}) as any;
const cfd = (id: string, date: string, pnl: number) => ({ id, userId: 'u', date, symbol: 'XAUUSD', action: 'SELL', size: '0.1', result: '', isPositive: pnl > 0, pnl, createdAt: date }) as any;

const data = {
  cfd: [cfd('1', '2026-12-01T09:00:00', 120)],
  fut: [
    fut('a', '2026-12-02T10:00:00', -200, { mistakes: ['Revenge Trade'], emotions: ['😤'], tags: ['IMPORTED', 'A+'], notes: 'chased it' }),
    fut('b', '2026-12-02T10:30:00', -100, { mistakes: ['Revenge Trade'] }),
    fut('c', '2026-12-03T10:00:00', 300),
  ],
};

describe('coach context', () => {
  it('merges both journals in time order and hides import tags', () => {
    const rows = normalize(data);
    expect(rows.map(r => r.id)).toEqual(['c-1', 'f-a', 'f-b', 'f-c']);
    expect(rows[1].tags).toEqual(['A+']);
    expect(rows[1].feelings).toEqual(['Frustrated']);
    expect(rows[0].long).toBe(false);
  });

  it('computes the overall numbers', () => {
    const o = overall(normalize(data));
    expect(o.net).toBe(120);
    expect(o.wins).toBe(2);
    expect(o.losses).toBe(2);
    expect(Math.round(o.breakeven!)).toBe(42);
    expect(o.worstRun).toBe(2);
  });

  it('finds the costly mistake and the trade after a loss', () => {
    const ids = findInsights(normalize(data)).map(i => i.id);
    expect(ids).toContain('mistake');
    expect(ids).toContain('edge');
  });

  it('writes a statement with every trade, tags and notes', () => {
    const text = buildCoachContext(data, new Date('2026-12-06T12:00:00'));
    expect(text).toContain('4 trades: 1 CFD/forex, 3 futures');
    expect(text).toContain('Revenge Trade: 2 trades, net -$300');
    expect(text).toContain('note: chased it');
    expect(text).toContain('TRADE LOG (all 4');
    expect(text).not.toContain('IMPORTED');
  });

  it('handles an empty journal', () => {
    expect(buildCoachContext({ cfd: [], fut: [] })).toContain('No trades have been logged yet');
    expect(findInsights([])).toEqual([]);
  });
});
