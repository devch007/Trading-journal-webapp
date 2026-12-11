import { describe, it, expect } from 'vitest';
import type { Trade } from '../hooks/useTrades';
import { tradesToCsv, parseTradesCsv, parseAmount, parseSide, parseCsvDate, detectDelimiter, splitDuplicates, csvDate } from './cfdCsv';

const trade = (over: Partial<Trade> = {}): Trade => ({
  id: 't1', userId: 'u1', accountId: 'a1', date: new Date(2026, 11, 4, 10, 12, 30).toISOString(), symbol: 'EURUSD', action: 'SELL',
  size: '0.50 Lot', result: '-$120.00', isPositive: false, pnl: -120, createdAt: '2026-12-04T11:00:00.000Z',
  entry: '1.0852', exit: '1.0876', duration: '1h 5m', session: 'London', confidence: 'High', commission: 3.5,
  strategy: 'Breakout, retest', notes: 'Chased it.\nSaid "one more" twice.', emotions: ['FOMO', 'Tilt'], tags: ['NEWS', 'A+'],
  rating: 2, checklist: [{ label: 'Trend aligned', checked: true }, { label: 'Waited for close', checked: false }],
  tradeType: 'Scalp', sentiment: 'negative', ...over,
});
/** Local parts of an ISO string, so the tests do not depend on the machine's time zone */
const local = (iso: string) => { const d = new Date(iso); return [d.getFullYear(), d.getMonth() + 1, d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds()]; };

describe('tradesToCsv', () => {
  it('writes one header row and quotes per RFC 4180', () => {
    const csv = tradesToCsv([trade()]);
    const lines = csv.split('\r\n');
    expect(lines[0]).toBe('Date,Symbol,Side,Size,Entry,Exit,Net P&L,Commission,Duration,Session,Confidence,Strategy,Tags,Notes,Emotions,Rating,Trade type,Sentiment,Checklist,Account ID,Trade ID,Logged at');
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv).toContain('"Breakout, retest"');
    expect(csv).toContain('"Chased it.\nSaid ""one more"" twice."');
    expect(csv).toContain('2026-12-04 10:12:30,EURUSD,SELL,0.50 Lot,1.0852,1.0876,-120,3.5,');
  });
  it('writes only the header for no trades', () => {
    expect(tradesToCsv([]).trim().split('\r\n')).toHaveLength(1);
  });
  it('stops a spreadsheet running text as a formula', () => {
    const csv = tradesToCsv([trade({ notes: '=HYPERLINK("http://x")', strategy: '@home' })]);
    expect(csv).toContain(`"'=HYPERLINK(""http://x"")"`);
    expect(csv).toContain(",'@home,");
    const back = parseTradesCsv(csv).rows[0];
    expect(back.notes).toBe('=HYPERLINK("http://x")');
    expect(back.strategy).toBe('@home');
  });
});

describe('round trip', () => {
  it('reads its own export back', () => {
    const a = trade();
    const b = trade({ id: 't2', symbol: 'XAUUSD', action: 'Buy', pnl: 1234.56, size: '1.00 Lot', notes: undefined, tags: undefined, tag: 'TP', emotions: undefined, checklist: undefined, commission: undefined, rating: undefined, date: '2026.12.05 09:00' });
    const { rows, errors, warnings } = parseTradesCsv('﻿' + tradesToCsv([a, b]));
    expect(errors).toEqual([]);
    expect(warnings).toEqual([]);
    expect(rows).toHaveLength(2);
    const [x, y] = rows;
    expect(x).toMatchObject({
      line: 2, symbol: 'EURUSD', side: 'SELL', lots: 0.5, entry: '1.0852', exit: '1.0876', pnl: -120, profit: -120, fees: 0, commission: 3.5,
      duration: '1h 5m', session: 'London', confidence: 'High', strategy: 'Breakout, retest', notes: 'Chased it.\nSaid "one more" twice.',
      tags: ['NEWS', 'A+'], emotions: ['FOMO', 'Tilt'], rating: 2, tradeType: 'Scalp', sentiment: 'negative', hasTime: true,
      checklist: [{ label: 'Trend aligned', checked: true }, { label: 'Waited for close', checked: false }],
    });
    expect(local(x.date)).toEqual([2026, 12, 4, 10, 12, 30]);
    // The first trade's note spans two lines, so the second trade starts on line 4
    expect(y).toMatchObject({ line: 4, symbol: 'XAUUSD', side: 'BUY', lots: 1, pnl: 1234.56, tags: ['TP'], notes: '', commission: null, rating: null });
    expect(local(y.date)).toEqual([2026, 12, 5, 9, 0, 0]);
  });
  it('finds every exported trade again as a duplicate', () => {
    const trades = [trade(), trade({ id: 't2', pnl: 40, action: 'buy' })];
    const { rows } = parseTradesCsv(tradesToCsv(trades));
    expect(splitDuplicates(rows, trades)).toMatchObject({ fresh: [], duplicates: [{ pnl: -120 }, { pnl: 40 }] });
  });
});

