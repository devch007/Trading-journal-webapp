import { describe, it, expect } from 'vitest';
import type { CoachTrade } from './coachContext';
import { evaluate, todayStatus, recentDays, starterRules, newRule, isValid, hasTime, parseClock, ruleTitle, type Rule, type RuleType } from './rules';

/** Trade at a local time, e.g. t('a', '2026-03-02 10:00', -50) */
const t = (id: string, when: string, pnl: number, extra: Partial<CoachTrade> = {}): CoachTrade => ({
  id, at: new Date(when.includes(' ') ? `${when.replace(' ', 'T')}:00` : `${when}T00:00:00`), src: 'futures', symbol: 'NQ', long: true, pnl, tags: [], mistakes: [], feelings: [], ...extra,
});
const rule = (type: RuleType, patch: Partial<Rule> = {}): Rule => ({ ...newRule(type, type, true), ...patch });
const ids = (rules: Rule[], trades: CoachTrade[]) => evaluate(rules, trades).results[0].violations.map(v => v.trade.id);

describe('max trades per day', () => {
  it('flags every trade past the limit, in time order', () => {
    const trades = [t('d', '2026-03-02 13:00', 10), t('a', '2026-03-02 09:00', 10), t('c', '2026-03-02 11:00', -30), t('b', '2026-03-02 10:00', 10), t('x', '2026-03-03 10:00', 5)];
    const r = evaluate([rule('max_trades_day', { value: 2 })], trades).results[0];
    expect(r.violations.map(v => v.trade.id)).toEqual(['c', 'd']);
    expect(r).toMatchObject({ daysBroken: 1, trades: 2, cost: -20 });
    expect(r.violations[0]).toMatchObject({ date: '2026-03-02', reason: 'Trade 3 of the day, limit 2' });
  });
  it('keeps input order for trades with the same timestamp', () => {
    expect(ids([rule('max_trades_day', { value: 1 })], [t('a', '2026-03-02 09:00', 1), t('b', '2026-03-02 09:00', 1)])).toEqual(['b']);
  });
});

describe('max loss per day', () => {
  const r = [rule('max_loss_day', { value: 100 })];
  it('flags trades taken after the running P&L hit the limit, not the one that hit it', () => {
    expect(ids(r, [t('a', '2026-03-02 09:00', -60), t('b', '2026-03-02 10:00', -40), t('c', '2026-03-02 11:00', 500), t('d', '2026-03-02 12:00', -5)])).toEqual(['c', 'd']);
  });
  it('does not flag while the day is above the limit, and resets each day', () => {
    expect(ids(r, [t('a', '2026-03-02 09:00', -99.99), t('b', '2026-03-02 10:00', 20), t('c', '2026-03-03 09:00', -10)])).toEqual([]);
  });
  it('counts a trade with no time toward the day but never flags it', () => {
    expect(ids(r, [t('a', '2026-03-02', -150), t('b', '2026-03-02', -10), t('c', '2026-03-02 10:00', 5)])).toEqual(['c']);
  });
});

describe('max loss per trade', () => {
  it('flags only losses strictly bigger than the limit', () => {
    const res = evaluate([rule('max_loss_trade', { value: 100 })], [t('a', '2026-03-02 09:00', -100), t('b', '2026-03-02 10:00', -100.01), t('c', '2026-03-02 11:00', 400)]).results[0];
    expect(res.violations.map(v => v.trade.id)).toEqual(['b']);
    expect(res.cost).toBeCloseTo(-100.01);
  });
});

describe('losses in a row', () => {
  const r = [rule('max_consec_losses', { value: 2 })];
  it('flags every later trade that day once the run is reached', () => {
    expect(ids(r, [t('a', '2026-03-02 09:00', -1), t('b', '2026-03-02 10:00', -1), t('c', '2026-03-02 11:00', 9), t('d', '2026-03-02 12:00', -1)])).toEqual(['c', 'd']);
  });
  it('a win resets the run, a flat trade does not, and the run does not carry overnight', () => {
    expect(ids(r, [t('a', '2026-03-02 09:00', -1), t('b', '2026-03-02 10:00', 5), t('c', '2026-03-02 11:00', -1), t('d', '2026-03-03 09:00', -1), t('e', '2026-03-03 10:00', 3)])).toEqual([]);
    expect(ids(r, [t('a', '2026-03-02 09:00', -1), t('b', '2026-03-02 10:00', 0), t('c', '2026-03-02 11:00', -1), t('d', '2026-03-02 12:00', 3)])).toEqual(['d']);
  });
});

