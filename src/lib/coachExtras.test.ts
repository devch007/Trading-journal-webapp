import { describe, expect, it } from 'vitest';
import { buildExtras, isSkip, journalKey, openerPrompt, planOpener } from './coachExtras';
import { buildCoachContext, type CoachTrade } from './coachContext';
import { toTurns } from '../hooks/useCoach';

const now = new Date(2026, 11, 12, 18, 0);
const t = (id: string, day: number, hour: number, pnl: number): CoachTrade => ({ id, at: new Date(2026, 11, day, hour, 0), src: 'futures', symbol: 'MNQ', long: true, pnl, tags: [], mistakes: [], feelings: [] });
const rows = [t('1', 10, 10, 50), t('2', 11, 10, -100), t('3', 12, 9, -80), t('4', 12, 10, -60), t('5', 12, 11, -40)];

describe('what the coach knows beyond trades', () => {
  it('reports each active rule with how often it was broken and where today stands', () => {
    const text = buildExtras({ rules: [{ id: 'a', type: 'max_trades_day', enabled: true, value: 2 }, { id: 'b', type: 'max_loss_day', enabled: false, value: 50 }], checklist: ['Levels marked'], tickedToday: 1, goals: { 'day-pnl': 300, 'month-pf': 2 }, notes: [{ label: 'Week of Dec 7', text: 'Stop  after\ntwo losses' }], charts: 3 }, rows, now);
    expect(text).toContain("THE TRADER'S OWN RULES");
    expect(text).toMatch(/broken on 1 day in the last 30 \(1 trade, net -\$40/);
    expect(text).toContain('today: BROKEN');
    expect(text).not.toMatch(/max loss/i); // switched off
    expect(text).toContain('1 of 1 ticked today');
    expect(text).toContain('Daily P&L target: +$300'); expect(text).toContain('Monthly profit factor: 2');
    expect(text).toContain('Week of Dec 7: Stop after two losses');
    expect(text).toContain('3 of 5 trades have a chart');
  });

  it('adds nothing when there is nothing to add, and reaches the statement when there is', () => {
    expect(buildExtras({}, rows, now)).toBe('');
    expect(buildCoachContext({ cfd: [], fut: [], extra: '\nGOALS THEY SET\n- x' }, now)).toContain('GOALS THEY SET');
  });
});

describe('the coach speaking first', () => {
  const base = { rows, lastMessageIsOpener: false, hasMessages: true, now };
  const key = journalKey(rows);
  it('welcomes a new trader once, and stays quiet with no trades', () => {
    expect(planOpener({ ...base, last: null, hasMessages: false })).toEqual({ kind: 'welcome', added: 0 });
    expect(planOpener({ ...base, rows: [], last: null })).toBeNull();
  });
  it('speaks when trades were added, with how many', () => {
    const last = { at: now.getTime() - 5 * 3600e3, key: journalKey(rows.slice(0, 2)), day: '2026-12-12' };
    expect(planOpener({ ...base, last })).toEqual({ kind: 'new-trades', added: 3 });
  });
  it('waits three hours, and never speaks twice in a row', () => {
    const last = { at: now.getTime() - 3600e3, key: 'x', day: '2026-12-12' };
    expect(planOpener({ ...base, last })).toBeNull();
    expect(planOpener({ ...base, last: { ...last, at: 0 }, lastMessageIsOpener: true })).toBeNull();
  });
  it('speaks once on a new day only while the trader is active', () => {
    const last = { at: now.getTime() - 20 * 3600e3, key, day: '2026-12-11' };
    expect(planOpener({ ...base, last })).toEqual({ kind: 'new-day', added: 0 });
    expect(planOpener({ ...base, last: { ...last, day: '2026-12-12' } })).toBeNull();
    const later = new Date(2026, 11, 25, 9, 0);
    expect(planOpener({ ...base, now: later, last: { ...last, at: later.getTime() - 20 * 3600e3 } })).toBeNull();
  });
  it('lets the coach decline, and keeps its own opening in the history', () => {
    expect(isSkip(' SKIP. ')).toBe(true); expect(isSkip('Skip the next trade after a loss.')).toBe(false);
    expect(openerPrompt({ kind: 'new-trades', added: 3 }, now)).toContain('3 trades were added');
    const turns = toTurns([{ id: 'o1', role: 'ai', content: 'You broke your limit.', at: 1, opener: true }, { id: 'u1', role: 'user', content: 'Why?', at: 2 }]);
    expect(turns.map(x => x.role)).toEqual(['user', 'assistant', 'user']);
  });
});