describe('parseAmount', () => {
  it('reads currency, separators and negatives', () => {
    expect(parseAmount('$1,234.56')).toBe(1234.56);
    expect(parseAmount('(120.00)')).toBe(-120);
    expect(parseAmount('($1,200)')).toBe(-1200);
    expect(parseAmount('-$120')).toBe(-120);
    expect(parseAmount('$-120')).toBe(-120);
    expect(parseAmount('−€45.5')).toBe(-45.5);
    expect(parseAmount('120-')).toBe(-120);
    expect(parseAmount('+15')).toBe(15);
    expect(parseAmount('1 234,56 EUR')).toBe(1234.56);
    expect(parseAmount('USD 1,000,000')).toBe(1000000);
    expect(parseAmount('1.234,56')).toBe(1234.56);
    expect(parseAmount('1,234')).toBe(1234);
    expect(parseAmount('12,5')).toBe(12.5);
    expect(parseAmount('0,125')).toBe(0.125);
    expect(parseAmount('1.0852')).toBe(1.0852);
    expect(parseAmount('0')).toBe(0);
  });
  it('follows the file when it uses decimal commas', () => {
    expect(parseAmount('1,085', true)).toBe(1.085);
    expect(parseAmount('1.234', true)).toBe(1234);
    expect(parseAmount('-120,50', true)).toBe(-120.5);
  });
  it('gives NaN rather than a guess', () => {
    for (const bad of ['', '  ', 'abc', '5%', '1.2k', '1,23,4', '1.2.3', '12:30', '--', '$', 'n/a']) expect(parseAmount(bad)).toBeNaN();
  });
});

describe('parseSide', () => {
  it('maps buy, sell, long and short', () => {
    expect(['buy', 'BUY', 'Long', 'b', 'Buy Limit', 'bought'].map(parseSide)).toEqual(Array(6).fill('BUY'));
    expect(['sell', 'SHORT', 's', 'Sell Stop', 'sold'].map(parseSide)).toEqual(Array(5).fill('SELL'));
    expect(['', 'balance', 'deposit', 'buy/sell', undefined].map(parseSide)).toEqual(Array(5).fill(null));
  });
});

