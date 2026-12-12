/**
 * Link previews for public profiles (/u/<handle>): the text and picture that
 * WhatsApp, X, Discord and the rest show when the link is pasted. Those apps do
 * not run the page's script, so the tags have to be in the HTML they download.
 *
 * Only what the trader already chose to publish is used: the stored snapshot.
 */

export const HANDLE_RE = /^[a-z0-9_]{3,24}$/;

export interface CardData {
  handle: string; name: string; bio: string;
  /** Up to four figures, already formatted */
  stats: { label: string; value: string; tone?: 'up' | 'down' }[];
  /** Running total, oldest first, for the small chart. Empty when the trader hides it. */
  curve: number[];
}

const num = (v: unknown): number | null => (typeof v === 'number' && isFinite(v) ? v : null);
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');
const usd = (v: number) => `${v < 0 ? '-' : '+'}$${Math.abs(v) >= 10000 ? `${(Math.abs(v) / 1000).toFixed(1)}k` : Math.round(Math.abs(v)).toLocaleString('en-US')}`;

/** Reads a stored snapshot into what the card shows. Anything missing or odd is left out. */
export function cardData(handle: string, snapshot: unknown): CardData {
  const s = (snapshot && typeof snapshot === 'object' ? snapshot : {}) as Record<string, any>;
  const st = (s.stats && typeof s.stats === 'object' ? s.stats : {}) as Record<string, unknown>;
  const stats: CardData['stats'] = [];
  const wr = num(st.wr), pf = num(st.pf), trades = num(st.trades), net = num(st.net);
  // Dollar figures appear only when the trader chose to show money
  if (s.money === true && net != null) stats.push({ label: 'Net P&L', value: usd(net), tone: net >= 0 ? 'up' : 'down' });
  if (wr != null) stats.push({ label: 'Win rate', value: `${Math.round(wr)}%` });
  if (pf != null) stats.push({ label: 'Profit factor', value: pf.toFixed(2) });
  if (trades != null) stats.push({ label: 'Trades', value: Math.round(trades).toLocaleString('en-US') });
  const curve = Array.isArray(s.equity) ? s.equity.map((p: any) => num(p?.v)).filter((v: number | null): v is number => v != null) : [];
  return { handle, name: text(s.name, 40) || `@${handle}`, bio: text(s.bio, 160), stats: stats.slice(0, 4), curve: curve.length >= 2 ? curve : [] };
}

/** One sentence for the preview's description line */
export function cardDescription(d: CardData): string {
  const facts = d.stats.filter(x => x.label !== 'Net P&L').map(x => `${x.label.toLowerCase()} ${x.value}`);
  const lead = d.bio || `${d.name}'s trading record on TradeX`;
  return facts.length ? `${lead} · ${facts.join(' · ')}` : lead;
}

const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

/** The tags for one profile. `origin` is the site address, no trailing slash. `version` changes when the profile does, so apps fetch the new picture. */
export function metaTags(d: CardData, origin: string, version = ''): string {
  const title = `${d.name} (@${d.handle}) · TradeX`;
  const desc = cardDescription(d);
  const url = `${origin}/u/${d.handle}`;
  const image = `${origin}/api/og?handle=${d.handle}${version ? `&v=${encodeURIComponent(version)}` : ''}`;
  const tags: [string, string, string][] = [
    ['name', 'description', desc],
    ['property', 'og:type', 'profile'], ['property', 'og:site_name', 'TradeX'], ['property', 'og:title', title], ['property', 'og:description', desc],
    ['property', 'og:url', url], ['property', 'og:image', image], ['property', 'og:image:width', '1200'], ['property', 'og:image:height', '630'],
    ['name', 'twitter:card', 'summary_large_image'], ['name', 'twitter:title', title], ['name', 'twitter:description', desc], ['name', 'twitter:image', image],
  ];
  return [`<title>${esc(title)}</title>`, `<link rel="canonical" href="${esc(url)}" />`, ...tags.map(([k, n, v]) => `<meta ${k}="${n}" content="${esc(v)}" />`)].join('\n    ');
}

