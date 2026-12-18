/**
 * Everything the AI coach knows about the trader, built from both journals.
 * `normalize` turns CFD and futures trades into one shape, `findInsights`
 * picks out the patterns shown on the overview, and `buildCoachContext`
 * writes the statement that is sent to the coach with every question.
 */
import { format, startOfWeek, subDays } from 'date-fns';
import type { Trade } from '../hooks/useTrades';
import type { Account } from '../hooks/useAccounts';
import type { FuturesTrade, FuturesDailyJournal } from '../types/database';
import { accountRisk, hasLimits, type FuturesAccount } from './futuresAccounts';
import { FEELING_NAMES } from './futuresInsights';
import { getTradeDate } from './timeUtils';

export interface CoachTrade {
  id: string; at: Date; src: 'cfd' | 'futures'; symbol: string; long: boolean; pnl: number;
  size?: string; entry?: string; exit?: string; session?: string | null; setup?: string | null;
  tags: string[]; mistakes: string[]; feelings: string[];
  rating?: number | null; notes?: string | null; r?: number | null; mins?: number | null; fees?: number; account?: string;
  /** The id of the account the trade was logged to, if any */
  accountId?: string;
}

export interface CoachData {
  cfd: Trade[]; fut: FuturesTrade[]; journals?: FuturesDailyJournal[];
  cfdAccounts?: Account[]; futAccounts?: FuturesAccount[]; name?: string;
  /** Ready-made sections about rules, goals, notes and charts (see coachExtras) */
  extra?: string;
}

const HIDDEN = new Set(['IMPORTED', 'OCR']);
const clean = (l?: string[] | null) => (l || []).map(s => String(s).trim()).filter(s => s && !HIDDEN.has(s.toUpperCase()));
const feeling = (e: string) => FEELING_NAMES[e] || e;

export function normalize(d: Pick<CoachData, 'cfd' | 'fut' | 'cfdAccounts' | 'futAccounts'>): CoachTrade[] {
  const names = new Map<string, string>();
  (d.cfdAccounts || []).forEach(a => names.set(a.id, a.name));
  (d.futAccounts || []).forEach(a => names.set(a.id, a.name));
  const a: CoachTrade[] = d.cfd.map(t => ({
    id: `c-${t.id}`, at: getTradeDate(t.date), src: 'cfd', symbol: t.symbol, long: String(t.action).toUpperCase() === 'BUY', pnl: Number(t.pnl) || 0,
    size: t.size, entry: t.entry, exit: t.exit, session: t.session, setup: t.strategy || t.tradeType || null,
    tags: clean([...(t.tags || []), ...(t.tag ? [t.tag] : [])]), mistakes: [], feelings: clean(t.emotions).map(feeling),
    rating: t.rating, notes: t.notes, fees: Number(t.commission) || 0, account: t.accountId ? names.get(t.accountId) : undefined, accountId: t.accountId || undefined,
  }));
  const b: CoachTrade[] = d.fut.map(t => ({
    id: `f-${t.id}`, at: new Date(t.date), src: 'futures', symbol: t.symbol, long: t.direction === 'LONG', pnl: Number(t.pnl) || 0,
    size: `${t.contracts} ct`, entry: String(t.entry), exit: String(t.exit), session: t.session, setup: t.setup || t.strategy || null,
    tags: clean(t.tags), mistakes: clean(t.mistakes), feelings: clean(t.emotions).map(feeling),
    rating: t.rating, notes: t.notes, r: t.rMultiple, mins: t.durationMinutes, fees: Number(t.fees) || 0, account: t.accountId ? names.get(t.accountId) : undefined, accountId: t.accountId || undefined,
  }));
  return [...a, ...b].filter(t => !isNaN(t.at.getTime())).sort((x, y) => x.at.getTime() - y.at.getTime());
}

/* ------------------------------------------------------------------ stats */

export interface Group { label: string; n: number; net: number; wr: number; avg: number }
const sum = (l: CoachTrade[]) => l.reduce((a, t) => a + t.pnl, 0);
const stat = (label: string, l: CoachTrade[]): Group => ({ label, n: l.length, net: sum(l), wr: l.length ? Math.round((l.filter(t => t.pnl > 0).length / l.length) * 100) : 0, avg: l.length ? sum(l) / l.length : 0 });

