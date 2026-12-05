/**
 * Core Domain Types & Database Contract
 * TradeX Trading Journal
 */

export interface UserProfile {
  id: string;
  email: string;
  fullName?: string;
  displayName?: string;
  avatarUrl?: string;
  phone?: string;
  location?: string;
  currency?: string;
  riskPerTrade?: string;
  onboardingCompleted?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export type TradingSession = 'Asian' | 'London' | 'NY' | 'Else';
export type ConfidenceLevel = 'High' | 'Medium' | 'Low';
export type SentimentType = 'positive' | 'negative' | 'neutral';

export interface ChecklistItem {
  label: string;
  checked: boolean;
}

export interface Trade {
  id: string;
  userId: string;
  accountId?: string;
  date: string;
  symbol: string;
  action: 'BUY' | 'SELL' | string;
  size: string;
  result: string;
  isPositive: boolean;
  pnl: number;
  createdAt: string;
  entry?: string;
  exit?: string;
  duration?: string;
  session?: TradingSession;
  confidence?: ConfidenceLevel;
  tag?: string;
  commission?: number;
  strategy?: string;
  notes?: string;
  emotions?: string[];
  tags?: string[];
  proof?: string | null;
  rating?: number;
  checklist?: ChecklistItem[];
  tradeType?: string;
  sentiment?: SentimentType;
}

export interface Account {
  id: string;
  userId: string;
  name: string;
  broker?: string;
  type?: 'Demo' | 'Live' | 'Prop';
  balance: number;
  initialCapital: number;
  currency?: string;
  isDefault?: boolean;
  createdAt?: string;
}

export interface Strategy {
  id: string;
  userId: string;
  title: string;
  description?: string;
  rules?: string[];
  winRate?: number;
  tradeCount?: number;
  pnl?: number;
  createdAt?: string;
}

export interface InvestmentHolding {
  id: string;
  userId: string;
  symbol: string;
  assetClass: 'Equities' | 'Crypto' | 'Forex' | 'Commodities';
  shares: number;
  avgBuyPrice: number;
  currentPrice: number;
  term: 'Short-Term' | 'Long-Term';
  notes?: string;
  createdAt?: string;
}

/* ───────────────────────── Futures Journal ───────────────────────── */

export type FuturesDirection = 'LONG' | 'SHORT';

export interface FuturesTrade {
  id: string;
  userId: string;
  accountId?: string | null;
  /** ISO-8601 entry timestamp */
  date: string;
  /** ISO-8601 exit timestamp (optional) */
  exitDate?: string | null;
  symbol: string;              // ES, NQ, MES, CL ...
  contractMonth?: string | null; // e.g. "Z25" or "Dec 2025"
  direction: FuturesDirection;
  contracts: number;
  entry: number;
  exit: number;
  stopLoss?: number | null;
  takeProfit?: number | null;
  tickSize: number;
  tickValue: number;
  ticks: number;               // signed ticks captured
  points: number;              // signed points captured
  grossPnl: number;
  fees: number;
  pnl: number;                 // net
  isPositive: boolean;
  riskDollars?: number | null;
  rMultiple?: number | null;
  mae?: number | null;         // max adverse excursion (ticks)
  mfe?: number | null;         // max favourable excursion (ticks)
  durationMinutes?: number | null;
  session?: string | null;
  timeframe?: string | null;
  setup?: string | null;
  strategy?: string | null;
  marketCondition?: string | null;
  bias?: 'Bullish' | 'Bearish' | 'Neutral' | string | null;
  confidence?: ConfidenceLevel | null;
  tags?: string[] | null;
  mistakes?: string[] | null;
  emotions?: string[] | null;
  rating?: number | null;
  notes?: string | null;
  lessons?: string | null;
  proof?: string | null;
  createdAt: string;
}

export interface FuturesDailyJournal {
  id: string;
  userId: string;
  /** YYYY-MM-DD */
  date: string;
  premarketBias?: 'Bullish' | 'Bearish' | 'Neutral' | string | null;
  keyLevels?: string | null;
  plan?: string | null;
  newsEvents?: string | null;
  review?: string | null;
  lessons?: string | null;
  mood?: string | null;
  energy?: number | null;         // 1-5
  focus?: number | null;          // 1-5
  planFollowed?: boolean | null;
  grade?: string | null;
  createdAt?: string;
  updatedAt?: string;
}
