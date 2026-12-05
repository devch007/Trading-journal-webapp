/**
 * Futures Math Engine
 * Tick-based P&L, R-multiples, risk and intelligence aggregations for futures contracts.
 */
import { getContractSpec } from '../constants/futuresContracts';

export type FuturesDirection = 'LONG' | 'SHORT';

export interface FuturesPnlInput {
  symbol: string;
  direction: FuturesDirection;
  entry: number;
  exit: number;
  contracts: number;
  fees?: number;          // total round-turn fees for the whole position (USD)
  tickSize?: number;      // override contract spec
  tickValue?: number;     // override contract spec
}

export interface FuturesPnlResult {
  ticks: number;          // signed ticks captured (positive = in your favour)
  points: number;         // signed price points captured
  grossPnl: number;       // before fees
  fees: number;
  netPnl: number;
  pointValue: number;     // USD per 1.00 point per contract
  perContractNet: number;
}

const round2 = (n: number) => Number((Math.round(n * 100) / 100).toFixed(2));

export function resolveTickSpec(symbol: string, tickSize?: number, tickValue?: number) {
  const spec = getContractSpec(symbol);
  const ts = tickSize && tickSize > 0 ? tickSize : spec?.tickSize ?? 0.25;
  const tv = tickValue && tickValue > 0 ? tickValue : spec?.tickValue ?? 12.5;
  return { tickSize: ts, tickValue: tv, pointValue: tv / ts };
}

export function calculateFuturesPnl(input: FuturesPnlInput): FuturesPnlResult {
  const { tickSize, tickValue, pointValue } = resolveTickSpec(input.symbol, input.tickSize, input.tickValue);
  const entry = Number(input.entry) || 0;
  const exit = Number(input.exit) || 0;
  const contracts = Math.max(0, Number(input.contracts) || 0);
  const fees = Math.abs(Number(input.fees) || 0);

  const dir = input.direction === 'SHORT' ? -1 : 1;
  const points = (exit - entry) * dir;
  // guard against floating point noise
  const ticks = Math.round((points / tickSize) * 1e6) / 1e6;
  const grossPnl = ticks * tickValue * contracts;
  const netPnl = grossPnl - fees;

  return {
    ticks: Number(ticks.toFixed(2)),
    points: Number(points.toFixed(6)),
    grossPnl: round2(grossPnl),
    fees: round2(fees),
    netPnl: round2(netPnl),
    pointValue: Number(pointValue.toFixed(4)),
    perContractNet: contracts > 0 ? round2(netPnl / contracts) : 0,
  };
}

/** Dollar risk from entry to stop (gross, before fees) */
export function calculateRiskDollars(symbol: string, direction: FuturesDirection, entry: number, stopLoss: number, contracts: number, tickSize?: number, tickValue?: number): number {
  if (!stopLoss || !entry) return 0;
  const { tickSize: ts, tickValue: tv } = resolveTickSpec(symbol, tickSize, tickValue);
  const dir = direction === 'SHORT' ? -1 : 1;
  const adversePoints = (entry - stopLoss) * dir; // positive when stop is on the correct side
  const ticks = Math.abs(adversePoints) / ts;
  return round2(ticks * tv * Math.max(0, contracts));
}

/** Planned reward from entry to target */
export function calculateRewardDollars(symbol: string, direction: FuturesDirection, entry: number, takeProfit: number, contracts: number, tickSize?: number, tickValue?: number): number {
  if (!takeProfit || !entry) return 0;
  const { tickSize: ts, tickValue: tv } = resolveTickSpec(symbol, tickSize, tickValue);
  const dir = direction === 'SHORT' ? -1 : 1;
  const favPoints = (takeProfit - entry) * dir;
  const ticks = Math.abs(favPoints) / ts;
  return round2(ticks * tv * Math.max(0, contracts));
}

/** Realised R multiple = net P&L / planned risk */
export function calculateRMultiple(netPnl: number, riskDollars: number): number {
  if (!riskDollars || riskDollars <= 0) return 0;
  return Number((netPnl / riskDollars).toFixed(2));
}