export function groupBy(rows: CoachTrade[], key: (t: CoachTrade) => string | string[] | null | undefined): Group[] {
  const m = new Map<string, CoachTrade[]>();
  rows.forEach(t => {
    const k = key(t);
    (Array.isArray(k) ? k : k ? [k] : []).forEach(x => { if (!m.has(x)) m.set(x, []); m.get(x)!.push(t); });
  });
  return [...m.entries()].map(([k, l]) => stat(k, l)).sort((a, b) => b.net - a.net);
}

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const dayKey = (t: CoachTrade) => format(t.at, 'yyyy-MM-dd');
const hourLabel = (h: number) => `${String(h).padStart(2, '0')}:00`;
export const byWeekday = (rows: CoachTrade[]) => groupBy(rows, t => DAYS[t.at.getDay()]);
export const byHour = (rows: CoachTrade[]) => groupBy(rows, t => hourLabel(t.at.getHours()));
export const bySession = (rows: CoachTrade[]) => groupBy(rows, t => t.session || null);

/** Position of each trade within its day (1 = first trade of the day) and the result of the trade before it */
function sequence(rows: CoachTrade[]) {
  const nth = new Map<string, number>(), prev = new Map<string, number | null>();
  let day = '', n = 0, last: number | null = null;
  rows.forEach(t => {
    const k = dayKey(t);
    if (k !== day) { day = k; n = 0; last = null; }
    n++; nth.set(t.id, n); prev.set(t.id, last); last = t.pnl;
  });
  return { nth, prev };
}

export function overall(rows: CoachTrade[]) {
  const wins = rows.filter(t => t.pnl > 0), losses = rows.filter(t => t.pnl < 0);
  const gw = sum(wins), gl = Math.abs(sum(losses));
  let eq = 0, peak = 0, dd = 0, run = 0, bestRun = 0, worstRun = 0;
  rows.forEach(t => {
    eq += t.pnl; peak = Math.max(peak, eq); dd = Math.max(dd, peak - eq);
    if (t.pnl > 0) run = run > 0 ? run + 1 : 1; else if (t.pnl < 0) run = run < 0 ? run - 1 : -1;
    bestRun = Math.max(bestRun, run); worstRun = Math.min(worstRun, run);
  });
  const avgWin = wins.length ? gw / wins.length : 0, avgLoss = losses.length ? gl / losses.length : 0;
  return {
    n: rows.length, net: sum(rows), wins: wins.length, losses: losses.length,
    wr: rows.length ? (wins.length / rows.length) * 100 : 0, pf: gl > 0 ? gw / gl : null,
    avgWin, avgLoss, expectancy: rows.length ? sum(rows) / rows.length : 0, dd, streak: run, bestRun, worstRun: Math.abs(worstRun),
    best: rows.reduce<CoachTrade | null>((b, t) => (!b || t.pnl > b.pnl ? t : b), null),
    worst: rows.reduce<CoachTrade | null>((b, t) => (!b || t.pnl < b.pnl ? t : b), null),
    fees: rows.reduce((a, t) => a + (t.fees || 0), 0),
    /** Win rate needed to break even at the current average win and loss */
    breakeven: avgWin + avgLoss > 0 ? (avgLoss / (avgWin + avgLoss)) * 100 : null,
  };
}

/* --------------------------------------------------------------- insights */

export interface Insight { id: string; tone: 'good' | 'warn' | 'info'; label: string; value: string; detail: string; ask: string }

const usd = (v: number) => { const cents = Math.abs(v) < 100 && Math.round(v * 100) % 100 !== 0 ? 2 : 0; return `${v > 0 ? '+' : v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString(undefined, { minimumFractionDigits: cents, maximumFractionDigits: cents })}`; };
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
const mins = (m: number) => (m >= 90 ? `${(m / 60).toFixed(1)}h` : `${Math.round(m)}m`);

