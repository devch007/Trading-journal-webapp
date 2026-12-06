import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { askCoach, claudeConfigured } from './claude.js';

/**
 * The daily summary email: one pipeline for the scheduled send and for the test button.
 * Day's trades (CFD and futures) → a short coach note → what moved the market → a dark email.
 */

const APP_URL = (process.env.VITE_APP_URL || process.env.APP_URL || 'https://tradexjournal.vercel.app').replace(/\/+$/, '');
const FROM = process.env.RESEND_FROM_EMAIL || 'TradeX <journal@mail.dctechnologies.in>';

export const supabaseUrl = () => process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '';
export const anonKey = () => process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || '';
export const serviceKey = () => process.env.SUPABASE_SERVICE_ROLE_KEY || '';

/** Full-access client for the scheduled job. Null when the service role key is not set. */
export function adminClient(): SupabaseClient | null {
  if (!supabaseUrl() || !serviceKey()) return null;
  return createClient(supabaseUrl(), serviceKey(), { auth: { autoRefreshToken: false, persistSession: false } });
}

/** A client that acts as the signed-in user, so row security applies. */
export function userClient(token: string): SupabaseClient {
  return createClient(supabaseUrl(), anonKey() || serviceKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
}

/* ───────────────────────── the day's trades ───────────────────────── */

export interface DayTrade { symbol: string; side: string; pnl: number; src: 'CFD' | 'Futures'; setup?: string; mistakes?: string[] }

export function dayInZone(d: Date, tz: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
  } catch {
    return d.toISOString().slice(0, 10);
  }
}

