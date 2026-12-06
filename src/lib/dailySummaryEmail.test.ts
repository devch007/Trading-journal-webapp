import { describe, expect, it } from 'vitest';
import { dayInZone, dayStats, renderEmail, type DayTrade, type Market } from '../../api/lib/dailySummary';

const trades: DayTrade[] = [
  { symbol: 'NQ', side: 'Long', pnl: 400, src: 'Futures' },
  { symbol: 'ES', side: 'Short', pnl: -150, src: 'Futures', mistakes: ['Moved stop'] },
  { symbol: 'XAUUSD', side: 'Buy', pnl: 50, src: 'CFD' },
];
const market: Market = {
  tickers: [{ name: 'Gold', price: '$2,700', pct: 1.2 }, { name: 'Bitcoin', price: '$80,000', pct: -0.8 }],
  headlines: [{ tag: 'Forex', title: 'Dollar <b>slips</b> & gold gains', link: 'https://example.com/x' }, { tag: 'Crypto', title: 'No link here', link: '' }],
  moved: ['Gold rose 1.2%.'],
};

describe('daily summary', () => {
  it('adds up the day', () => {
    const s = dayStats(trades);
    expect(s).toMatchObject({ n: 3, net: 300, wins: 2, losses: 1, winRate: 67, mistakes: 1 });
    expect(s.best?.symbol).toBe('NQ');
    expect(s.worst?.symbol).toBe('ES');
  });

  it('has no best or worst trade on an empty day', () => {
    expect(dayStats([])).toMatchObject({ n: 0, net: 0, winRate: 0, best: null, worst: null });
  });

  it('puts a late-evening UTC time on the next day in India', () => {
    expect(dayInZone(new Date('2026-12-06T20:00:00Z'), 'Asia/Kolkata')).toBe('2026-12-07');
    expect(dayInZone(new Date('2026-12-06T20:00:00Z'), 'America/New_York')).toBe('2026-12-06');
  });

  it('renders the result, the market and escaped headlines', () => {
    const mail = renderEmail({ name: 'x', email: 'a@b.co', day: '2026-12-06', stats: dayStats(trades), note: 'Stop after <two> losses.', market });
    expect(mail.subject).toBe('+$300 today · 3 trades · market wrap');
    expect(mail.html).toContain('+$300.00');
    expect(mail.html).toContain('What moved the market');
    expect(mail.html).toContain('Dollar &lt;b&gt;slips&lt;/b&gt; &amp; gold gains');
    expect(mail.html).not.toContain('<b>slips</b>');
    expect(mail.html).toContain('Stop after &lt;two&gt; losses.');
    expect(mail.html).toContain('href="https://example.com/x"');
    expect(mail.text).toContain('Gold: $2,700 (+1.20%)');
  });

  it('still sends a market wrap when there were no trades', () => {
    const mail = renderEmail({ name: 'x', email: 'a@b.co', day: '2026-12-06', stats: dayStats([]), note: 'n', market, isTest: true });
    expect(mail.subject).toBe('[Test] No trades today · market wrap');
    expect(mail.html).toContain('No trades today');
    expect(mail.html).not.toContain('Best trade');
  });
});
