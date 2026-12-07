import { describe, expect, it } from 'vitest';
import { dayRecap, recapOf } from './shareCard';

describe('recapOf', () => {
  const date = new Date('2026-12-07T12:00:00');
  it('adds the day up and names the best and worst trade', () => {
    const c = dayRecap('2026-12-07', [{ symbol: 'NQ', pnl: 420 }, { symbol: 'ES', pnl: -120.5 }, { symbol: 'CL', pnl: 80 }, { symbol: 'GC', pnl: 0 }]);
    expect(c.pnl).toBeCloseTo(379.5);
    expect(c.what).toBe('day');
    expect(c.size).toBe('4 trades');
    expect(c.chip).toEqual({ text: '2W · 1L', up: true });
    expect(c.second).toEqual(['WIN RATE', '50%']);
    expect(c.facts).toEqual([['Best', 'NQ +$420.00'], ['Worst', 'ES -$120.50']]);
  });
  it('keeps every dollar figure out when money is hidden', () => {
    const c = recapOf({ id: 'w', what: 'week', title: 'Dec 7 – 13', date, rows: [{ symbol: 'NQ', pnl: 300 }, { symbol: 'ES', pnl: -100 }] });
    expect(c.bigHidden).toBe('50% won');
    expect(c.secondHidden).toBeNull();
    expect(JSON.stringify([c.bigHidden, c.secondHidden, c.factsHidden, c.chip, c.size])).not.toContain('$');
  });
  it('shows total R only when every trade has one', () => {
    const all = recapOf({ id: 'a', what: 'day', title: 't', date, rows: [{ symbol: 'NQ', pnl: 200, r: 2 }, { symbol: 'ES', pnl: -100, r: -1 }] });
    expect(all.second).toEqual(['TOTAL R', '+1R']);
    expect(all.bigHidden).toBe('+1R');
    expect(all.secondHidden).toEqual(['WIN RATE', '50%']);
    const some = recapOf({ id: 'b', what: 'day', title: 't', date, rows: [{ symbol: 'NQ', pnl: 200, r: 2 }, { symbol: 'ES', pnl: -100 }] });
    expect(some.second).toEqual(['WIN RATE', '50%']);
  });
  it('handles a losing day with no winner, and one trade', () => {
    const c = recapOf({ id: 'c', what: 'day', title: 't', date, rows: [{ symbol: 'NQ', pnl: -50 }] });
    expect(c.size).toBe('1 trade');
    expect(c.chip).toEqual({ text: '0W · 1L', up: false });
    expect(c.facts).toEqual([['Worst', 'NQ -$50.00']]);
  });
});