export interface FuturesTradeLike {
  pnl: number;
  rMultiple?: number | null;
  date: string;
  contracts?: number;
  ticks?: number | null;
  durationMinutes?: number | null;
}

export interface StreakInfo {
  currentStreak: number;      // positive = wins in a row, negative = losses in a row
  longestWinStreak: number;
  longestLossStreak: number;
}

export function calculateStreaks(tradesChrono: FuturesTradeLike[]): StreakInfo {
  let current = 0;
  let longestWin = 0;
  let longestLoss = 0;
  for (const t of tradesChrono) {
    const pnl = Number(t.pnl) || 0;
    if (pnl > 0) {
      current = current > 0 ? current + 1 : 1;
      longestWin = Math.max(longestWin, current);
    } else if (pnl < 0) {
      current = current < 0 ? current - 1 : -1;
      longestLoss = Math.max(longestLoss, Math.abs(current));
    }
  }
  return { currentStreak: current, longestWinStreak: longestWin, longestLossStreak: longestLoss };
}

export interface FuturesIntelligence {
  totalTrades: number;
  wins: number;
  losses: number;
  breakEven: number;
  winRate: number;
  netPnl: number;
  grossProfit: number;
  grossLoss: number;
  profitFactor: number;
  profitFactorFormatted: string;
  avgWin: number;
  avgLoss: number;
  expectancy: number;
  expectancyR: number;
  avgR: number;
  totalTicks: number;
  avgTicks: number;
  totalContracts: number;
  avgDurationMinutes: number;
  largestWin: number;
  largestLoss: number;
  maxDrawdown: number;
  sharpeLike: number;      // mean / stdev of per-trade P&L (not annualised)
  streaks: StreakInfo;
  consistency: number;     // % of trading days that were green
}

