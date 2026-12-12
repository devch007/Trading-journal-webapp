/**
 * A report period: one week (Monday to Sunday) or one calendar month, in the
 * trader's local time. Everything the report and the comparison need from a
 * period is worked out here, so both work the same way for either length.
 */
import { addDays, addMonths, addWeeks, differenceInCalendarDays, endOfMonth, endOfWeek, format, startOfDay, startOfMonth, startOfWeek } from 'date-fns';
import type { CoachTrade } from './coachContext';

export type PeriodKind = 'week' | 'month';
export interface Period { kind: PeriodKind; start: Date; end: Date; /** Stable id: 2026-12-07 for a week, 2026-12 for a month */ key: string; label: string; /** Calendar days it spans */ days: number }

const MONDAY = { weekStartsOn: 1 } as const;

function weekName(start: Date, end: Date): string {
  if (start.getFullYear() !== end.getFullYear()) return `${format(start, 'MMM d, yyyy')} – ${format(end, 'MMM d, yyyy')}`;
  if (start.getMonth() !== end.getMonth()) return `${format(start, 'MMM d')} – ${format(end, 'MMM d, yyyy')}`;
  return `${format(start, 'MMM d')} – ${format(end, 'd, yyyy')}`;
}

/** The week or month that holds `d` */
export function periodOf(kind: PeriodKind, d: Date): Period {
  if (kind === 'month') {
    const start = startOfMonth(d), end = endOfMonth(d);
    return { kind, start, end, key: format(start, 'yyyy-MM'), label: format(start, 'MMMM yyyy'), days: end.getDate() };
  }
  const start = startOfWeek(d, MONDAY), end = endOfWeek(d, MONDAY);
  return { kind, start, end, key: format(start, 'yyyy-MM-dd'), label: weekName(start, end), days: 7 };
}

export const shiftPeriod = (p: Period, n: number): Period => periodOf(p.kind, p.kind === 'month' ? addMonths(p.start, n) : addWeeks(p.start, n));
export const samePeriod = (a: Period, b: Period) => a.kind === b.kind && a.key === b.key;

/** Trades taken inside the period, in the order given */
export function tradesIn(rows: CoachTrade[], p: Period): CoachTrade[] {
  const from = p.start.getTime(), to = p.end.getTime();
  return rows.filter(t => { const x = t.at.getTime(); return x >= from && x <= to; });
}

/** Every period of this kind that has a trade, newest first */
export function tradedPeriods(rows: CoachTrade[], kind: PeriodKind): Period[] {
  const seen = new Map<string, Period>();
  rows.forEach(t => { const p = periodOf(kind, t.at); if (!seen.has(p.key)) seen.set(p.key, p); });
  return [...seen.values()].sort((a, b) => b.start.getTime() - a.start.getTime());
}

/** The latest period before `p` that has a trade, or null */
export function lastTradedBefore(rows: CoachTrade[], p: Period): Period | null {
  return tradedPeriods(rows, p.kind).find(x => x.start.getTime() < p.start.getTime()) || null;
}

export interface Bucket { key: string; /** Mon, or Dec 1 – 6 */ label: string; /** Day of month, or nothing */ sub: string; /** Mon, or Week 1 */ short: string; from: Date; to: Date; n: number; wins: number; net: number; running: number }

/**
 * The rows of the period's table: the seven days of a week, or the calendar
 * weeks of a month (cut at the month's edges). `running` is the total so far.
 */
export function buckets(rows: CoachTrade[], p: Period): Bucket[] {
  const out: Bucket[] = [];
  if (p.kind === 'week') {
    for (let i = 0; i < 7; i++) {
      const from = addDays(p.start, i);
      out.push({ key: format(from, 'yyyy-MM-dd'), label: format(from, 'EEE'), sub: format(from, 'd'), short: format(from, 'EEE'), from, to: addDays(from, 1), n: 0, wins: 0, net: 0, running: 0 });
    }
  } else {
    let from = p.start, i = 1;
    while (from.getTime() <= p.end.getTime()) {
      const last = new Date(Math.min(startOfDay(endOfWeek(from, MONDAY)).getTime(), startOfDay(p.end).getTime()));
      const label = from.getDate() === last.getDate() ? format(from, 'MMM d') : `${format(from, 'MMM d')} – ${format(last, 'd')}`;
      out.push({ key: `w${i}`, label, sub: '', short: `Week ${i}`, from, to: addDays(last, 1), n: 0, wins: 0, net: 0, running: 0 });
      from = addDays(last, 1); i++;
    }
  }
  tradesIn(rows, p).forEach(t => {
    const b = out.find(x => t.at.getTime() >= x.from.getTime() && t.at.getTime() < x.to.getTime());
    if (b) { b.n++; b.net += t.pnl; if (t.pnl > 0) b.wins++; }
  });
  let run = 0;
  out.forEach(b => { run += b.net; b.running = run; });
  return out;
}

/** One entry per calendar day of the period */
export function dailyNets(rows: CoachTrade[], p: Period): { date: Date; n: number; net: number }[] {
  const out = Array.from({ length: p.days }, (_, i) => ({ date: addDays(p.start, i), n: 0, net: 0 }));
  tradesIn(rows, p).forEach(t => { const d = out[differenceInCalendarDays(t.at, p.start)]; if (d) { d.n++; d.net += t.pnl; } });
  return out;
}

export interface CurvePoint { x: number; y: number }

/**
 * Running total through the period. `x` is days since its first midnight, so two
 * periods can be drawn over each other. It starts at 0 and holds its last value
 * to `until` (the period's end, or now for one still in progress).
 */
export function periodCurve(rows: CoachTrade[], p: Period, until?: Date): CurvePoint[] {
  const from = p.start.getTime(), DAY = 24 * 60 * 60 * 1000;
  const pts: CurvePoint[] = [{ x: 0, y: 0 }];
  let eq = 0;
  tradesIn(rows, p).slice().sort((a, b) => a.at.getTime() - b.at.getTime()).forEach(t => {
    eq += t.pnl;
    pts.push({ x: Math.min(p.days, Math.max(0, (t.at.getTime() - from) / DAY)), y: eq });
  });
  const end = Math.min(p.days, Math.max(pts[pts.length - 1].x, until ? (until.getTime() - from) / DAY : p.days));
  if (end > pts[pts.length - 1].x) pts.push({ x: end, y: eq });
  return pts;
}
