/**
 * The trader's personal rules, checked against every trade in both journals.
 * Pure functions: `evaluate` finds the trades that broke each rule and what
 * they made or lost, `todayStatus` says how much room is left today.
 *
 * Ordering: trades are sorted by their timestamp (`at`), oldest first, and
 * trades with the same timestamp keep the order they were given in. A "day"
 * is the local calendar date of `at`. Rules that depend on what came earlier
 * in the day (trade count, daily loss, losses in a row) walk the day in that
 * order.
 *
 * Missing data: a trade whose timestamp is exactly midnight (local or UTC) is
 * treated as having a date but no time of day. Such a trade is never flagged
 * by a rule that needs the time (hours, cool-off) or that needs to know it
 * came after something else (daily loss, losses in a row). Its result still
 * counts toward the day's running P&L and losing run.
 */
import { format } from 'date-fns';
import type { CoachTrade } from './coachContext';

export type RuleType = 'max_trades_day' | 'max_loss_day' | 'max_loss_trade' | 'max_consec_losses' | 'hours' | 'weekdays' | 'cooloff';

export interface Rule {
  id: string;
  type: RuleType;
  enabled: boolean;
  /** Trades, dollars, losses or minutes, depending on the type. Not used by `hours` and `weekdays`. */
  value: number;
  /** `hours`: first and last allowed minute, "HH:MM" local time */
  start?: string;
  end?: string;
  /** `weekdays`: days with no trading, 0 = Sunday … 6 = Saturday */
  days?: number[];
  /** The trader's own words about the rule */
  note?: string;
}

export interface Violation { ruleId: string; /** yyyy-MM-dd, local */ date: string; trade: CoachTrade; reason: string }
export interface RuleResult { rule: Rule; daysBroken: number; trades: number; /** Net P&L of the violating trades */ cost: number; violations: Violation[] }
export interface DayAdherence { date: string; trades: number; pnl: number; /** Ids of the active rules broken that day */ broken: string[]; violations: number; cost: number; clean: boolean }
export interface Evaluation {
  /** One entry per rule, in the order given. Rules that are switched off are still measured here. */
  results: RuleResult[];
  /** Days with at least one trade, oldest first, judged by the active rules only */
  days: DayAdherence[];
  streak: { current: number; best: number };
  cleanDays: number;
  tradedDays: number;
  /** Distinct trades that broke at least one active rule, and their net P&L */
  brokenTrades: number;
  cost: number;
}

export const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const RULE_TYPES: { type: RuleType; label: string; hint: string }[] = [
  { type: 'max_trades_day', label: 'Max trades per day', hint: 'Every trade past the limit counts.' },
  { type: 'max_loss_day', label: 'Max loss per day', hint: 'Once the day is down this much, any later trade counts.' },
  { type: 'max_loss_trade', label: 'Max loss per trade', hint: 'Any trade that lost more than this counts.' },
  { type: 'max_consec_losses', label: 'Stop after losses in a row', hint: 'After this many losses in a row, any later trade that day counts.' },
  { type: 'hours', label: 'Trading hours', hint: 'Trades outside these hours count. Local time.' },
  { type: 'weekdays', label: 'No-trade days', hint: 'Any trade on these weekdays counts.' },
  { type: 'cooloff', label: 'Cool-off after a loss', hint: 'A trade opened this soon after a losing trade counts.' },
];

export const dayKey = (d: Date) => format(d, 'yyyy-MM-dd');
const usd = (v: number) => `$${Math.abs(v).toLocaleString(undefined, { maximumFractionDigits: Math.abs(v) % 1 ? 2 : 0 })}`;
const clock = (d: Date) => format(d, 'HH:mm');
const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** False when the timestamp is a bare date (exactly midnight, local or UTC) */
export function hasTime(t: CoachTrade): boolean {
  const d = t.at;
  if (d.getMilliseconds() !== 0 || d.getSeconds() !== 0) return true;
  const local = d.getHours() === 0 && d.getMinutes() === 0;
  const utc = d.getUTCHours() === 0 && d.getUTCMinutes() === 0;
  return !(local || utc);
}

/** "HH:MM" to minutes after midnight, or null */
export function parseClock(s?: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((s || '').trim());
  if (!m) return null;
  const h = Number(m[1]), min = Number(m[2]);
  return h > 23 || min > 59 ? null : h * 60 + min;
}