export function calculateFuturesIntelligence(trades: FuturesTradeLike[]): FuturesIntelligence {
  const empty: FuturesIntelligence = {
    totalTrades: 0, wins: 0, losses: 0, breakEven: 0, winRate: 0, netPnl: 0, grossProfit: 0, grossLoss: 0,
    profitFactor: 0, profitFactorFormatted: '0.00', avgWin: 0, avgLoss: 0, expectancy: 0, expectancyR: 0, avgR: 0,
    totalTicks: 0, avgTicks: 0, totalContracts: 0, avgDurationMinutes: 0, largestWin: 0, largestLoss: 0,
    maxDrawdown: 0, sharpeLike: 0, streaks: { currentStreak: 0, longestWinStreak: 0, longestLossStreak: 0 }, consistency: 0,
  };
  if (!trades || trades.length === 0) return empty;

  const chrono = [...trades].sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

  let wins = 0, losses = 0, be = 0, gp = 0, gl = 0, net = 0, lw = 0, ll = 0;
  let rSum = 0, rCount = 0, ticks = 0, tickCount = 0, contracts = 0, durSum = 0, durCount = 0;
  let equity = 0, peak = 0, maxDD = 0;
  const pnls: number[] = [];
  const dayMap = new Map<string, number>();

  for (const t of chrono) {
    const pnl = Number(t.pnl) || 0;
    pnls.push(pnl);
    net += pnl;
    if (pnl > 0.0001) { wins++; gp += pnl; lw = Math.max(lw, pnl); }
    else if (pnl < -0.0001) { losses++; gl += Math.abs(pnl); ll = Math.max(ll, Math.abs(pnl)); }
    else be++;

    if (t.rMultiple !== undefined && t.rMultiple !== null && !isNaN(Number(t.rMultiple))) { rSum += Number(t.rMultiple); rCount++; }
    if (t.ticks !== undefined && t.ticks !== null && !isNaN(Number(t.ticks))) { ticks += Number(t.ticks); tickCount++; }
    contracts += Number(t.contracts) || 0;
    if (t.durationMinutes && t.durationMinutes > 0) { durSum += t.durationMinutes; durCount++; }

    equity += pnl;
    if (equity > peak) peak = equity;
    maxDD = Math.max(maxDD, peak - equity);

    const dayKey = new Date(t.date).toISOString().slice(0, 10);
    dayMap.set(dayKey, (dayMap.get(dayKey) || 0) + pnl);
  }

  const decided = wins + losses;
  const winRate = decided > 0 ? (wins / decided) * 100 : 0;
  const avgWin = wins > 0 ? gp / wins : 0;
  const avgLoss = losses > 0 ? gl / losses : 0;
  const winProb = decided > 0 ? wins / decided : 0;
  const lossProb = decided > 0 ? losses / decided : 0;
  const expectancy = winProb * avgWin - lossProb * avgLoss;
  const expectancyR = avgLoss > 0 ? expectancy / avgLoss : 0;

  let pf = 0; let pfF = '0.00';
  if (gl > 0) { pf = gp / gl; pfF = pf.toFixed(2); }
  else if (gp > 0) { pf = 999; pfF = '∞'; }

  const mean = pnls.reduce((a, b) => a + b, 0) / pnls.length;
  const variance = pnls.reduce((a, b) => a + (b - mean) ** 2, 0) / pnls.length;
  const stdev = Math.sqrt(variance);
  const sharpeLike = stdev > 0 ? mean / stdev : 0;

  const greenDays = Array.from(dayMap.values()).filter(v => v > 0).length;
  const consistency = dayMap.size > 0 ? (greenDays / dayMap.size) * 100 : 0;

  return {
    totalTrades: trades.length,
    wins, losses, breakEven: be,
    winRate: Number(winRate.toFixed(1)),
    netPnl: round2(net),
    grossProfit: round2(gp),
    grossLoss: round2(gl),
    profitFactor: Number(pf.toFixed(2)),
    profitFactorFormatted: pfF,
    avgWin: round2(avgWin),
    avgLoss: round2(avgLoss),
    expectancy: round2(expectancy),
    expectancyR: Number(expectancyR.toFixed(2)),
    avgR: rCount > 0 ? Number((rSum / rCount).toFixed(2)) : 0,
    totalTicks: Number(ticks.toFixed(2)),
    avgTicks: tickCount > 0 ? Number((ticks / tickCount).toFixed(2)) : 0,
    totalContracts: contracts,
    avgDurationMinutes: durCount > 0 ? Math.round(durSum / durCount) : 0,
    largestWin: round2(lw),
    largestLoss: round2(ll),
    maxDrawdown: round2(maxDD),
    sharpeLike: Number(sharpeLike.toFixed(2)),
    streaks: calculateStreaks(chrono),
    consistency: Number(consistency.toFixed(1)),
  };
}

/** Group trades by an arbitrary key and compute intelligence for each bucket */
export function groupIntelligence<T extends FuturesTradeLike>(trades: T[], keyFn: (t: T) => string | undefined | null) {
  const map = new Map<string, T[]>();
  for (const t of trades) {
    const k = keyFn(t) || 'Unspecified';
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(t);
  }
  return Array.from(map.entries())
    .map(([key, list]) => ({ key, ...calculateFuturesIntelligence(list) }))
    .sort((a, b) => b.netPnl - a.netPnl);
}

/** Letter grade for a trading day, combining P&L, plan adherence and mistakes */
export function gradeTradingDay(opts: { pnl: number; trades: number; mistakes: number; planFollowed: boolean | null }): 'A' | 'B' | 'C' | 'D' | 'F' {
  let score = 50;
  if (opts.pnl > 0) score += 20; else if (opts.pnl < 0) score -= 10;
  if (opts.planFollowed === true) score += 20; else if (opts.planFollowed === false) score -= 20;
  score -= Math.min(30, opts.mistakes * 10);
  if (opts.trades > 8) score -= 10; // overtrading
  if (score >= 85) return 'A';
  if (score >= 70) return 'B';
  if (score >= 55) return 'C';
  if (score >= 40) return 'D';
  return 'F';
}
