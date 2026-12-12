import { format } from 'date-fns';
import { normalize, type CoachData, type CoachTrade } from './coachContext';

export type Market = 'all' | 'cfd' | 'futures';
export type Outcome = 'all' | 'win' | 'loss';

/** One trade that has a chart picture saved with it */
export interface Shot extends CoachTrade {
  /** The trade's own id in its table */
  rawId: string;
  accountId: string;
  /** When the trade was added to the journal (ms) */
  addedAt: number;
}

function rows(d: Pick<CoachData, 'cfd' | 'fut' | 'cfdAccounts' | 'futAccounts'>): Shot[] {
  const raw = new Map<string, { accountId: string; createdAt: number }>();
  d.cfd.forEach(t => raw.set(`c-${t.id}`, { accountId: t.accountId || '', createdAt: Date.parse(t.createdAt) || 0 }));
  d.fut.forEach(t => raw.set(`f-${t.id}`, { accountId: t.accountId || '', createdAt: Date.parse(t.createdAt) || 0 }));
  return normalize(d).map(t => ({ ...t, rawId: t.id.slice(2), accountId: raw.get(t.id)?.accountId || '', addedAt: raw.get(t.id)?.createdAt || 0 }));
}

/** Trades with a chart picture, newest first. `withProof` holds the ids of the trades that have one. */
export function buildShots(d: Pick<CoachData, 'cfd' | 'fut' | 'cfdAccounts' | 'futAccounts'>, withProof: { cfd: ReadonlySet<string>; fut: ReadonlySet<string> }): Shot[] {
  return rows(d).filter(t => (t.src === 'cfd' ? withProof.cfd : withProof.fut).has(t.rawId)).reverse();
}

/** Trades that have no chart picture yet, oldest first: the order a trader took the screenshots in */
export function withoutChart(d: Pick<CoachData, 'cfd' | 'fut' | 'cfdAccounts' | 'futAccounts'>, withProof: { cfd: ReadonlySet<string>; fut: ReadonlySet<string> }): Shot[] {
  return rows(d).filter(t => !(t.src === 'cfd' ? withProof.cfd : withProof.fut).has(t.rawId));
}

/** The days that still have trades without a chart, newest first. Values are yyyy-MM-dd. */
export function dayOptions(list: Shot[]): AccountOption[] {
  const by = new Map<string, AccountOption>();
  for (const s of list) {
    const value = format(s.at, 'yyyy-MM-dd');
    const o = by.get(value) || { value, label: format(s.at, 'EEE d MMM yyyy'), n: 0 };
    o.n++; by.set(value, o);
  }
  return [...by.values()].sort((a, b) => b.value.localeCompare(a.value));
}

/** Screenshots in the order they were taken: by the file's time, then by name (capture tools number their files) */
export function orderFiles<T extends { name: string; lastModified: number }>(files: T[]): T[] {
  return [...files].sort((a, b) => (a.lastModified - b.lastModified) || a.name.localeCompare(b.name, undefined, { numeric: true }));
}

/** Which trades receive `n` new pictures: the empty ones, top to bottom. `left` is how many pictures had no trade to go to. */
export function fillSlots(ids: string[], filled: ReadonlySet<string>, n: number): { ids: string[]; left: number } {
  const empty = ids.filter(id => !filled.has(id));
  return { ids: empty.slice(0, n), left: Math.max(0, n - empty.length) };
}

export interface AccountOption { value: string; label: string; n: number }

/** The accounts that have charts in this market. Values carry the market, as both kinds of account can share a name or id. */
export function accountOptions(shots: Shot[], market: Market): AccountOption[] {
  const by = new Map<string, AccountOption>();
  for (const s of shots) {
    if (market !== 'all' && s.src !== market) continue;
    const value = `${s.src}:${s.accountId}`;
    const name = s.account || (s.accountId ? 'Removed account' : 'No account');
    const o = by.get(value) || { value, label: market === 'all' ? `${name} · ${s.src === 'cfd' ? 'CFD' : 'Futures'}` : name, n: 0 };
    o.n++; by.set(value, o);
  }
  return [...by.values()].sort((a, b) => b.n - a.n || a.label.localeCompare(b.label));
}

