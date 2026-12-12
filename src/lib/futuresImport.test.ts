import { describe, it, expect } from 'vitest';
import { parseFuturesCsv, parseTradovatePositionHistory, splitContractCode, parseCsv, detectCsvFormat, findFeeFixes, hasLegacyFees, detectFeePlan } from './futuresImport';

const SAMPLE = `Position ID,Timestamp,Trade Date,Net Pos,Net Price,Bought,Avg. Buy,Sold,Avg. Sell,Account,Contract,Product,Product Description,_priceFormat,_priceFormatType,_tickSize,Pair ID,Buy Fill ID,Sell Fill ID,Paired Qty,Buy Price,Sell Price,P/L,Currency,Bought Timestamp,Sold Timestamp
756090820012,12/04/2026 19:39:24,2026-12-04,0,,2,3749.0,2,3733.9,ACC,MGCG7,MGC,E-Micro Gold,-1,0,0.1,756090820031,756090820026,756090820007,1,3748.9,3734.2,-147.00,USD,12/04/2026 19:39:24,12/04/2026 19:23:19
756090820012,12/04/2026 19:39:24,2026-12-04,0,,2,3749.0,2,3733.9,ACC,MGCG7,MGC,E-Micro Gold,-1,0,0.1,756090820039,756090820034,756090820017,1,3749.0,3733.6,-154.00,USD,12/04/2026 19:39:24,12/04/2026 19:24:40
756090820051,12/04/2026 20:02:26,2026-12-04,0,,7,27161.36,7,27188.00,ACC,MNQZ6,MNQ,Micro E-mini NASDAQ-100,-2,0,0.25,756090820093,756090820088,756090820046,2,27160.75,27199.25,154.00,USD,12/04/2026 19:44:18,12/04/2026 19:40:03
756090820051,12/04/2026 20:02:26,2026-12-04,0,,7,27161.36,7,27188.00,ACC,MNQZ6,MNQ,Micro E-mini NASDAQ-100,-2,0,0.25,756090820094,756090820088,756090820065,2,27160.75,27199.25,154.00,USD,12/04/2026 19:44:18,12/04/2026 19:40:08
756090820051,12/04/2026 20:02:26,2026-12-04,0,,7,27161.36,7,27188.00,ACC,MNQZ6,MNQ,Micro E-mini NASDAQ-100,-2,0,0.25,756090820133,756090820102,756090820128,1,27153.00,27119.25,-67.50,USD,12/04/2026 19:50:21,12/04/2026 19:52:23
756090820051,12/04/2026 20:02:26,2026-12-04,0,,7,27161.36,7,27188.00,ACC,MNQZ6,MNQ,Micro E-mini NASDAQ-100,-2,0,0.25,756090820141,756090820108,756090820136,1,27153.25,27119.00,-68.50,USD,12/04/2026 19:50:21,12/04/2026 19:52:23
756090820051,12/04/2026 20:02:26,2026-12-04,0,,7,27161.36,7,27188.00,ACC,MNQZ6,MNQ,Micro E-mini NASDAQ-100,-2,0,0.25,756090820173,756090820148,756090820168,1,27180.25,27280.75,201.00,USD,12/04/2026 20:00:35,12/04/2026 20:02:26
`;

describe('csv primitives', () => {
  it('parses quoted cells', () => {
    expect(parseCsv('a,"b,c",d\n1,"x ""y""",3')).toEqual([['a', 'b,c', 'd'], ['1', 'x "y"', '3']]);
  });
  it('splits contract codes', () => {
    expect(splitContractCode('MNQZ6', 'MNQ')).toEqual({ root: 'MNQ', month: 'Z26' });
    expect(splitContractCode('MGCG7')).toEqual({ root: 'MGC', month: 'G27' });
    expect(splitContractCode('ESH26')).toEqual({ root: 'ES', month: 'H26' });
    expect(splitContractCode('ES')).toEqual({ root: 'ES', month: null });
  });
  it('detects tradovate format', () => { expect(detectCsvFormat(SAMPLE)).toBe('tradovate'); });
});

