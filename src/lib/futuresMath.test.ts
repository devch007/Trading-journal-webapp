import { describe, it, expect } from 'vitest';
import { calculateFuturesPnl, calculateRiskDollars, calculateRMultiple, calculateFuturesIntelligence, calculateStreaks, gradeTradingDay } from './futuresMath';

describe('calculateFuturesPnl', () => {
  it('computes ES long correctly', () => {
    const r = calculateFuturesPnl({ symbol: 'ES', direction: 'LONG', entry: 5000, exit: 5002.5, contracts: 2, fees: 8.4 });
    expect(r.ticks).toBe(10);
    expect(r.grossPnl).toBe(250);
    expect(r.netPnl).toBe(241.6);
    expect(r.pointValue).toBe(50);
  });
  it('computes NQ short correctly', () => {
    const r = calculateFuturesPnl({ symbol: 'NQ', direction: 'SHORT', entry: 18000, exit: 17990, contracts: 1 });
    expect(r.ticks).toBe(40);
    expect(r.grossPnl).toBe(200);
  });
  it('handles losing MNQ trade', () => {
    const r = calculateFuturesPnl({ symbol: 'MNQ', direction: 'LONG', entry: 18000, exit: 17995, contracts: 3, fees: 3.6 });
    expect(r.ticks).toBe(-20);
    expect(r.grossPnl).toBe(-30);
    expect(r.netPnl).toBe(-33.6);
  });
  it('uses tick overrides for unknown symbols', () => {
    const r = calculateFuturesPnl({ symbol: 'XYZ', direction: 'LONG', entry: 100, exit: 101, contracts: 1, tickSize: 0.5, tickValue: 10 });
    expect(r.ticks).toBe(2);
    expect(r.grossPnl).toBe(20);
  });
  it('handles CL floating point', () => {
    const r = calculateFuturesPnl({ symbol: 'CL', direction: 'LONG', entry: 78.13, exit: 78.46, contracts: 1 });
    expect(r.ticks).toBe(33);
    expect(r.grossPnl).toBe(330);
  });
});

describe('risk & R', () => {
  it('computes risk dollars and R multiple', () => {
    const risk = calculateRiskDollars('ES', 'LONG', 5000, 4998, 1);
    expect(risk).toBe(100);
    expect(calculateRMultiple(250, risk)).toBe(2.5);
    expect(calculateRMultiple(250, 0)).toBe(0);
  });
});

describe('intelligence', () => {
  const trades = [
    { pnl: 100, date: '2026-01-05T10:00:00Z', rMultiple: 2, ticks: 8, contracts: 1, durationMinutes: 10 },
    { pnl: -50, date: '2026-01-05T11:00:00Z', rMultiple: -1, ticks: -4, contracts: 1, durationMinutes: 20 },
    { pnl: 200, date: '2026-01-06T10:00:00Z', rMultiple: 4, ticks: 16, contracts: 2, durationMinutes: 30 },
    { pnl: -100, date: '2026-01-07T10:00:00Z', rMultiple: -1, ticks: -8, contracts: 1, durationMinutes: 40 },
  ];
  it('aggregates core metrics', () => {
    const i = calculateFuturesIntelligence(trades);
    expect(i.totalTrades).toBe(4);
    expect(i.winRate).toBe(50);
    expect(i.netPnl).toBe(150);
    expect(i.profitFactor).toBe(2);
    expect(i.avgR).toBe(1);
    expect(i.totalTicks).toBe(12);
    expect(i.totalContracts).toBe(5);
    expect(i.avgDurationMinutes).toBe(25);
    expect(i.maxDrawdown).toBe(100);
    expect(i.consistency).toBeCloseTo(66.7, 1);
  });
  it('tracks streaks', () => {
    const s = calculateStreaks(trades);
    expect(s.longestWinStreak).toBe(1);
    expect(s.longestLossStreak).toBe(1);
    expect(s.currentStreak).toBe(-1);
  });
  it('returns zeros for empty', () => {
    expect(calculateFuturesIntelligence([]).totalTrades).toBe(0);
  });
});

describe('gradeTradingDay', () => {
  it('grades a clean green day A', () => {
    expect(gradeTradingDay({ pnl: 300, trades: 3, mistakes: 0, planFollowed: true })).toBe('A');
  });
  it('grades a red undisciplined day F', () => {
    expect(gradeTradingDay({ pnl: -300, trades: 12, mistakes: 3, planFollowed: false })).toBe('F');
  });
});