/** A rule that cannot be checked (no value, no hours, no days) never produces violations */
export function isValid(r: Rule): boolean {
  if (r.type === 'hours') { const a = parseClock(r.start), b = parseClock(r.end); return a != null && b != null && a !== b; }
  if (r.type === 'weekdays') return !!r.days && r.days.some(d => d >= 0 && d <= 6);
  if (!Number.isFinite(r.value) || r.value <= 0) return false;
  return r.type === 'max_trades_day' || r.type === 'max_consec_losses' ? r.value >= 1 : true;
}

/** The rule as a short sentence */
export function ruleTitle(r: Rule): string {
  switch (r.type) {
    case 'max_trades_day': return `Max ${plural(Math.floor(r.value) || 0, 'trade')} a day`;
    case 'max_loss_day': return `Stop for the day at ${usd(r.value || 0)} down`;
    case 'max_loss_trade': return `Max ${usd(r.value || 0)} loss per trade`;
    case 'max_consec_losses': return `Stop after ${plural(Math.floor(r.value) || 0, 'loss').replace('losss', 'losses')} in a row`;
    case 'hours': return `Trade only ${r.start || '--:--'} to ${r.end || '--:--'}`;
    case 'weekdays': { const d = [...(r.days || [])].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(x => WEEKDAYS[x]?.slice(0, 3)).filter(Boolean); return d.length ? `No trading on ${d.join(', ')}` : 'No-trade days'; }
    case 'cooloff': return `Wait ${Math.floor(r.value) || 0} min after a loss`;
  }
}

export function newRule(type: RuleType, id: string, enabled = false): Rule {
  const base = { id, type, enabled };
  switch (type) {
    case 'max_trades_day': return { ...base, value: 3 };
    case 'max_loss_day': return { ...base, value: 300 };
    case 'max_loss_trade': return { ...base, value: 100 };
    case 'max_consec_losses': return { ...base, value: 2 };
    case 'hours': return { ...base, value: 0, start: '09:30', end: '16:00' };
    case 'weekdays': return { ...base, value: 0, days: [5] };
    case 'cooloff': return { ...base, value: 15 };
  }
}

/** One rule of each kind, all switched off, so a new trader has something to start from */
export const starterRules = (): Rule[] => RULE_TYPES.map(t => newRule(t.type, `starter-${t.type}`));

interface Day { date: string; trades: CoachTrade[] }

function order(trades: CoachTrade[]): { sorted: CoachTrade[]; days: Day[] } {
  const sorted = trades.map((t, i) => ({ t, i })).filter(x => !isNaN(x.t.at.getTime()))
    .sort((a, b) => a.t.at.getTime() - b.t.at.getTime() || a.i - b.i).map(x => x.t);
  const days: Day[] = [];
  for (const t of sorted) {
    const k = dayKey(t.at);
    const last = days[days.length - 1];
    if (last && last.date === k) last.trades.push(t); else days.push({ date: k, trades: [t] });
  }
  return { sorted, days };
}

/** When a losing trade was over: its timestamp plus its hold time when that is known */
const lossEnd = (t: CoachTrade) => t.at.getTime() + (t.mins && t.mins > 0 ? t.mins * 60_000 : 0);
const LOOKBACK = 7 * 864e5;

