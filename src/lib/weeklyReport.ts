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

/* ------------------------------------------------------------ takeaways */

export interface Takeaway { id: string; tone: 'good' | 'warn' | 'info'; text: string }

const cash = (v: number) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : 2 })}`;
const flat = (v: number) => cash(Math.abs(v)).slice(1);
const nTr = (n: number) => `${n} trade${n === 1 ? '' : 's'}`;
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function byMarket(rows: CoachTrade[]) {
  const m = new Map<string, CoachTrade[]>();
  rows.forEach(t => { if (!m.has(t.symbol)) m.set(t.symbol, []); m.get(t.symbol)!.push(t); });
  return [...m.entries()].map(([label, l]) => ({ label, n: l.length, net: l.reduce((a, t) => a + t.pnl, 0), wr: Math.round((l.filter(t => t.pnl > 0).length / l.length) * 100) })).sort((a, b) => b.net - a.net);
}

/** Days that have a trade, oldest first */
function tradedDays(rows: CoachTrade[]): { date: Date; n: number; net: number }[] {
  const m = new Map<string, { date: Date; n: number; net: number }>();
  rows.forEach(t => { const k = format(t.at, 'yyyy-MM-dd'); if (!m.has(k)) m.set(k, { date: t.at, n: 0, net: 0 }); const d = m.get(k)!; d.n++; d.net += t.pnl; });
  return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(x => x[1]);
}

/** One line that sums the week up */
export function weekHeadline(rows: CoachTrade[], _start?: Date, word = 'week'): string {
  if (!rows.length) return `No trades were logged this ${word}.`;
  const o = overall(rows);
  const traded = tradedDays(rows).length;
  const kind = `A ${o.net > 0 ? 'winning' : o.net < 0 ? 'losing' : 'flat'} ${word}`;
  return `${kind}: ${cash(o.net)} from ${nTr(o.n)} over ${traded} day${traded === 1 ? '' : 's'}, with ${o.wins} won and ${o.losses} lost.`;
}

/**
 * Plain statements about one week, each worked out from that week's trades only
 * (plus last week's for the first one). Nothing is said unless the numbers back it.
 */
export function weekTakeaways(rows: CoachTrade[], _start?: Date, prev: CoachTrade[] = [], word = 'week'): Takeaway[] {
  const out: Takeaway[] = [];
  if (!rows.length) return out;
  const o = overall(rows);
  const add = (id: string, tone: Takeaway['tone'], text: string) => out.push({ id, tone, text });

  if (prev.length) {
    const p = overall(prev), diff = o.net - p.net;
    if (Math.abs(diff) >= 0.005) add('vs-last', diff > 0 ? 'good' : 'warn', `${diff > 0 ? 'Better' : 'Worse'} than last ${word} by ${flat(diff)} (${cash(p.net)} then, ${cash(o.net)} now).`);
  }

  if (o.breakeven != null && o.wins && o.losses && o.n >= 4) {
    const wr = Math.round(o.wr), need = Math.round(o.breakeven);
    if (wr !== need) add('breakeven', wr > need ? 'good' : 'warn', wr > need
      ? `You won ${wr}% of trades and needed only ${need}% to break even at your average win and loss.`
      : `You won ${wr}% of trades but needed ${need}% to break even at your average win and loss.`);
  }

  if (o.wins && o.losses) {
    if (o.avgWin >= o.avgLoss) add('payoff', 'good', `Your average win (${flat(o.avgWin)}) was ${(o.avgWin / o.avgLoss).toFixed(1)}x your average loss (${flat(o.avgLoss)}).`);
    else add('payoff', 'warn', `Your average loss (${flat(o.avgLoss)}) was bigger than your average win (${flat(o.avgWin)}): one loss undid ${(o.avgLoss / o.avgWin).toFixed(1)} wins.`);
  }

  const days = tradedDays(rows);
  const dayName = (d: Date) => (word === 'week' ? DAY_NAMES[d.getDay()] : format(d, 'EEE MMM d'));
  if (days.length >= 2) {
    const best = days.reduce((a, d) => (d.net > a.net ? d : a)), worst = days.reduce((a, d) => (d.net < a.net ? d : a));
    if (best.net > 0) add('best-day', 'good', `Best day was ${dayName(best.date)}: ${cash(best.net)} from ${nTr(best.n)}.`);
    if (worst.net < 0) add('worst-day', 'warn', `Worst day was ${dayName(worst.date)}: ${cash(worst.net)} from ${nTr(worst.n)}.`);
    const busy = days.reduce((a, d) => (d.n > a.n ? d : a));
    const others = days.filter(d => d !== busy);
    const usual = others.reduce((a, d) => a + d.n, 0) / others.length;
    if (busy.n >= 4 && busy.n >= usual * 2 && busy.net < 0) add('busy-day', 'warn', `${dayName(busy.date)} had the most trades (${busy.n}, against about ${Math.round(usual)} on other days) and it lost money.`);
  }

  const markets = byMarket(rows);
  if (markets.length >= 2) {
    const best = markets[0], worst = markets[markets.length - 1];
    if (best.net > 0) add('best-market', 'good', `${best.label} paid best: ${cash(best.net)} from ${nTr(best.n)}, ${best.wr}% won.`);
    if (worst.net < 0) add('worst-market', 'warn', `${worst.label} cost the most: ${cash(worst.net)} from ${nTr(worst.n)}, ${worst.wr}% won.`);
  }

  const longs = rows.filter(t => t.long), shorts = rows.filter(t => !t.long);
  if (longs.length >= 2 && shorts.length >= 2) {
    const l = overall(longs).net, s = overall(shorts).net;
    if (l > 0 && s < 0) add('sides', 'info', `Longs made ${cash(l)} while shorts lost ${flat(s)}.`);
    else if (s > 0 && l < 0) add('sides', 'info', `Shorts made ${cash(s)} while longs lost ${flat(l)}.`);
  }

  if (o.worst && o.worst.pnl < 0 && o.wins && Math.abs(o.worst.pnl) >= o.avgWin * 2) {
    add('big-loss', 'warn', `Your biggest loss (${cash(o.worst.pnl)} on ${o.worst.symbol}) took back ${(Math.abs(o.worst.pnl) / o.avgWin).toFixed(1)} average wins.`);
  }
  const won = rows.filter(t => t.pnl > 0).reduce((a, t) => a + t.pnl, 0);
  if (o.best && o.wins >= 3 && o.best.pnl >= won * 0.6) add('one-trade', 'info', `One trade (${o.best.symbol}, ${cash(o.best.pnl)}) made ${Math.round((o.best.pnl / won) * 100)}% of the ${word}'s winnings.`);

  if (o.worstRun >= 3) add('lose-run', 'warn', `You took ${o.worstRun} losses in a row at one point.`);
  if (o.bestRun >= 3) add('win-run', 'good', `You strung ${o.bestRun} wins together at one point.`);
  if (o.net > 0 && o.dd > o.net) add('dip', 'info', `The ${word} fell ${flat(o.dd)} from its high at one point before finishing up.`);
  if (o.fees > 0 && won > 0 && o.fees >= won * 0.1) add('fees', 'info', `Fees came to ${flat(o.fees)}, which is ${Math.round((o.fees / won) * 100)}% of what your winners made.`);
  return out;
}