describe('parseCsvDate', () => {
  const at = (s: string, order?: 'DMY' | 'MDY') => { const r = parseCsvDate(s, order); return r ? [...local(r.date.toISOString()), r.hasTime] : null; };
  it('reads the common formats', () => {
    expect(at('2026-12-04 10:12:05')).toEqual([2026, 12, 4, 10, 12, 5, true]);
    expect(at('2026-12-04T10:12')).toEqual([2026, 12, 4, 10, 12, 0, true]);
    expect(at('2026.12.04 10:12')).toEqual([2026, 12, 4, 10, 12, 0, true]);
    expect(at('2026/12/04')).toEqual([2026, 12, 4, 0, 0, 0, false]);
    expect(at('12/04/2026 7:39:24 PM')).toEqual([2026, 12, 4, 19, 39, 24, true]);
    expect(at('12/04/2026 12:05 AM')).toEqual([2026, 12, 4, 0, 5, 0, true]);
    expect(at('04/12/2026 10:12', 'DMY')).toEqual([2026, 12, 4, 10, 12, 0, true]);
    expect(at('04.12.26', 'DMY')).toEqual([2026, 12, 4, 0, 0, 0, false]);
    expect(at('25/12/2026')).toEqual([2026, 12, 25, 0, 0, 0, false]); // 25 cannot be a month
    expect(at('12/25/2026', 'DMY')).toEqual([2026, 12, 25, 0, 0, 0, false]);
    expect(at('Dec 4, 2026 10:12')).toEqual([2026, 12, 4, 10, 12, 0, true]);
    expect(at('Fri, 4 Dec 2026 10:12:00')).toEqual([2026, 12, 4, 10, 12, 0, true]);
    expect(at('04-Dec-2026')).toEqual([2026, 12, 4, 0, 0, 0, false]);
    expect(at('December 4th, 2026, 10:12 pm')).toEqual([2026, 12, 4, 22, 12, 0, true]);
  });
  it('honours a time zone when one is written', () => {
    expect(parseCsvDate('2026-12-04T10:12:00.000Z')!.date.toISOString()).toBe('2026-12-04T10:12:00.000Z');
    expect(parseCsvDate('2026-12-04 10:12:00 +02:00')!.date.toISOString()).toBe('2026-12-04T08:12:00.000Z');
  });
  it('rejects what it cannot place', () => {
    for (const bad of ['', 'yesterday', 'Dec 4 10:12', '10:12', '2026-13-01', '2026-02-30', '31/31/2026', '2026-12-04 25:00', '2026-12-04 soon', '45000']) expect(parseCsvDate(bad)).toBeNull();
  });
  it('formats local time for export', () => {
    expect(csvDate(new Date(2026, 0, 5, 7, 8, 9))).toBe('2026-01-05 07:08:09');
  });
});