/** Puts the tags into the app's HTML, replacing its own title and description */
export function injectMeta(html: string, tags: string): string {
  const cleaned = html
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name=["']description["'][^>]*>/i, '')
    .replace(/<meta\s+(?:property|name)=["'](?:og|twitter):[^"']+["'][^>]*>/gi, '');
  return /<\/head>/i.test(cleaned) ? cleaned.replace(/<\/head>/i, `    ${tags}\n  </head>`) : `${tags}\n${cleaned}`;
}

/* ----------------------------------------------------------------- picture */

type Node = { type: string; props: Record<string, any> };
const h = (type: string, style: Record<string, any>, ...children: (Node | string | null | false)[]): Node => {
  const kids = children.filter(Boolean) as (Node | string)[];
  return { type, props: { style, children: kids.length === 1 ? kids[0] : kids } };
};

/** The 1200 x 630 card as an element tree for the image renderer */
export function cardElement(d: CardData): Node {
  const VIOLET = '#6d54f5', UP = '#34e2a0', DOWN = '#ff7a70';
  const W = 1200, H = 630;
  let chart: Node | null = null;
  if (d.curve.length) {
    const lo = Math.min(0, ...d.curve), hi = Math.max(0, ...d.curve), span = hi - lo || 1;
    const cw = W, ch = 250;
    const pts = d.curve.map((v, i) => [Math.round((i / (d.curve.length - 1)) * cw * 10) / 10, Math.round((14 + (1 - (v - lo) / span) * (ch - 28)) * 10) / 10]);
    const line = pts.map((p, i) => `${i ? 'L' : 'M'}${p[0]},${p[1]}`).join(' ');
    const col = d.curve[d.curve.length - 1] >= 0 ? UP : DOWN;
    chart = {
      type: 'svg', props: {
        width: cw, height: ch, viewBox: `0 0 ${cw} ${ch}`, style: { position: 'absolute', left: 0, bottom: 0 },
        children: [
          { type: 'path', props: { d: `${line} L${cw},${ch} L0,${ch} Z`, fill: col, opacity: 0.13 } },
          { type: 'path', props: { d: line, fill: 'none', stroke: col, strokeWidth: 4, strokeLinejoin: 'round', strokeLinecap: 'round' } },
        ],
      },
    };
  }
  const logo: Node = {
    type: 'svg', props: {
      width: 64, height: 64, viewBox: '0 0 48 48',
      children: [
        { type: 'rect', props: { width: 48, height: 48, rx: 13, fill: VIOLET } },
        { type: 'path', props: { d: 'M14.5 14.5 20.5 20.5M27.5 27.5 33.5 33.5', stroke: 'rgba(255,255,255,.55)', strokeWidth: 5.2, strokeLinecap: 'round' } },
        { type: 'path', props: { d: 'M14.5 33.5 32.5 15.5', stroke: '#fff', strokeWidth: 5.2, strokeLinecap: 'round' } },
        { type: 'path', props: { d: 'M22 14.5H33.5V26', stroke: '#fff', strokeWidth: 5.2, strokeLinecap: 'round', strokeLinejoin: 'round', fill: 'none' } },
      ],
    },
  };
  return h('div', { width: W, height: H, display: 'flex', flexDirection: 'column', position: 'relative', background: '#0e0e11', color: '#f5f5f6', fontFamily: 'Geist, sans-serif', padding: '56px 64px' },
    h('div', { position: 'absolute', left: 0, top: 0, width: W, height: H, display: 'flex', background: 'radial-gradient(900px 500px at 15% -10%, rgba(109,84,245,.34), rgba(14,14,17,0))' }),
    chart,
    h('div', { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
      h('div', { display: 'flex', alignItems: 'center' }, logo, h('div', { display: 'flex', fontSize: 34, fontWeight: 600, marginLeft: 18 }, 'TradeX')),
      h('div', { display: 'flex', fontSize: 22, color: '#a3a3ad', border: '1px solid rgba(255,255,255,.16)', borderRadius: 999, padding: '8px 20px' }, 'Public profile'),
    ),
    h('div', { display: 'flex', flexDirection: 'column', marginTop: 54 },
      h('div', { display: 'flex', fontSize: 76, fontWeight: 600, letterSpacing: -2, lineHeight: 1.05 }, d.name.length > 22 ? `${d.name.slice(0, 21)}…` : d.name),
      h('div', { display: 'flex', fontSize: 30, color: '#a3a3ad', marginTop: 10 }, `@${d.handle}`),
    ),
    d.stats.length > 0 && h('div', { display: 'flex', marginTop: 46 },
      ...d.stats.map((s, i) => h('div', { display: 'flex', flexDirection: 'column', marginRight: 22, padding: '18px 26px', minWidth: 210, borderRadius: 20, background: 'rgba(23,23,27,.86)', border: '1px solid rgba(255,255,255,.12)' },
        h('div', { display: 'flex', fontSize: 19, letterSpacing: 2, color: '#8b8b96' }, s.label.toUpperCase()),
        h('div', { display: 'flex', fontSize: 46, fontWeight: 600, marginTop: 6, color: s.tone === 'up' ? UP : s.tone === 'down' ? DOWN : '#f5f5f6' }, s.value),
      )),
    ),
  );
}
