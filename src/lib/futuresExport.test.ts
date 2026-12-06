import { describe, it, expect } from 'vitest';
import { buildFuturesCsv, csvCell, exportTimestamp, exportFileName, EXPORT_COLUMNS } from './futuresExport';
import { parseCsv, parseFuturesCsv, detectCsvFormat, isDuplicate } from './futuresImport';
import type { FuturesTrade } from '../types/database';

const trade = (over: Partial<FuturesTrade> = {}): FuturesTrade => ({
  id: 't1', userId: 'u', accountId: 'a1', date: new Date(2026, 11, 4, 19, 40, 3).toISOString(), exitDate: new Date(2026, 11, 4, 19, 44, 18).toISOString(),
  symbol: 'MNQ', contractMonth: 'Z26', direction: 'SHORT', contracts: 2, entry: 27199.25, exit: 27160.75, stopLoss: 27220, takeProfit: 27150,
  tickSize: 0.25, tickValue: 0.5, ticks: 154, points: 38.5, grossPnl: 154, fees: 3.64, pnl: 150.36, isPositive: true,
  riskDollars: null, rMultiple: 1.5, durationMinutes: 4, session: 'New York', setup: 'Opening range, retest', strategy: null,
  tags: ['IMPORTED', 'A+'], mistakes: ['Moved stop'], emotions: ['calm'], rating: 4, notes: 'Said "wait"\nthen took it', lessons: '=SUM(A1) do not chase',
  createdAt: '2026-12-04T20:00:00.000Z', ...over,
});

describe('futures export', () => {
  it('quotes cells that need it', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('two\nlines')).toBe('"two\nlines"');
  });

  it('writes local timestamps and a dated file name', () => {
    expect(exportTimestamp(new Date(2026, 11, 4, 9, 5, 7).toISOString())).toBe('12/04/2026 09:05:07');
    expect(exportTimestamp(null)).toBe('');
    expect(exportTimestamp('nope')).toBe('');
    expect(exportFileName(new Date(2026, 0, 9))).toBe('tradex-futures-2026-01-09.csv');
  });

  it('writes a header and one row per trade', () => {
    const csv = buildFuturesCsv([trade(), trade({ id: 't2', direction: 'LONG', notes: null, accountId: null })], { accountNames: { a1: 'Tradeify 50k' } });
    const rows = parseCsv(csv);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual([...EXPORT_COLUMNS]);
    const rec = Object.fromEntries(rows[0].map((h, i) => [h, rows[1][i]]));
    expect(rec).toMatchObject({
      Symbol: 'MNQ', 'Contract month': 'Z26', Side: 'Short', Contracts: '2', Entry: '27199.25', Exit: '27160.75', 'Entry time': '12/04/2026 19:40:03',
      Profit: '154.00', Fees: '3.64', 'Net P&L': '150.36', Account: 'Tradeify 50k', Setup: 'Opening range, retest', Tags: 'A+', Mistakes: 'Moved stop',
      Notes: 'Said "wait"\nthen took it', Rating: '4',
    });
    expect(rec.Lessons).toBe("'=SUM(A1) do not chase"); // kept as text in a spreadsheet
    expect(rows[2][2]).toBe('Long');
    expect(rows[2][rows[0].indexOf('Account')]).toBe('');
  });

  it('writes only the header when there is nothing to export', () => {
    expect(parseCsv(buildFuturesCsv([]))).toEqual([[...EXPORT_COLUMNS]]);
  });

  it('can be read back by the importer', () => {
    const original = [trade(), trade({ id: 't2', symbol: 'MES', contractMonth: null, direction: 'LONG', contracts: 1, entry: 6000, exit: 5990, tickValue: 1.25, ticks: -40, grossPnl: -50, fees: 1.2, pnl: -51.2, isPositive: false, stopLoss: null, takeProfit: null, notes: null })];
    const csv = buildFuturesCsv(original);
    expect(detectCsvFormat(csv)).toBe('generic');
    const { trades } = parseFuturesCsv('﻿' + csv);
    expect(trades).toHaveLength(2);
    expect(trades[0]).toMatchObject({ symbol: 'MNQ', direction: 'SHORT', contracts: 2, entry: 27199.25, exit: 27160.75, grossPnl: 154, fees: 3.64, pnl: 150.36, stopLoss: 27220, takeProfit: 27150, setup: 'Opening range, retest', notes: 'Said "wait"\nthen took it', durationMinutes: 4 });
    expect(trades[1]).toMatchObject({ symbol: 'MES', direction: 'LONG', contracts: 1, grossPnl: -50, fees: 1.2, pnl: -51.2 });
    expect(new Date(trades[0].date).getTime()).toBe(new Date(original[0].date).getTime());
    // Importing the file into the journal it came from is recognised as a duplicate
    expect(isDuplicate(trades[0], original)).toBe(true);
    expect(isDuplicate(trades[1], original)).toBe(true);
  });
});
