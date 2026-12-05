import { describe, it, expect } from 'vitest';
import { analyzeBehavior, coachDay, tradesByDay } from './futuresInsights';

let id = 0;
const t = (day: string, time: string, pnl: number, extra: any = {}) => ({
  id: `t${id++}`, userId: 'u', date: new Date(`${day}T${time}:00`).toISOString(), symbol: 'MES', direction: 'LONG', contracts: 1, entry: 1, exit: 2,
  tickSize: 0.25, tickValue: 1.25, ticks: 0, points: 0, grossPnl: pnl, fees: 0, pnl, isPositive: pnl >= 0, createdAt: '', ...extra,
}) as any;

describe('analyzeBehavior', () => {
  const trades = [
    t('2026-11-02', '09:30', 100), t('2026-11-02', '10:00', -50), t('2026-11-02', '10:30', -80, { mistakes: ['Revenge Trade'] }),
    t('2026-11-03', '09:30', 120), t('2026-11-03', '10:00', -40), t('2026-11-03', '10:30', -60),
  ];
  const b = analyzeBehavior(trades, [{ id: 'j', userId: 'u', date: '2026-11-02', planFollowed: false }, { id: 'k', userId: 'u', date: '2026-11-03', planFollowed: true }]);

  it('groups trades by local day in time order', () => {
    const m = tradesByDay(trades);
    expect(m.size).toBe(2);
    expect(m.get('2026-11-02')!.map(x => x.pnl)).toEqual([100, -50, -80]);
  });
  it('separates trades taken after a loss from those after a win', () => {
    expect(b.afterLoss.trades).toBe(2); expect(b.afterLoss.net).toBe(-140);
    expect(b.afterWin.trades).toBe(2); expect(b.afterWin.net).toBe(-90);
    expect(b.firstOfDay.winRate).toBe(100);
  });
  it('finds the best daily cut-off and prices it as a what-if', () => {
    expect(b.bestStopAfter).toBe(1);
    const w = b.whatIfs.find(x => x.label.startsWith('Stopping after 1'))!;
    expect(w.result).toBe(220); expect(w.delta).toBe(230);
  });
  it('prices mistakes and plan adherence', () => {
    expect(b.mistakes[0]).toEqual({ key: 'Revenge Trade', count: 1, net: -80 });
    expect(b.onPlan!.net).toBe(20); expect(b.offPlan!.net).toBe(-30);
    expect(b.score).toBeGreaterThanOrEqual(0); expect(b.score).toBeLessThanOrEqual(100);
  });
  it('handles no trades', () => {
    const e = analyzeBehavior([]);
    expect(e.score).toBe(0); expect(e.whatIfs).toEqual([]); expect(e.byTradeNumber).toEqual([]);
  });
});

describe('coachDay', () => {
  const history = ['02', '03', '04', '05', '06'].flatMap(d => [t(`2026-11-${d}`, '09:30', 100), t(`2026-11-${d}`, '10:00', -50), t(`2026-11-${d}`, '10:30', -80)]);
  it('flags trades past the usual cut-off and after a loss', () => {
    const day = [t('2026-11-09', '09:30', 90), t('2026-11-09', '10:00', -40), t('2026-11-09', '10:20', -70)];
    const notes = coachDay(day, [...history, ...day], false).map(n => n.text).join(' | ');
    expect(notes).toContain('stopping after 1 trade');
    expect(notes).toContain('straight after a loss');
  });
  it('stays quiet without enough history', () => {
    expect(coachDay([], [], true)).toEqual([]);
    expect(coachDay([t('2026-11-09', '09:30', 90)], [], true)[0].tone).toBe('info');
  });
});
