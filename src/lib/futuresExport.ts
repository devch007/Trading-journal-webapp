/**
 * Futures export: writes trades as a CSV that opens in a spreadsheet and that the
 * importer in futuresImport.ts reads back as its "generic" format.
 *
 * The column names the importer looks for are Symbol, Side, Contracts, Entry, Exit,
 * Entry time, Exit time, Profit (before fees), Fees, Stop loss, Take profit, Setup,
 * Strategy and Notes. The other columns are for the reader and are ignored on import.
 */
import type { FuturesTrade } from '../types/database';

export const EXPORT_COLUMNS = [
  'Symbol', 'Contract month', 'Side', 'Contracts', 'Entry', 'Exit', 'Entry time', 'Exit time',
  'Profit', 'Fees', 'Net P&L', 'Ticks', 'R multiple', 'Held minutes', 'Stop loss', 'Take profit',
  'Account', 'Session', 'Setup', 'Strategy', 'Tags', 'Mistakes', 'Feelings', 'Rating', 'Notes', 'Lessons',
] as const;

export interface ExportOptions {
  /** Account id → name, for the Account column */
  accountNames?: Map<string, string> | Record<string, string>;
}

const pad = (n: number) => String(n).padStart(2, '0');

/** "12/04/2026 19:39:24" in local time: the format the importer reads as local time */
export function exportTimestamp(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

const num = (v: number | null | undefined) => (v == null || isNaN(Number(v)) ? '' : String(Number(v)));
const usd = (v: number | null | undefined) => (v == null || isNaN(Number(v)) ? '' : (Math.round(Number(v) * 100) / 100).toFixed(2));
const HIDDEN = new Set(['IMPORTED', 'OCR']);
const list = (l: string[] | null | undefined) => (l || []).map(s => String(s).trim()).filter(s => s && !HIDDEN.has(s.toUpperCase())).join('; ');
/** Free text that starts like a formula would be run by a spreadsheet; a leading apostrophe keeps it as text */
const text = (s: string | null | undefined) => { const v = (s ?? '').toString(); return /^[=+\-@\t\r]/.test(v) ? `'${v}` : v; };

export function csvCell(v: string): string {
  return /[",\r\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function futuresTradeRow(t: FuturesTrade, opts: ExportOptions = {}): string[] {
  const names = opts.accountNames;
  const account = t.accountId && names ? (names instanceof Map ? names.get(t.accountId) : names[t.accountId]) || '' : '';
  return [
    t.symbol || '', t.contractMonth || '', t.direction === 'SHORT' ? 'Short' : 'Long', num(t.contracts), num(t.entry), num(t.exit),
    exportTimestamp(t.date), exportTimestamp(t.exitDate),
    usd(t.grossPnl), usd(t.fees || 0), usd(t.pnl), num(t.ticks), num(t.rMultiple), num(t.durationMinutes), num(t.stopLoss), num(t.takeProfit),
    text(account), t.session || '', text(t.setup), text(t.strategy), text(list(t.tags)), text(list(t.mistakes)), text(list(t.emotions)), num(t.rating),
    text(t.notes), text(t.lessons),
  ];
}

/** The whole file: a header row, then one row per trade in the order given */
export function buildFuturesCsv(trades: FuturesTrade[], opts: ExportOptions = {}): string {
  const rows = [[...EXPORT_COLUMNS], ...trades.map(t => futuresTradeRow(t, opts))];
  return rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

export function exportFileName(now: Date = new Date()): string {
  return `tradex-futures-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.csv`;
}
