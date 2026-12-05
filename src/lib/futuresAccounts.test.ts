import { describe, it, expect } from 'vitest';
import { accountRisk, type FuturesAccount } from './futuresAccounts';

const acc: FuturesAccount = { id: 'a', name: '50K', kind: 'prop', size: 50000, dailyLossLimit: 1250, maxDrawdown: 2000, drawdownMode: 'trailing' };
const t = (date: string, pnl: number, accountId = 'a') => ({ accountId, date: `${date}T15:00:00`, pnl });
const day = new Date('2026-12-04T18:00:00');

describe('accountRisk', () => {
  it('starts with the full allowance', () => {
    const r = accountRisk(acc, [], day);
    expect(r).toMatchObject({ balance: 50000, floor: 48000, room: 2000, dailyLeft: 1250, status: 'ok' });
  });
  it('trails the floor behind the best end-of-day balance, not intraday', () => {
    const r = accountRisk(acc, [t('2026-12-02', 800), t('2026-12-03', -300), t('2026-12-04', 600)], day);
    expect(r.peak).toBe(50800); expect(r.floor).toBe(48800); expect(r.balance).toBe(51100); expect(r.room).toBe(2300);
  });
  it('stops trailing once the floor reaches the starting balance', () => {
    const r = accountRisk(acc, [t('2026-12-02', 3500), t('2026-12-04', -100)], day);
    expect(r.floor).toBe(50000); expect(r.room).toBe(3400);
  });
  it('keeps a static floor fixed', () => {
    const r = accountRisk({ ...acc, drawdownMode: 'static' }, [t('2026-12-02', 3500)], day);
    expect(r.floor).toBe(48000);
  });
  it('flags the daily limit, a near miss and a breach', () => {
    expect(accountRisk(acc, [t('2026-12-04', -1300)], day).status).toBe('daily');
    expect(accountRisk(acc, [t('2026-12-04', -1000)], day).status).toBe('warn');
    expect(accountRisk(acc, [t('2026-12-02', -1100), t('2026-12-03', -950)], day).status).toBe('breached');
  });
  it('ignores other accounts and later days', () => {
    const r = accountRisk(acc, [t('2026-12-04', -500, 'b'), t('2026-12-05', -900)], day);
    expect(r.balance).toBe(50000); expect(r.dailyUsed).toBe(0);
  });
});
