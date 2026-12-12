import { describe, it, expect } from 'vitest';
import { cardData, cardDescription, injectMeta, metaTags } from '../../api/lib/profileCard';

const snap = { v: 1, name: 'Dev <b>', bio: 'Gold and indices.', money: false, stats: { trades: 170, wr: 46.2, pf: 1.97, net: 1691 }, equity: [{ d: 'a', v: 0 }, { d: 'b', v: 120 }, { d: 'c', v: 90 }] };

describe('profile link preview', () => {
  it('shows dollars only when the trader does', () => {
    expect(cardData('dev', snap).stats.map(s => s.label)).toEqual(['Win rate', 'Profit factor', 'Trades']);
    const open = cardData('dev', { ...snap, money: true });
    expect(open.stats[0]).toEqual({ label: 'Net P&L', value: '+$1,691', tone: 'up' });
    expect(cardData('dev', snap).curve).toEqual([0, 120, 90]);
  });
  it('copes with an empty or odd snapshot', () => {
    expect(cardData('dev', null)).toEqual({ handle: 'dev', name: '@dev', bio: '', stats: [], curve: [] });
    expect(cardData('dev', { name: 5, stats: 'x', equity: [{ v: 'a' }] }).name).toBe('@dev');
  });
  it('writes escaped tags with the picture address', () => {
    const d = cardData('dev', snap);
    expect(cardDescription(d)).toBe('Gold and indices. · win rate 46% · profit factor 1.97 · trades 170');
    const tags = metaTags(d, 'https://example.test', '20261212');
    expect(tags).toContain('<title>Dev &lt;b&gt; (@dev) · TradeX</title>');
    expect(tags).toContain('<meta property="og:image" content="https://example.test/api/og?handle=dev&amp;v=20261212" />');
    expect(tags).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(tags).not.toContain('<b>');
  });
  it('replaces the page title and description', () => {
    const html = '<html><head><title>TradeX - Trading Journal Platform</title><meta name="description" content="old" /><meta property="og:title" content="old" /></head><body></body></html>';
    const out = injectMeta(html, metaTags(cardData('dev', snap), 'https://example.test'));
    expect(out.match(/<title>/g)!.length).toBe(1);
    expect(out).not.toContain('content="old"');
    expect(out).toContain('og:image');
    expect(out.indexOf('og:image')).toBeLessThan(out.indexOf('</head>'));
  });
});