function check(rule: Rule, sorted: CoachTrade[], days: Day[]): Violation[] {
  const out: Violation[] = [];
  if (!isValid(rule)) return out;
  const hit = (date: string, trade: CoachTrade, reason: string) => out.push({ ruleId: rule.id, date, trade, reason });

  switch (rule.type) {
    case 'max_trades_day': {
      const max = Math.floor(rule.value);
      for (const d of days) d.trades.forEach((t, i) => { if (i >= max) hit(d.date, t, `Trade ${i + 1} of the day, limit ${max}`); });
      break;
    }
    case 'max_loss_day': {
      for (const d of days) {
        let run = 0, tripped: number | null = null;
        for (const t of d.trades) {
          if (tripped != null && hasTime(t)) hit(d.date, t, `Taken after the day was down ${usd(tripped)}, limit ${usd(rule.value)}`);
          run += t.pnl;
          if (tripped == null && run <= -rule.value) tripped = run;
        }
      }
      break;
    }
    case 'max_loss_trade': {
      for (const d of days) for (const t of d.trades) if (t.pnl < -rule.value) hit(d.date, t, `Lost ${usd(t.pnl)}, limit ${usd(rule.value)}`);
      break;
    }
    case 'max_consec_losses': {
      const max = Math.floor(rule.value);
      for (const d of days) {
        let run = 0, tripped = false;
        for (const t of d.trades) {
          if (tripped && hasTime(t)) hit(d.date, t, `Taken after ${max} ${max === 1 ? 'loss' : 'losses in a row'} that day`);
          if (t.pnl < 0) run++; else if (t.pnl > 0) run = 0;
          if (run >= max) tripped = true;
        }
      }
      break;
    }
    case 'hours': {
      const a = parseClock(rule.start)!, b = parseClock(rule.end)!;
      for (const d of days) for (const t of d.trades) {
        if (!hasTime(t)) continue;
        const m = t.at.getHours() * 60 + t.at.getMinutes();
        const inside = a < b ? m >= a && m <= b : m >= a || m <= b;
        if (!inside) hit(d.date, t, `Taken at ${clock(t.at)}, outside ${rule.start} to ${rule.end}`);
      }
      break;
    }
    case 'weekdays': {
      const off = new Set(rule.days);
      for (const d of days) for (const t of d.trades) if (off.has(t.at.getDay())) hit(d.date, t, `Taken on a ${WEEKDAYS[t.at.getDay()]}`);
      break;
    }
    case 'cooloff': {
      const win = rule.value * 60_000;
      sorted.forEach((t, i) => {
        if (!hasTime(t)) return;
        const at = t.at.getTime();
        for (let j = i - 1; j >= 0; j--) {
          const l = sorted[j];
          if (at - l.at.getTime() > LOOKBACK) break;
          if (l.pnl >= 0 || !hasTime(l)) continue;
          const gap = at - lossEnd(l);
          // Without a hold time, two trades stamped at the same instant were opened together, not one after the other
          if (gap < 0 || gap >= win || (gap === 0 && !(l.mins && l.mins > 0))) continue;
          hit(dayKey(t.at), t, `Taken ${Math.floor(gap / 60_000)} min after a ${usd(l.pnl)} loss on ${l.symbol}, wait is ${rule.value} min`);
          break;
        }
      });
      break;
    }
  }
  return out;
}

/**
 * Check every rule against the trades. Violations are always found on the full
 * history (so a cool-off can reach back past the start of the range); `from`
 * and `to` then limit which days are reported.
 */
export function evaluate(rules: Rule[], trades: CoachTrade[], range: { from?: Date; to?: Date } = {}): Evaluation {
  const { sorted, days: all } = order(trades);
  const lo = range.from ? dayKey(range.from) : '', hi = range.to ? dayKey(range.to) : '9999';
  const within = (date: string) => date >= lo && date <= hi;
  const days = all.filter(d => within(d.date));

  const results: RuleResult[] = rules.map(rule => {
    const violations = check(rule, sorted, all).filter(v => within(v.date));
    return { rule, violations, trades: violations.length, daysBroken: new Set(violations.map(v => v.date)).size, cost: violations.reduce((a, v) => a + v.trade.pnl, 0) };
  });

  const byDay = new Map<string, { rules: Set<string>; trades: Map<string, number> }>();
  for (const r of results) {
    if (!r.rule.enabled) continue;
    for (const v of r.violations) {
      if (!byDay.has(v.date)) byDay.set(v.date, { rules: new Set(), trades: new Map() });
      const d = byDay.get(v.date)!;
      d.rules.add(r.rule.id); d.trades.set(v.trade.id, v.trade.pnl);
    }
  }
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, v) => a + v, 0);
  const adherence: DayAdherence[] = days.map(d => {
    const b = byDay.get(d.date);
    return { date: d.date, trades: d.trades.length, pnl: d.trades.reduce((a, t) => a + t.pnl, 0), broken: b ? [...b.rules] : [], violations: b ? b.trades.size : 0, cost: b ? sum(b.trades) : 0, clean: !b };
  });

  let run = 0, best = 0;
  for (const d of adherence) { run = d.clean ? run + 1 : 0; best = Math.max(best, run); }
  return {
    results, days: adherence, streak: { current: run, best },
    cleanDays: adherence.filter(d => d.clean).length, tradedDays: adherence.length,
    brokenTrades: adherence.reduce((a, d) => a + d.violations, 0), cost: adherence.reduce((a, d) => a + d.cost, 0),
  };
}

export type DayStatus = 'clean' | 'broken' | 'none';

/** The last `count` calendar days ending today, oldest first, for the day grid */
export function recentDays(days: DayAdherence[], now: Date, count: number): { date: string; status: DayStatus; day?: DayAdherence }[] {
  const map = new Map(days.map(d => [d.date, d]));
  const out: { date: string; status: DayStatus; day?: DayAdherence }[] = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() - i, 12));
    const day = map.get(date);
    out.push({ date, status: !day ? 'none' : day.clean ? 'clean' : 'broken', day });
  }
  return out;
}