describe('trading hours', () => {
  it('allows start and end minute inclusive and skips trades with no time', () => {
    const r = [rule('hours', { start: '09:30', end: '16:00' })];
    expect(ids(r, [t('a', '2026-03-02 09:29', 1), t('b', '2026-03-02 09:30', 1), t('c', '2026-03-02 16:00', 1), t('d', '2026-03-02 16:01', 1), t('e', '2026-03-03', 1)])).toEqual(['a', 'd']);
  });
  it('handles a window that crosses midnight', () => {
    expect(ids([rule('hours', { start: '22:00', end: '02:00' })], [t('a', '2026-03-02 23:00', 1), t('b', '2026-03-03 01:30', 1), t('c', '2026-03-03 12:00', 1)])).toEqual(['c']);
  });
  it('is ignored when the hours are missing or equal', () => {
    expect(isValid(rule('hours', { start: '09:00', end: '09:00' }))).toBe(false);
    expect(ids([rule('hours', { start: '', end: '16:00' })], [t('a', '2026-03-02 03:00', 1)])).toEqual([]);
    expect(parseClock('24:00')).toBeNull();
  });
});

describe('no-trade days', () => {
  it('flags trades on the chosen weekdays, with or without a time', () => {
    // 2026-03-06 is a Friday
    expect(new Date(2026, 2, 6).getDay()).toBe(5);
    expect(ids([rule('weekdays', { days: [5] })], [t('a', '2026-03-05 10:00', 1), t('b', '2026-03-06 10:00', 1), t('c', '2026-03-06', 1)])).toEqual(['c', 'b']);
  });
});

describe('cool-off after a loss', () => {
  const r = [rule('cooloff', { value: 15 })];
  it('flags a trade inside the window and not at or past it', () => {
    expect(ids(r, [t('a', '2026-03-02 10:00', -50), t('b', '2026-03-02 10:14', 20), t('c', '2026-03-02 10:40', -5), t('d', '2026-03-02 10:55', 1)])).toEqual(['b']);
  });
  it('measures from the end of the losing trade when its hold time is known', () => {
    expect(ids(r, [t('a', '2026-03-02 10:00', -50, { mins: 30 }), t('b', '2026-03-02 10:10', 1), t('c', '2026-03-02 10:40', 1), t('d', '2026-03-02 10:46', 1)])).toEqual(['c']);
  });
  it('ignores wins, trades with no time and trades opened at the same instant', () => {
    expect(ids(r, [t('a', '2026-03-02 10:00', 50), t('b', '2026-03-02 10:05', -5), t('c', '2026-03-02 10:05', 1), t('d', '2026-03-03', -9), t('e', '2026-03-03', 1)])).toEqual([]);
  });
  it('reaches back past the start of the reported range', () => {
    const trades = [t('a', '2026-03-02 23:55', -50), t('b', '2026-03-03 00:05', 20)];
    const ev = evaluate(r, trades, { from: new Date(2026, 2, 3) });
    expect(ev.results[0].violations.map(v => v.trade.id)).toEqual(['b']);
    expect(ev.days.map(d => d.date)).toEqual(['2026-03-03']);
  });
});

describe('adherence', () => {
  const trades = [
    t('a', '2026-03-02 10:00', 10),                                     // clean
    t('b', '2026-03-03 10:00', -200), t('c', '2026-03-03 11:00', 40),   // broken twice over: b by loss per trade, c by daily loss
    t('d', '2026-03-05 10:00', 10),                                     // clean
    t('e', '2026-03-06 10:00', 10),                                     // clean
  ];
  const rules = [rule('max_loss_trade', { value: 100 }), rule('max_loss_day', { value: 100 }), rule('max_trades_day', { value: 1, enabled: false })];
  const ev = evaluate(rules, trades);

  it('marks days clean or broken using only the active rules', () => {
    expect(ev.days.map(d => d.clean)).toEqual([true, false, true, true]);
    expect(ev.days[1]).toMatchObject({ trades: 2, pnl: -160, violations: 2, cost: -160, broken: ['max_loss_trade', 'max_loss_day'] });
    expect(ev).toMatchObject({ cleanDays: 3, tradedDays: 4, brokenTrades: 2, cost: -160 });
  });
  it('still measures a rule that is switched off', () => {
    expect(ev.results[2]).toMatchObject({ daysBroken: 1, trades: 1, cost: 40 });
  });
  it('counts a trade once in the total even when it broke two rules', () => {
    const both = evaluate([rule('max_loss_trade', { value: 100 }), rule('weekdays', { days: [2] })], trades);
    expect(both.results.map(x => x.trades)).toEqual([1, 2]);
    expect(both).toMatchObject({ brokenTrades: 2, cost: -160 });
  });
  it('counts streaks over days with trades, skipping empty days', () => {
    expect(ev.streak).toEqual({ current: 2, best: 2 });
    expect(evaluate(rules, [...trades, t('f', '2026-03-09 10:00', -500)]).streak).toEqual({ current: 0, best: 2 });
    expect(evaluate(rules, []).streak).toEqual({ current: 0, best: 0 });
  });
  it('limits the report to a range', () => {
    const part = evaluate(rules, trades, { from: new Date(2026, 2, 5) });
    expect(part).toMatchObject({ tradedDays: 2, cleanDays: 2, cost: 0 });
    expect(part.results[0].trades).toBe(0);
  });
  it('lays out recent days as clean, broken or no trades', () => {
    expect(recentDays(ev.days, new Date(2026, 2, 6, 15), 5).map(d => d.status)).toEqual(['clean', 'broken', 'none', 'clean', 'clean']);
  });
});

