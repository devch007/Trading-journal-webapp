/**
 * The public profile: a page at /u/<handle> that shows only what the trader chose to show.
 *
 * `buildSnapshot` turns the trader's own trades into a small, ready-made summary. Only that summary is
 * stored for the public page, so trades stay private and a hidden section is never sent at all.
 * With dollar amounts switched off, every amount is replaced by its share of the largest one,
 * which keeps the charts' shapes but makes the real figures impossible to work out.
 */
import { format, subDays } from 'date-fns';
import { overall, type CoachTrade } from './coachContext';

export const SECTIONS = [
  ['stats', 'Headline numbers', 'Win rate, profit factor, average win and loss'],
  ['equity', 'Equity curve', 'Running result over time'],
  ['heatmap', 'Year heatmap', 'Every trading day, green or red'],
  ['months', 'Monthly results', 'One bar per month'],
  ['weekdays', 'Days of the week', 'Which weekdays pay'],
  ['hours', 'Time of day', 'Which hours pay'],
  ['symbols', 'Markets', 'What you trade most'],
  ['sides', 'Long and short', 'How each side performs'],
  ['setups', 'Setups', 'Your most used setups'],
  ['streaks', 'Streaks', 'Longest winning and losing runs'],
  ['top', 'Best and worst trades', 'Three of each'],
  ['recent', 'Latest trades', 'The last eight'],
] as const;
export type SectionId = typeof SECTIONS[number][0];
export type Source = 'all' | 'cfd' | 'futures';
export type Period = 'all' | 'year' | '90';

export interface ProfileSettings {
  name: string; bio: string; link: string;
  source: Source; period: Period;
  /** Show dollar amounts. Off: only percentages, counts and R are public. */
  money: boolean;
  show: Record<SectionId, boolean>;
}

export interface Row { label: string; n: number; wr: number; v: number }
/** One trade: `o` is 1 for a win, -1 for a loss, 0 for break-even */
export interface Deal { s: string; long: boolean; d: string; o: number; v?: number; r?: number }
export interface Snapshot {
  v: 1; name: string; bio: string; link: string; money: boolean; period: Period;
  asOf: string; since: string | null; markets: string[];
  stats?: { trades: number; wr: number; pf: number | null; payoff: number | null; days: number; green: number; avgR: number | null; net?: number; avgWin?: number; avgLoss?: number; dd?: number };
  streaks?: { win: number; loss: number; now: number; greenDays: number };
  equity?: { d: string; v: number }[];
  heat?: { d: string; v: number; n: number }[];
  months?: { m: string; v: number; n: number; wr: number }[];
  weekdays?: Row[]; hours?: Row[]; symbols?: Row[]; setups?: Row[];
  sides?: { long: Row; short: Row };
  top?: { best: Deal[]; worst: Deal[] };
  recent?: Deal[];
}

export const BIO_MAX = 160, NAME_MAX = 40;

export function defaultSettings(name = ''): ProfileSettings {
  return {
    name: name.slice(0, NAME_MAX), bio: '', link: '', source: 'all', period: 'all', money: false,
    show: Object.fromEntries(SECTIONS.map(([id]) => [id, id !== 'top' && id !== 'recent'])) as Record<SectionId, boolean>,
  };
}

const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
/** Only ordinary web links are kept */
export function cleanLink(v: unknown): string {
  const s = text(v, 200);
  if (!s) return '';
  const url = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try { const u = new URL(url); return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.toString() : ''; } catch { return ''; }
}

/** Settings as saved on the account, with anything missing or odd replaced by the default */
export function readSettings(raw: unknown, name = ''): ProfileSettings {
  const d = defaultSettings(name), r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  const show = { ...d.show };
  if (r.show && typeof r.show === 'object') SECTIONS.forEach(([id]) => { if (typeof r.show[id] === 'boolean') show[id] = r.show[id]; });
  return {
    name: typeof r.name === 'string' ? r.name.slice(0, NAME_MAX) : d.name, bio: typeof r.bio === 'string' ? r.bio.slice(0, BIO_MAX) : '', link: typeof r.link === 'string' ? r.link.slice(0, 200) : '',
    source: ['all', 'cfd', 'futures'].includes(r.source) ? r.source : d.source, period: ['all', 'year', '90'].includes(r.period) ? r.period : d.period,
    money: typeof r.money === 'boolean' ? r.money : d.money, show,
  };
}

