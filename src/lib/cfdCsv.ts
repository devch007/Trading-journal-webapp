/**
 * CFD trades as CSV: export the journal, and read it (or a broker's history export) back in.
 *
 * The reader never invents a number. A row whose symbol, side, date or P&L cannot be read
 * is reported with its line number and the reason, and is not imported.
 */
import type { Trade } from '../hooks/useTrades';
import { getTradeDate, formatMinutesToDuration } from './timeUtils';

/* ───────────── export ───────────── */

const pad = (n: number) => String(n).padStart(2, '0');
/** Local wall-clock time, the same time the trades page shows */
export const csvDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;

const LIST_SEP = ' | ';
/** Free text that a spreadsheet would run as a formula gets a leading apostrophe */
const safeText = (v: unknown) => { const s = v == null ? '' : String(v); return /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; };
const unsafeText = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);
const tagsOf = (t: Trade): string[] => (Array.isArray(t.tags) && t.tags.length ? t.tags : t.tag ? [t.tag] : []);
const quote = (v: unknown) => { const s = v == null ? '' : String(v); return /[",\r\n]/.test(s) || /^\s|\s$/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const numText = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? '' : String(Number(v)));

const COLUMNS: [string, (t: Trade) => unknown][] = [
  ['Date', t => csvDate(getTradeDate(t.date))],
  ['Symbol', t => safeText(t.symbol)],
  ['Side', t => (parseSide(t.action) ?? String(t.action || '')).toString()],
  ['Size', t => safeText(t.size)],
  ['Entry', t => t.entry ?? ''],
  ['Exit', t => t.exit ?? ''],
  ['Net P&L', t => numText(t.pnl)],
  ['Commission', t => numText(t.commission)],
  ['Duration', t => (t.duration && t.duration !== '—' ? t.duration : '')],
  ['Session', t => t.session ?? ''],
  ['Confidence', t => t.confidence ?? ''],
  ['Strategy', t => safeText(t.strategy)],
  ['Tags', t => safeText(tagsOf(t).join(LIST_SEP))],
  ['Notes', t => safeText(t.notes)],
  ['Emotions', t => safeText((t.emotions || []).join(LIST_SEP))],
  ['Rating', t => numText(t.rating)],
  ['Trade type', t => safeText(t.tradeType)],
  ['Sentiment', t => t.sentiment ?? ''],
  ['Checklist', t => safeText((t.checklist || []).map(c => `[${c.checked ? 'x' : ' '}] ${c.label}`).join(LIST_SEP))],
  ['Account ID', t => t.accountId ?? ''],
  ['Trade ID', t => t.id ?? ''],
  ['Logged at', t => t.createdAt ?? ''],
];

/** One header row, then one row per trade. RFC 4180: CRLF line ends, quotes doubled inside quoted cells. */
export function tradesToCsv(trades: Trade[]): string {
  const lines = [COLUMNS.map(c => quote(c[0])).join(',')];
  for (const t of trades) lines.push(COLUMNS.map(c => quote(c[1](t))).join(','));
  return lines.join('\r\n') + '\r\n';
}

/* ───────────── reading: cells ───────────── */

interface CsvRecord { line: number; cells: string[] }

/** The delimiter used most in the first line that has content, ignoring quoted text */
export function detectDelimiter(text: string): ',' | ';' | '\t' {
  const count: Record<string, number> = { ',': 0, ';': 0, '\t': 0 };
  let inQuotes = false, seen = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { inQuotes = !inQuotes; seen = true; continue; }
    if (inQuotes) continue;
    if (ch === '\n' || ch === '\r') { if (seen) break; continue; }
    if (ch.trim() !== '') seen = true;
    if (ch in count) count[ch]++;
  }
  if (count[';'] > count[','] && count[';'] >= count['\t']) return ';';
  if (count['\t'] > count[','] && count['\t'] > count[';']) return '\t';
  return ',';
}

/** Splits into records, remembering the line each record starts on. Blank records are dropped. */
function readRecords(src: string, delim: string): CsvRecord[] {
  const out: CsvRecord[] = [];
  let cells: string[] = [], cell = '', inQuotes = false, quoted = false, line = 1, start = 1;
  const endCell = () => { cells.push(quoted ? cell : cell.trim()); cell = ''; quoted = false; };
  const endRecord = () => { endCell(); if (cells.some(c => c.trim() !== '')) out.push({ line: start, cells }); cells = []; };
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false; }
      else { if (ch === '\n') line++; cell += ch; }
    } else if (ch === '"' && cell.trim() === '') { inQuotes = true; quoted = true; cell = ''; }
    else if (ch === delim) endCell();
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      endRecord(); line++; start = line;
    } else if (!(quoted && ch.trim() === '')) cell += ch; // spaces after a closing quote are not part of the cell
  }
  if (cell !== '' || quoted || cells.length) endRecord();
  return out;
}