describe('parseTradesCsv with broker files', () => {
  it('takes aliases in any case, and costs off a gross profit', () => {
    const { rows, errors } = parseTradesCsv([
      'Ticker,ACTION,Volume,Open Price,Close Price,Open Time,Close Time,Commission,Swap,PROFIT',
      'eurusd,Long,0.5,1.0850,1.0900,2026-12-04 10:12:00,2026-12-04 11:42:00,-3.50,-1.20,"$1,250.00"',
      'GBPJPY,short,1,190.10,190.60,2026-12-04 12:00:00,2026-12-04 12:20:00,3.50,0.80,(500.00)',
    ].join('\n'));
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ line: 2, symbol: 'EURUSD', side: 'BUY', lots: 0.5, entry: '1.085', exit: '1.09', profit: 1250, fees: 4.7, pnl: 1245.3, commission: 3.5, duration: '1h 30m' });
    // A swap credit of 0.80 offsets part of the 3.50 commission
    expect(rows[1]).toMatchObject({ line: 3, symbol: 'GBPJPY', side: 'SELL', profit: -500, fees: 2.7, pnl: -502.7, duration: '20m' });
  });
  it('treats a net column as final', () => {
    const { rows } = parseTradesCsv('Instrument,Direction,Qty,Date,Net Profit,Fees\nNAS100,Sell,2,2026-12-04,-80.25,4\n');
    expect(rows[0]).toMatchObject({ symbol: 'NAS100', side: 'SELL', lots: 2, pnl: -80.25, profit: -80.25, fees: 0, commission: 4, hasTime: false });
  });
  it('reads p&l headers, and a date column with a separate time column', () => {
    const { rows, errors } = parseTradesCsv('Pair,Type,Size,Date,Time,Entry,Exit,P&L\nXAUUSD,buy,0.10 lots,12/25/2026,14:30,2650.5,2655,45\n');
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ symbol: 'XAUUSD', side: 'BUY', lots: 0.1, entry: '2650.5', exit: '2655', pnl: 45, hasTime: true });
    expect(local(rows[0].date)).toEqual([2026, 12, 25, 14, 30, 0]);
  });
  it('reads a semicolon file with decimal commas and a BOM', () => {
    const { rows, errors } = parseTradesCsv('﻿Symbol;Type;Lots;Open Time;Entry;Exit;Profit\r\nEURUSD;sell;0,5;25.12.2026 10:12;1,0852;1,0876;-120,50\r\nUSDJPY;buy;1;26.12.2026 09:00;155,1;155,9;1.234,00\r\n');
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ lots: 0.5, entry: '1.0852', exit: '1.0876', pnl: -120.5 });
    expect(rows[1]).toMatchObject({ pnl: 1234, entry: '155.1' });
    expect(local(rows[0].date)).toEqual([2026, 12, 25, 10, 12, 0]);
  });
  it('reads a semicolon file with decimal points', () => {
    const { rows } = parseTradesCsv('Symbol;Side;Date;Profit\nEURUSD;buy;2026.12.04 10:12;1.234\n');
    expect(rows[0].pnl).toBe(1.23); // 1.234 is a decimal here, rounded to cents
  });
  it('reads MetaTrader history, where Time and Price each appear twice', () => {
    const { rows, errors } = parseTradesCsv('Time\tPosition\tSymbol\tType\tVolume\tPrice\tS / L\tT / P\tTime\tPrice\tCommission\tSwap\tProfit\n2026.12.04 10:12:00\t1001\tEURUSD\tsell\t0.5\t1.0852\t\t\t2026.12.04 10:42:00\t1.0876\t-3.5\t0\t-120.00\n');
    expect(errors).toEqual([]);
    expect(rows[0]).toMatchObject({ symbol: 'EURUSD', side: 'SELL', entry: '1.0852', exit: '1.0876', profit: -120, fees: 3.5, pnl: -123.5, duration: '30m' });
    expect(local(rows[0].date)).toEqual([2026, 12, 4, 10, 12, 0]);
  });
  it('keeps commas and line breaks inside quotes, and counts lines past them', () => {
    const { rows, errors } = parseTradesCsv('symbol,side,date,pnl,notes\nEURUSD,buy,2026-12-04 10:00,10,"first line\nsecond, with a comma"\nGBPUSD,sell,2026-12-04 11:00,oops,\nUSDJPY,buy,2026-12-04 12:00,5,"say ""hi"""\n');
    expect(rows.map(r => [r.line, r.symbol, r.notes])).toEqual([[2, 'EURUSD', 'first line\nsecond, with a comma'], [5, 'USDJPY', 'say "hi"']]);
    expect(errors).toEqual([{ line: 4, reason: 'P&L "oops" is not a number.' }]);
  });
  it('skips a preamble before the header', () => {
    const { rows } = parseTradesCsv('Account: 12345\nTrade history report\n\nSymbol,Side,Date,Profit\nEURUSD,buy,2026-12-04,10\n');
    expect(rows).toHaveLength(1);
    expect(rows[0].line).toBe(5);
  });
});