/* ------------------------------------------------------- comparing weeks */

/** Mondays of every week that has a trade, newest first */
export function tradedWeeks(rows: CoachTrade[]): Date[] {
  const seen = new Map<string, Date>();
  rows.forEach(t => { const w = weekStart(t.at); seen.set(weekKey(w), w); });
  return [...seen.values()].sort((a, b) => b.getTime() - a.getTime());
}

export interface CurvePoint { x: number; y: number }

/**
 * Running total through one week. `x` is days since Monday 00:00 (0 to 7), so two
 * weeks can be drawn over each other. Starts at 0 on Monday and holds its last
 * value to `until` (the end of the week, or now for a week still in progress).
 */
export function weekCurve(rows: CoachTrade[], start: Date, until?: Date): CurvePoint[] {
  const from = weekStart(start).getTime(), DAY = 24 * 60 * 60 * 1000;
  const pts: CurvePoint[] = [{ x: 0, y: 0 }];
  let eq = 0;
  tradesInWeek(rows, start).slice().sort((a, b) => a.at.getTime() - b.at.getTime()).forEach(t => {
    eq += t.pnl;
    pts.push({ x: Math.min(7, Math.max(0, (t.at.getTime() - from) / DAY)), y: eq });
  });
  const end = Math.min(7, Math.max(pts[pts.length - 1].x, until ? (until.getTime() - from) / DAY : 7));
  if (end > pts[pts.length - 1].x) pts.push({ x: end, y: eq });
  return pts;
}