/* ───────────── reading: values ───────────── */

/**
 * A money or price cell as a number, or NaN when it is not clearly one.
 * Understands currency symbols and codes, thousands separators, a decimal comma,
 * and negatives written as -120, 120-, (120) or −120.
 */
export function parseAmount(raw: string | null | undefined, decimalComma = false): number {
  let t = (raw ?? '').trim();
  if (!t) return NaN;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  t = t.replace(/[\s  ']/g, '').replace(/[$€£¥₹₽₩₺]/g, '').replace(/^[A-Za-z]{3}(?![A-Za-z])/, '');
  const coded = t.match(/^(.*[^A-Za-z])[A-Za-z]{3}$/); // 120.50USD
  if (coded) t = coded[1];
  if (/^[-−–]/.test(t)) { neg = true; t = t.slice(1); } else if (t.startsWith('+')) t = t.slice(1);
  if (/[-−–]$/.test(t)) { neg = true; t = t.slice(0, -1); }
  if (!/^[\d.,]+$/.test(t) || !/\d/.test(t)) return NaN;

  const grouped = (parts: string[]) => parts[0].length >= 1 && parts[0].length <= 3 && parts.slice(1).every(p => p.length === 3);
  const dots = t.split('.').length - 1, commas = t.split(',').length - 1;
  let clean: string;
  if (dots && commas) {
    const decIsComma = t.lastIndexOf(',') > t.lastIndexOf('.');
    const [dec, grp] = decIsComma ? [',', '.'] : ['.', ','];
    if (t.split(dec).length !== 2) return NaN;
    const [whole, frac] = t.split(dec);
    if (frac.includes(grp) || !grouped(whole.split(grp))) return NaN;
    clean = `${whole.split(grp).join('')}.${frac}`;
  } else if (commas || dots) {
    const sep = commas ? ',' : '.';
    const parts = t.split(sep);
    // Which way a lone separator goes: a comma is a decimal in files that use decimal commas, a dot in the rest
    const isDecimalMark = commas ? decimalComma : !decimalComma;
    if (parts.length > 2) { if (!grouped(parts)) return NaN; clean = parts.join(''); }
    else if (isDecimalMark) clean = parts.join('.');
    else if (grouped(parts) && parts[0] !== '0' && parts[0] !== '') clean = parts.join(''); // 1,234 → 1234
    else clean = parts.join('.');                                                           // 0,5 or 12,50 → decimal
  } else clean = t;
  const n = Number(clean);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}

/** buy / long → BUY, sell / short → SELL, anything else → null */
export function parseSide(raw: string | null | undefined): 'BUY' | 'SELL' | null {
  const s = (raw ?? '').trim().toLowerCase();
  if (!s) return null;
  const buy = /\b(buy|bought|long)\b/.test(s) || s === 'b' || s === 'l';
  const sell = /\b(sell|sold|short)\b/.test(s) || s === 's';
  return buy === sell ? null : buy ? 'BUY' : 'SELL';
}

export type DayOrder = 'DMY' | 'MDY';
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const NUMERIC_DATE = /^(\d{1,2})([-./])(\d{1,2})\2(\d{4}|\d{2})(?!\d)/;

function clock(rest: string): { h: number; m: number; s: number; offsetMin: number | null } | null {
  const m = rest.match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:[.,]\d+)?)?\s*([ap])?\.?(m)?\.?\s*(z|utc|gmt|[+-]\d{2}:?\d{2})?$/i);
  if (!m) return null;
  let h = +m[1]; const min = +m[2], sec = +(m[3] || 0);
  if (m[4]) { if (!m[5] || h < 1 || h > 12) return null; h = (h % 12) + (m[4].toLowerCase() === 'p' ? 12 : 0); }
  if (h > 23 || min > 59 || sec > 59) return null;
  let offsetMin: number | null = null;
  if (m[6]) {
    const z = m[6].toLowerCase();
    if (z === 'z' || z === 'utc' || z === 'gmt') offsetMin = 0;
    else { const d = z.replace(':', ''); offsetMin = (d[0] === '-' ? -1 : 1) * (+d.slice(1, 3) * 60 + +d.slice(3, 5)); }
  }
  return { h, m: min, s: sec, offsetMin };
}