describe('tradovate position history', () => {
  it('groups scaled fills and reconciles broker P/L', () => {
    const trades = parseTradovatePositionHistory(SAMPLE, { feesPerContract: 0 });
    expect(trades).toHaveLength(4);
    const [mgc, mnqShort, mnqLong1, mnqLong2] = trades;
    expect(mgc.symbol).toBe('MGC'); expect(mgc.direction).toBe('SHORT'); expect(mgc.contracts).toBe(2);
    expect(mgc.contractMonth).toBe('G27');
    expect(mgc.pnl).toBe(-301);
    expect(mgc.entry).toBeCloseTo(3733.9, 5); expect(mgc.exit).toBeCloseTo(3748.95, 5);
    expect(mnqShort.direction).toBe('SHORT'); expect(mnqShort.contracts).toBe(4); expect(mnqShort.pnl).toBe(308);
    expect(mnqShort.ticks).toBe(154);
    expect(mnqLong1.direction).toBe('LONG'); expect(mnqLong1.contracts).toBe(2); expect(mnqLong1.pnl).toBe(-136);
    expect(mnqLong2.direction).toBe('LONG'); expect(mnqLong2.contracts).toBe(1); expect(mnqLong2.pnl).toBe(201);
    expect(mnqLong2.durationMinutes).toBe(2);
    expect(trades.reduce((s, t) => s + t.pnl, 0)).toBeCloseTo(72, 2);
  });
  it('matches the broker P/L exactly by default and only subtracts fees when asked', () => {
    const plain = parseTradovatePositionHistory(SAMPLE);
    expect(plain.map(t => t.pnl)).toEqual([-301, 308, -136, 201]);
    expect(plain.every(t => t.fees === 0)).toBe(true);
    expect(plain.reduce((s, t) => s + t.pnl, 0)).toBe(72);
    const withFees = parseTradovatePositionHistory(SAMPLE, { feesPerContract: 1.2 });
    expect(withFees[1].fees).toBe(4.8); expect(withFees[1].pnl).toBe(303.2);
  });
  it('applies Tradeify round-trip fees per contract', () => {
    const t = parseTradovatePositionHistory(SAMPLE, { feePlan: 'tradeify' });
    expect(t.map(x => x.fees)).toEqual([4.24, 7.28, 3.64, 1.82]);
    expect(Number(t.reduce((s, x) => s + x.fees, 0).toFixed(2))).toBe(16.98);
    expect(Number(t.reduce((s, x) => s + x.pnl, 0).toFixed(2))).toBe(55.02);
    expect(Number(t.reduce((s, x) => s + x.grossPnl, 0).toFixed(2))).toBe(72);
  });
  it('recognises a Tradeify account and corrects trades imported earlier', () => {
    expect(detectFeePlan('Account,Contract\nTDFYG25872579805,MNQZ6')).toBe('tradeify');
    expect(detectFeePlan('Account,Contract\nAPEX123,MNQZ6')).toBe(null);
    const mk = (opts: any) => parseTradovatePositionHistory(SAMPLE, opts).map((t, i) => ({ ...t, id: 't' + i, userId: 'u', createdAt: '' })) as any[];
    const legacy = mk({ feesPerContract: 1.2 }); legacy[0].fees = 2.8; legacy[0].pnl = -303.8; // old MGC estimate
    expect(hasLegacyFees(legacy)).toBe(true);
    for (const start of [legacy, mk({})]) {
      const fixes = findFeeFixes(start, 'tradeify');
      expect(fixes).toHaveLength(4);
      expect(Number(fixes.reduce((s, f) => s + f.patch.pnl, 0).toFixed(2))).toBe(55.02);
    }
    expect(findFeeFixes(mk({ feePlan: 'tradeify' }), 'tradeify')).toEqual([]);
    expect(Number(findFeeFixes(mk({ feePlan: 'tradeify' }), 'none').reduce((s, f) => s + f.patch.pnl, 0).toFixed(2))).toBe(72);
    expect(findFeeFixes(mk({ feesPerContract: 0.77 }), 'tradeify')).toEqual([]); // hand-typed fee is left alone
  });
  it('can keep one trade per fill pair', () => {
    const trades = parseFuturesCsv(SAMPLE, { groupScaledFills: false }).trades;
    expect(trades).toHaveLength(7);
  });
});

describe('tradovate performance export', () => {
  const PERF = `symbol,_priceFormat,_priceFormatType,_tickSize,buyFillId,sellFillId,qty,buyPrice,sellPrice,pnl,boughtTimestamp,soldTimestamp,duration
MNQZ6,-2,0,0.25,756090820187,756090820203,1,26465.75,26415.75,$(100.00),12/07/2026 20:01:12,12/07/2026 20:02:14,1min 1sec
MNQZ6,-2,0,0.25,756090820235,756090820215,1,26511.50,26484.25,$(54.50),12/07/2026 20:03:41,12/07/2026 20:03:09,31sec
MNQZ6,-2,0,0.25,756090820288,756090820265,1,26571.50,26591.00,$39.00,12/07/2026 20:44:43,12/07/2026 20:44:19,23sec
MNQZ6,-2,0,0.25,756090820288,756090820247,1,26571.50,26631.00,$119.00,12/07/2026 20:44:43,12/07/2026 20:42:05,2min 38sec
MGCG7,-1,0,0.1,756090820815,756090820784,1,3825.9,3833.5,$76.00,12/09/2026 20:55:43,12/09/2026 20:49:42,6min 1sec
MNQZ6,-2,0,0.25,756090820901,756090820900,1,26500.00,26510.00,$20.00,12/09/2026 21:00:00,12/09/2026 21:00:00,0sec
`;
  it('is recognised as a Tradovate file', () => { expect(detectCsvFormat(PERF)).toBe('tradovate'); });

  it('reads the side from which fill came first, with entry and exit the right way round', () => {
    const t = parseFuturesCsv(PERF).trades;
    expect(t.map(x => x.direction)).toEqual(['LONG', 'SHORT', 'SHORT', 'SHORT', 'SHORT']);
    // Sold at 26484.25, bought back higher at 26511.50: a losing short
    expect(t[1]).toMatchObject({ symbol: 'MNQ', entry: 26484.25, exit: 26511.5, pnl: -54.5, contracts: 1 });
    expect(new Date(t[1].date).getMinutes()).toBe(3);
    expect(t[1].warnings).toEqual([]);
    // Loss written as $(100.00)
    expect(t[0]).toMatchObject({ direction: 'LONG', entry: 26465.75, exit: 26415.75, pnl: -100 });
    expect(t.find(x => x.symbol === 'MGC')).toMatchObject({ direction: 'SHORT', entry: 3833.5, exit: 3825.9, pnl: 76 });
  });

  it('joins two sells covered by one buy into one short, and can keep them apart', () => {
    const joined = parseFuturesCsv(PERF).trades[2];
    expect(joined).toMatchObject({ direction: 'SHORT', contracts: 2, entry: 26611, exit: 26571.5, pnl: 158 });
    expect(parseFuturesCsv(PERF, { groupScaledFills: false }).trades).toHaveLength(6);
  });

  it('uses the fill numbers when the buy and the sell share a second', () => {
    const t = parseFuturesCsv(PERF).trades.at(-1)!;
    expect(t).toMatchObject({ direction: 'SHORT', entry: 26510, exit: 26500, pnl: 20 });
  });
});