/** One plain line on how week A did against week B */
export function compareHeadline(a: CoachTrade[], b: CoachTrade[], labelB: string): string {
  if (!a.length && !b.length) return 'Neither week has any trades.';
  if (!a.length) return `No trades here yet. ${labelB} ended at ${cash(overall(b).net)}.`;
  if (!b.length) return `No trades in ${labelB} to compare against.`;
  const diff = overall(a).net - overall(b).net;
  if (Math.abs(diff) < 0.005) return `Level with ${labelB}.`;
  return `${diff > 0 ? 'Ahead of' : 'Behind'} ${labelB} by ${flat(diff)}.`;
}

/**
 * What changed between two periods, in at most `max` lines, biggest money effect
 * first. `a` is the period being read, `b` the one it is set against.
 */
export function compareChanges(a: CoachTrade[], b: CoachTrade[], max = 3): Takeaway[] {
  if (!a.length || !b.length) return [];
  const oa = overall(a), ob = overall(b);
  const found: (Takeaway & { weight: number })[] = [];
  const add = (id: string, tone: Takeaway['tone'], weight: number, text: string) => found.push({ id, tone, weight, text });

  // Markets: the biggest swing each way
  const ma = new Map(byMarket(a).map(g => [g.label, g])), mb = new Map(byMarket(b).map(g => [g.label, g]));
  const swings = [...new Set([...ma.keys(), ...mb.keys()])].map(sym => {
    const x = ma.get(sym), y = mb.get(sym);
    return { sym, an: x?.n || 0, bn: y?.n || 0, aNet: x?.net || 0, bNet: y?.net || 0, diff: (x?.net || 0) - (y?.net || 0) };
  }).sort((p, q) => p.diff - q.diff);
  const say = (w: typeof swings[number]) => {
    if (!w.bn) return `${w.sym} was new here: ${cash(w.aNet)} from ${nTr(w.an)}.`;
    if (!w.an) return `You left ${w.sym} alone. Before, it ${w.bNet >= 0 ? 'made' : 'lost'} ${flat(w.bNet)} from ${nTr(w.bn)}.`;
    const count = w.an === w.bn ? `${nTr(w.an)} both times` : `${nTr(w.an)}, ${w.an > w.bn ? 'up' : 'down'} from ${w.bn}`;
    return `${w.sym} went from ${cash(w.bNet)} to ${cash(w.aNet)} (${count}).`;
  };
  if (swings.length) {
    const worst = swings[0], best = swings[swings.length - 1];
    if (worst.diff < -0.005) add(`down-${worst.sym}`, 'warn', Math.abs(worst.diff), say(worst));
    if (best.diff > 0.005 && best.sym !== worst.sym) add(`up-${best.sym}`, 'good', Math.abs(best.diff), say(best));
  }

  if (oa.losses && ob.losses && Math.abs(oa.avgLoss - ob.avgLoss) >= ob.avgLoss * 0.25) {
    const bigger = oa.avgLoss > ob.avgLoss;
    add('loss-size', bigger ? 'warn' : 'good', Math.abs(oa.avgLoss - ob.avgLoss) * oa.losses, `Losses were ${bigger ? 'bigger' : 'smaller'}: ${flat(oa.avgLoss)} on average against ${flat(ob.avgLoss)}.`);
  }
  if (oa.wins && ob.wins && Math.abs(oa.avgWin - ob.avgWin) >= ob.avgWin * 0.25) {
    const bigger = oa.avgWin > ob.avgWin;
    add('win-size', bigger ? 'good' : 'warn', Math.abs(oa.avgWin - ob.avgWin) * oa.wins, `Wins were ${bigger ? 'bigger' : 'smaller'}: ${flat(oa.avgWin)} on average against ${flat(ob.avgWin)}.`);
  }
  const wr = Math.round(oa.wr) - Math.round(ob.wr);
  if (Math.abs(wr) >= 10 && oa.n >= 4 && ob.n >= 4) {
    const typical = (oa.avgWin + oa.avgLoss) / 2 || Math.abs(oa.expectancy);
    add('win-rate', wr > 0 ? 'good' : 'warn', (Math.abs(wr) / 100) * oa.n * typical, `You won ${Math.round(oa.wr)}% of trades against ${Math.round(ob.wr)}%.`);
  }
  const dn = oa.n - ob.n;
  if (Math.abs(dn) >= 3 && Math.abs(dn) >= ob.n * 0.3) {
    add('count', 'info', Math.abs(dn * oa.expectancy), `You took ${nTr(oa.n)}, ${Math.abs(dn)} ${dn > 0 ? 'more' : 'fewer'} than before.`);
  }
  return found.sort((x, y) => y.weight - x.weight).slice(0, max).map(({ weight: _w, ...t }) => t);
}