/**
 * Reads a date, with or without a time. Times without a zone are local time.
 * Understands 2026-12-04, 2026.12.04 and 2026/12/04, 04/12/2026 style dates (day and month
 * order from `order`, unless the numbers settle it), and month names (4 Dec 2026, Dec 4, 2026).
 * Returns null for anything else, including a date with no year.
 */
export function parseCsvDate(raw: string | null | undefined, order: DayOrder = 'MDY'): { date: Date; hasTime: boolean } | null {
  let s = (raw ?? '').trim().replace(/\s+/g, ' ');
  if (!s) return null;
  s = s.replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,? /i, '');
  let y: number, mo: number, d: number, rest: string;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})([-./])(\d{1,2})\2(\d{1,2})(?!\d)/))) { y = +m[1]; mo = +m[3]; d = +m[4]; rest = s.slice(m[0].length); }
  else if ((m = s.match(NUMERIC_DATE))) {
    const a = +m[1], b = +m[3];
    const dayFirst = a > 12 ? true : b > 12 ? false : order === 'DMY';
    d = dayFirst ? a : b; mo = dayFirst ? b : a; y = m[4].length === 2 ? 2000 + +m[4] : +m[4]; rest = s.slice(m[0].length);
  } else if ((m = s.match(/^(\d{1,2})(?:st|nd|rd|th)?[ -]([A-Za-z]{3,9})\.?,?[ -](\d{4}|\d{2})(?!\d)/))) {
    d = +m[1]; mo = MONTHS.indexOf(m[2].slice(0, 3).toLowerCase()) + 1; y = m[3].length === 2 ? 2000 + +m[3] : +m[3]; rest = s.slice(m[0].length);
  } else if ((m = s.match(/^([A-Za-z]{3,9})\.? (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})(?!\d)/))) {
    mo = MONTHS.indexOf(m[1].slice(0, 3).toLowerCase()) + 1; d = +m[2]; y = +m[3]; rest = s.slice(m[0].length);
  } else return null;

  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1970 || y > 2100) return null;
  rest = rest.replace(/^[T ,]+/, '').replace(/^at /i, '').trim();
  let t = { h: 0, m: 0, s: 0, offsetMin: null as number | null };
  if (rest) { const c = clock(rest); if (!c) return null; t = c; }
  const local = new Date(y, mo - 1, d, t.h, t.m, t.s);
  if (local.getFullYear() !== y || local.getMonth() !== mo - 1 || local.getDate() !== d) return null; // 31 Feb and the like
  const date = t.offsetMin == null ? local : new Date(Date.UTC(y, mo - 1, d, t.h, t.m, t.s) - t.offsetMin * 60000);
  return { date, hasTime: !!rest };
}

/* ───────────── reading: columns ───────────── */

type Field = 'symbol' | 'side' | 'net' | 'pnl' | 'date' | 'close' | 'entry' | 'exit' | 'lots' | 'strategy' | 'notes' | 'tags'
  | 'session' | 'confidence' | 'duration' | 'emotions' | 'rating' | 'tradeType' | 'sentiment' | 'checklist';

