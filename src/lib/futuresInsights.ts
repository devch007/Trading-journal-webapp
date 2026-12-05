/**
 * Behavioural intelligence for the Futures journal.
 * Pure functions: everything here is derived from the trades and daily journals already stored.
 */
import type { FuturesTrade, FuturesDailyJournal } from '../types/database';

const r2 = (v: number) => Math.round(v * 100) / 100;
const localDay = (iso: string) => { const d = new Date(iso); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export interface Bucket { label: string; trades: number; net: number; avg: number; winRate: number }

function bucket(label: string, list: { pnl: number }[]): Bucket {
  const net = list.reduce((s, t) => s + t.pnl, 0);
  const wins = list.filter(t => t.pnl > 0).length;
  return { label, trades: list.length, net: r2(net), avg: list.length ? r2(net / list.length) : 0, winRate: list.length ? Math.round((wins / list.length) * 100) : 0 };
}

/** Trades grouped by local day, each day in time order */
export function tradesByDay<T extends { date: string }>(trades: T[]): Map<string, T[]> {
  const m = new Map<string, T[]>();
  [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()).forEach(t => {
    const k = localDay(t.date); if (!m.has(k)) m.set(k, []); m.get(k)!.push(t);
  });
  return m;
}

export interface WhatIf { label: string; detail: string; delta: number; result: number }
export interface ScorePart { label: string; score: number; note: string }

export interface Behavior {
  afterLoss: Bucket; afterWin: Bucket; firstOfDay: Bucket;
  byTradeNumber: Bucket[];
  holdWinMin: number | null; holdLossMin: number | null;
  onPlan: Bucket | null; offPlan: Bucket | null;
  bigSize: Bucket | null; smallSize: Bucket | null;
  withBias: Bucket | null; againstBias: Bucket | null;
  rDist: { label: string; count: number; positive: boolean }[];
  mistakes: { key: string; count: number; net: number }[];
  mistakeRate: number;
  whatIfs: WhatIf[];
  bestStopAfter: number | null;
  score: number; scoreLabel: string; scoreParts: ScorePart[];
}

export function analyzeBehavior(trades: FuturesTrade[], journals: FuturesDailyJournal[] = []): Behavior {
  const days = tradesByDay(trades);
  const total = trades.reduce((s, t) => s + t.pnl, 0);

  // Sequence effects within a day
  const afterLoss: FuturesTrade[] = [], afterWin: FuturesTrade[] = [], first: FuturesTrade[] = [];
  const byNum: FuturesTrade[][] = [[], [], [], []];
  days.forEach(list => list.forEach((t, i) => {
    byNum[Math.min(i, 3)].push(t);
    if (i === 0) { first.push(t); return; }
    (list[i - 1].pnl < 0 ? afterLoss : afterWin).push(t);
  }));

  // Hold time
  const avgHold = (list: FuturesTrade[]) => { const d = list.filter(t => t.durationMinutes != null); return d.length ? r2(d.reduce((s, t) => s + (t.durationMinutes || 0), 0) / d.length) : null; };
  const holdWinMin = avgHold(trades.filter(t => t.pnl > 0));
  const holdLossMin = avgHold(trades.filter(t => t.pnl < 0));

  // Plan adherence and bias, from the daily journal
  const jByDay = new Map(journals.map(j => [j.date, j]));
  const onPlanDays: { pnl: number }[] = [], offPlanDays: { pnl: number }[] = [];
  const withBias: FuturesTrade[] = [], againstBias: FuturesTrade[] = [];
  days.forEach((list, k) => {
    const j = jByDay.get(k); if (!j) return;
    const net = list.reduce((s, t) => s + t.pnl, 0);
    if (j.planFollowed === true) onPlanDays.push({ pnl: net }); else if (j.planFollowed === false) offPlanDays.push({ pnl: net });
    if (j.premarketBias === 'Bullish' || j.premarketBias === 'Bearish') {
      const want = j.premarketBias === 'Bullish' ? 'LONG' : 'SHORT';
      list.forEach(t => (t.direction === want ? withBias : againstBias).push(t));
    }
  });

  // Size
  const sizes = trades.map(t => t.contracts).sort((a, b) => a - b);
  const median = sizes.length ? sizes[Math.floor((sizes.length - 1) / 2)] : 0;
  const big = trades.filter(t => t.contracts > median), small = trades.filter(t => t.contracts <= median);

  // R distribution
  const edges: [string, number, number][] = [['≤ -2R', -Infinity, -2], ['-2 to -1R', -2, -1], ['-1 to 0R', -1, 0], ['0 to 1R', 0, 1], ['1 to 2R', 1, 2], ['2 to 3R', 2, 3], ['≥ 3R', 3, Infinity]];
  const withR = trades.filter(t => t.rMultiple != null);
  const rDist = edges.map(([label, lo, hi], i) => ({ label, positive: i >= 3, count: withR.filter(t => { const r = t.rMultiple as number; return i === 0 ? r <= hi : i === edges.length - 1 ? r >= lo : r > lo && r <= hi && !(i === 3 && r === 0 && t.pnl < 0); }).length }));

  // Mistakes
  const mm = new Map<string, { count: number; net: number }>();
  let flagged = 0;
  trades.forEach(t => { const ms = t.mistakes || []; if (ms.length) flagged++; ms.forEach(m => { const c = mm.get(m) || { count: 0, net: 0 }; mm.set(m, { count: c.count + 1, net: r2(c.net + t.pnl) }); }); });
  const mistakes = Array.from(mm.entries()).map(([key, v]) => ({ key, ...v })).sort((a, b) => a.net - b.net);
  const mistakeRate = trades.length ? Math.round((flagged / trades.length) * 100) : 0;

  // What-ifs: each is "your result with one habit removed"
  const whatIfs: WhatIf[] = [];
  const push = (label: string, detail: string, result: number) => { const delta = r2(result - total); if (delta > 0.5) whatIfs.push({ label, detail, delta, result: r2(result) }); };
  const mistakeNet = trades.filter(t => (t.mistakes || []).length).reduce((s, t) => s + t.pnl, 0);
  if (flagged) push('No trades with a tagged mistake', `${flagged} trade${flagged === 1 ? '' : 's'} removed`, total - mistakeNet);
  let bestStopAfter: number | null = null, bestStopNet = total;
  for (let n = 1; n <= 4; n++) {
    let net = 0, cut = 0; days.forEach(list => { list.forEach((t, i) => { if (i < n) net += t.pnl; else cut++; }); });
    if (cut > 0 && net > bestStopNet + 0.5) { bestStopNet = net; bestStopAfter = n; }
  }
  if (bestStopAfter) push(`Stopping after ${bestStopAfter} trade${bestStopAfter === 1 ? '' : 's'} a day`, 'later trades removed', bestStopNet);
  if (afterLoss.length >= 2) push('No trade right after a loss', `${afterLoss.length} trade${afterLoss.length === 1 ? '' : 's'} removed`, total - afterLoss.reduce((s, t) => s + t.pnl, 0));
  let capped = 0, cappedN = 0;
  trades.forEach(t => { if (t.riskDollars && t.riskDollars > 0 && t.pnl < -t.riskDollars * 1.05) { capped += -t.riskDollars - t.pnl; cappedN++; } });
  if (cappedN) push('Every loss kept to the planned stop', `${cappedN} loss${cappedN === 1 ? '' : 'es'} ran past 1R`, total + capped);
  whatIfs.sort((a, b) => b.delta - a.delta);

  // Score
  const wins = trades.filter(t => t.pnl > 0), losses = trades.filter(t => t.pnl < 0);
  const gp = wins.reduce((s, t) => s + t.pnl, 0), gl = Math.abs(losses.reduce((s, t) => s + t.pnl, 0));
  const pf = gl > 0 ? gp / gl : gp > 0 ? 3 : 0;
  const avgWin = wins.length ? gp / wins.length : 0, avgLoss = losses.length ? gl / losses.length : 0;
  const payoff = avgLoss > 0 ? avgWin / avgLoss : avgWin > 0 ? 2 : 0;
  const dayNets = Array.from(days.values()).map(l => l.reduce((s, t) => s + t.pnl, 0));
  const greenDays = dayNets.length ? dayNets.filter(v => v > 0).length / dayNets.length : 0;
  const worstDay = dayNets.length ? Math.min(0, ...dayNets) : 0;
  const avgGreen = dayNets.filter(v => v > 0).length ? dayNets.filter(v => v > 0).reduce((s, v) => s + v, 0) / dayNets.filter(v => v > 0).length : 0;
  const planJudged = onPlanDays.length + offPlanDays.length;
  const planRate = planJudged ? onPlanDays.length / planJudged : null;

  const profitability = clamp(((pf - 0.5) / 2) * 100);
  const risk = clamp((payoff / 2) * 60 + (avgGreen > 0 ? clamp(100 - (Math.abs(worstDay) / avgGreen) * 20, 0, 100) * 0.4 : 20));
  const discipline = clamp((100 - mistakeRate * 1.5) * (planRate == null ? 1 : 0.5 + planRate * 0.5));
  const consistency = clamp(greenDays * 100 * 0.7 + (afterLoss.length ? clamp(50 + bucket('', afterLoss).winRate - 50) * 0.3 : 15));
  const scoreParts: ScorePart[] = [
    { label: 'Profitability', score: Math.round(profitability), note: `Profit factor ${pf.toFixed(2)}` },
    { label: 'Risk control', score: Math.round(risk), note: `Avg win ${payoff.toFixed(2)}× avg loss` },
    { label: 'Discipline', score: Math.round(discipline), note: planRate == null ? `${mistakeRate}% of trades had a mistake` : `On plan ${Math.round(planRate * 100)}% of days · ${mistakeRate}% mistakes` },
    { label: 'Consistency', score: Math.round(consistency), note: `${Math.round(greenDays * 100)}% green days` },
  ];
  const score = trades.length ? Math.round(profitability * 0.35 + risk * 0.25 + discipline * 0.2 + consistency * 0.2) : 0;
  const scoreLabel = !trades.length ? 'No data' : score >= 80 ? 'Sharp' : score >= 65 ? 'Solid' : score >= 50 ? 'Developing' : score >= 35 ? 'Leaking' : 'At risk';

  const nz = (b: Bucket) => (b.trades ? b : null);
  return {
    afterLoss: bucket('After a loss', afterLoss), afterWin: bucket('After a win', afterWin), firstOfDay: bucket('First trade', first),
    byTradeNumber: byNum.map((l, i) => bucket(['1st', '2nd', '3rd', '4th+'][i], l)).filter(b => b.trades > 0),
    holdWinMin, holdLossMin,
    onPlan: nz(bucket('On plan', onPlanDays)), offPlan: nz(bucket('Off plan', offPlanDays)),
    bigSize: big.length && small.length ? bucket(`More than ${median}`, big) : null, smallSize: big.length && small.length ? bucket(`${median} or fewer`, small) : null,
    withBias: nz(bucket('With your bias', withBias)), againstBias: nz(bucket('Against your bias', againstBias)),
    rDist, mistakes, mistakeRate, whatIfs: whatIfs.slice(0, 4), bestStopAfter, score, scoreLabel, scoreParts,
  };
}

export interface CoachNote { tone: 'good' | 'warn' | 'info'; text: string }

/** Short, specific notes for one journal day, judged against the trader's own history. */
export function coachDay(dayTrades: FuturesTrade[], history: FuturesTrade[], isToday: boolean): CoachNote[] {
  const notes: CoachNote[] = [];
  const day = [...dayTrades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  const key = day[0] ? localDay(day[0].date) : null;
  const past = key ? history.filter(t => localDay(t.date) !== key) : history;
  if (past.length < 5) {
    if (!day.length) return notes;
    return [{ tone: 'info', text: 'Keep logging. After a week or so of trades this space will compare each day with your own patterns.' }];
  }
  const b = analyzeBehavior(past);
  const money = (v: number) => `${v < 0 ? '-' : '+'}$${Math.abs(Math.round(v)).toLocaleString()}`;
  const n = day.length;

  // Overtrading against the trader's own best cut-off
  if (b.bestStopAfter && n > b.bestStopAfter) {
    const extra = day.slice(b.bestStopAfter).reduce((s, t) => s + t.pnl, 0);
    notes.push({ tone: extra < 0 ? 'warn' : 'info', text: `You usually do best stopping after ${b.bestStopAfter} trade${b.bestStopAfter === 1 ? '' : 's'}. The ${n - b.bestStopAfter} after that made ${money(extra)} today.` });
  } else if (b.bestStopAfter && isToday && n === b.bestStopAfter) {
    notes.push({ tone: 'info', text: `That's ${n} trade${n === 1 ? '' : 's'}. Historically, trades after this point cost you money.` });
  }

  // Trading after a loss
  const revenge = day.filter((t, i) => i > 0 && day[i - 1].pnl < 0);
  if (b.afterLoss.trades >= 3 && b.afterLoss.avg < 0) {
    if (revenge.length) { const net = revenge.reduce((s, t) => s + t.pnl, 0); notes.push({ tone: net < 0 ? 'warn' : 'info', text: `${revenge.length} trade${revenge.length === 1 ? '' : 's'} came straight after a loss (${money(net)}). Those average ${money(b.afterLoss.avg)} each for you.` }); }
    else if (isToday && n && day[n - 1].pnl < 0) notes.push({ tone: 'warn', text: `Your last trade was a loss. Your next trade after a loss averages ${money(b.afterLoss.avg)}, so take a break first.` });
  }

  // Losers held longer than winners
  const dl = day.filter(t => t.pnl < 0 && t.durationMinutes != null), dw = day.filter(t => t.pnl > 0 && t.durationMinutes != null);
  if (dl.length && dw.length) {
    const hl = dl.reduce((s, t) => s + (t.durationMinutes || 0), 0) / dl.length, hw = dw.reduce((s, t) => s + (t.durationMinutes || 0), 0) / dw.length;
    if (hl > hw * 1.5 && hl - hw >= 5) notes.push({ tone: 'warn', text: `You held losers ${Math.round(hl)}m on average and winners only ${Math.round(hw)}m.` });
  }

  // Losses beyond planned risk
  const blown = day.filter(t => t.riskDollars && t.pnl < -t.riskDollars * 1.05);
  if (blown.length) notes.push({ tone: 'warn', text: `${blown.length} loss${blown.length === 1 ? '' : 'es'} went past the planned stop.` });

  // Mistakes
  const ms = day.reduce((s, t) => s + (t.mistakes?.length || 0), 0);
  if (n && ms === 0 && day.every(t => !t.riskDollars || t.pnl >= -t.riskDollars * 1.05) && !revenge.length && !(b.bestStopAfter && n > b.bestStopAfter)) {
    notes.push({ tone: 'good', text: n === 1 ? 'One trade, inside your risk, no mistakes tagged.' : `${n} trades inside your risk with no mistakes tagged. A clean day.` });
  }

  // Day versus a normal day
  const pastDays = Array.from(tradesByDay(past).values()).map(l => l.reduce((s, t) => s + t.pnl, 0));
  const dayNet = day.reduce((s, t) => s + t.pnl, 0);
  if (n && pastDays.length >= 5) {
    const better = pastDays.filter(v => v < dayNet).length / pastDays.length;
    if (better >= 0.9) notes.push({ tone: 'good', text: `Better than ${Math.round(better * 100)}% of your trading days.` });
    else if (better <= 0.1) notes.push({ tone: 'warn', text: `One of your toughest days: worse than ${Math.round((1 - better) * 100)}% of them. Review it while it's fresh.` });
  }

  // Before the first trade of today
  if (isToday && !n) {
    const firstWin = b.firstOfDay.winRate;
    notes.push({ tone: 'info', text: `Your first trade of the day wins ${firstWin}% of the time${b.bestStopAfter ? `, and you do best stopping after ${b.bestStopAfter}` : ''}.` });
    if (b.mistakes[0] && b.mistakes[0].net < 0) notes.push({ tone: 'info', text: `Watch for "${b.mistakes[0].key}". It has cost you ${money(b.mistakes[0].net)} so far.` });
  }
  return notes.slice(0, 3);
}