/** The months that have charts, newest first. Values are yyyy-MM. */
export function monthOptions(shots: Shot[], market: Market): AccountOption[] {
  const by = new Map<string, AccountOption>();
  for (const s of shots) {
    if (market !== 'all' && s.src !== market) continue;
    const value = format(s.at, 'yyyy-MM');
    const o = by.get(value) || { value, label: format(s.at, 'MMMM yyyy'), n: 0 };
    o.n++; by.set(value, o);
  }
  return [...by.values()].sort((a, b) => b.value.localeCompare(a.value));
}

export function filterShots(shots: Shot[], f: { market: Market; account: string; outcome: Outcome; month?: string }): Shot[] {
  return shots.filter(s =>
    (f.market === 'all' || s.src === f.market)
    && (!f.month || f.month === 'all' || format(s.at, 'yyyy-MM') === f.month)
    && (f.account === 'all' || `${s.src}:${s.accountId}` === f.account)
    && (f.outcome === 'all' || (f.outcome === 'win' ? s.pnl > 0 : s.pnl < 0)));
}

const usd = (v: number) => `${v > 0 ? '+' : v < 0 ? '-' : ''}$${Math.abs(v).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;

/** What the coach is told about the trade whose chart is on screen */
export function shotPrompt(s: Shot, hasPicture: boolean): string {
  const facts = [
    `Date: ${format(s.at, 'EEE d MMM yyyy, HH:mm')}`,
    `Market: ${s.src === 'cfd' ? 'CFD' : 'Futures'} ${s.symbol}`,
    `Side: ${s.long ? 'long' : 'short'}`,
    s.size && `Size: ${s.size}`,
    s.entry && `Entry: ${s.entry}`,
    s.exit && `Exit: ${s.exit}`,
    `Result: ${usd(s.pnl)} after fees`,
    s.r != null && `R multiple: ${s.r}`,
    s.mins != null && `Held: ${s.mins} min`,
    s.session && `Session: ${s.session}`,
    s.setup && `Setup: ${s.setup}`,
    s.tags.length && `Tags: ${s.tags.join(', ')}`,
    s.mistakes.length && `Mistakes they tagged: ${s.mistakes.join(', ')}`,
    s.feelings.length && `Feelings they tagged: ${s.feelings.join(', ')}`,
    s.rating != null && `Their own rating: ${s.rating}/5`,
    s.account && `Account: ${s.account}`,
    s.notes && `Their note: ${String(s.notes).slice(0, 600)}`,
  ].filter(Boolean).join('\n');

  const look = hasPicture
    ? `The chart picture they saved with this trade is attached to their first message. Start from what the picture actually shows: the trend and structure around the trade, the timeframe if you can read it, and where entry, stop and exit sit if they are marked. Quote a price only if you can read it in the picture or it is in the trade details. If the picture is unclear, cropped, or not a chart of this trade, say so and work from the trade details instead of guessing.`
    : `The chart picture could not be attached, so you cannot see the chart. Say that in one line, then answer from the trade details and their history.`;

  return `THE TRADE ON SCREEN
The trader has opened one trade in their screenshots and is asking about that trade, not their trading in general.

${facts}

${look}

How to review it:
- Judge the execution, not the market: was the entry early, late or chasing; was the stop behind structure or too tight; did the exit cut a winner short or let a loss run.
- Separate the decision from the result. A good trade can lose and a bad one can win; say which this was and why.
- Tie it to their history in the statement when that is relevant (this market, setup, session or the same mistake tag), with the numbers.
- Do not forecast where price goes next.
- Keep it under 180 words, plain and specific, then the options block. Use a stats or chart block only if they ask for numbers.`;
}

export const SHOT_ASKS = ['Was my entry good?', 'Where should my stop have been?', 'What did I do well here?'];
export const SHOT_REVIEW = 'Review this trade from the chart.';