/** Header names with everything but letters and digits removed, best match first */
const ALIASES: Record<Field, string[]> = {
  symbol: ['symbol', 'instrument', 'pair', 'ticker', 'market', 'item', 'asset', 'product'],
  side: ['side', 'type', 'action', 'direction', 'buysell', 'ordertype', 'tradetype'],
  net: ['netpl', 'netpnl', 'netprofit', 'netprofitloss', 'net'],
  pnl: ['pnl', 'pl', 'profit', 'profitloss', 'realizedpnl', 'realizedpl', 'realisedpnl', 'realisedpl', 'grosspnl', 'grosspl', 'grossprofit', 'profitusd', 'gain'],
  date: ['opentime', 'opendate', 'opendatetime', 'entrytime', 'entrydate', 'timeopen', 'opened', 'datetime', 'dateandtime', 'date', 'tradedate', 'timestamp', 'time'],
  close: ['closetime', 'closedate', 'closedatetime', 'exittime', 'exitdate', 'timeclose', 'closed'],
  entry: ['entry', 'entryprice', 'openprice', 'priceopen', 'open', 'price'],
  exit: ['exit', 'exitprice', 'closeprice', 'priceclose', 'close'],
  lots: ['lots', 'lot', 'size', 'volume', 'qty', 'quantity', 'units', 'amount'],
  strategy: ['strategy', 'setup'],
  notes: ['notes', 'note', 'comment', 'comments'],
  tags: ['tags', 'tag'],
  session: ['session'],
  confidence: ['confidence'],
  duration: ['duration'],
  emotions: ['emotions'],
  rating: ['rating'],
  tradeType: ['tradetype'],
  sentiment: ['sentiment'],
  checklist: ['checklist'],
};
const COST_KEYS = ['commission', 'commissions', 'comm', 'fee', 'fees', 'charges'];
const SWAP_KEYS = ['swap', 'swaps', 'rollover', 'financing'];
const headerKey = (h: string) => h.toLowerCase().replace(/&/g, '').replace(/[^a-z0-9]/g, '');

interface ColumnMap { col: Partial<Record<Field, number>>; time: number; costs: number[]; swaps: number[] }

function mapColumns(header: string[]): ColumnMap {
  const keys = header.map(headerKey);
  const used = new Set<number>();
  const col: Partial<Record<Field, number>> = {};
  const take = (f: Field) => {
    for (const a of ALIASES[f]) {
      const i = keys.findIndex((k, idx) => k === a && !used.has(idx));
      if (i >= 0) { col[f] = i; used.add(i); return; }
    }
  };
  // Order matters where one header could serve two fields: "Type" is the side unless a clearer side column exists
  (['symbol', 'net', 'pnl', 'close', 'date', 'entry', 'exit', 'lots', 'strategy', 'notes', 'tags', 'session', 'confidence', 'duration', 'emotions', 'rating', 'sentiment', 'checklist'] as Field[]).forEach(f => take(f));
  // MetaTrader history has two "Time" and two "Price" columns: the first is the open, the second the close
  if (col.close == null) { const i = keys.findIndex((k, idx) => k === 'time' && !used.has(idx)); if (i >= 0) { col.close = i; used.add(i); } }
  if (col.exit == null) { const i = keys.findIndex((k, idx) => k === 'price' && !used.has(idx)); if (i >= 0) { col.exit = i; used.add(i); } }
  // A separate time-of-day column next to a date column
  let time = -1;
  if (col.date != null && keys[col.date] !== 'time') {
    const i = keys.findIndex((k, idx) => k === 'time' && idx !== col.date);
    if (i >= 0) { time = i; if (col.close === i) delete col.close; }
  }
  take('side');
  // "Trade type" is the side in some broker files and a journal label (scalp, swing) in ours
  if (col.side != null && keys[col.side] !== 'tradetype') take('tradeType');
  const all = (names: string[]) => keys.map((k, i) => (names.includes(k) ? i : -1)).filter(i => i >= 0);
  return { col, time, costs: all(COST_KEYS), swaps: all(SWAP_KEYS) };
}