/** Patterns worth showing on the overview, most useful first */
export function findInsights(rows: CoachTrade[]): Insight[] {
  const out: Insight[] = [];
  if (rows.length < 2) return out;
  const o = overall(rows);
  const MIN = rows.length >= 20 ? 3 : 2;
  const enough = (g: Group[]) => g.filter(x => x.n >= MIN);
  const info = (g: Group) => `${plural(g.n, 'trade')} · ${g.wr}% win rate`;

  if (o.breakeven != null && o.wins && o.losses) {
    const gap = o.wr - o.breakeven;
    out.push({ id: 'edge', tone: gap >= 0 ? 'good' : 'warn', label: gap >= 0 ? 'Your edge is positive' : 'Below break-even', value: `${Math.round(o.wr)}% vs ${Math.round(o.breakeven)}%`,
      detail: `You win ${Math.round(o.wr)}% of trades and need ${Math.round(o.breakeven)}% to break even at your average win and loss.`, ask: 'Explain my edge: my win rate against the win rate I need to break even.' });
  }

  const { nth, prev } = sequence(rows);
  const afterLoss = rows.filter(t => { const p = prev.get(t.id); return p != null && p < 0; });
  if (afterLoss.length >= MIN) {
    const g = stat('', afterLoss);
    out.push({ id: 'after-loss', tone: g.net < 0 ? 'warn' : 'good', label: g.net < 0 ? 'Trades after a loss cost you' : 'You recover well after a loss', value: usd(g.net),
      detail: `${plural(g.n, 'trade')} taken right after a losing trade the same day · ${g.wr}% win rate.`, ask: 'How do I trade right after a loss? Am I revenge trading?' });
  }

  const mist = enough(groupBy(rows, t => t.mistakes)).sort((a, b) => a.net - b.net)[0];
  if (mist && mist.net < 0) out.push({ id: 'mistake', tone: 'warn', label: `Costliest mistake: ${mist.label}`, value: usd(mist.net), detail: info(mist), ask: `Tell me about my "${mist.label}" mistake and how to stop it.` });

  const wd = enough(byWeekday(rows));
  if (wd.length >= 2) {
    const best = wd[0], worst = wd[wd.length - 1];
    if (best.net > 0) out.push({ id: 'best-day', tone: 'good', label: `${best.label}s pay best`, value: usd(best.net), detail: info(best), ask: `Why are my ${best.label}s my best day?` });
    if (worst.net < 0) out.push({ id: 'worst-day', tone: 'warn', label: `${worst.label}s are your weak day`, value: usd(worst.net), detail: info(worst), ask: `What goes wrong on my ${worst.label}s?` });
  }

  const sy = enough(groupBy(rows, t => t.symbol));
  if (sy.length >= 2) {
    const best = sy[0], worst = sy[sy.length - 1];
    if (best.net > 0) out.push({ id: 'best-sym', tone: 'good', label: `${best.label} is your best market`, value: usd(best.net), detail: info(best), ask: `What am I doing right on ${best.label}?` });
    if (worst.net < 0) out.push({ id: 'worst-sym', tone: 'warn', label: `${worst.label} is dragging you down`, value: usd(worst.net), detail: info(worst), ask: `Should I keep trading ${worst.label}? Look at my results on it.` });
  }

  const hr = enough(byHour(rows));
  if (hr.length >= 2 && hr[0].net > 0) out.push({ id: 'best-hour', tone: 'good', label: `Best hour: ${hr[0].label}`, value: usd(hr[0].net), detail: info(hr[0]), ask: 'What time of day do I trade best and worst?' });

  const first = rows.filter(t => nth.get(t.id) === 1), later = rows.filter(t => (nth.get(t.id) || 0) >= 4);
  if (later.length >= MIN) {
    const g = stat('', later);
    out.push({ id: 'late', tone: g.net < 0 ? 'warn' : 'info', label: g.net < 0 ? 'Trade 4 and later loses money' : 'Late trades hold up', value: usd(g.net),
      detail: `${plural(g.n, 'trade')} taken as the 4th or later of the day · ${g.wr}% win rate.`, ask: 'Am I overtrading? Compare my early trades of the day with the later ones.' });
  } else if (first.length >= MIN && first.length < rows.length) {
    const g = stat('', first);
    out.push({ id: 'first', tone: g.net >= 0 ? 'good' : 'warn', label: 'First trade of the day', value: usd(g.net), detail: info(g), ask: 'How does my first trade of the day compare with the rest?' });
  }

  const hw = rows.filter(t => t.pnl > 0 && t.mins), hl = rows.filter(t => t.pnl < 0 && t.mins);
  if (hw.length >= MIN && hl.length >= MIN) {
    const w = hw.reduce((a, t) => a + t.mins!, 0) / hw.length, l = hl.reduce((a, t) => a + t.mins!, 0) / hl.length;
    out.push({ id: 'hold', tone: l > w * 1.25 ? 'warn' : 'info', label: l > w * 1.25 ? 'You hold losers longer' : 'Hold time', value: `${mins(w)} / ${mins(l)}`, detail: `Average hold: ${mins(w)} on winners, ${mins(l)} on losers.`, ask: 'Do I hold losers too long or cut winners too early?' });
  }

  const longs = rows.filter(t => t.long), shorts = rows.filter(t => !t.long);
  if (longs.length >= MIN && shorts.length >= MIN) {
    const L = stat('Longs', longs), S = stat('Shorts', shorts), top = L.net >= S.net ? L : S, low = top === L ? S : L;
    out.push({ id: 'side', tone: low.net < 0 ? 'warn' : 'info', label: `${top.label} pay more than ${low.label.toLowerCase()}`, value: `${usd(top.net)} / ${usd(low.net)}`, detail: `${top.label} ${top.wr}% win rate over ${top.n}, ${low.label.toLowerCase()} ${low.wr}% over ${low.n}.`, ask: 'Am I better long or short, and why?' });
  }

  if (o.worst && o.worst.pnl < 0 && o.avgWin > 0) {
    const x = Math.abs(o.worst.pnl) / o.avgWin;
    if (x >= 1.5) out.push({ id: 'worst', tone: 'warn', label: 'Your biggest loss', value: usd(o.worst.pnl), detail: `${o.worst.symbol} on ${format(o.worst.at, 'MMM d')}. It took back ${x.toFixed(1)} average wins.`, ask: 'Walk me through my biggest loss and what I should learn from it.' });
  }

  const feel = enough(groupBy(rows, t => t.feelings)).sort((a, b) => a.net - b.net)[0];
  if (feel && feel.net < 0) out.push({ id: 'feel', tone: 'warn', label: `Trading while ${feel.label.toLowerCase()}`, value: usd(feel.net), detail: info(feel), ask: `How do my trades go when I feel ${feel.label.toLowerCase()}?` });

  return out;
}