describe('starter rules and helpers', () => {
  it('offers one valid rule of each kind, all off', () => {
    const s = starterRules();
    expect(s).toHaveLength(7);
    expect(s.every(r => !r.enabled && isValid(r))).toBe(true);
    expect(new Set(s.map(r => r.id)).size).toBe(7);
  });
  it('ignores rules without a usable value', () => {
    expect(ids([rule('max_trades_day', { value: 0 })], [t('a', '2026-03-02 10:00', 1)])).toEqual([]);
    expect(ids([rule('weekdays', { days: [] })], [t('a', '2026-03-02 10:00', 1)])).toEqual([]);
    expect(ids([rule('max_loss_day', { value: NaN })], [t('a', '2026-03-02 10:00', -1)])).toEqual([]);
  });
  it('tells a bare date from a timestamp', () => {
    expect(hasTime(t('a', '2026-03-02', 1))).toBe(false);
    expect(hasTime(t('a', '2026-03-02 00:01', 1))).toBe(true);
    expect(hasTime({ ...t('a', '2026-03-02', 1), at: new Date('2026-03-02') })).toBe(false);
  });
  it('writes rules as short sentences', () => {
    expect(ruleTitle(rule('max_trades_day', { value: 1 }))).toBe('Max 1 trade a day');
    expect(ruleTitle(rule('max_consec_losses', { value: 2 }))).toBe('Stop after 2 losses in a row');
    expect(ruleTitle(rule('weekdays', { days: [0, 5, 1] }))).toBe('No trading on Mon, Fri, Sun');
    expect(ruleTitle(rule('max_loss_day', { value: 300 }))).toBe('Stop for the day at $300 down');
  });
});

describe('today so far', () => {
  const now = new Date(2026, 2, 6, 11, 0); // a Friday
  const rules = [
    rule('max_trades_day', { value: 3 }), rule('max_loss_day', { value: 300 }), rule('max_loss_trade', { value: 100 }), rule('max_consec_losses', { value: 2 }),
    rule('hours', { start: '09:30', end: '16:00' }), rule('weekdays', { days: [1] }), rule('cooloff', { value: 15 }), rule('max_trades_day', { id: 'off', enabled: false }),
  ];
  const text = (trades: CoachTrade[], at = now) => todayStatus(rules, trades, at).map(s => `${s.state}: ${s.text}`);

  it('reports the room left on each active rule', () => {
    expect(text([t('y', '2026-03-05 10:00', -900), t('a', '2026-03-06 09:40', 50), t('b', '2026-03-06 10:50', -120)])).toEqual([
      'ok: 2 of 3 trades used',
      'ok: $70 of $300 daily loss used',
      'broken: 1 trade lost more than $100',
      'ok: 1 of 2 losses in a row',
      'ok: Inside your hours until 16:00',
      'ok: Friday is a trading day',
      'limit: Cooling off until 11:05',
    ]);
  });
  it('says when a limit is reached and when it has been broken', () => {
    const day = [t('a', '2026-03-06 09:40', -200), t('b', '2026-03-06 10:00', -150)];
    expect(text(day).slice(0, 4)).toEqual(['ok: 2 of 3 trades used', 'limit: $300 daily loss limit hit. Stop for today', 'broken: 2 trades lost more than $100', 'limit: 2 losses in a row. Stop for today']);
    const more = [...day, t('c', '2026-03-06 10:30', 10), t('d', '2026-03-06 10:45', 10)];
    expect(text(more).slice(0, 4)).toEqual(['broken: 4 trades taken, limit 3', 'broken: Limit hit, then 2 more trades taken', 'broken: 2 trades lost more than $100', 'broken: 2 trades taken after 2 losses in a row']);
  });
  it('has nothing to say with no active rules, and is calm on an empty day', () => {
    expect(todayStatus(starterRules(), [], now)).toEqual([]);
    expect(text([], new Date(2026, 2, 6, 18, 0))).toEqual([
      'ok: 0 of 3 trades used', 'ok: $0 of $300 daily loss used', 'ok: No losing trade today', 'ok: 0 of 2 losses in a row',
      'limit: Outside your hours, 09:30 to 16:00', 'ok: Friday is a trading day', 'ok: Clear to trade',
    ]);
  });
});
