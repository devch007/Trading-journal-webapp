/**
 * Maths for the weekly report: week boundaries (Monday to Sunday, trader's
 * local time), the day-by-day rows, and the comparison with the week before.
 */
import { addDays, addWeeks, endOfWeek, format, startOfWeek } from 'date-fns';
import { overall, type CoachTrade } from './coachContext';

const MONDAY = { weekStartsOn: 1 } as const;

/** Monday 00:00 of the week that holds `d` */
export const weekStart = (d: Date) => startOfWeek(d, MONDAY);
/** Sunday 23:59:59.999 of the week that holds `d` */
export const weekEnd = (d: Date) => endOfWeek(d, MONDAY);
/** Monday of the week `n` weeks away (negative goes back) */
export const shiftWeek = (start: Date, n: number) => addWeeks(weekStart(start), n);
/** Stable id for a week, used for saved notes */
export const weekKey = (start: Date) => format(weekStart(start), 'yyyy-MM-dd');
export const isSameWeek = (a: Date, b: Date) => weekKey(a) === weekKey(b);

/** "Dec 7 – 13, 2026", "Nov 30 – Dec 6, 2026" or "Dec 28, 2026 – Jan 3, 2027" */
export function weekLabel(start: Date): string {
  const a = weekStart(start), b = addDays(a, 6);
  if (a.getFullYear() !== b.getFullYear()) return `${format(a, 'MMM d, yyyy')} – ${format(b, 'MMM d, yyyy')}`;
  if (a.getMonth() !== b.getMonth()) return `${format(a, 'MMM d')} – ${format(b, 'MMM d, yyyy')}`;
  return `${format(a, 'MMM d')} – ${format(b, 'd, yyyy')}`;
}

/** Trades taken in the week that starts on `start`, in the order given */
export function tradesInWeek(rows: CoachTrade[], start: Date): CoachTrade[] {
  const from = weekStart(start).getTime(), to = weekEnd(start).getTime();
  return rows.filter(t => { const x = t.at.getTime(); return x >= from && x <= to; });
}

export interface DayRow { date: Date; label: string; n: number; wins: number; net: number; running: number }

/** Seven rows, Monday to Sunday. `running` is the week's total up to and including that day. */
export function dayRows(rows: CoachTrade[], start: Date): DayRow[] {
  const mon = weekStart(start);
  const out: DayRow[] = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(mon, i);
    return { date, label: format(date, 'EEE'), n: 0, wins: 0, net: 0, running: 0 };
  });
  const keys = out.map(d => format(d.date, 'yyyy-MM-dd'));
  tradesInWeek(rows, mon).forEach(t => {
    const d = out[keys.indexOf(format(t.at, 'yyyy-MM-dd'))];
    if (!d) return;
    d.n++; d.net += t.pnl; if (t.pnl > 0) d.wins++;
  });
  let sum = 0;
  out.forEach(d => { sum += d.net; d.running = sum; });
  return out;
}

export interface Change {
  /** This week minus last week, in the metric's own unit (dollars, trades, percentage points, ratio) */
  diff: number;
  /** Whether the move helps the trader, hurts, or says nothing either way */
  verdict: 'better' | 'worse' | 'same' | 'neutral';
}
export interface WeekChanges { net: Change | null; n: Change | null; wr: Change | null; pf: Change | null; avgWin: Change | null; avgLoss: Change | null }

type Stats = Pick<ReturnType<typeof overall>, 'n' | 'net' | 'wr' | 'pf' | 'avgWin' | 'avgLoss' | 'wins' | 'losses'>;

const change = (cur: number, prev: number, dir: 'up' | 'down' | 'none', eps = 1e-9): Change => {
  const diff = cur - prev;
  if (dir === 'none') return { diff, verdict: 'neutral' };
  if (Math.abs(diff) < eps) return { diff: 0, verdict: 'same' };
  return { diff, verdict: (diff > 0) === (dir === 'up') ? 'better' : 'worse' };
};

/**
 * Week-over-week changes. A metric is null when either week cannot support it:
 * no trades in one of the weeks, no losses for profit factor, no wins for the
 * average win, no losses for the average loss.
 */
export function compareWeeks(cur: Stats, prev: Stats): WeekChanges {
  const none: WeekChanges = { net: null, n: null, wr: null, pf: null, avgWin: null, avgLoss: null };
  if (!cur.n || !prev.n) return none;
  return {
    net: change(cur.net, prev.net, 'up'),
    n: change(cur.n, prev.n, 'none'),
    wr: change(cur.wr, prev.wr, 'up'),
    pf: cur.pf != null && prev.pf != null ? change(cur.pf, prev.pf, 'up') : null,
    avgWin: cur.wins && prev.wins ? change(cur.avgWin, prev.avgWin, 'up') : null,
    // avgLoss is a positive size, so a smaller one is better
    avgLoss: cur.losses && prev.losses ? change(cur.avgLoss, prev.avgLoss, 'down') : null,
  };
}

/** The biggest winners and the biggest losers. A trade never appears in both lists. */
export function topTrades(rows: CoachTrade[], n = 3): { best: CoachTrade[]; worst: CoachTrade[] } {
  return {
    best: rows.filter(t => t.pnl > 0).sort((a, b) => b.pnl - a.pnl).slice(0, n),
    worst: rows.filter(t => t.pnl < 0).sort((a, b) => a.pnl - b.pnl).slice(0, n),
  };
}

/** Monday of the latest week before `start` that has a trade, or null */
export function lastTradedWeek(rows: CoachTrade[], start: Date): Date | null {
  const from = weekStart(start).getTime();
  let best: Date | null = null;
  rows.forEach(t => { if (t.at.getTime() < from && (!best || t.at > best)) best = t.at; });
  return best ? weekStart(best) : null;
}

/** localStorage key for the notes typed on one week's report */
export const notesKey = (userId: string | null | undefined, start: Date) => `tradex_report_notes_${userId || 'anon'}_${weekKey(start)}`;
