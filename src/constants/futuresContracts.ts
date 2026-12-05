/**
 * Futures Contract Specifications
 * Tick size / tick value for the most commonly traded CME, CBOT, NYMEX & COMEX contracts.
 * pointValue = tickValue / tickSize  (USD per 1.00 move per contract)
 */

export type FuturesExchange = 'CME' | 'CBOT' | 'NYMEX' | 'COMEX' | 'ICE' | 'EUREX' | 'OTHER';
export type FuturesCategory = 'Index' | 'Energy' | 'Metals' | 'Currency' | 'Rates' | 'Agriculture' | 'Crypto' | 'Other';

export interface FuturesContractSpec {
  symbol: string;
  name: string;
  exchange: FuturesExchange;
  category: FuturesCategory;
  tickSize: number;
  tickValue: number;
  /** Typical round-turn commission + fees per contract (editable in the modal) */
  defaultFees: number;
  /** Micro contracts (1/10 of the standard) */
  micro?: boolean;
  /** Regular trading hours in ET (for display only) */
  rth?: string;
}

export const FUTURES_CONTRACTS: FuturesContractSpec[] = [
  // ── Equity Index ──
  { symbol: 'ES',  name: 'E-mini S&P 500',        exchange: 'CME',   category: 'Index',    tickSize: 0.25,   tickValue: 12.50, defaultFees: 4.20, rth: '09:30–16:00 ET' },
  { symbol: 'MES', name: 'Micro E-mini S&P 500',  exchange: 'CME',   category: 'Index',    tickSize: 0.25,   tickValue: 1.25,  defaultFees: 1.20, micro: true, rth: '09:30–16:00 ET' },
  { symbol: 'NQ',  name: 'E-mini Nasdaq-100',     exchange: 'CME',   category: 'Index',    tickSize: 0.25,   tickValue: 5.00,  defaultFees: 4.20, rth: '09:30–16:00 ET' },
  { symbol: 'MNQ', name: 'Micro E-mini Nasdaq',   exchange: 'CME',   category: 'Index',    tickSize: 0.25,   tickValue: 0.50,  defaultFees: 1.20, micro: true, rth: '09:30–16:00 ET' },
  { symbol: 'YM',  name: 'E-mini Dow',            exchange: 'CBOT',  category: 'Index',    tickSize: 1.00,   tickValue: 5.00,  defaultFees: 4.20, rth: '09:30–16:00 ET' },
  { symbol: 'MYM', name: 'Micro E-mini Dow',      exchange: 'CBOT',  category: 'Index',    tickSize: 1.00,   tickValue: 0.50,  defaultFees: 1.20, micro: true, rth: '09:30–16:00 ET' },
  { symbol: 'RTY', name: 'E-mini Russell 2000',   exchange: 'CME',   category: 'Index',    tickSize: 0.10,   tickValue: 5.00,  defaultFees: 4.20, rth: '09:30–16:00 ET' },
  { symbol: 'M2K', name: 'Micro E-mini Russell',  exchange: 'CME',   category: 'Index',    tickSize: 0.10,   tickValue: 0.50,  defaultFees: 1.20, micro: true, rth: '09:30–16:00 ET' },
  { symbol: 'FDAX',name: 'DAX Futures',           exchange: 'EUREX', category: 'Index',    tickSize: 1.00,   tickValue: 25.00, defaultFees: 4.00, rth: '03:00–11:30 ET' },
  { symbol: 'FDXM',name: 'Mini-DAX Futures',      exchange: 'EUREX', category: 'Index',    tickSize: 1.00,   tickValue: 5.00,  defaultFees: 2.00, micro: true, rth: '03:00–11:30 ET' },
  // ── Energy ──
  { symbol: 'CL',  name: 'Crude Oil WTI',         exchange: 'NYMEX', category: 'Energy',   tickSize: 0.01,   tickValue: 10.00, defaultFees: 4.40, rth: '09:00–14:30 ET' },
  { symbol: 'MCL', name: 'Micro Crude Oil',       exchange: 'NYMEX', category: 'Energy',   tickSize: 0.01,   tickValue: 1.00,  defaultFees: 1.40, micro: true, rth: '09:00–14:30 ET' },
  { symbol: 'NG',  name: 'Natural Gas',           exchange: 'NYMEX', category: 'Energy',   tickSize: 0.001,  tickValue: 10.00, defaultFees: 4.40, rth: '09:00–14:30 ET' },
  { symbol: 'RB',  name: 'RBOB Gasoline',         exchange: 'NYMEX', category: 'Energy',   tickSize: 0.0001, tickValue: 4.20,  defaultFees: 4.40, rth: '09:00–14:30 ET' },
  // ── Metals ──
  { symbol: 'GC',  name: 'Gold',                  exchange: 'COMEX', category: 'Metals',   tickSize: 0.10,   tickValue: 10.00, defaultFees: 4.40, rth: '08:20–13:30 ET' },
  { symbol: 'MGC', name: 'Micro Gold',            exchange: 'COMEX', category: 'Metals',   tickSize: 0.10,   tickValue: 1.00,  defaultFees: 1.40, micro: true, rth: '08:20–13:30 ET' },
  { symbol: 'SI',  name: 'Silver',                exchange: 'COMEX', category: 'Metals',   tickSize: 0.005,  tickValue: 25.00, defaultFees: 4.40, rth: '08:25–13:25 ET' },
  { symbol: 'SIL', name: 'Micro Silver',          exchange: 'COMEX', category: 'Metals',   tickSize: 0.005,  tickValue: 5.00,  defaultFees: 1.40, micro: true, rth: '08:25–13:25 ET' },
  { symbol: 'HG',  name: 'Copper',                exchange: 'COMEX', category: 'Metals',   tickSize: 0.0005, tickValue: 12.50, defaultFees: 4.40, rth: '08:10–13:00 ET' },
  { symbol: 'PL',  name: 'Platinum',              exchange: 'NYMEX', category: 'Metals',   tickSize: 0.10,   tickValue: 5.00,  defaultFees: 4.40, rth: '08:20–13:05 ET' },
  // ── Currency ──
  { symbol: '6E',  name: 'Euro FX',               exchange: 'CME',   category: 'Currency', tickSize: 0.00005, tickValue: 6.25, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: 'M6E', name: 'Micro Euro FX',         exchange: 'CME',   category: 'Currency', tickSize: 0.0001,  tickValue: 1.25, defaultFees: 1.20, micro: true, rth: '08:20–15:00 ET' },
  { symbol: '6B',  name: 'British Pound',         exchange: 'CME',   category: 'Currency', tickSize: 0.0001,  tickValue: 6.25, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: '6J',  name: 'Japanese Yen',          exchange: 'CME',   category: 'Currency', tickSize: 0.0000005, tickValue: 6.25, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: '6A',  name: 'Australian Dollar',     exchange: 'CME',   category: 'Currency', tickSize: 0.00005, tickValue: 5.00, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: '6C',  name: 'Canadian Dollar',       exchange: 'CME',   category: 'Currency', tickSize: 0.00005, tickValue: 5.00, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: 'DX',  name: 'US Dollar Index',       exchange: 'ICE',   category: 'Currency', tickSize: 0.005,   tickValue: 5.00, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  // ── Rates ──
  { symbol: 'ZB',  name: '30-Year T-Bond',        exchange: 'CBOT',  category: 'Rates',    tickSize: 0.03125, tickValue: 31.25, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: 'ZN',  name: '10-Year T-Note',        exchange: 'CBOT',  category: 'Rates',    tickSize: 0.015625, tickValue: 15.625, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  { symbol: 'ZF',  name: '5-Year T-Note',         exchange: 'CBOT',  category: 'Rates',    tickSize: 0.0078125, tickValue: 7.8125, defaultFees: 4.20, rth: '08:20–15:00 ET' },
  // ── Agriculture ──
  { symbol: 'ZC',  name: 'Corn',                  exchange: 'CBOT',  category: 'Agriculture', tickSize: 0.25, tickValue: 12.50, defaultFees: 4.40, rth: '09:30–14:20 ET' },
  { symbol: 'ZS',  name: 'Soybeans',              exchange: 'CBOT',  category: 'Agriculture', tickSize: 0.25, tickValue: 12.50, defaultFees: 4.40, rth: '09:30–14:20 ET' },
  { symbol: 'ZW',  name: 'Wheat',                 exchange: 'CBOT',  category: 'Agriculture', tickSize: 0.25, tickValue: 12.50, defaultFees: 4.40, rth: '09:30–14:20 ET' },
  // ── Crypto ──
  { symbol: 'BTC', name: 'Bitcoin Futures',       exchange: 'CME',   category: 'Crypto',   tickSize: 5.00,   tickValue: 25.00, defaultFees: 10.00, rth: '24h' },
  { symbol: 'MBT', name: 'Micro Bitcoin',         exchange: 'CME',   category: 'Crypto',   tickSize: 5.00,   tickValue: 0.50,  defaultFees: 2.50, micro: true, rth: '24h' },
  { symbol: 'ETH', name: 'Ether Futures',         exchange: 'CME',   category: 'Crypto',   tickSize: 0.50,   tickValue: 25.00, defaultFees: 10.00, rth: '24h' },
  { symbol: 'MET', name: 'Micro Ether',           exchange: 'CME',   category: 'Crypto',   tickSize: 0.50,   tickValue: 0.05,  defaultFees: 2.00, micro: true, rth: '24h' },
];

export const FUTURES_CONTRACT_MAP: Record<string, FuturesContractSpec> = Object.fromEntries(
  FUTURES_CONTRACTS.map(c => [c.symbol, c])
);

export function getContractSpec(symbol: string): FuturesContractSpec | undefined {
  return FUTURES_CONTRACT_MAP[(symbol || '').toUpperCase().trim()];
}

export const FUTURES_CATEGORIES: FuturesCategory[] = ['Index', 'Energy', 'Metals', 'Currency', 'Rates', 'Agriculture', 'Crypto'];

/** Contract month codes */
export const CONTRACT_MONTH_CODES: Record<string, string> = {
  F: 'Jan', G: 'Feb', H: 'Mar', J: 'Apr', K: 'May', M: 'Jun',
  N: 'Jul', Q: 'Aug', U: 'Sep', V: 'Oct', X: 'Nov', Z: 'Dec',
};

export const FUTURES_SESSIONS = ['Asia', 'London', 'NY Open', 'NY AM', 'Lunch', 'NY PM', 'Close', 'Globex'] as const;
export type FuturesSession = typeof FUTURES_SESSIONS[number];

export const FUTURES_TIMEFRAMES = ['1m', '2m', '3m', '5m', '15m', '30m', '1H', '4H', 'Daily'] as const;

export const FUTURES_SETUPS = [
  'Opening Range Breakout', 'Order Block', 'Fair Value Gap', 'Liquidity Sweep', 'VWAP Reclaim',
  'Trend Pullback', 'Range Fade', 'Breakout Retest', 'Mean Reversion', 'Momentum Continuation',
  'Gap Fill', 'Reversal', 'News Play', 'Scalp', 'Other'
] as const;

export const MARKET_CONDITIONS = ['Trending Up', 'Trending Down', 'Ranging', 'Volatile / Choppy', 'Low Volume'] as const;
export type MarketCondition = typeof MARKET_CONDITIONS[number];

export const TRADE_MISTAKES = [
  'FOMO Entry', 'Chased Price', 'Moved Stop Loss', 'Early Exit', 'Late Exit', 'Oversized',
  'Revenge Trade', 'No Stop Loss', 'Against Trend', 'Traded News', 'Overtrading', 'Broke Plan'
] as const;

export const EMOTION_OPTIONS = ['😎', '🧘', '🎯', '😤', '😰', '😡', '🤑', '😴', '🤔', '😬'] as const;

/** Determine futures trading session from a Date (uses New York local time) */
export function detectFuturesSession(date: Date): FuturesSession {
  let hour: number;
  let minute: number;
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/New_York', hour: 'numeric', minute: 'numeric', hour12: false,
    }).formatToParts(date);
    hour = parseInt(parts.find(p => p.type === 'hour')?.value || '0', 10) % 24;
    minute = parseInt(parts.find(p => p.type === 'minute')?.value || '0', 10);
  } catch {
    hour = date.getHours();
    minute = date.getMinutes();
  }
  const t = hour * 60 + minute;
  if (t >= 18 * 60 || t < 3 * 60) return 'Asia';
  if (t < 9 * 60 + 30) return 'London';
  if (t < 10 * 60 + 30) return 'NY Open';
  if (t < 12 * 60) return 'NY AM';
  if (t < 13 * 60 + 30) return 'Lunch';
  if (t < 15 * 60 + 30) return 'NY PM';
  if (t < 17 * 60) return 'Close';
  return 'Globex';
}