/** The calendar day a trade belongs to, from any of the date formats the journal has stored over time */
function tradeDay(raw: unknown, tz: string, today: string): string {
  const s = String(raw ?? '');
  if (!s) return '';
  if (/today/i.test(s)) return today;
  const m = s.match(/^(\d{4})[./-](\d{2})[./-](\d{2})(?![T\d])/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  const parsed = new Date(s);
  return isNaN(parsed.getTime()) ? s.slice(0, 10) : dayInZone(parsed, tz);
}

export async function loadDayTrades(db: SupabaseClient, userId: string, day: string, tz: string): Promise<DayTrade[]> {
  const out: DayTrade[] = [];

  // CFD trades. Screenshots are stored in a "proof" column, so name the columns instead of pulling everything.
  try {
    const probe = await db.from('trades').select('*').limit(1);
    const cols = probe.data?.[0] ? Object.keys(probe.data[0]).filter(c => c !== 'proof') : [];
    if (cols.length) {
      const owner = cols.includes('userId') ? 'userId' : 'user_id';
      // newest first and only the latest few hundred: today's trades are among them, and a long history is not read for one email
      const made = cols.includes('createdAt') ? 'createdAt' : cols.includes('created_at') ? 'created_at' : '';
      const q = db.from('trades').select(cols.join(',')).eq(owner, userId);
      const { data } = await (made ? q.order(made, { ascending: false }) : q).limit(500);
      for (const t of (data as any[]) || []) {
        if (tradeDay(t.close_date || t.open_date || t.date || t.createdAt || t.created_at, tz, day) !== day) continue;
        out.push({
          symbol: String(t.symbol || '—'), side: /sell|short/i.test(String(t.action || t.type || '')) ? 'Sell' : 'Buy',
          pnl: Number(t.net_pnl ?? t.pnl ?? 0) || 0, src: 'CFD',
          setup: t.strategy || t.setup || (Array.isArray(t.tags) ? t.tags[0] : undefined) || undefined,
        });
      }
    }
  } catch (e) { console.warn('[DailySummary] CFD trades could not be read:', e); }

  // Futures trades: timestamps, so a two-day window is enough
  try {
    const from = new Date(`${day}T00:00:00Z`).getTime() - 36 * 3600_000, to = new Date(`${day}T00:00:00Z`).getTime() + 60 * 3600_000;
    const { data } = await db.from('futures_trades').select('symbol,direction,pnl,date,setup,mistakes')
      .eq('userId', userId).gte('date', new Date(from).toISOString()).lte('date', new Date(to).toISOString());
    for (const t of (data as any[]) || []) {
      if (dayInZone(new Date(t.date), tz) !== day) continue;
      out.push({ symbol: String(t.symbol || '—'), side: t.direction === 'SHORT' ? 'Short' : 'Long', pnl: Number(t.pnl) || 0, src: 'Futures', setup: t.setup || undefined, mistakes: Array.isArray(t.mistakes) ? t.mistakes : undefined });
    }
  } catch (e) { console.warn('[DailySummary] Futures trades could not be read:', e); }

  return out;
}

export interface DayStats { n: number; net: number; wins: number; losses: number; winRate: number; best: DayTrade | null; worst: DayTrade | null; mistakes: number }

export function dayStats(trades: DayTrade[]): DayStats {
  const wins = trades.filter(t => t.pnl > 0).length, losses = trades.filter(t => t.pnl < 0).length;
  const sorted = [...trades].sort((a, b) => b.pnl - a.pnl);
  return {
    n: trades.length, net: trades.reduce((a, t) => a + t.pnl, 0), wins, losses,
    winRate: trades.length ? Math.round((wins / trades.length) * 100) : 0,
    best: sorted[0] && sorted[0].pnl > 0 ? sorted[0] : null,
    worst: sorted.length && sorted[sorted.length - 1].pnl < 0 ? sorted[sorted.length - 1] : null,
    mistakes: trades.reduce((a, t) => a + (t.mistakes?.length || 0), 0),
  };
}

/* ───────────────────────── the market ───────────────────────── */

export interface Ticker { name: string; price: string; pct: number }
export interface Headline { tag: string; title: string; link: string }
export interface Market { tickers: Ticker[]; headlines: Headline[]; moved: string[] }

const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' };
const get = (url: string, headers: Record<string, string> = UA) => fetch(url, { headers, signal: AbortSignal.timeout(7000) });

const YAHOO: [string, string, string][] = [
  ['^GSPC', 'S&P 500', ''], ['^IXIC', 'Nasdaq', ''], ['^NSEI', 'Nifty 50', ''], ['GC=F', 'Gold', '$'],
  ['CL=F', 'Crude oil', '$'], ['DX-Y.NYB', 'Dollar index', ''], ['BTC-USD', 'Bitcoin', '$'], ['ETH-USD', 'Ethereum', '$'],
];

async function loadTickers(): Promise<Ticker[]> {
  const got = await Promise.all(YAHOO.map(async ([sym, name, unit]): Promise<Ticker | null> => {
    try {
      const res = await get(`https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?interval=1d&range=1d`);
      if (!res.ok) return null;
      const meta = (await res.json())?.chart?.result?.[0]?.meta;
      const price = Number(meta?.regularMarketPrice), prev = Number(meta?.chartPreviousClose ?? meta?.previousClose);
      if (!isFinite(price) || !isFinite(prev) || !prev) return null;
      return { name, price: `${unit}${price.toLocaleString('en-US', { maximumFractionDigits: price >= 1000 ? 0 : 2 })}`, pct: ((price - prev) / prev) * 100 };
    } catch { return null; }
  }));
  const out = got.filter((t): t is Ticker => !!t);
  // A second source for crypto, used only when the first one did not answer
  if (!out.some(t => t.name === 'Bitcoin')) {
    try {
      const res = await get('https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true', { Accept: 'application/json' });
      if (res.ok) {
        const j = await res.json();
        for (const [id, name] of [['bitcoin', 'Bitcoin'], ['ethereum', 'Ethereum']] as const) {
          if (j?.[id]?.usd && !out.some(t => t.name === name)) out.push({ name, price: `$${Number(j[id].usd).toLocaleString('en-US', { maximumFractionDigits: 0 })}`, pct: Number(j[id].usd_24h_change) || 0 });
        }
      }
    } catch { /* prices are optional */ }
  }
  return out;
}

const FEEDS: [string, string][] = [
  ['US markets', 'https://feeds.finance.yahoo.com/rss/2.0/headline?s=%5EGSPC&region=US&lang=en-US'],
  ['Forex', 'https://www.fxstreet.com/rss/news'],
  ['India', 'https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms'],
  ['Crypto', 'https://cointelegraph.com/rss'],
];

const plain = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&amp;/g, '&').replace(/&#0?39;|&apos;|&#8217;|&rsquo;/g, "'").replace(/&quot;|&#8220;|&#8221;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

async function loadHeadlines(): Promise<Headline[]> {
  const perFeed = await Promise.all(FEEDS.map(async ([tag, url]): Promise<Headline[]> => {
    try {
      const res = await get(url);
      if (!res.ok) return [];
      const items = (await res.text()).match(/<item[\s>][\s\S]*?<\/item>/gi) || [];
      return items.slice(0, 3).map(it => {
        const title = plain(it.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '');
        const link = plain(it.match(/<link>([\s\S]*?)<\/link>/i)?.[1] || '');
        return { tag, title, link: /^https?:\/\//i.test(link) ? link : '' };
      }).filter(h => h.title);
    } catch { return []; }
  }));
  // Take turns between the feeds so no single source fills the list
  const out: Headline[] = [];
  for (let i = 0; i < 3; i++) for (const list of perFeed) if (list[i]) out.push(list[i]);
  return out;
}

const pct = (v: number) => `${v >= 0 ? '+' : ''}${v.toFixed(2)}%`;

/** Prices, headlines and three or four lines on what moved the market. Written once per run and shared by every email. */
export async function loadMarket(): Promise<Market> {
  const [tickers, headlines] = await Promise.all([loadTickers(), loadHeadlines()]);
  // Without the model: the biggest moves, stated plainly
  let moved = [...tickers].sort((a, b) => Math.abs(b.pct) - Math.abs(a.pct)).slice(0, 3).map(t => `${t.name} ${t.pct >= 0 ? 'rose' : 'fell'} ${Math.abs(t.pct).toFixed(2)}% to ${t.price}.`);

  if (claudeConfigured() && (tickers.length || headlines.length)) {
    try {
      const reply = await askCoach({
        system: 'You write the "What moved the market" part of a trader\'s evening email. Use only the prices and headlines given. Never add a number, event or cause that is not in them. Plain words, no hype, no advice to buy or sell.',
        messages: [{ role: 'user', content: `Prices today:\n${tickers.map(t => `${t.name}: ${t.price} (${pct(t.pct)})`).join('\n') || 'none'}\n\nHeadlines:\n${headlines.map(h => `[${h.tag}] ${h.title}`).join('\n') || 'none'}\n\nWrite 3 or 4 short lines on what moved the market today. Each line under 24 words, starting with the market or asset it is about.` }],
        maxTokens: 700,
        jsonSchema: { type: 'object', properties: { moved: { type: 'array', items: { type: 'string' } } }, required: ['moved'], additionalProperties: false },
      });
      const lines = (JSON.parse(reply).moved as unknown[]).map(x => String(x).trim()).filter(Boolean).slice(0, 4);
      if (lines.length) moved = lines;
    } catch (e) { console.warn('[DailySummary] Market lines fell back to the plain version:', (e as Error)?.message); }
  }
  return { tickers, headlines: headlines.slice(0, 5), moved };
}

/* ───────────────────────── the coach note ───────────────────────── */

const usd = (v: number, digits = 2) => `${v < 0 ? '-' : v > 0 ? '+' : ''}$${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export async function coachNote(stats: DayStats, trades: DayTrade[]): Promise<string> {
  if (!stats.n) return 'No trades today. Sitting out is a decision too. Read the market notes below and write tomorrow\'s plan before the open.';
  const plainNote = `${stats.n} trade${stats.n === 1 ? '' : 's'}, ${stats.wins} won, for ${usd(stats.net)}.${stats.worst ? ` The costliest was ${stats.worst.symbol} at ${usd(stats.worst.pnl)}.` : ''}${stats.mistakes ? ` You tagged ${stats.mistakes} mistake${stats.mistakes === 1 ? '' : 's'}: review those first.` : ''}`;
  if (!claudeConfigured()) return plainNote;
  try {
    const reply = await askCoach({
      system: 'You are a trading coach writing two or three sentences for a trader\'s evening email. Use only the trades given. Be direct and specific, name the trade or habit that mattered, and end with one thing to do next session. No market predictions.',
      messages: [{ role: 'user', content: `Today: ${stats.n} trades, ${stats.wins} won, ${stats.losses} lost, net ${usd(stats.net)}.\n${trades.slice(0, 40).map(t => `${t.src} ${t.symbol} ${t.side} ${usd(t.pnl)}${t.setup ? ` setup: ${t.setup}` : ''}${t.mistakes?.length ? ` mistakes: ${t.mistakes.join(', ')}` : ''}`).join('\n')}\n\nWrite the note, under 55 words.` }],
      maxTokens: 500,
      jsonSchema: { type: 'object', properties: { note: { type: 'string' } }, required: ['note'], additionalProperties: false },
    });
    return String(JSON.parse(reply).note || '').trim() || plainNote;
  } catch (e) {
    console.warn('[DailySummary] Coach note fell back to the plain version:', (e as Error)?.message);
    return plainNote;
  }
}

/* ───────────────────────── the email ───────────────────────── */

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const C = { bg: '#0b0a12', card: '#15131f', raised: '#1c1a29', line: '#2a2740', tx: '#f3f1fb', tx2: '#b9b5cc', tx3: '#8a86a0', violet: '#8f7bff', up: '#34e2a0', down: '#ff6b6b' };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,monospace";

export function renderEmail(o: { name: string; email: string; day: string; stats: DayStats; note: string; market: Market; isTest?: boolean }): { subject: string; html: string; text: string } {
  const { stats, market } = o;
  const date = new Date(`${o.day}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const tone = stats.net > 0 ? C.up : stats.net < 0 ? C.down : C.tx;
  const headline = stats.n ? usd(stats.net) : 'No trades today';
  const sub = stats.n ? `${stats.n} trade${stats.n === 1 ? '' : 's'} · ${stats.wins} won · ${stats.winRate}% win rate` : 'Your market wrap is below.';
  const subject = `${o.isTest ? '[Test] ' : ''}${stats.n ? `${usd(stats.net, 0)} today · ${stats.n} trade${stats.n === 1 ? '' : 's'}` : 'No trades today'} · market wrap`;

  const label = (t: string) => `<div style="font:600 10px ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${C.tx3};">${esc(t)}</div>`;
  const section = (title: string, body: string) => `<tr><td style="padding:26px 28px 0;">${label(title)}<div style="height:12px;line-height:12px;">&nbsp;</div>${body}</td></tr>`;

  const tile = (k: string, v: string, color: string, note = '') => `<td width="33%" valign="top" style="padding:0 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.raised};border:1px solid ${C.line};border-radius:12px;"><tr><td style="padding:12px 14px;"><div style="font:400 11px ${FONT};color:${C.tx3};">${esc(k)}</div><div style="font:600 17px ${FONT};color:${color};margin-top:4px;letter-spacing:-.02em;">${esc(v)}</div>${note ? `<div style="font:400 11px ${FONT};color:${C.tx3};margin-top:2px;">${esc(note)}</div>` : ''}</td></tr></table></td>`;
  const tiles = stats.n ? `<tr><td style="padding:20px 24px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${tile('Win rate', `${stats.winRate}%`, C.tx, `${stats.wins} won · ${stats.losses} lost`)}${tile('Best trade', stats.best ? usd(stats.best.pnl, 0) : '—', stats.best ? C.up : C.tx3, stats.best?.symbol || 'No winner')}${tile('Worst trade', stats.worst ? usd(stats.worst.pnl, 0) : '—', stats.worst ? C.down : C.tx3, stats.worst?.symbol || 'No loser')}</tr></table></td></tr>` : '';

  const moved = market.moved.length ? section('What moved the market', market.moved.map(m => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td width="16" valign="top" style="padding-top:8px;"><div style="width:6px;height:6px;border-radius:6px;background:${C.violet};"></div></td><td style="font:400 14px/1.55 ${FONT};color:${C.tx2};padding-bottom:9px;">${esc(m)}</td></tr></table>`).join('')) : '';

  const cell = (t: Ticker) => `<td width="25%" valign="top" style="padding:0 3px 6px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.raised};border:1px solid ${C.line};border-radius:10px;"><tr><td style="padding:9px 10px;"><div style="font:400 10.5px ${FONT};color:${C.tx3};white-space:nowrap;">${esc(t.name)}</div><div style="font:600 13px ${FONT};color:${C.tx};margin-top:3px;">${esc(t.price)}</div><div style="font:600 11.5px ${FONT};color:${t.pct >= 0 ? C.up : C.down};margin-top:1px;">${pct(t.pct)}</div></td></tr></table></td>`;
  const rows: string[] = [];
  for (let i = 0; i < market.tickers.length; i += 4) {
    const part = market.tickers.slice(i, i + 4);
    rows.push(`<tr>${part.map(cell).join('')}${'<td width="25%"></td>'.repeat(4 - part.length)}</tr>`);
  }
  const prices = rows.length ? section('Markets today', `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 -3px;">${rows.join('')}</table>`) : '';

  const news = market.headlines.length ? section('Top headlines', market.headlines.map((h, i) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="${i ? `border-top:1px solid ${C.line};` : ''}"><tr><td style="padding:11px 0;"><div style="font:600 10px ${MONO};letter-spacing:.1em;text-transform:uppercase;color:${C.violet};">${esc(h.tag)}</div>${h.link ? `<a href="${esc(h.link)}" style="display:block;font:500 14px/1.45 ${FONT};color:${C.tx};text-decoration:none;margin-top:4px;">${esc(h.title)}</a>` : `<div style="font:500 14px/1.45 ${FONT};color:${C.tx};margin-top:4px;">${esc(h.title)}</div>`}</td></tr></table>`).join('')) : '';

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};">${esc(stats.n ? `${sub}. ` : '')}${esc(market.moved[0] || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.bg};"><tr><td align="center" style="padding:28px 12px;">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;">
  <tr><td style="padding:0 6px 18px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
    <td><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="width:30px;height:30px;border-radius:9px;background:#ffffff;color:#0b0a12;font:700 14px ${FONT};text-align:center;">X</td><td style="padding-left:9px;font:600 17px ${FONT};color:${C.tx};letter-spacing:-.03em;">TradeX</td></tr></table></td>
    <td align="right" style="font:400 12px ${FONT};color:${C.tx3};">${esc(date)}</td>
  </tr></table></td></tr>
  <tr><td style="background:${C.card};border:1px solid ${C.line};border-radius:20px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0">
      <tr><td style="height:3px;line-height:3px;font-size:0;background:${C.violet};background:linear-gradient(90deg,${C.violet},${C.up});border-radius:20px 20px 0 0;">&nbsp;</td></tr>
      <tr><td style="padding:28px 28px 0;">
        ${label(`${o.isTest ? 'Test · ' : ''}Your day`)}
        <div style="font:600 ${stats.n ? 44 : 30}px/1.1 ${FONT};color:${tone};letter-spacing:-.04em;margin-top:10px;">${esc(headline)}</div>
        <div style="font:400 14px ${FONT};color:${C.tx2};margin-top:8px;">${esc(sub)}</div>
      </td></tr>
      ${tiles}
      <tr><td style="padding:20px 28px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.raised};border:1px solid ${C.line};border-left:3px solid ${C.violet};border-radius:12px;"><tr><td style="padding:14px 16px;"><div style="font:600 10px ${MONO};letter-spacing:.14em;text-transform:uppercase;color:${C.violet};">Coach</div><div style="font:400 14px/1.6 ${FONT};color:${C.tx};margin-top:6px;">${esc(o.note)}</div></td></tr></table></td></tr>
      ${moved}${prices}${news}
      <tr><td align="center" style="padding:28px 28px 30px;"><a href="${APP_URL}/" style="display:inline-block;background:#ffffff;color:#0b0a12;font:600 14px ${FONT};text-decoration:none;padding:12px 26px;border-radius:12px;">Open your journal</a></td></tr>
    </table>
  </td></tr>
  <tr><td align="center" style="padding:18px 12px 0;font:400 11.5px/1.6 ${FONT};color:${C.tx3};">Sent to ${esc(o.email)} because the daily summary is on.<br><a href="${APP_URL}/settings" style="color:${C.tx2};text-decoration:underline;">Turn it off or change the time zone</a><br>Prices and headlines come from public feeds and may be delayed. Not financial advice.</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    `TradeX · ${date}`, '', stats.n ? `Your day: ${usd(stats.net)} (${sub})` : 'No trades today.',
    stats.best ? `Best: ${stats.best.symbol} ${usd(stats.best.pnl)}` : '', stats.worst ? `Worst: ${stats.worst.symbol} ${usd(stats.worst.pnl)}` : '',
    '', `Coach: ${o.note}`, '', 'WHAT MOVED THE MARKET', ...market.moved.map(m => `- ${m}`),
    '', 'MARKETS TODAY', ...market.tickers.map(t => `${t.name}: ${t.price} (${pct(t.pct)})`),
    '', 'TOP HEADLINES', ...market.headlines.map(h => `[${h.tag}] ${h.title}${h.link ? `\n${h.link}` : ''}`),
    '', `Open your journal: ${APP_URL}/`, `Turn this email off: ${APP_URL}/settings`,
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n');

  return { subject, html, text };
}

/* ───────────────────────── sending ───────────────────────── */

export interface SendResult { status: 'sent' | 'skipped' | 'failed'; error?: string; messageId?: string; stats?: DayStats }

/**
 * Build and send one person's summary.
 * `db` reads the trades; `log` (the full-access client) records the delivery, so the same day is never sent twice.
 */
export async function sendSummary(o: { db: SupabaseClient; log?: SupabaseClient | null; userId: string; email: string; name: string; tz: string; market: Market; isTest?: boolean }): Promise<SendResult> {
  const key = (process.env.RESEND_API_KEY || '').trim();
  if (!key) return { status: 'failed', error: 'RESEND_API_KEY is not set in Vercel.' };
  const day = dayInZone(new Date(), o.tz);
  const record = async (status: string, extra: Record<string, unknown>) => {
    if (o.isTest || !o.log) return;
    const { error } = await o.log.from('daily_summary_deliveries').upsert({ user_id: o.userId, summary_date: day, sent_at: new Date().toISOString(), status, ...extra }, { onConflict: 'user_id,summary_date' });
    if (error) console.warn('[DailySummary] Delivery could not be recorded:', error.message);
  };

  try {
    if (!o.isTest && o.log) {
      const { data } = await o.log.from('daily_summary_deliveries').select('status').eq('user_id', o.userId).eq('summary_date', day).maybeSingle();
      if (data?.status === 'sent') return { status: 'skipped' };
    }
    const trades = await loadDayTrades(o.db, o.userId, day, o.tz);
    const stats = dayStats(trades);
    const note = await coachNote(stats, trades);
    const mail = renderEmail({ name: o.name, email: o.email, day, stats, note, market: o.market, isTest: o.isTest });

    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json', Authorization: `Bearer ${key}`,
        // Resend drops a repeat of the same key, so a retried run cannot send the day twice
        ...(o.isTest ? {} : { 'Idempotency-Key': `daily-summary/${o.userId}/${day}` }),
      },
      body: JSON.stringify({ from: FROM, to: [o.email], subject: mail.subject, html: mail.html, text: mail.text, headers: { 'List-Unsubscribe': `<${APP_URL}/settings>` } }),
      signal: AbortSignal.timeout(15000),
    });
    const body: any = await res.json().catch(() => ({}));
    if (!res.ok) {
      const error = `Resend refused the email (${res.status}): ${String(body?.message || body?.error || 'no reason given').slice(0, 240)}`;
      await record('failed', { error, stats_snapshot: stats });
      return { status: 'failed', error, stats };
    }
    await record('sent', { message_id: body?.id || null, error: null, stats_snapshot: stats });
    return { status: 'sent', messageId: body?.id, stats };
  } catch (e) {
    const error = String((e as Error)?.message || e).slice(0, 240);
    await record('failed', { error });
    return { status: 'failed', error };
  }
}