describe('parseTradesCsv errors', () => {
  it('reports each row it cannot read, with the line and reason, and never fills in a P&L', () => {
    const { rows, errors } = parseTradesCsv([
      'symbol,side,date,pnl,commission',
      'EURUSD,buy,2026-12-04 10:00,,',          // 2 no pnl
      ',sell,2026-12-04 10:00,5,',              // 3 no symbol
      'EURUSD,balance,2026-12-04 10:00,5,',     // 4 not a trade
      'EURUSD,,2026-12-04 10:00,5,',            // 5 no side
      'EURUSD,buy,,5,',                         // 6 no date
      'EURUSD,buy,sometime,5,',                 // 7 bad date
      'EURUSD,buy,2026-12-04 10:00,5%,',        // 8 bad pnl
      'EURUSD,buy,2026-12-04 10:00,5,lots',     // 9 bad commission
      'EURUSD,sell,2026-12-04 10:00,0,',        // 10 fine: break-even
    ].join('\n'));
    expect(rows.map(r => [r.line, r.pnl])).toEqual([[10, 0]]);
    expect(errors).toEqual([
      { line: 2, reason: 'No P&L.' },
      { line: 3, reason: 'No symbol.' },
      { line: 4, reason: 'Side "balance" is not buy or sell.' },
      { line: 5, reason: 'No side (buy or sell).' },
      { line: 6, reason: 'No date.' },
      { line: 7, reason: 'Date "sometime" was not understood.' },
      { line: 8, reason: 'P&L "5%" is not a number.' },
      { line: 9, reason: 'Commission "lots" is not a number.' },
    ]);
  });
  it('explains a file with no usable header', () => {
    expect(parseTradesCsv('').errors).toEqual([{ line: 1, reason: 'The file is empty.' }]);
    const none = parseTradesCsv('a,b,c\n1,2,3\n');
    expect(none.rows).toEqual([]);
    expect(none.errors[0].reason).toMatch(/symbol column.*profit column/);
    expect(parseTradesCsv('symbol,date,pnl\nEURUSD,2026-12-04,5\n').errors[0].reason).toMatch(/No side column/);
    expect(parseTradesCsv('symbol,side,pnl\nEURUSD,buy,5\n').errors[0].reason).toMatch(/No date column/);
  });
  it('settles day and month order from the file, and says so when it cannot', () => {
    const dmy = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,04/12/2026,5\nEURUSD,buy,25/12/2026,5\n');
    expect(dmy.warnings).toEqual([]);
    expect(dmy.rows.map(r => local(r.date).slice(1, 3))).toEqual([[12, 4], [12, 25]]);

    // Read in June: 4 December would be in the future, so it is 12 April
    const unclear = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,04/12/2026,5\n', new Date(2026, 5, 1));
    expect(local(unclear.rows[0].date).slice(1, 3)).toEqual([4, 12]);
    expect(unclear.warnings[0]).toMatch(/month\/day\/year/);

    // Read on 11 December: yesterday's trade, not one from October
    const recent = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,10/12/2026,5\n', new Date(2026, 11, 11, 11));
    expect(local(recent.rows[0].date).slice(1, 3)).toEqual([12, 10]);
    expect(recent.warnings[0]).toMatch(/day\/month\/year/);
    const recentUs = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,12/10/2026,5\n', new Date(2026, 11, 11, 11));
    expect(local(recentUs.rows[0].date).slice(1, 3)).toEqual([12, 10]);

    const dotted = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,04.12.2026,5\n');
    expect(local(dotted.rows[0].date).slice(1, 3)).toEqual([12, 4]);
    expect(dotted.warnings[0]).toMatch(/day\.month\.year/);

    const mixed = parseTradesCsv('symbol,side,date,pnl\nEURUSD,buy,25/12/2026,5\nEURUSD,buy,12/25/2026,5\nEURUSD,buy,04/12/2026,5\n');
    expect(mixed.rows).toHaveLength(2);
    expect(mixed.errors).toEqual([{ line: 4, reason: 'Date "04/12/2026" could be day first or month first, and the file uses both.' }]);
  });
});

describe('detectDelimiter and splitDuplicates', () => {
  it('picks the delimiter from the header, ignoring quoted text', () => {
    expect(detectDelimiter('a,b,c\n1;2;3')).toBe(',');
    expect(detectDelimiter('a;b;c\n1,2,3')).toBe(';');
    expect(detectDelimiter('"a,b,c,d";x;y')).toBe(';');
    expect(detectDelimiter('a\tb\tc')).toBe('\t');
  });
  it('matches on symbol, side, minute and P&L', () => {
    const existing = [trade()];
    const base = { symbol: 'eurusd', side: 'SELL' as const, date: new Date(2026, 11, 4, 10, 12, 0).toISOString(), pnl: -120 };
    const r = splitDuplicates([base, { ...base, pnl: -120.01 }, { ...base, side: 'BUY' as const }, { ...base, symbol: 'GBPUSD' }, { ...base, date: new Date(2026, 11, 4, 10, 13, 0).toISOString() }], existing);
    expect(r.duplicates).toEqual([base]);
    expect(r.fresh).toHaveLength(4);
  });
});