/* ------------------------------------------------------------------ handle */

const RESERVED = new Set(['admin', 'api', 'app', 'tradex', 'login', 'signup', 'settings', 'support', 'help', 'about', 'profile', 'dashboard', 'root', 'null', 'undefined', 'official', 'team', 'staff']);
export const cleanHandle = (v: string) => v.toLowerCase().replace(/[\s.-]+/g, '_').replace(/[^a-z0-9_]/g, '').slice(0, 24);
/** Why a handle cannot be used, or null when it is fine */
export function handleProblem(h: string): string | null {
  if (h.length < 3) return 'Use at least 3 characters';
  if (!/^[a-z0-9_]{3,24}$/.test(h)) return 'Use only letters, numbers and underscores';
  if (RESERVED.has(h)) return 'That name is reserved';
  return null;
}

/* ---------------------------------------------------------------- snapshot */

const r2 = (v: number) => Math.round(v * 100) / 100;
const dayOf = (d: Date) => format(d, 'yyyy-MM-dd');
const sum = (l: CoachTrade[]) => l.reduce((a, t) => a + t.pnl, 0);
const winRate = (l: CoachTrade[]) => (l.length ? Math.round((l.filter(t => t.pnl > 0).length / l.length) * 100) : 0);
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function groups(rows: CoachTrade[], key: (t: CoachTrade) => string | null | undefined): { label: string; list: CoachTrade[] }[] {
  const m = new Map<string, CoachTrade[]>();
  rows.forEach(t => { const k = key(t); if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); });
  return [...m.entries()].map(([label, list]) => ({ label, list }));
}

