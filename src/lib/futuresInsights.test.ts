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

import { behaviourReport, tagReport, prefersR } from './futuresInsights';

describe('behaviourReport', () => {
  const trades = [
    t('2026-11-02', '09:30', -50, { durationMinutes: 5 }), t('2026-11-02', '09:37', -80, { durationMinutes: 2 }), t('2026-11-02', '10:30', 200),
    t('2026-11-03', '09:30', 100), t('2026-11-03', '10:00', -40), t('2026-11-03', '10:20', 60), t('2026-11-03', '11:00', -300),
  ];
  const r = behaviourReport(trades);
  it('buckets the wait after a loss from the previous exit', () => {
    expect(r.wait.map(w => w.dots.length)).toEqual([1, 0, 1, 1]); // 2 min, 20 min, 51 min
    expect(r.wait[0].net).toBe(-80);
  });
  it('ranks trades by their order in the day and prices a daily limit', () => {
    expect(r.tradeOfDay.map(x => x.label)).toEqual(['1st trade', '2nd trade', '3rd trade', '4th trade']);
    expect(r.limitCost[3]).toBe(-300); expect(r.limitCost[1]).toBe(-160);
  });
  it('tracks how days end after the first trade', () => {
    const d = r.dayAfter[1];
    expect(d.lost.days.length).toBe(1); expect(d.lost.green).toBe(1); expect(d.lost.restNet).toBe(120);
    expect(d.won.days.length).toBe(1); expect(d.won.green).toBe(0); expect(d.won.restNet).toBe(-280);
  });
  it('measures drawdown from the running high', () => {
    expect(r.drawdown.deepest).toBe(-300); expect(r.drawdown.current).toBe(-300);
    expect(r.drawdown.series[1].dd).toBe(-50);
  });
  it('uses dollars unless most trades have a planned risk', () => {
    expect(r.useR).toBe(false);
    expect(prefersR([t('2026-11-02', '09:30', 10, { rMultiple: 1 })])).toBe(true);
  });
});

describe('tagReport', () => {
  it('combines tags, feelings and mistakes and hides import markers', () => {
    const { tags } = tagReport([
      t('2026-11-02', '09:30', 100, { tags: ['IMPORTED', 'A+'], emotions: ['🧘'] }),
      t('2026-11-02', '10:30', -60, { mistakes: ['FOMO Entry'], emotions: ['🧘'] }),
    ]);
    expect(tags.map(x => x.id)).toEqual(['Tag:A+', 'Feeling:🧘 Calm', 'Mistake:FOMO Entry']);
    const calm = tags[1];
    expect(calm.n).toBe(2); expect(calm.winRate).toBe(50); expect(calm.net).toBe(40); expect(calm.trend).toEqual([0, 100, 40]); expect(calm.avgRR).toBe(1.67);
  });
});