export interface TodayStatus {
  rule: Rule;
  /** ok: room left. limit: nothing broken, but the next trade now would break it. broken: already broken today. */
  state: 'ok' | 'limit' | 'broken';
  text: string;
  used?: number;
  limit?: number;
}

/** Where today stands against each active rule */
export function todayStatus(rules: Rule[], trades: CoachTrade[], now: Date): TodayStatus[] {
  const active = rules.filter(r => r.enabled && isValid(r));
  if (!active.length) return [];
  const recent = trades.filter(t => now.getTime() - t.at.getTime() <= LOOKBACK + 864e5);
  const key = dayKey(now);
  const ev = evaluate(active, recent, { from: now, to: now });
  const today = order(recent).days.find(d => d.date === key)?.trades || [];

  return active.map((rule, i) => {
    const broke = ev.results[i].trades;
    const base = { rule, state: (broke ? 'broken' : 'ok') as TodayStatus['state'] };
    const brokeText = `${plural(broke, 'trade')} broke this today`;
    switch (rule.type) {
      case 'max_trades_day': {
        const max = Math.floor(rule.value), n = today.length;
        return { ...base, state: n > max ? 'broken' : n === max ? 'limit' : 'ok', used: n, limit: max, text: n > max ? `${n} trades taken, limit ${max}` : n === max ? `${n} of ${max} trades used. Done for today` : `${n} of ${plural(max, 'trade')} used` };
      }
      case 'max_loss_day': {
        let run = 0, tripped = false;
        for (const t of today) { run += t.pnl; if (run <= -rule.value) tripped = true; }
        const used = Math.max(0, -run);
        return { ...base, state: broke ? 'broken' : tripped ? 'limit' : 'ok', used: tripped ? rule.value : used, limit: rule.value,
          text: broke ? `Limit hit, then ${plural(broke, 'more trade')} taken` : tripped ? `${usd(rule.value)} daily loss limit hit. Stop for today` : `${usd(used)} of ${usd(rule.value)} daily loss used` };
      }
      case 'max_loss_trade': {
        const worst = Math.max(0, ...today.map(t => -t.pnl));
        return { ...base, used: worst, limit: rule.value, text: broke ? `${plural(broke, 'trade')} lost more than ${usd(rule.value)}` : worst > 0 ? `Biggest loss ${usd(worst)} of ${usd(rule.value)} allowed` : 'No losing trade today' };
      }
      case 'max_consec_losses': {
        const max = Math.floor(rule.value);
        let run = 0, tripped = false;
        for (const t of today) { if (t.pnl < 0) run++; else if (t.pnl > 0) run = 0; if (run >= max) tripped = true; }
        return { ...base, state: broke ? 'broken' : tripped ? 'limit' : 'ok', used: tripped ? max : run, limit: max,
          text: broke ? `${plural(broke, 'trade')} taken after ${max} ${max === 1 ? 'loss' : 'losses in a row'}` : tripped ? `${max} ${max === 1 ? 'loss' : 'losses in a row'}. Stop for today` : `${run} of ${max} ${max === 1 ? 'loss' : 'losses in a row'}` };
      }
      case 'hours': {
        const a = parseClock(rule.start)!, b = parseClock(rule.end)!, m = now.getHours() * 60 + now.getMinutes();
        const inside = a < b ? m >= a && m <= b : m >= a || m <= b;
        return { ...base, state: broke ? 'broken' : inside ? 'ok' : 'limit', text: broke ? `${plural(broke, 'trade')} outside ${rule.start} to ${rule.end}` : inside ? `Inside your hours until ${rule.end}` : `Outside your hours, ${rule.start} to ${rule.end}` };
      }
      case 'weekdays': {
        const off = (rule.days || []).includes(now.getDay());
        return { ...base, state: broke ? 'broken' : off ? 'limit' : 'ok', text: broke ? `${plural(broke, 'trade')} on a no-trade day` : off ? `${WEEKDAYS[now.getDay()]} is a no-trade day` : `${WEEKDAYS[now.getDay()]} is a trading day` };
      }
      case 'cooloff': {
        const ends = recent.filter(t => t.pnl < 0 && hasTime(t)).map(lossEnd).filter(e => e <= now.getTime());
        const until = ends.length ? Math.max(...ends) + rule.value * 60_000 : 0;
        const waiting = until > now.getTime();
        return { ...base, state: broke ? 'broken' : waiting ? 'limit' : 'ok', text: waiting ? `Cooling off until ${clock(new Date(until))}${broke ? `. ${brokeText}` : ''}` : broke ? brokeText : 'Clear to trade' };
      }
    }
  });
}
