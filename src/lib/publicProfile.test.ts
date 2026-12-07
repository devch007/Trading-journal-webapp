import { describe, expect, it } from 'vitest';
import type { CoachTrade } from './coachContext';
import { buildSnapshot, canon, cleanHandle, cleanLink, defaultSettings, handleProblem, readSettings, readSnapshot, SECTIONS } from './publicProfile';

const NOW = new Date(2026, 11, 7, 18, 0);
let n = 0;
const t = (day: string, pnl: number, o: Partial<CoachTrade> = {}): CoachTrade => ({
  id: `t${n++}`, at: new Date(`${day}T10:30:00`), src: 'futures', symbol: 'NQ', long: true, pnl, tags: [], mistakes: [], feelings: [], ...o,
});
const rows = [
  t('2026-11-30', 400, { r: 2 }), t('2026-12-01', -100, { r: -1, symbol: 'ES', long: false }), t('2026-12-01', 300, { r: 1.5 }),
  t('2026-12-02', -200, { r: -1, setup: 'Sweep' }), t('2026-12-03', 600, { r: 3, setup: 'Sweep' }), t('2025-01-10', 1000, { src: 'cfd', symbol: 'XAUUSD' }),
];
const everything = () => ({ ...defaultSettings('Asha'), show: Object.fromEntries(SECTIONS.map(([id]) => [id, true])) as any });

describe('buildSnapshot', () => {
  it('adds up the headline numbers', () => {
    const s = buildSnapshot(rows, { ...everything(), money: true }, NOW);
    expect(s.stats).toMatchObject({ trades: 6, net: 2000, days: 5, green: 80, pf: 7.67 });
    expect(s.markets).toEqual(['CFD', 'Futures']);
    expect(s.since).toBe('2025-01');
    expect(s.equity!.at(-1)).toEqual({ d: '2026-12-03', v: 2000 });
    expect(s.streaks).toMatchObject({ win: 2, loss: 1, now: 1 });
  });

  it('never sends a dollar figure when amounts are hidden', () => {
    const s = buildSnapshot(rows, everything(), NOW);
    expect(s.money).toBe(false);
    expect(s.stats).not.toHaveProperty('net');
    expect(s.stats).not.toHaveProperty('avgWin');
    const amounts = [...s.equity!, ...s.heat!, ...s.months!, ...s.weekdays!, ...s.hours!, ...s.symbols!, s.sides!.long, s.sides!.short].map(x => x.v);
    expect(amounts.every(v => Math.abs(v) <= 1)).toBe(true);
    expect([...s.top!.best, ...s.top!.worst, ...s.recent!].every(d => d.v === undefined)).toBe(true);
    expect(JSON.stringify(s)).not.toMatch(/2000|1000|600/);
  });

  it('leaves out every section that is switched off', () => {
    const off = { ...defaultSettings('Asha'), show: Object.fromEntries(SECTIONS.map(([id]) => [id, false])) as any };
    const s = buildSnapshot(rows, off, NOW);
    expect(Object.keys(s).sort()).toEqual(['asOf', 'bio', 'link', 'markets', 'money', 'name', 'period', 'since', 'v']);
  });

  it('keeps to the chosen journal and period', () => {
    expect(buildSnapshot(rows, { ...everything(), source: 'cfd' }, NOW).stats!.trades).toBe(1);
    expect(buildSnapshot(rows, { ...everything(), period: '90' }, NOW).stats!.trades).toBe(5);
    expect(buildSnapshot([], everything(), NOW).stats).toBeUndefined();
  });

  it('only puts the last year on the heatmap', () => {
    const s = buildSnapshot(rows, everything(), NOW);
    expect(s.heat!.map(h => h.d)).toEqual(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03']);
    expect(s.heat![1]).toMatchObject({ n: 2 });
  });
});

describe('reading saved data', () => {
  it('gives back the same snapshot it was given', () => {
    const s = buildSnapshot(rows, { ...everything(), money: true, bio: 'NQ scalper', link: 'x.com/asha' }, NOW);
    expect(canon(readSnapshot(JSON.parse(JSON.stringify(s))))).toBe(canon(s));
  });
  it('drops anything that is not a snapshot', () => {
    expect(readSnapshot(null)).toBeNull();
    expect(readSnapshot({ v: 2 })).toBeNull();
    const s = readSnapshot({ v: 1, name: 'x'.repeat(500), link: 'javascript:alert(1)', equity: 'nope', heat: [{ d: 'bad' }, null], stats: { trades: 'many' }, money: 'yes' })!;
    expect(s.name.length).toBe(40);
    expect(s.link).toBe('');
    expect(s.equity).toBeUndefined();
    expect(s.heat).toEqual([]);
    expect(s.stats!.trades).toBe(0);
    expect(s.money).toBe(false);
  });
  it('fills missing settings with the defaults', () => {
    const s = readSettings({ money: true, show: { top: true, nonsense: true }, period: 'forever' }, 'Asha');
    expect(s).toMatchObject({ money: true, period: 'all', name: 'Asha' });
    expect(s.show.top).toBe(true);
    expect(s.show.stats).toBe(true);
  });
  it('compares content, not key order', () => {
    expect(canon({ a: 1, b: [{ y: 2, x: 1 }] })).toBe(canon({ b: [{ x: 1, y: 2 }], a: 1 }));
  });
});

describe('handles and links', () => {
  it('tidies a typed name into a handle', () => {
    expect(cleanHandle('Asha Trades.NQ!')).toBe('asha_trades_nq');
    expect(handleProblem('ab')).toBeTruthy();
    expect(handleProblem('admin')).toBeTruthy();
    expect(handleProblem('asha_nq')).toBeNull();
  });
  it('accepts only web links', () => {
    expect(cleanLink('x.com/asha')).toBe('https://x.com/asha');
    expect(cleanLink('javascript:alert(1)')).toBe('');
    expect(cleanLink('')).toBe('');
  });
});