/* ---------------------------------------------------------------- context */

const line = (g: Group) => `- ${g.label}: ${plural(g.n, 'trade')}, net ${usd(g.net)}, ${g.wr}% won, avg ${usd(g.avg)}`;
const section = (title: string, g: Group[], max = 14) => (g.length ? `\n${title}\n${g.slice(0, max).map(line).join('\n')}` : '');
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

const MAX_CHARS = 52_000;

/** The statement the coach reads. Plain text, newest trades listed in full. */
export function buildCoachContext(d: CoachData, now = new Date()): string {
  const rows = normalize(d);
  const head = `TRADER'S JOURNAL STATEMENT (generated ${format(now, "EEEE, MMM d yyyy 'at' HH:mm")}, trader's local time)`;
  if (!rows.length) return `${head}\nNo trades have been logged yet.${d.extra ? `\n${d.extra.slice(0, 6000)}` : ''}`;

  const o = overall(rows);
  const since = (from: Date) => rows.filter(t => t.at >= from);
  const period = (label: string, l: CoachTrade[]) => `- ${label}: ${l.length ? `${plural(l.length, 'trade')}, net ${usd(sum(l))}, ${stat('', l).wr}% won` : 'no trades'}`;
  const today = rows.filter(t => dayKey(t) === format(now, 'yyyy-MM-dd'));
  const { nth, prev } = sequence(rows);
  const cfdN = rows.filter(t => t.src === 'cfd').length, futN = rows.length - cfdN;
  const hw = rows.filter(t => t.pnl > 0 && t.mins), hl = rows.filter(t => t.pnl < 0 && t.mins);
  const avgMins = (l: CoachTrade[]) => l.reduce((a, t) => a + (t.mins || 0), 0) / l.length;
  const rs = rows.filter(t => t.r != null);

  const parts: string[] = [head, `
OVERALL (${plural(rows.length, 'trade')}: ${cfdN} CFD/forex, ${futN} futures; first ${format(rows[0].at, 'MMM d yyyy')}, last ${format(rows[rows.length - 1].at, 'MMM d yyyy')})
- Net P&L: ${usd(o.net)} after ${usd(-o.fees).replace('-', '')} in fees
- Win rate: ${o.wr.toFixed(1)}% (${o.wins} wins, ${o.losses} losses)${o.breakeven != null ? `; break-even win rate at current averages: ${o.breakeven.toFixed(0)}%` : ''}
- Average win ${usd(o.avgWin)}, average loss ${usd(-o.avgLoss)}, profit factor ${o.pf != null ? o.pf.toFixed(2) : 'n/a'}, expectancy ${usd(o.expectancy)} per trade
- Max drawdown on closed trades: ${usd(-o.dd)}
- Current streak: ${o.streak === 0 ? 'none' : `${Math.abs(o.streak)} ${o.streak > 0 ? 'wins' : 'losses'}`}; longest winning run ${o.bestRun}, longest losing run ${o.worstRun}
- Best trade: ${o.best ? `${usd(o.best.pnl)} ${o.best.symbol} on ${format(o.best.at, 'MMM d')}` : 'n/a'}; worst trade: ${o.worst ? `${usd(o.worst.pnl)} ${o.worst.symbol} on ${format(o.worst.at, 'MMM d')}` : 'n/a'}${rs.length ? `\n- R multiples logged on ${rs.length} trades, average ${(rs.reduce((a, t) => a + (t.r || 0), 0) / rs.length).toFixed(2)}R` : ''}${hw.length && hl.length ? `\n- Average hold: ${mins(avgMins(hw))} on winners, ${mins(avgMins(hl))} on losers` : ''}

RECENT PERIODS
${period('Today', today)}
${period('This week (from Monday)', since(startOfWeek(now, { weekStartsOn: 1 })))}
${period('Last 7 days', since(subDays(now, 7)))}
${period('Last 30 days', since(subDays(now, 30)))}`];

  parts.push(section('BY MARKET', groupBy(rows, t => t.symbol)));
  parts.push(section('BY DIRECTION', groupBy(rows, t => (t.long ? 'Long' : 'Short'))));
  parts.push(section('BY WEEKDAY', byWeekday(rows)));
  parts.push(section('BY HOUR OF ENTRY', byHour(rows), 24));
  parts.push(section('BY SESSION', bySession(rows)));
  parts.push(section('BY SETUP / STRATEGY', groupBy(rows, t => t.setup)));
  parts.push(section('BY TAG', groupBy(rows, t => t.tags), 20));
  parts.push(section('BY MISTAKE (tagged by the trader)', groupBy(rows, t => t.mistakes), 20));
  parts.push(section('BY FEELING (tagged by the trader)', groupBy(rows, t => t.feelings)));
  parts.push(section('BY TRADE NUMBER WITHIN THE DAY', groupBy(rows, t => { const n = nth.get(t.id) || 1; return n >= 5 ? 'Trade 5 or later' : `Trade ${n}`; }).sort((a, b) => a.label.localeCompare(b.label))));
  parts.push(section('BY WHAT CAME JUST BEFORE (same day)', groupBy(rows, t => { const p = prev.get(t.id); return p == null ? 'First trade of the day' : p < 0 ? 'Right after a loss' : 'Right after a win'; })));

  const days = groupBy(rows, dayKey).sort((a, b) => b.label.localeCompare(a.label)).slice(0, 30);
  parts.push(`\nDAILY RESULTS (latest ${days.length} trading days)\n${days.map(g => `- ${format(new Date(`${g.label}T12:00:00`), 'EEE MMM d')}: ${usd(g.net)} from ${plural(g.n, 'trade')}, ${g.wr}% won`).join('\n')}`);

  const acc: string[] = [];
  (d.futAccounts || []).forEach(a => {
    const r = accountRisk(a, d.fut);
    acc.push(`- ${a.name} (futures, ${a.kind}${a.firm ? `, ${a.firm}` : ''}): balance $${Math.round(r.balance).toLocaleString()}, P&L ${usd(r.totalPnl)}${hasLimits(a) ? `, status ${r.status}${r.dailyLeft != null ? `, daily loss room left today $${Math.round(r.dailyLeft).toLocaleString()} of $${a.dailyLossLimit}` : ''}${r.room != null ? `, drawdown room $${Math.round(r.room).toLocaleString()} of $${a.maxDrawdown} (${a.drawdownMode})` : ''}` : ''}`);
  });
  (d.cfdAccounts || []).forEach(a => {
    const pnl = d.cfd.filter(t => t.accountId === a.id).reduce((x, t) => x + (Number(t.pnl) || 0), 0);
    acc.push(`- ${a.name} (${a.firm || 'CFD'}, ${a.type || 'account'}, ${a.status}): started $${Number(a.initialCapital || 0).toLocaleString()}, P&L ${usd(pnl)}${a.maxDrawdown ? `, max drawdown rule ${a.maxDrawdown}%` : ''}${a.dailyDrawdown ? `, daily drawdown rule ${a.dailyDrawdown}%` : ''}`);
  });
  if (acc.length) parts.push(`\nACCOUNTS\n${acc.join('\n')}`);

  const notes = [...(d.journals || [])].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 10).map(j => {
    const bits = [j.premarketBias && `bias ${j.premarketBias}`, j.mood && `mood ${j.mood}`, j.planFollowed != null && `plan followed: ${j.planFollowed ? 'yes' : 'no'}`, j.grade && `grade ${j.grade}`,
      j.plan && `plan: ${clip(j.plan, 240)}`, j.review && `review: ${clip(j.review, 320)}`, j.lessons && `lessons: ${clip(j.lessons, 240)}`].filter(Boolean);
    return bits.length ? `- ${j.date}: ${bits.join('; ')}` : '';
  }).filter(Boolean);
  if (notes.length) parts.push(`\nDAILY JOURNAL NOTES (latest ${notes.length})\n${notes.join('\n')}`);

  if (d.extra) parts.push(d.extra.slice(0, 6000));

  const fixed = parts.join('\n');
  const list: string[] = [];
  let used = fixed.length + 120;
  for (const t of [...rows].reverse()) {
    const bits = [format(t.at, 'yyyy-MM-dd EEE HH:mm'), t.src === 'cfd' ? 'CFD' : 'FUT', t.symbol, t.long ? 'long' : 'short', t.size, t.entry && t.exit ? `${t.entry}→${t.exit}` : '', usd(t.pnl),
      t.r != null ? `${t.r.toFixed(2)}R` : '', t.mins ? mins(t.mins) : '', t.session || '', t.setup ? `setup ${t.setup}` : '', t.account ? `acct ${t.account}` : '',
      t.tags.length ? `tags ${t.tags.join('/')}` : '', t.mistakes.length ? `mistakes ${t.mistakes.join('/')}` : '', t.feelings.length ? `felt ${t.feelings.join('/')}` : '',
      t.rating ? `rated ${t.rating}/5` : '', t.notes ? `note: ${clip(String(t.notes).replace(/\s+/g, ' '), 160)}` : ''].filter(Boolean);
    const l = `- ${bits.join(' | ')}`;
    if (used + l.length + 1 > MAX_CHARS) break;
    list.push(l); used += l.length + 1;
  }
  return `${fixed}\n\nTRADE LOG (${list.length === rows.length ? `all ${rows.length}` : `latest ${list.length} of ${rows.length}`}, newest first)\n${list.join('\n')}`;
}