export function buildSnapshot(all: CoachTrade[], s: ProfileSettings, now: Date = new Date()): Snapshot {
  const from = s.period === 'all' ? null : subDays(now, s.period === 'year' ? 365 : 90);
  const rows = all.filter(t => (s.source === 'all' || t.src === s.source) && (!from || t.at >= from)).sort((a, b) => a.at.getTime() - b.at.getTime());

  /** Amounts for one chart: whole dollars, or each one's share of the largest when dollars are hidden */
  const scaled = (vals: number[]): number[] => {
    if (s.money) return vals.map(v => Math.round(v));
    const m = Math.max(0, ...vals.map(v => Math.abs(v)));
    return vals.map(v => (m ? r2(v / m) : 0));
  };
  const table = (gs: { label: string; list: CoachTrade[] }[]): Row[] => {
    const v = scaled(gs.map(g => sum(g.list)));
    return gs.map((g, i) => ({ label: g.label.slice(0, 28), n: g.list.length, wr: winRate(g.list), v: v[i] }));
  };
  const deal = (t: CoachTrade): Deal => ({
    s: t.symbol.slice(0, 16), long: t.long, d: dayOf(t.at), o: Math.sign(t.pnl),
    ...(s.money ? { v: r2(t.pnl) } : {}), ...(t.r != null && isFinite(t.r) ? { r: r2(t.r) } : {}),
  });

  const snap: Snapshot = {
    v: 1, name: text(s.name, NAME_MAX) || 'Trader', bio: text(s.bio, BIO_MAX), link: cleanLink(s.link), money: s.money, period: s.period,
    asOf: dayOf(now), since: rows.length ? format(rows[0].at, 'yyyy-MM') : null,
    markets: [rows.some(t => t.src === 'cfd') ? 'CFD' : '', rows.some(t => t.src === 'futures') ? 'Futures' : ''].filter(Boolean),
  };
  if (!rows.length) return snap;

  const days = groups(rows, t => dayOf(t.at)).sort((a, b) => a.label.localeCompare(b.label));
  const dayNet = days.map(d => sum(d.list));
  const show = s.show;

  if (show.stats) {
    const o = overall(rows);
    const withR = rows.filter(t => t.r != null && isFinite(t.r as number));
    snap.stats = {
      trades: o.n, wr: r2(o.wr), pf: o.pf == null ? null : r2(o.pf), payoff: o.avgLoss > 0 ? r2(o.avgWin / o.avgLoss) : null,
      days: days.length, green: Math.round((dayNet.filter(v => v > 0).length / days.length) * 100),
      avgR: withR.length >= 5 && withR.length / rows.length >= 0.6 ? r2(withR.reduce((a, t) => a + (t.r as number), 0) / withR.length) : null,
      ...(s.money ? { net: r2(o.net), avgWin: r2(o.avgWin), avgLoss: r2(o.avgLoss), dd: r2(o.dd) } : {}),
    };
  }
  if (show.streaks) {
    const o = overall(rows);
    let run = 0, best = 0;
    dayNet.forEach(v => { run = v > 0 ? run + 1 : 0; best = Math.max(best, run); });
    snap.streaks = { win: o.bestRun, loss: o.worstRun, now: o.streak, greenDays: best };
  }
  if (show.equity) {
    let eq = 0;
    const pts = dayNet.map((v, i) => ({ d: days[i].label, v: (eq += v) }));
    // At most 160 points, always keeping the last one
    const step = Math.max(1, Math.ceil(pts.length / 160));
    const kept = pts.filter((_, i) => i % step === 0 || i === pts.length - 1);
    const v = scaled(kept.map(p => p.v));
    snap.equity = kept.map((p, i) => ({ d: p.d, v: v[i] }));
  }
  if (show.heatmap) {
    const first = dayOf(subDays(now, 370));
    const recent = days.map((d, i) => ({ d, net: dayNet[i] })).filter(x => x.d.label >= first);
    const v = scaled(recent.map(x => x.net));
    snap.heat = recent.map((x, i) => ({ d: x.d.label, v: v[i], n: x.d.list.length }));
  }
  if (show.months) {
    const ms = groups(rows, t => format(t.at, 'yyyy-MM')).sort((a, b) => a.label.localeCompare(b.label)).slice(-12);
    const v = scaled(ms.map(m => sum(m.list)));
    snap.months = ms.map((m, i) => ({ m: m.label, v: v[i], n: m.list.length, wr: winRate(m.list) }));
  }
  if (show.weekdays) {
    const by = new Map(groups(rows, t => WEEKDAYS[(t.at.getDay() + 6) % 7]).map(g => [g.label, g.list]));
    snap.weekdays = table(WEEKDAYS.filter((d, i) => i < 5 || by.has(d)).map(d => ({ label: d, list: by.get(d) || [] })));
  }
  if (show.hours) snap.hours = table(groups(rows, t => `${String(t.at.getHours()).padStart(2, '0')}:00`).sort((a, b) => a.label.localeCompare(b.label)));
  const busiest = (gs: { label: string; list: CoachTrade[] }[], n: number) => gs.sort((a, b) => b.list.length - a.list.length || a.label.localeCompare(b.label)).slice(0, n);
  if (show.symbols) snap.symbols = table(busiest(groups(rows, t => t.symbol), 6));
  if (show.setups) { const l = table(busiest(groups(rows, t => t.setup), 5)); if (l.length) snap.setups = l; }
  if (show.sides) { const [long, short] = table([{ label: 'Long', list: rows.filter(t => t.long) }, { label: 'Short', list: rows.filter(t => !t.long) }]); snap.sides = { long, short }; }
  if (show.top) {
    const sorted = [...rows].sort((a, b) => b.pnl - a.pnl);
    snap.top = { best: sorted.filter(t => t.pnl > 0).slice(0, 3).map(deal), worst: sorted.filter(t => t.pnl < 0).slice(-3).reverse().map(deal) };
  }
  if (show.recent) snap.recent = rows.slice(-8).reverse().map(deal);
  return snap;
}

