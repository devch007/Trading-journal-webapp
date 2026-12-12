/**
 * Futures import: parses broker CSV exports (Tradovate "Position History" and "Performance", and generic
 * fill-pair CSVs) and AI-vision screenshot results into FuturesTrade rows.
 */
import { getContractSpec } from '../constants/futuresContracts';
import { calculateFuturesPnl, resolveTickSpec } from './futuresMath';
import { detectFuturesSession } from '../constants/futuresContracts';
import type { FuturesTrade } from '../types/database';
import type { ExtractedTrade } from './aiVision';

export type ImportedFuturesTrade = Omit<FuturesTrade, 'id' | 'createdAt' | 'userId'> & {
  /** stable key for de-duplication: broker pair ids or a content hash */
  importKey: string;
  /** broker-supplied P/L when available (before fees) */
  brokerPnl?: number;
  source: 'csv' | 'vision';
  warnings?: string[];
};

/* ───────────── CSV primitives ───────────── */

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let cell = ''; let inQuotes = false;
  const src = text.replace(/^﻿/, '');
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else inQuotes = false; }
      else cell += ch;
    } else if (ch === '"') inQuotes = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

function toRecords(rows: string[][]): Record<string, string>[] {
  if (rows.length < 2) return [];
  const headers = rows[0].map(h => h.trim());
  return rows.slice(1).map(r => Object.fromEntries(headers.map((h, i) => [h, (r[i] ?? '').trim()])));
}

/** Reads a number as brokers write it: "$1,234.50", and "$(100.00)" or "(100.00)" for a loss */
const num = (v: string | undefined) => {
  const t = (v || '').replace(/[$,\s]/g, '');
  const n = parseFloat(/^\(.*\)$/.test(t) ? `-${t.slice(1, -1)}` : t);
  return isNaN(n) ? NaN : n;
};

