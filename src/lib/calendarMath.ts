/**
 * Month maths for the calendar page: which days are in the grid, what each day
 * and each week made, and the summary for the visible month.
 * Weeks start on Monday. Days are bucketed in the trader's local time.
 */

export interface CalendarItem { at: Date; pnl: number }

export interface DayCell<T extends CalendarItem> {
  date: Date;
  /** yyyy-MM-dd in local time */
  key: string;
  inMonth: boolean;
  isToday: boolean;
  net: number;
  n: number;
  wins: number;
  losses: number;
  /** Trades of the day, earliest first */
  trades: T[];
}

export interface WeekRow<T extends CalendarItem> {
  days: DayCell<T>[];
  /** Totals count only the days that belong to the visible month, so the weeks add up to the month */
  net: number;
  n: number;
  tradingDays: number;
}

export interface MonthSummary<T extends CalendarItem> {
  net: number;
  trades: number;
  tradingDays: number;
  greenDays: number;
  redDays: number;
  flatDays: number;
  best: DayCell<T> | null;
  worst: DayCell<T> | null;
  /** Net divided by the number of days traded */
  avgPerDay: number;
  /** Largest absolute day result in the month, used to scale colour */
  maxAbs: number;
}

export interface MonthGrid<T extends CalendarItem> { year: number; month: number; weeks: WeekRow<T>[]; summary: MonthSummary<T> }

const pad = (n: number) => String(n).padStart(2, '0');
const cents = (v: number) => Math.round(v * 100) / 100;

/** yyyy-MM-dd for a date in local time */
export const dayKey = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Every day shown for a month: whole weeks, Monday to Sunday, covering the month */
export function gridDays(year: number, month: number): Date[] {
  const first = new Date(year, month, 1);
  const lead = (first.getDay() + 6) % 7; // Monday = 0
  const inMonth = new Date(year, month + 1, 0).getDate();
  const total = Math.ceil((lead + inMonth) / 7) * 7;
  return Array.from({ length: total }, (_, i) => new Date(year, month, 1 - lead + i));
}

/** Trades grouped by local day */
export function groupByDay<T extends CalendarItem>(rows: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const t of rows) {
    if (!(t.at instanceof Date) || isNaN(t.at.getTime())) continue;
    const k = dayKey(t.at);
    const l = m.get(k);
    if (l) l.push(t); else m.set(k, [t]);
  }
  return m;
}

export function buildMonth<T extends CalendarItem>(year: number, month: number, rows: T[], today: Date = new Date()): MonthGrid<T> {
  const first = new Date(year, month, 1);
  const y = first.getFullYear(), mo = first.getMonth(); // normalises month 12 → January of next year
  const byDay = groupByDay(rows);
  const todayKey = dayKey(today);

  const cells: DayCell<T>[] = gridDays(y, mo).map(date => {
    const key = dayKey(date);
    const trades = [...(byDay.get(key) || [])].sort((a, b) => a.at.getTime() - b.at.getTime());
    return {
      date, key, inMonth: date.getMonth() === mo && date.getFullYear() === y, isToday: key === todayKey,
      net: cents(trades.reduce((a, t) => a + (Number(t.pnl) || 0), 0)), n: trades.length,
      wins: trades.filter(t => t.pnl > 0).length, losses: trades.filter(t => t.pnl < 0).length, trades,
    };
  });

  const weeks: WeekRow<T>[] = [];
  for (let i = 0; i < cells.length; i += 7) {
    const days = cells.slice(i, i + 7);
    const mine = days.filter(d => d.inMonth && d.n > 0);
    weeks.push({ days, net: cents(mine.reduce((a, d) => a + d.net, 0)), n: mine.reduce((a, d) => a + d.n, 0), tradingDays: mine.length });
  }

  const traded = cells.filter(d => d.inMonth && d.n > 0);
  const net = cents(traded.reduce((a, d) => a + d.net, 0));
  const summary: MonthSummary<T> = {
    net, trades: traded.reduce((a, d) => a + d.n, 0), tradingDays: traded.length,
    greenDays: traded.filter(d => d.net > 0).length, redDays: traded.filter(d => d.net < 0).length, flatDays: traded.filter(d => d.net === 0).length,
    best: traded.reduce<DayCell<T> | null>((b, d) => (!b || d.net > b.net ? d : b), null),
    worst: traded.reduce<DayCell<T> | null>((b, d) => (!b || d.net < b.net ? d : b), null),
    avgPerDay: traded.length ? cents(net / traded.length) : 0,
    maxAbs: traded.reduce((a, d) => Math.max(a, Math.abs(d.net)), 0),
  };
  return { year: y, month: mo, weeks, summary };
}

/** 0 to 1: how big a day is next to the month's biggest day */
export function intensity(net: number, maxAbs: number): number {
  if (!maxAbs || !net) return 0;
  return Math.min(1, Math.abs(net) / maxAbs);
}

/** Short signed amount for small cells: +$85, -$1.2k, +$14k */
export function compactMoney(v: number): string {
  const a = Math.abs(v), sign = v > 0 ? '+' : v < 0 ? '-' : '';
  if (a >= 999.5) {
    const k = a / 1000;
    const s = k >= 10 || Math.round(k * 10) % 10 === 0 ? String(Math.round(k)) : k.toFixed(1);
    return `${sign}$${s}k`;
  }
  return `${sign}$${Math.round(a)}`;
}