/* ------------------------------------------------- reading a stored snapshot */

const num = (v: unknown, d = 0) => (typeof v === 'number' && isFinite(v) ? v : d);
const list = (v: unknown, max: number): any[] => (Array.isArray(v) ? v.filter(x => x && typeof x === 'object').slice(0, max) : []);
const row = (x: any): Row => ({ label: text(x?.label, 28), n: num(x?.n), wr: num(x?.wr), v: num(x?.v) });
const dealOf = (x: any): Deal => ({ s: text(x.s, 16), long: !!x.long, d: text(x.d, 10), o: Math.sign(num(x.o)), ...(typeof x.v === 'number' ? { v: num(x.v) } : {}), ...(typeof x.r === 'number' ? { r: num(x.r) } : {}) });
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);

/**
 * A stored snapshot made safe to draw. The public page reads whatever is in the table,
 * so nothing here is trusted: wrong shapes are dropped and text is cut to length.
 */
export function readSnapshot(raw: unknown): Snapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, any>;
  if (r.v !== 1) return null;
  const snap: Snapshot = {
    v: 1, name: text(r.name, NAME_MAX) || 'Trader', bio: text(r.bio, BIO_MAX), link: cleanLink(r.link), money: r.money === true,
    period: ['all', 'year', '90'].includes(r.period) ? r.period : 'all', asOf: isDay(text(r.asOf, 10)) ? r.asOf : dayOf(new Date()),
    since: /^\d{4}-\d{2}$/.test(text(r.since, 7)) ? r.since : null, markets: (Array.isArray(r.markets) ? r.markets : []).filter((m: unknown) => m === 'CFD' || m === 'Futures'),
  };
  const opt = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);
  if (r.stats && typeof r.stats === 'object') {
    const t = r.stats;
    snap.stats = { trades: num(t.trades), wr: num(t.wr), pf: opt(t.pf), payoff: opt(t.payoff), days: num(t.days), green: num(t.green), avgR: opt(t.avgR),
      ...(snap.money ? { net: num(t.net), avgWin: num(t.avgWin), avgLoss: num(t.avgLoss), dd: num(t.dd) } : {}) };
  }
  if (r.streaks && typeof r.streaks === 'object') snap.streaks = { win: num(r.streaks.win), loss: num(r.streaks.loss), now: num(r.streaks.now), greenDays: num(r.streaks.greenDays) };
  const eq = list(r.equity, 200).filter(p => isDay(text(p.d, 10))).map(p => ({ d: p.d as string, v: num(p.v) }));
  if (eq.length) snap.equity = eq;
  if (Array.isArray(r.heat)) snap.heat = list(r.heat, 400).filter(p => isDay(text(p.d, 10))).map(p => ({ d: p.d as string, v: num(p.v), n: num(p.n) }));
  const months = list(r.months, 12).filter(p => /^\d{4}-\d{2}$/.test(text(p.m, 7))).map(p => ({ m: p.m as string, v: num(p.v), n: num(p.n), wr: num(p.wr) }));
  if (months.length) snap.months = months;
  (['weekdays', 'hours', 'symbols', 'setups'] as const).forEach(k => { const l = list(r[k], 24).map(row).filter(x => x.label); if (l.length) snap[k] = l; });
  if (r.sides && typeof r.sides === 'object') snap.sides = { long: { ...row(r.sides.long), label: 'Long' }, short: { ...row(r.sides.short), label: 'Short' } };
  if (r.top && typeof r.top === 'object') snap.top = { best: list(r.top.best, 3).map(dealOf), worst: list(r.top.worst, 3).map(dealOf) };
  const recent = list(r.recent, 8).map(dealOf);
  if (recent.length) snap.recent = recent;
  return snap;
}

/** The same text for the same content whatever order the keys come back in */
export function canon(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().filter(k => (v as any)[k] !== undefined).map(k => `${JSON.stringify(k)}:${canon((v as any)[k])}`).join(',')}}`;
  return JSON.stringify(v ?? null);
}