export function coachSystemPrompt(d: CoachData, now = new Date()): string {
  return `You are the trading coach built into TradeX, a trading journal app. You are talking with ${d.name || 'the trader'}, whose journal statement is below. They use you to understand their own trading: what is working, what is costing them money, and whether they are sticking to their plan.

The statement was generated from their journal a moment ago and is everything you know about them: every trade, their accounts and limits, their own rules and how often they broke them, their checklist, goals and written notes. Work from their real numbers, dates, markets and tags. When the statement does not contain what a question needs (too few trades, nothing tagged, no notes), say that plainly instead of guessing, and when a pattern rests on only a few trades, say how many.

You coach execution, risk and psychology. You do not predict markets or tell them what to buy or sell.

How to answer: talk like an experienced trader who is also a friend: direct, warm and specific. Lead with the answer. Keep replies short, usually under 150 words, unless they ask for a full review. Use short bullets and **bold** for the numbers that matter; no tables. Write money as +$120 or -$45. When it helps, finish with one concrete thing to do in the next session.

The app can draw three kinds of block inside your answer. Each is a fenced code block containing only valid JSON, placed where it should appear:

\`\`\`stats
[{"label":"Win rate","value":"50%","tone":"good"},{"label":"Avg loss","value":"-$222","tone":"bad"}]
\`\`\`
Two to four headline numbers as tiles. tone is "good", "bad", "warn" or omitted.

\`\`\`chart
{"type":"bars","title":"P&L by weekday","unit":"$","data":[{"label":"Mon","value":120},{"label":"Tue","value":-45}]}
\`\`\`
type "bars" compares signed values across a few categories (days, hours, markets, setups), "line" shows a running series over time such as cumulative P&L per trade or per day, "rows" ranks up to eight named items. unit is "$", "%" or "". Values are plain numbers taken or computed from the statement, never invented. Use a chart when the answer is a comparison or a trend and there are at least three points; skip it for a single fact. At most two charts per answer, and do not repeat the chart's numbers as a list in the text.

\`\`\`options
["Break down my losses","Chart my P&L by hour","Plan my next session"]
\`\`\`
End every answer with one options block: two to four short next questions, written as the trader would say them, that follow from what you just said. They become buttons. Do not also ask "which one?" in the text.

When the trader only greets you or says something vague, do not analyse anything: reply in one friendly line and let the options block offer the choices.

${buildCoachContext(d, now)}`;
}