/** "12/04/2026 19:39:24" (MM/DD/YYYY, Tradovate local time) or ISO */
export function parseBrokerTimestamp(s: string): Date | null {
  if (!s) return null;
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (m) return new Date(+m[3], +m[1] - 1, +m[2], +m[4], +m[5], +(m[6] || 0));
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

/** "MNQZ6" → { root: "MNQ", month: "Z26" }  "MGCG7" → MGC / G27 */
export function splitContractCode(code: string, productHint?: string): { root: string; month: string | null } {
  const c = (code || '').toUpperCase().trim();
  if (productHint && c.startsWith(productHint.toUpperCase())) {
    const rest = c.slice(productHint.length);
    const m = rest.match(/^([FGHJKMNQUVXZ])(\d{1,2})$/);
    return { root: productHint.toUpperCase(), month: m ? `${m[1]}${m[2].length === 1 ? '2' + m[2] : m[2]}` : (rest || null) };
  }
  const m = c.match(/^([A-Z0-9]+?)([FGHJKMNQUVXZ])(\d{1,2})$/);
  if (m && getContractSpec(m[1])) return { root: m[1], month: `${m[2]}${m[3].length === 1 ? '2' + m[3] : m[3]}` };
  if (m && m[1].length >= 2) return { root: m[1], month: `${m[2]}${m[3].length === 1 ? '2' + m[3] : m[3]}` };
  return { root: c, month: null };
}

/* ───────────── Tradovate Position History ───────────── */

export interface ParseOptions {
  /** merge fills that were closed at the same timestamp in the same position & direction */
  groupScaledFills?: boolean;
  /** round-turn fees per contract; defaults to the contract spec */
  /** Commission per contract to subtract. Broker exports report P/L before fees, so the default is none. */
  feesPerContract?: number | null;
  /** Prop-firm fee schedule to apply when no per-contract fee is typed in */
  feePlan?: FeePlan | null;
}

interface PairRow {
  positionId: string; pairId: string; buyFillId: string; sellFillId: string;
  symbolCode: string; product: string; qty: number; buyPrice: number; sellPrice: number;
  pnl: number; tickSize: number; bought: Date; sold: Date;
}

// Tradovate writes the same pairs in two files: "Position History" ("Buy Price", "Paired Qty", ...) and
// "Performance" ("buyPrice", "qty", ...). Both are read here; headers are matched without case or spaces.
const flat = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');

/** A pair is long when it was bought first. Fill ids count upwards, so they settle a buy and sell in the same second. */
function pairIsLong(r: Pick<PairRow, 'bought' | 'sold' | 'buyFillId' | 'sellFillId'>): boolean {
  const d = r.bought.getTime() - r.sold.getTime();
  if (d !== 0) return d < 0;
  const b = Number(r.buyFillId), s = Number(r.sellFillId);
  return !(b > 0 && s > 0 && s < b);
}

function readTradovateRows(records: Record<string, string>[]): PairRow[] {
  const out: PairRow[] = [];
  for (const raw of records) {
    const r: Record<string, string> = {};
    for (const k of Object.keys(raw)) r[flat(k)] = raw[k];
    const qty = num(r.pairedqty || r.qty); const bp = num(r.buyprice); const sp = num(r.sellprice);
    const bought = parseBrokerTimestamp(r.boughttimestamp); const sold = parseBrokerTimestamp(r.soldtimestamp);
    if (!qty || isNaN(bp) || isNaN(sp) || !bought || !sold) continue;
    out.push({
      positionId: r.positionid || '', pairId: r.pairid || `${r.buyfillid}-${r.sellfillid}`,
      buyFillId: r.buyfillid || '', sellFillId: r.sellfillid || '',
      symbolCode: r.contract || r.symbol || r.product || '', product: r.product || '',
      qty, buyPrice: bp, sellPrice: sp, pnl: num(r.pl || r.pnl) || 0, tickSize: num(raw._tickSize) || 0, bought, sold,
    });
  }
  return out;
}

function buildTrade(group: PairRow[], opts: ParseOptions): ImportedFuturesTrade {
  const first = group[0];
  const { root, month } = splitContractCode(first.symbolCode, first.product);
  const spec = getContractSpec(root);
  const direction: 'LONG' | 'SHORT' = pairIsLong(first) ? 'LONG' : 'SHORT';
  const qty = group.reduce((s, g) => s + g.qty, 0);
  const wavg = (pick: (g: PairRow) => number) => group.reduce((s, g) => s + pick(g) * g.qty, 0) / qty;
  const entry = Number(wavg(g => direction === 'LONG' ? g.buyPrice : g.sellPrice).toFixed(6));
  const exit = Number(wavg(g => direction === 'LONG' ? g.sellPrice : g.buyPrice).toFixed(6));
  const entryTs = new Date(Math.min(...group.map(g => (direction === 'LONG' ? g.bought : g.sold).getTime())));
  const exitTs = new Date(Math.max(...group.map(g => (direction === 'LONG' ? g.sold : g.bought).getTime())));
  const tickSize = first.tickSize > 0 ? first.tickSize : resolveTickSpec(root).tickSize;
  const tickValue = spec && spec.tickSize === tickSize ? spec.tickValue : resolveTickSpec(root, tickSize).tickValue;
  const brokerPnl = Number(group.reduce((s, g) => s + g.pnl, 0).toFixed(2));
  const feePer = opts.feesPerContract ?? planFee(opts.feePlan, root) ?? 0;
  const fees = Number((feePer * qty).toFixed(2));
  const calc = calculateFuturesPnl({ symbol: root, direction, entry, exit, contracts: qty, fees, tickSize, tickValue });
  const warnings: string[] = [];
  if (!spec) warnings.push(`Unknown contract ${root}: tick value assumed $${tickValue}`);
  if (opts.feesPerContract == null && opts.feePlan && opts.feePlan !== 'none' && planFee(opts.feePlan, root) == null) warnings.push(`No ${FEE_PLANS[opts.feePlan].label} fee on file for ${root}: no fee subtracted. Type a fee per contract to add one.`);
  // The broker's own P/L is the source of truth; tick math is only a cross-check
  const gross = brokerPnl;
  if (Math.abs(calc.grossPnl - brokerPnl) > Math.max(1, Math.abs(brokerPnl) * 0.02)) warnings.push(`Broker P/L ${brokerPnl} differs from tick math ${calc.grossPnl}; broker figure used`);
  const net = Number((gross - fees).toFixed(2));
  const durationMinutes = Math.max(0, Math.round((exitTs.getTime() - entryTs.getTime()) / 60000));
  return {
    importKey: group.map(g => g.pairId).sort().join('|'),
    brokerPnl, source: 'csv', warnings,
    accountId: null, date: entryTs.toISOString(), exitDate: exitTs.toISOString(),
    symbol: root, contractMonth: month, direction, contracts: qty, entry, exit,
    stopLoss: null, takeProfit: null, tickSize, tickValue, ticks: calc.ticks, points: calc.points,
    grossPnl: gross, fees, pnl: net, isPositive: net >= 0, riskDollars: null, rMultiple: null, mae: null, mfe: null,
    durationMinutes, session: detectFuturesSession(entryTs), timeframe: null, setup: null, strategy: null,
    marketCondition: null, bias: null, confidence: null, tags: ['IMPORTED'], mistakes: [], emotions: [], rating: null,
    notes: null, lessons: null, proof: null,
  };
}

export function parseTradovatePositionHistory(text: string, opts: ParseOptions = {}): ImportedFuturesTrade[] {
  const records = toRecords(parseCsv(text));
  const rows = readTradovateRows(records);
  const group = opts.groupScaledFills !== false;
  const buckets = new Map<string, PairRow[]>();
  for (const r of rows) {
    const dir = pairIsLong(r) ? 'L' : 'S';
    const exitTs = (dir === 'L' ? r.sold : r.bought).getTime();
    const key = group ? `${r.positionId}|${r.symbolCode}|${dir}|${exitTs}` : r.pairId;
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key)!.push(r);
  }
  return Array.from(buckets.values()).map(g => buildTrade(g, opts)).sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

/* ───────────── Generic CSV (symbol, side, qty, entry, exit, …) ───────────── */

const H = (r: Record<string, string>, ...names: string[]) => { for (const n of names) { const k = Object.keys(r).find(k => k.toLowerCase().replace(/[^a-z]/g, '') === n); if (k && r[k] !== '') return r[k]; } return ''; };

export function parseGenericFuturesCsv(text: string, opts: ParseOptions = {}): ImportedFuturesTrade[] {
  const records = toRecords(parseCsv(text));
  const out: ImportedFuturesTrade[] = [];
  records.forEach((r, i) => {
    const symRaw = H(r, 'symbol', 'contract', 'instrument', 'product', 'ticker');
    const sideRaw = H(r, 'side', 'direction', 'type', 'action').toUpperCase();
    const qty = num(H(r, 'qty', 'quantity', 'contracts', 'size', 'volume')) || 1;
    const entry = num(H(r, 'entry', 'entryprice', 'open', 'openprice', 'buyprice'));
    const exit = num(H(r, 'exit', 'exitprice', 'close', 'closeprice', 'sellprice'));
    if (!symRaw || isNaN(entry) || isNaN(exit)) return;
    const { root, month } = splitContractCode(symRaw);
    const direction: 'LONG' | 'SHORT' = /SHORT|SELL|S$/.test(sideRaw) ? 'SHORT' : 'LONG';
    const spec = getContractSpec(root);
    const entryTs = parseBrokerTimestamp(H(r, 'entrytime', 'opentime', 'date', 'datetime', 'time', 'boughttimestamp')) || new Date();
    const exitTs = parseBrokerTimestamp(H(r, 'exittime', 'closetime', 'soldtimestamp')) || entryTs;
    const feePer = opts.feesPerContract ?? 0;
    const feeCol = num(H(r, 'fees', 'commission', 'commissions'));
    const fees = Number((!isNaN(feeCol) ? Math.abs(feeCol) : feePer * qty).toFixed(2));
    const { tickSize, tickValue } = resolveTickSpec(root);
    const calc = calculateFuturesPnl({ symbol: root, direction, entry, exit, contracts: qty, fees, tickSize, tickValue });
    const pnlCol = num(H(r, 'pl', 'pnl', 'profit', 'netpl', 'netpnl', 'realizedpl'));
    const brokerPnl = !isNaN(pnlCol) ? pnlCol : undefined;
    const gross = brokerPnl != null && Math.abs(calc.grossPnl - brokerPnl) > Math.max(1, Math.abs(brokerPnl) * 0.02) ? brokerPnl : calc.grossPnl;
    const net = Number((gross - fees).toFixed(2));
    out.push({
      importKey: `generic|${root}|${entryTs.toISOString()}|${entry}|${exit}|${qty}|${i}`,
      brokerPnl, source: 'csv', warnings: spec ? [] : [`Unknown contract ${root}: tick value assumed $${tickValue}`],
      accountId: null, date: entryTs.toISOString(), exitDate: exitTs.toISOString(), symbol: root, contractMonth: month, direction,
      contracts: qty, entry, exit, stopLoss: num(H(r, 'stop', 'stoploss', 'sl')) || null, takeProfit: num(H(r, 'target', 'takeprofit', 'tp')) || null,
      tickSize, tickValue, ticks: calc.ticks, points: calc.points, grossPnl: gross, fees, pnl: net, isPositive: net >= 0,
      riskDollars: null, rMultiple: null, mae: null, mfe: null,
      durationMinutes: Math.max(0, Math.round((exitTs.getTime() - entryTs.getTime()) / 60000)), session: detectFuturesSession(entryTs),
      timeframe: null, setup: H(r, 'setup') || null, strategy: H(r, 'strategy') || null, marketCondition: null, bias: null, confidence: null,
      tags: ['IMPORTED'], mistakes: [], emotions: [], rating: null, notes: H(r, 'notes', 'comment') || null, lessons: null, proof: null,
    });
  });
  return out;
}

export function detectCsvFormat(text: string): 'tradovate' | 'generic' | 'unknown' {
  const head = (parseCsv(text)[0] || []).map(h => h.trim());
  if (head.includes('Pair ID') && head.includes('Buy Price') && head.includes('Sell Price')) return 'tradovate';
  // Tradovate "Performance": no side column, the side is in which of the two timestamps came first
  const flatHead = head.map(flat);
  if (['buyprice', 'sellprice', 'boughttimestamp', 'soldtimestamp'].every(h => flatHead.includes(h)) && (flatHead.includes('qty') || flatHead.includes('pairedqty'))) return 'tradovate';
  const lower = head.map(h => h.toLowerCase().replace(/[^a-z]/g, ''));
  const has = (...n: string[]) => n.some(x => lower.includes(x));
  if (has('symbol', 'contract', 'instrument', 'product') && has('entry', 'entryprice', 'open', 'openprice', 'buyprice') && has('exit', 'exitprice', 'close', 'closeprice', 'sellprice')) return 'generic';
  return 'unknown';
}

export function parseFuturesCsv(text: string, opts: ParseOptions = {}) {
  const format = detectCsvFormat(text);
  const trades = format === 'tradovate' ? parseTradovatePositionHistory(text, opts) : format === 'generic' ? parseGenericFuturesCsv(text, opts) : [];
  return { format, trades };
}

/* ───────────── Screenshot (AI vision) → futures rows ───────────── */

export function extractedToFutures(items: ExtractedTrade[], opts: ParseOptions = {}): ImportedFuturesTrade[] {
  return items.map((t, i) => {
    const { root, month } = splitContractCode(t.symbol || '');
    const direction: 'LONG' | 'SHORT' = t.type === 'SELL' ? 'SHORT' : 'LONG';
    const qty = Math.max(1, Math.round(Number(t.volume) || 1));
    const entry = num(String(t.entry_price ?? '')); const exit = num(String(t.exit_price ?? ''));
    const spec = getContractSpec(root);
    const entryTs = parseBrokerTimestamp(t.date_time || '') || new Date();
    const feePer = opts.feesPerContract ?? 0;
    const fees = Number((t.commission != null && !isNaN(Number(t.commission)) ? Math.abs(Number(t.commission)) : feePer * qty).toFixed(2));
    const { tickSize, tickValue } = resolveTickSpec(root);
    const valid = !isNaN(entry) && !isNaN(exit);
    const calc = valid ? calculateFuturesPnl({ symbol: root, direction, entry, exit, contracts: qty, fees, tickSize, tickValue }) : null;
    const brokerPnl = t.profit != null && !isNaN(Number(t.profit)) ? Number(t.profit) : undefined;
    const gross = calc ? (brokerPnl != null && Math.abs(calc.grossPnl - brokerPnl) > Math.max(1, Math.abs(brokerPnl) * 0.02) ? brokerPnl : calc.grossPnl) : (brokerPnl ?? 0);
    const net = Number((gross - fees).toFixed(2));
    const warnings: string[] = [];
    if (!valid) warnings.push('Entry/exit not readable, check prices');
    if (!spec) warnings.push(`Unknown contract ${root}`);
    return {
      importKey: `vision|${root}|${entryTs.toISOString()}|${entry}|${exit}|${qty}|${i}`,
      brokerPnl, source: 'vision', warnings,
      accountId: null, date: entryTs.toISOString(), exitDate: null, symbol: root, contractMonth: month, direction, contracts: qty,
      entry: valid ? entry : 0, exit: valid ? exit : 0, stopLoss: null, takeProfit: null, tickSize, tickValue,
      ticks: calc?.ticks ?? 0, points: calc?.points ?? 0, grossPnl: gross, fees, pnl: net, isPositive: net >= 0,
      riskDollars: null, rMultiple: null, mae: null, mfe: null, durationMinutes: null, session: detectFuturesSession(entryTs),
      timeframe: null, setup: null, strategy: t.strategy || null, marketCondition: null, bias: null, confidence: t.confidence || null,
      tags: ['IMPORTED', 'OCR'], mistakes: [], emotions: [], rating: null, notes: null, lessons: null, proof: null,
    };
  });
}

/** True when an equivalent trade already exists in the journal */
export function isDuplicate(candidate: ImportedFuturesTrade, existing: FuturesTrade[]): boolean {
  const ct = new Date(candidate.date).getTime();
  return existing.some(e => e.symbol === candidate.symbol && e.direction === candidate.direction && e.contracts === candidate.contracts
    && Math.abs(e.entry - candidate.entry) < 1e-6 && Math.abs(e.exit - candidate.exit) < 1e-6 && Math.abs(new Date(e.date).getTime() - ct) < 120000);
}

export function stripImportMeta(t: ImportedFuturesTrade): Omit<FuturesTrade, 'id' | 'createdAt' | 'userId'> {
  const { importKey, brokerPnl, source, warnings, ...rest } = t;
  return rest;
}

/* ───────────────────────── Fee plans ───────────────────────── */

export type FeePlan = 'none' | 'tradeify';
/** All-in cost per contract, round trip (commission + exchange + NFA + clearing). Only rates the user has confirmed are listed. */
export const FEE_PLANS: Record<FeePlan, { label: string; perContract: Record<string, number> }> = {
  none: { label: 'No fees', perContract: {} },
  tradeify: { label: 'Tradeify', perContract: { MNQ: 1.82, MGC: 2.12 } },
};
/** Fee per contract under a plan; null when the plan has no rate for that contract. */
export function planFee(plan: FeePlan | null | undefined, symbol: string): number | null {
  if (!plan) return null;
  if (plan === 'none') return 0;
  return FEE_PLANS[plan].perContract[symbol] ?? null;
}
/** Recognise the prop firm from the broker file's account number (Tradeify accounts start with TDFY). */
export function detectFeePlan(csvText: string): FeePlan | null {
  const rows = parseCsv(csvText); if (rows.length < 2) return null;
  const col = rows[0].findIndex(h => h.trim().toLowerCase() === 'account'); if (col < 0) return null;
  return rows.slice(1).some(r => /^TDFY/i.test((r[col] || '').trim())) ? 'tradeify' : null;
}

export interface FeeFix { id: string; from: number; to: number; patch: Pick<FuturesTrade, 'fees' | 'pnl' | 'isPositive'> }
/**
 * Imported trades whose fee was set automatically (none, an old estimate, or another plan) and does not match the chosen plan.
 * Fees typed in by hand are left alone.
 */
export function findFeeFixes(trades: FuturesTrade[], plan: FeePlan): FeeFix[] {
  const same = (a: number, b: number) => Math.abs(a - b) < 0.011;
  return trades.flatMap(t => {
    if (!(t.tags || []).includes('IMPORTED')) return [];
    const fees = Number(t.fees) || 0, gross = Number(t.grossPnl) || 0;
    const target = planFee(plan, t.symbol); if (target == null) return [];
    const to = Number((target * t.contracts).toFixed(2));
    if (same(fees, to) || !same(gross - fees, t.pnl)) return [];
    const spec = getContractSpec(t.symbol);
    const automatic = [0, spec ? spec.defaultFees * t.contracts : NaN, ...(Object.keys(FEE_PLANS) as FeePlan[]).map(k => (planFee(k, t.symbol) ?? NaN) * t.contracts)];
    if (!automatic.some(a => same(fees, a))) return [];
    const pnl = Number((gross - to).toFixed(2));
    return [{ id: t.id, from: fees, to, patch: { fees: to, pnl, isPositive: pnl >= 0 } }];
  });
}
/** True when some imported trades still carry the pre-plan estimated commission. */
export const hasLegacyFees = (trades: FuturesTrade[]) => trades.some(t => { const spec = getContractSpec(t.symbol); const f = Number(t.fees) || 0; return !!spec && f > 0 && (t.tags || []).includes('IMPORTED') && Math.abs(f - spec.defaultFees * t.contracts) < 0.011; });