/* ───────────── reading: rows ───────────── */

export interface CsvTradeRow {
  /** Line of the file this trade starts on (the header is usually line 1) */
  line: number;
  /** ISO time of the trade: the open time when the file has one */
  date: string;
  /** False when the file gave a date with no time of day */
  hasTime: boolean;
  symbol: string;
  side: 'BUY' | 'SELL';
  lots: number | null;
  entry: string;
  exit: string;
  /** The profit figure as the file states it */
  profit: number;
  /** Costs the file lists separately that still have to come off `profit` (commission and fees, less swap). 0 when the file's figure is already net. */
  fees: number;
  /** Net P&L: profit minus fees */
  pnl: number;
  /** Commission the file lists, as a cost. Kept even when `profit` is already net. */
  commission: number | null;
  duration: string;
  session: Trade['session'] | null;
  confidence: Trade['confidence'] | null;
  strategy: string;
  notes: string;
  tags: string[];
  emotions: string[];
  rating: number | null;
  tradeType: string;
  sentiment: Trade['sentiment'] | null;
  checklist: { label: string; checked: boolean }[];
}

export interface CsvIssue { line: number; reason: string }
export interface ParsedTradesCsv {
  rows: CsvTradeRow[];
  /** Rows that were not understood, and so are not in `rows` */
  errors: CsvIssue[];
  /** Assumptions made while reading that are worth showing to the user */
  warnings: string[];
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const list = (s: string) => s.split(/\s*[|;]\s*/).map(x => x.trim()).filter(Boolean);
const oneOf = <T extends string>(s: string, options: readonly T[]): T | null => options.find(o => o.toLowerCase() === s.trim().toLowerCase()) ?? null;
const SESSIONS = ['Asian', 'London', 'NY', 'Else'] as const;
const CONFIDENCE = ['High', 'Medium', 'Low'] as const;
const SENTIMENT = ['positive', 'negative', 'neutral'] as const;

export function parseTradesCsv(text: string, now: Date = new Date()): ParsedTradesCsv {
  const src = (text || '').replace(/^﻿/, '');
  const delim = detectDelimiter(src);
  const records = readRecords(src, delim);
  if (records.length === 0) return { rows: [], errors: [{ line: 1, reason: 'The file is empty.' }], warnings: [] };

  // The header is the first of the opening lines that names a symbol and a profit column
  let headAt = -1, map: ColumnMap | null = null;
  for (let i = 0; i < Math.min(records.length, 15); i++) {
    const m = mapColumns(records[i].cells);
    if (m.col.symbol != null && (m.col.pnl != null || m.col.net != null)) { headAt = i; map = m; break; }
  }
  if (!map) {
    const m = mapColumns(records[0].cells);
    const missing = [m.col.symbol == null && 'a symbol column (symbol, instrument, pair or ticker)', m.col.pnl == null && m.col.net == null && 'a profit column (pnl, profit, net profit or p&l)'].filter(Boolean).join(' and ');
    return { rows: [], errors: [{ line: records[0].line, reason: `No header row found. The file needs ${missing}.` }], warnings: [] };
  }
  const { col, time: timeCol, costs, swaps } = map;
  const body = records.slice(headAt + 1);
  const headLine = records[headAt].line;
  const get = (r: CsvRecord, i: number | undefined) => (i == null || i < 0 ? '' : (r.cells[i] ?? '').trim());

  if (col.side == null) return { rows: [], errors: [{ line: headLine, reason: 'No side column found (side, type, action or direction, with buy or sell). Nothing was imported.' }], warnings: [] };
  if (col.date == null) return { rows: [], errors: [{ line: headLine, reason: 'No date column found (date, time or open time). Nothing was imported.' }], warnings: [] };

  // Decimal commas: only in files not split by commas, and only when a number actually has one
  const numberCols = [col.net, col.pnl, col.entry, col.exit, col.lots, ...costs, ...swaps].filter((i): i is number => i != null);
  const decimalComma = delim !== ',' && body.some(r => numberCols.some(i => /\d,\d/.test(get(r, i))));
  const amount = (s: string) => parseAmount(s, decimalComma);

  // Day and month order for 04/12/2026 style dates: settled by any date in the file with a number over 12
  const warnings: string[] = [];
  let dmy = 0, mdy = 0, unclear = 0, dotted = 0;
  for (const r of body) for (const i of [col.date, col.close]) {
    const m = get(r, i).match(NUMERIC_DATE); if (!m) continue;
    if (+m[1] > 12) dmy++; else if (+m[3] > 12) mdy++; else { unclear++; if (m[2] === '.') dotted++; }
  }
  const mixed = dmy > 0 && mdy > 0;
  // Nothing in the file settles it: a fresh export holds recent trades and none from the future, so take the
  // reading with fewer future dates, then the one whose newest trade is nearer today
  const guess = (): DayOrder => {
    const read = (o: DayOrder) => {
      const soon = now.getTime() + 36 * 60 * 60 * 1000;
      let future = 0, newest = -Infinity;
      for (const r of body) for (const i of [col.date, col.close]) {
        const t = parseCsvDate(get(r, i).match(NUMERIC_DATE)?.[0], o)?.date.getTime();
        if (t == null) continue;
        if (t > soon) future++; else newest = Math.max(newest, t);
      }
      return { future, newest };
    };
    const d = read('DMY'), m = read('MDY');
    return d.future !== m.future ? (d.future < m.future ? 'DMY' : 'MDY') : d.newest > m.newest ? 'DMY' : 'MDY';
  };
  const order: DayOrder = dmy > 0 ? 'DMY' : mdy > 0 ? 'MDY' : dotted > 0 && dotted === unclear ? 'DMY' : unclear > 0 ? guess() : 'MDY';
  if (!mixed && dmy === 0 && mdy === 0 && unclear > 0) warnings.push(order === 'DMY'
    ? `The dates could be day first or month first. They were read as day${dotted === unclear ? '.month.' : '/month/'}year. Check them before saving.`
    : 'The dates could be day first or month first. They were read as month/day/year. Check them before saving.');

  const rows: CsvTradeRow[] = [];
  const errors: CsvIssue[] = [];
  for (const r of body) {
    const fail = (reason: string) => { errors.push({ line: r.line, reason }); };
    const symbol = unsafeText(get(r, col.symbol)).toUpperCase();
    if (!symbol) { fail('No symbol.'); continue; }

    const sideRaw = get(r, col.side);
    const side = parseSide(sideRaw);
    if (!side) { fail(sideRaw ? `Side "${sideRaw}" is not buy or sell.` : 'No side (buy or sell).'); continue; }

    // Date
    let dateRaw = get(r, col.date), usedClose = false;
    if (!dateRaw && col.close != null) { dateRaw = get(r, col.close); usedClose = true; }
    if (!dateRaw) { fail('No date.'); continue; }
    const numeric = dateRaw.match(NUMERIC_DATE);
    if (mixed && numeric && +numeric[1] <= 12 && +numeric[3] <= 12) { fail(`Date "${dateRaw}" could be day first or month first, and the file uses both.`); continue; }
    let when = parseCsvDate(dateRaw, order);
    if (when && !when.hasTime && timeCol >= 0 && get(r, timeCol)) when = parseCsvDate(`${dateRaw} ${get(r, timeCol)}`, order) ?? when;
    if (!when) { fail(`Date "${dateRaw}" was not understood.`); continue; }

    // P&L: a net column wins; otherwise the profit column less the costs listed beside it
    const netRaw = get(r, col.net), pnlRaw = get(r, col.pnl);
    const isNet = netRaw !== '';
    const figureRaw = isNet ? netRaw : pnlRaw;
    if (!figureRaw) { fail('No P&L.'); continue; }
    const profit = amount(figureRaw);
    if (isNaN(profit)) { fail(`P&L "${figureRaw}" is not a number.`); continue; }

    let cost = 0, swap = 0, bad = '', sawCost = false;
    for (const i of costs) { const v = get(r, i); if (!v) continue; const n = amount(v); if (isNaN(n)) bad = `Commission "${v}" is not a number.`; else { cost += Math.abs(n); sawCost = true; } }
    for (const i of swaps) { const v = get(r, i); if (!v) continue; const n = amount(v); if (isNaN(n)) bad = `Swap "${v}" is not a number.`; else swap += n; }
    if (bad && !isNet) { fail(bad); continue; }
    const fees = isNet ? 0 : round2(cost - swap);

    const price = (i: number | undefined) => { const n = amount(get(r, i)); return isNaN(n) ? '' : String(n); };
    const lotsN = amount(get(r, col.lots).replace(/\s*(lots?|contracts?|units?)\s*$/i, ''));
    const closeAt = !usedClose && col.close != null ? parseCsvDate(get(r, col.close), order) : null;
    const held = closeAt && when.hasTime && closeAt.hasTime ? Math.round((closeAt.date.getTime() - when.date.getTime()) / 60000) : 0;
    const ratingN = amount(get(r, col.rating));

    rows.push({
      line: r.line, date: when.date.toISOString(), hasTime: when.hasTime, symbol, side,
      lots: isNaN(lotsN) ? null : Math.abs(lotsN), entry: price(col.entry), exit: price(col.exit),
      profit: round2(profit), fees, pnl: round2(profit - fees), commission: sawCost && !bad ? round2(cost) : null,
      duration: get(r, col.duration) || (held > 0 ? formatMinutesToDuration(held) : ''),
      session: oneOf(get(r, col.session), SESSIONS), confidence: oneOf(get(r, col.confidence), CONFIDENCE),
      strategy: unsafeText(get(r, col.strategy)), notes: unsafeText(get(r, col.notes)),
      tags: list(unsafeText(get(r, col.tags))), emotions: list(unsafeText(get(r, col.emotions))),
      rating: isNaN(ratingN) ? null : ratingN, tradeType: unsafeText(get(r, col.tradeType)),
      sentiment: oneOf(get(r, col.sentiment), SENTIMENT),
      checklist: list(unsafeText(get(r, col.checklist))).map(x => { const m = x.match(/^\[( |x)\]\s*(.*)$/i); return m ? { label: m[2], checked: m[1].toLowerCase() === 'x' } : { label: x, checked: false }; }),
    });
  }
  return { rows, errors, warnings };
}

/* ───────────── duplicates ───────────── */

/** Same symbol, side, minute and P&L (to the cent) */
const sameKey = (symbol: string, side: string | null, at: Date, pnl: number) =>
  `${symbol.trim().toUpperCase()}|${side}|${Math.floor(at.getTime() / 60000)}|${round2(Number(pnl) || 0).toFixed(2)}`;

export const tradeKey = (t: Pick<Trade, 'symbol' | 'action' | 'date' | 'pnl'>) => sameKey(t.symbol || '', parseSide(t.action), getTradeDate(t.date), t.pnl);
export const rowKey = (r: Pick<CsvTradeRow, 'symbol' | 'side' | 'date' | 'pnl'>) => sameKey(r.symbol, r.side, new Date(r.date), r.pnl);

/** Splits rows into the ones not yet in the journal and the ones that repeat an existing trade */
export function splitDuplicates<R extends Pick<CsvTradeRow, 'symbol' | 'side' | 'date' | 'pnl'>>(rows: R[], existing: Pick<Trade, 'symbol' | 'action' | 'date' | 'pnl'>[]): { fresh: R[]; duplicates: R[] } {
  const have = new Set(existing.map(tradeKey));
  const fresh: R[] = [], duplicates: R[] = [];
  rows.forEach(r => (have.has(rowKey(r)) ? duplicates : fresh).push(r));
  return { fresh, duplicates };
}
