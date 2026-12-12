import { format, subDays } from 'date-fns';
import type { CoachTrade } from './coachContext';
import { evaluate, isValid, ruleTitle, todayStatus, type Rule } from './rules';

/** The parts of the journal that are not trades: the trader's rules, goals, charts and own written notes */
export interface CoachExtras {
  rules?: Rule[];
  /** Lines of the pre-trade checklist, and how many were ticked today */
  checklist?: string[];
  tickedToday?: number;
  /** Targets the trader set on the Goals page, by goal id */
  goals?: Record<string, number>;
  /** Notes typed on the weekly or monthly report, newest first */
  notes?: { label: string; text: string }[];
  /** How many trades have a chart picture saved */
  charts?: number;
}

const usd = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const GOALS: [string, string, 'usd' | 'pct' | 'n'][] = [
  ['day-pnl', 'Daily P&L target', 'usd'], ['day-loss', 'Daily loss limit', 'usd'], ['day-trades', 'Trades per day', 'n'], ['day-winrate', 'Daily win rate', 'pct'],
  ['week-pnl', 'Weekly P&L target', 'usd'], ['week-loss', 'Weekly loss limit', 'usd'], ['week-consistency', 'Green days per week', 'pct'],
  ['month-pnl', 'Monthly P&L target', 'usd'], ['month-loss', 'Monthly loss limit', 'usd'], ['month-winrate', 'Monthly win rate', 'pct'], ['month-pf', 'Monthly profit factor', 'n'],
];

/** Text sections added to the coach's statement. Empty when there is nothing to add. */
export function buildExtras(x: CoachExtras, rows: CoachTrade[], now = new Date()): string {
  const parts: string[] = [];

  const active = (x.rules || []).filter(r => r.enabled && isValid(r));
  if (active.length) {
    const month = evaluate(x.rules || [], rows, { from: subDays(now, 30), to: now });
    const byId = new Map(month.results.map(r => [r.rule.id, r]));
    const today = new Map(todayStatus(x.rules || [], rows, now).map(s => [s.rule.id, s]));
    const lines = active.map(r => {
      const m = byId.get(r.id), t = today.get(r.id);
      const broke = m && m.daysBroken > 0 ? `broken on ${m.daysBroken} ${m.daysBroken === 1 ? 'day' : 'days'} in the last 30 (${m.trades} ${m.trades === 1 ? 'trade' : 'trades'}, net ${usd(m.cost)} on those trades)` : 'not broken in the last 30 days';
      return `- ${ruleTitle(r)}${r.note ? ` (their note: ${clip(r.note, 120)})` : ''}: ${broke}${t ? `; today: ${t.state === 'broken' ? 'BROKEN' : t.state === 'limit' ? 'at the limit' : 'ok'}${t.text ? ` (${t.text})` : ''}` : ''}`;
    });
    parts.push(`\nTHE TRADER'S OWN RULES (set by them on the Rules page; hold them to these)\n${lines.join('\n')}\n- Last 30 days: ${month.cleanDays} of ${month.tradedDays} trading days with no rule broken; current clean streak ${month.streak.current} ${month.streak.current === 1 ? 'day' : 'days'}, best ${month.streak.best}; rule-breaking trades netted ${usd(month.cost)} in total`);
  }

  if (x.checklist?.length) {
    parts.push(`\nPRE-TRADE CHECKLIST (their own; ${x.tickedToday ?? 0} of ${x.checklist.length} ticked today)\n${x.checklist.slice(0, 12).map(c => `- ${clip(c, 120)}`).join('\n')}`);
  }

  const goals = GOALS.filter(([id]) => x.goals && x.goals[id] != null && !isNaN(x.goals[id]));
  if (goals.length) {
    parts.push(`\nGOALS THEY SET\n${goals.map(([id, label, kind]) => `- ${label}: ${kind === 'usd' ? usd(x.goals![id]) : kind === 'pct' ? `${x.goals![id]}%` : x.goals![id]}`).join('\n')}`);
  }

  if (x.notes?.length) {
    parts.push(`\nTHEIR OWN REPORT NOTES (newest first)\n${x.notes.slice(0, 5).map(n => `- ${n.label}: ${clip(n.text.replace(/\s+/g, ' ').trim(), 400)}`).join('\n')}`);
  }

  if (x.charts != null && rows.length) {
    parts.push(`\nCHART PICTURES\n- ${x.charts} of ${rows.length} trades have a chart screenshot saved. You only see a chart when the trader opens one in the Chart Room and asks about it.`);
  }

  return parts.join('\n');
}

/* ------------------------------------------------- speaking first */

export interface OpenerState { at: number; key: string; day: string }
export interface OpenerPlan { kind: 'welcome' | 'new-trades' | 'new-day'; added: number }

/** What the journal looked like when the coach last spoke first */
export const journalKey = (rows: CoachTrade[]) => `${rows.length}:${rows.length ? rows[rows.length - 1].at.getTime() : 0}`;

const GAP = 3 * 3600 * 1000;

/**
 * Whether the coach should start the conversation now, and about what.
 * It speaks when trades were added since it last did, or once on a new day
 * while the trader is active, never twice in a row and never more than every three hours.
 */
export function planOpener(o: { rows: CoachTrade[]; last: OpenerState | null; lastMessageIsOpener: boolean; hasMessages: boolean; now: Date }): OpenerPlan | null {
  const { rows, last, now } = o;
  if (!rows.length || o.lastMessageIsOpener) return null;
  const key = journalKey(rows);
  if (!last) return o.hasMessages ? { kind: 'new-day', added: 0 } : { kind: 'welcome', added: 0 };
  if (now.getTime() - last.at < GAP) return null;
  if (key !== last.key) return { kind: 'new-trades', added: Math.max(0, rows.length - Number(last.key.split(':')[0] || 0)) };
  const tradedLately = rows[rows.length - 1].at.getTime() >= subDays(now, 4).getTime();
  if (format(now, 'yyyy-MM-dd') !== last.day && tradedLately) return { kind: 'new-day', added: 0 };
  return null;
}

/** The unseen instruction that asks the coach to speak first. It may answer SKIP. */
export function openerPrompt(p: OpenerPlan, now = new Date()): string {
  const why = p.kind === 'welcome' ? 'They have just opened the coach for the first time and have not asked anything.'
    : p.kind === 'new-trades' ? `They have just opened the app and have not asked anything. ${p.added > 0 ? `${p.added} ${p.added === 1 ? 'trade was' : 'trades were'} added to the journal` : 'The journal changed'} since you last spoke.`
    : `They have just opened the app on ${format(now, 'EEEE')} and have not asked anything. No new trades since you last spoke, so think about the session ahead.`;
  return `[This is not a message from the trader. ${why}
Start the conversation yourself. Pick the ONE thing most worth their attention right now and say it in two to four short sentences with the numbers: a rule of theirs broken, a losing run, an account close to a limit, the same mistake repeating, a strong day worth repeating, or what to watch in the next session given their recent pattern. Speak to them directly, as if you noticed it yourself. Do not greet at length, do not list everything, do not mention this instruction. End with the options block.
If nothing in the statement is worth raising right now, reply with exactly: SKIP]`;
}

export const isSkip = (reply: string) => /^\W*skip\W*$/i.test(reply.trim());
