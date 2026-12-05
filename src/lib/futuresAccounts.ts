import { format } from 'date-fns';

export type AccountKind = 'prop' | 'personal';
export type DrawdownMode = 'trailing' | 'static';

export interface FuturesAccount {
  id: string;
  userId?: string;
  name: string;
  firm?: string | null;
  kind: AccountKind;
  /** Starting balance */
  size: number;
  /** Most the account may lose in one day, in dollars */
  dailyLossLimit?: number | null;
  /** Max drawdown allowance, in dollars */
  maxDrawdown?: number | null;
  /** trailing: the floor follows the best end-of-day balance up to the starting balance. static: fixed below the start. */
  drawdownMode: DrawdownMode;
  createdAt?: string;
}

export type RiskStatus = 'ok' | 'warn' | 'daily' | 'breached';

export interface AccountRisk {
  balance: number;
  totalPnl: number;
  dayPnl: number;
  /** Loss taken on the day, as a positive number */
  dailyUsed: number;
  dailyLeft: number | null;
  /** Best end-of-day balance before this day (never below the start) */
  peak: number;
  /** Balance at which the account is lost */
  floor: number | null;
  /** Distance from the balance to the floor */
  room: number | null;
  status: RiskStatus;
}

type T = { accountId?: string | null; date: string; pnl: number };
const dk = (d: Date | string) => format(typeof d === 'string' ? new Date(d) : d, 'yyyy-MM-dd');

/** Where an account stands against its rules at the end of `day` (trades after that day are ignored). */
export function accountRisk(acc: FuturesAccount, trades: T[], day: Date = new Date()): AccountRisk {
  const key = dk(day);
  const byDay = new Map<string, number>();
  for (const t of trades) {
    if (t.accountId !== acc.id) continue;
    const k = dk(t.date);
    if (k > key) continue;
    byDay.set(k, (byDay.get(k) || 0) + (Number(t.pnl) || 0));
  }
  let bal = acc.size, peak = acc.size;
  for (const k of [...byDay.keys()].sort()) {
    if (k === key) break;
    bal += byDay.get(k)!;
    if (bal > peak) peak = bal;
  }
  const dayPnl = byDay.get(key) || 0;
  const balance = bal + dayPnl;
  const dailyUsed = Math.max(0, -dayPnl);
  const limit = acc.dailyLossLimit && acc.dailyLossLimit > 0 ? acc.dailyLossLimit : null;
  const dd = acc.maxDrawdown && acc.maxDrawdown > 0 ? acc.maxDrawdown : null;
  const dailyLeft = limit != null ? limit - dailyUsed : null;
  const floor = dd == null ? null : acc.drawdownMode === 'static' ? acc.size - dd : Math.min(peak - dd, acc.size);
  const room = floor != null ? balance - floor : null;
  const r2 = (n: number) => Math.round(n * 100) / 100;
  let status: RiskStatus = 'ok';
  if (room != null && room <= 0) status = 'breached';
  else if (dailyLeft != null && dailyLeft <= 0) status = 'daily';
  else if ((room != null && dd != null && room / dd <= 0.25) || (dailyLeft != null && limit != null && dailyLeft / limit <= 0.25)) status = 'warn';
  return {
    balance: r2(balance), totalPnl: r2(balance - acc.size), dayPnl: r2(dayPnl), dailyUsed: r2(dailyUsed),
    dailyLeft: dailyLeft != null ? r2(dailyLeft) : null, peak: r2(peak), floor: floor != null ? r2(floor) : null, room: room != null ? r2(room) : null, status,
  };
}

export const hasLimits = (a: FuturesAccount) => Boolean((a.dailyLossLimit && a.dailyLossLimit > 0) || (a.maxDrawdown && a.maxDrawdown > 0));
